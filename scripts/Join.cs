// Local render only. The caller supplies numbered, already-generated clips.
using System;
using System.IO;
using Windows.Foundation;
using System.Globalization;
using Windows.Media.Editing;
using Windows.Media.MediaProperties;
using Windows.Media.Transcoding;
using Windows.Storage;

class Join {
    static T Wait<T>(IAsyncOperation<T> op) {
        while (op.Status == AsyncStatus.Started) System.Threading.Thread.Sleep(50);
        return op.GetResults();
    }

    static MediaClip Open(string path) {
        var file = Wait(StorageFile.GetFileFromPathAsync(path));
        return Wait(MediaClip.CreateFromFileAsync(file));
    }

    static void Verify(MediaClip clip, double expected, uint width, uint height, bool audio) {
        var video = clip.GetVideoEncodingProperties();
        if (video.Width != width || video.Height != height)
            throw new Exception("Resolution mismatch");
        if ((clip.EmbeddedAudioTracks.Count > 0) != audio)
            throw new Exception("Audio track mismatch");
        double actual = clip.OriginalDuration.TotalSeconds;
        if (Math.Abs(actual - expected) > 0.15)
            throw new Exception("Duration mismatch: " + actual + " vs " + expected);
    }

    static void Render(string[] args) {
        var dir = args[0];
        var output = Path.Combine(dir,"joined.mp4");
        if (File.Exists(output)) throw new IOException("joined.mp4 already exists");
        var composition = new MediaComposition();
        var profile = MediaEncodingProfile.CreateMp4(VideoEncodingQuality.HD720p);
        double total = 0;
        bool audio = false;
        for (int i=1; i<args.Length; i++) {
            var path = Path.Combine(dir,i.ToString("D2")+".mp4");
            var clip = Open(path);
            var video = clip.GetVideoEncodingProperties();
            if (i==1) {
                profile.Video.Width = video.Width;
                profile.Video.Height = video.Height;
                profile.Video.FrameRate.Numerator = video.FrameRate.Numerator;
                profile.Video.FrameRate.Denominator = video.FrameRate.Denominator;
                profile.Video.Bitrate = Math.Max(profile.Video.Bitrate,video.Bitrate);
                audio = clip.EmbeddedAudioTracks.Count>0;
                if (!audio) profile.Audio=null;
            }
            var seconds = double.Parse(args[i],CultureInfo.InvariantCulture);
            Verify(clip,seconds,profile.Video.Width,profile.Video.Height,audio);
            composition.Clips.Add(clip);
            total += clip.OriginalDuration.TotalSeconds;
        }
        var tmp = Path.Combine(dir,Guid.NewGuid().ToString()+".mp4");
        using (new FileStream(tmp,FileMode.CreateNew)) {}
        try {
            var file = Wait(StorageFile.GetFileFromPathAsync(tmp));
            var operation = composition.RenderToFileAsync(file,MediaTrimmingPreference.Precise,profile);
            while (operation.Status == AsyncStatus.Started) System.Threading.Thread.Sleep(100);
            var result = operation.GetResults();
            if (result!=TranscodeFailureReason.None) throw new Exception(result.ToString());
            var joined = Open(tmp);
            Verify(joined,total,profile.Video.Width,profile.Video.Height,audio);
            File.Move(tmp,output);
            Console.WriteLine("Seconds: {0}, size: {1}x{2}, audio: {3}",joined.OriginalDuration.TotalSeconds,profile.Video.Width,profile.Video.Height,audio);
        } finally {
            if (File.Exists(tmp)) File.Delete(tmp);
        }
    }

    [MTAThread]
    static int Main(string[] args) {
        try { Render(args); return 0; }
        catch (Exception e) { Console.Error.WriteLine(e.Message); return 1; }
    }
}
