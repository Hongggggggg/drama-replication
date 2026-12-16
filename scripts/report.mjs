// Package observations supplied by the analyst. Never extract or transcribe media.
import { readFileSync, realpathSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join, dirname, extname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const [dataPath,videoPath,destination] = process.argv.slice(2);
assert(destination, 'node report.mjs data.json source.mp4 output');
const root=realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const d=JSON.parse(readFileSync(dataPath,'utf8').replace(/^\uFEFF/,''));
const labels={camera:'摄影',edit:'剪辑',action:'动作',face:'表情',sound:'声音'};
const str=s=>typeof s==='string' && s.trim().length>0;
const clean=s=>s.replaceAll('|','｜').replace(/[\r\n]+/g,' ').replaceAll('<','&lt;').replaceAll('>','&gt;');
const t=s=>s.toFixed(2);
const {tracks,duration}=d;
if(Object.hasOwn(tracks,'ambience')){
  Object.assign(labels,{sound:'人声',ambience:'环境声'});
  assert(Array.isArray(tracks.ambience),'环境声应为数组');
  assert(d.ambienceNote===undefined||str(d.ambienceNote),'环境声说明应为非空文本');
  assert(tracks.ambience.length||str(d.ambienceNote),'环境声为空时需提供 ambienceNote 说明核听范围');
}else assert(d.ambienceNote===undefined,'请同时提供 ambience 数组');
assert(Number.isFinite(duration)&&duration>0&&str(d.title)&&Array.isArray(d.overview)&&d.overview.length&&d.overview.every(str));
assert(d.fps==null||Number.isFinite(d.fps)&&d.fps>0);
assert(d.waves==null||Array.isArray(d.waves)&&d.waves.length>1&&d.waves.every(x=>Number.isFinite(x)&&x>=0&&x<=1));
const md=['# '+clean(d.title),'原片 '+t(duration)+' 秒 · '+tracks.camera.length+' 镜 · [打开声画对照](./声画对照.html)','时间为原片定位参考，动作与语音边界按可辨精度估计。左右以观众视角为准。',...d.overview.map(clean)];
// Build the review links from the timed observations, keeping a single source of truth.
const focus=[];
for(const [key,field] of [['edit','核心事件'],['edit','视觉状态'],['action','道具状态'],['face','变化幅度'],['sound','声线档案'],['sound','交接'],['ambience','混音要点']]){
  const rows=[];
  for(const [start,end,title,fields] of tracks[key]??[]){
    if(!str(fields[field]))continue;
    const who=fields.角色||fields.说话人;
    const name=who ? who+' · '+title : title;
    const detail=field==='视觉状态'&&fields.变化方式 ? fields[field]+'（'+fields.变化方式+'）' : fields[field];
    rows.push({start,end,name,detail});
  }
  if(!rows.length)continue;
  const heading=field==='交接'?'声音交接':field==='变化幅度'?'表情变化':field;
  focus.push({key,heading,rows});
  md.push('## '+heading,'| 秒 | 事件 | 要点 |\n|---|---|---|');
  for(const r of rows)md.push('| '+t(r.start)+'–'+t(r.end)+' | '+clean(r.name)+' | '+clean(r.detail)+' |');
}
const cast=new Map();
const actionGroups=[],lastByActor=new Map();
for(const [a,b,,f] of tracks.action){
  const prev=lastByActor.get(f.角色);
  if(prev && prev.end===a && prev.line===f.动作脚本 && prev.intent===f.意图) prev.end=b;
  else{
    const beat={start:a,end:b,actor:f.角色,line:f.动作脚本,intent:f.意图};
    actionGroups.push(beat);
    lastByActor.set(f.角色,beat);
  }
}
if(actionGroups.length){
  md.push('## 动作脚本','| 秒 | 角色 | 表演 |\n|---|---|---|');
  for(const e of actionGroups)md.push('| '+t(e.start)+'–'+t(e.end)+' | '+clean(e.actor)+' | '+clean(e.line)+(e.intent?'<br>**意图**　'+clean(e.intent):'')+' |');
}
for(const [k,label] of Object.entries(labels)){
  const events=tracks[k], continuous=k==='camera'||k==='edit';
  assert(Array.isArray(events)&&(!continuous||events.length),label+' 缺失');
  md.push('## '+label);
  if(k==='ambience'&&d.ambienceNote)md.push(clean(d.ambienceNote));
  if(!events.length)continue;
  md.push('| 秒 | 事件 | 观察与分析 |\n|---|---|---|');
  for(const [i,row] of events.entries()){
    const [a,b,name,fields]=row, ref=label+' '+(i+1);
    assert(Number.isFinite(a)&&Number.isFinite(b)&&a>=0&&a<b&&b<=duration&&a>=(events[i-1]?.[0]??0)&&str(name),ref+' 时间或标题');
    assert(fields&&!Array.isArray(fields)&&typeof fields==='object'&&Object.keys(fields).length,ref);
    if(continuous)assert(a===(events[i-1]?.[1]??0)&&b===tracks.camera[i]?.[1],ref+' 切点不一致');
    for(const key of ({camera:['景别','构图','机位','运镜'],edit:['切法','衔接'],action:['角色','动作脚本','动作细节'],ambience:['类别','声音','强弱']}[k]||[]))assert(str(fields[key]),ref+' 缺少'+key);
    for(const [key,val] of Object.entries(fields))assert(str(key)&&str(val),ref+' 空字段应省略');
    if(k==='ambience'){
      assert(!Object.hasOwn(fields,'台词'),ref+' 台词应归入人声');
      assert(['底声','群体','动作音效','配乐','留白','混合'].includes(fields.类别),ref+' 类别无效');
    }
    if(k==='sound'&&fields.台词){
      const who=fields.说话人;
      assert(str(who)&&str(fields.听话者)&&str(fields.依据)&&str(fields.语气)&&str(fields.节奏),ref+' 检查对白归属及语气');
      if(!cast.has(who))cast.set(who,[]);
      cast.get(who).push(t(a)+'–'+t(b)+' → '+fields.听话者+'　'+fields.台词);
    }
    md.push('| '+t(a)+'–'+t(b)+' | '+clean(name)+' | '+Object.entries(fields).map(([key,val])=>'**'+clean(key)+'**　'+clean(val)).join('<br>')+' |');
  }
  if(continuous)assert(events.at(-1)[1]===duration&&tracks.camera.length===events.length,label+' 未覆盖全片');
}
if(cast.size)md.push('## 角色与台词',...Array.from(cast,([who,lines])=>'### '+clean(who)+'\n\n'+lines.map(x=>'- '+clean(x)).join('\n')));
const mime={'.mp4':'video/mp4','.webm':'video/webm'}[extname(videoPath).toLowerCase()];
assert(mime,'需要 MP4 或 WebM');
const out=resolve(destination);
function check(path){
  for(let p=path;;p=dirname(p)){
    assert(p.toLowerCase()!==root.toLowerCase()&&!['skills','.agents','.codex'].includes(basename(p).toLowerCase())&&!existsSync(join(p,'SKILL.md')),'不可写入技能目录');
    if(dirname(p)===p)break;
  }
}
check(out);
let ancestor=out;
while(!existsSync(ancestor))ancestor=dirname(ancestor);
check(realpathSync(ancestor));
const htmlFile=join(out,'声画对照.html'),docFile=join(out,'逐镜分析.md');
assert(!existsSync(htmlFile)&&!existsSync(docFile),'已有报告，请另选目录');
const data=JSON.stringify({...d,labels,mime,focus}).replaceAll('<','\\u003c');
const page=readFileSync(join(root,'assets','viewer.html'),'utf8')
  .replace('__FILM__',()=>readFileSync(videoPath).toString('base64')).replace('__DATA__',()=>data);
mkdirSync(out,{recursive:true});
check(realpathSync(out));
writeFileSync(htmlFile,page,{flag:'wx'});
writeFileSync(docFile,md.join('\n\n').replaceAll('|\n\n|','|\n|')+'\n',{flag:'wx'});
console.log(out, Object.entries(labels).map(([k,name])=>name+' '+tracks[k].length).join(' · '));
