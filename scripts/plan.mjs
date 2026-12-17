// Pure timeline planning. No media, network calls or file writes.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function plan({ ends, durations, lockedAfter = [], preferAfter = [], unit = 1 }) {
  const positive = n => Number.isFinite(n) && n > 0;
  if (!Array.isArray(ends) || !ends.length ||
      !ends.every((t,i) => positive(t) && (!i || t > ends[i-1])))
    throw Error('ends 必须为每镜累计结束秒，严格递增');
  if (!positive(unit) || !Array.isArray(durations) || !durations.length ||
      !durations.every(t => positive(t) && Math.abs(t/unit - Math.round(t/unit)) < 1e-7 && Math.round(t/unit)>0))
    throw Error('请提供模型时长列表 durations 和正确的精度 unit');
  const n = ends.length;
  for (const list of [lockedAfter,preferAfter])
    if (!Array.isArray(list) || list.some(i=>!Number.isInteger(i)||i<1||i>=n))
      throw Error('段落边界应填写末镜之前的镜号，从 1 开始');
  const locked = new Set(lockedAfter), preferred = new Set(preferAfter);
  const tick = t => Math.round(t/unit + 1e-9);
  const seconds = x => Number((x*unit).toFixed(9));
  const times = [0,...ends], ticks = times.map(tick);
  const allowed = new Set(durations.map(tick)), max = Math.max(...allowed);
  if (!allowed.has(ticks[n]) && ticks[n]<=max)
    throw Error('总时长没有对应档位，请确认处理方式，不擅自改时长');
  // Each state covers a whole suffix. A later cut wins ties only if the tail fits.
  const best = Array(n+1).fill(null);
  best[n] = { count:0, preferred:0 };
  for (let i=n-1;i>=0;i--) {
    if (locked.has(i)) continue;
    for (let j=i+1;j<=n;j++) {
      const length = ticks[j]-ticks[i];
      if (length>max) break;
      if (!best[j] || !allowed.has(length)) continue;
      const count=best[j].count+1;
      const score=best[j].preferred+Number(preferred.has(j));
      const b=best[i];
      if (!b || count<b.count || (count===b.count && score>=b.preferred))
        best[i]={next:j,count,preferred:score};
    }
  }
  if (!best[0]) throw Error('无法按完整分镜满足时长档位及不可断开的段落，请核对分镜与模型，不要截断或自动下单');
  const parts=[];
  for (let i=0;i<n;) {
    const j=best[i].next;
    const start=seconds(ticks[i]), end=seconds(ticks[j]);
    parts.push({ index:parts.length+1, fromShot:i+1, toShot:j,
      original:[times[i],times[j]], timeline:[start,end],
      seconds:seconds(ticks[j]-ticks[i]) });
    i=j;
  }
  return { total:seconds(ticks[n]), parts };
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const input=readFileSync(process.argv[2]||0,'utf8').replace(/^\uFEFF/,'');
  console.log(JSON.stringify(plan(JSON.parse(input)),null,2));
}
