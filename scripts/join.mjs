// Render using the local Windows media stack. No model calls or uploads.
import { existsSync, readFileSync, realpathSync, mkdtempSync, unlinkSync, rmdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

assert(process.platform==='win32' && process.argv[2], 'Windows: node join.mjs plan.json');
const plan = realpathSync(process.argv[2]);
const dir = dirname(plan);
for(let p=dir;;p=dirname(p)){
  assert(!/[\\/](skills|\.agents|\.codex)$/i.test(p) && !existsSync(join(p,'SKILL.md')), '禁止在 Skill 目录生成文件');
  if(p===dirname(p)) break;
}
const {parts,total}=JSON.parse(readFileSync(plan,'utf8').replace(/^\uFEFF/,''));
assert(Array.isArray(parts) && parts.length>=2 && Number.isFinite(total));
assert(!existsSync(join(dir,'joined.mp4')), '已有 joined.mp4，请另选目录');
let shot=0, end=0;
for(const [i,p] of parts.entries()){
  assert(p.index===i+1 && p.fromShot===shot+1 && Number.isInteger(p.toShot) && p.toShot>=p.fromShot, '镜号或段号不连续');
  assert(Number.isFinite(p.seconds) && p.seconds>0 && p.timeline[0]===end && Number.isFinite(p.timeline[1]) &&
         Math.abs(p.timeline[1]-end-p.seconds)<1e-7,'分段时长不符');
  assert(existsSync(join(dir,String(p.index).padStart(2,'0')+'.mp4')), '缺少第 '+p.index+' 段');
  shot=p.toShot;
  end=p.timeline[1];
}
assert.equal(end,total);
const win=process.env.SystemRoot;
const fx=join(win,'Microsoft.NET','Framework64','v4.0.30319');
const md=join(win,'System32','WinMetadata');
const refs=[
  ...['Runtime','Runtime.WindowsRuntime','Runtime.InteropServices.WindowsRuntime','Threading.Tasks','Runtime.Extensions'].map(x=>join(fx,'System.'+x+'.dll')),
  ...['Foundation','Storage','Media'].map(x=>join(md,'Windows.'+x+'.winmd'))
];
const tmp=mkdtempSync(join(dir,'.render-'));
const exe=join(tmp,'Join.exe');
try {
  const options={stdio:'inherit',windowsHide:true};
  execFileSync(join(fx,'csc.exe'),['/nologo','/target:exe','/out:'+exe,...refs.map(p=>'/r:'+p),fileURLToPath(new URL('Join.cs',import.meta.url))],options);
  execFileSync(exe,[dir,...parts.map(p=>String(p.seconds))],options);
  console.log('Planned seconds:',total,join(dir,'joined.mp4'));
} finally {
  if(existsSync(exe))unlinkSync(exe);
  rmdirSync(tmp);
}
