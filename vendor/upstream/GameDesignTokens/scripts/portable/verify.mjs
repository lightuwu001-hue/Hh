/**
 * Smoke test of the actual distributed files, run from outside the source checkout.
 *   node scripts/portable/verify.mjs   (after npm run build:web && npm run build:skill)
 * Each part works on its own copy of a small test project, so all parts run at the same time.
 * The flow through the page is in verify-flow.mjs. It needs an installed Chrome or Edge and is skipped without one.
 */
import {strict as assert} from 'node:assert';
import {cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {createRequire} from 'node:module';
import {verifyFlow} from './verify-flow.mjs';
import {describeExit,runNode} from './verify-process.mjs';

const repo=fileURLToPath(new URL('../../',import.meta.url));
const temp=mkdtempSync(join(tmpdir(),'GDT portable '));
process.on('exit',()=>{
  if(dirname(resolve(temp))!==resolve(tmpdir())) return;
  // A cleanup that fails is only noted: it does not change what the checks found
  try {rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:200});}
  catch(error) {console.error('[정리] 임시 폴더를 지우지 못했습니다: '+temp+' ('+error.code+')');}
});
const cli=join(repo,'exports/game-design-tokens/scripts/gdt.mjs');
const mcp=join(repo,'exports/game-design-tokens/scripts/portable.mjs');
const {readScreens,saveScreen,refreshScreens,screensSignature}=
  createRequire(import.meta.url)(join(repo,'packages/cli/dist/mockups.cjs'));
const txt=file=>readFileSync(file,'utf8');
const json=file=>JSON.parse(txt(file));

const COMMAND_TIMEOUT_MS=120000;
const node=(args,input='')=>runNode(args,{input,cwd:temp,timeoutMs:COMMAND_TIMEOUT_MS,name:args.slice(1).join(' ')});

function workspace(name) {
  const root=join(temp,name);
  return {
    root,
    project:join(root,'gdt.project.json'),
    ws:join(root,'gdt-workspace'),
    screen:id=>join(root,'screens',id+'.html'),
    /** Output of a command that must succeed, or everything it printed when it must fail */
    async run(args,ok=true) {
      const r=await node([cli,'--workspace',root,...args]);
      assert.equal(r.status,ok?0:1,args.join(' ')+' ('+describeExit(r.status,r.signal)+')\n'+r.stderr+' '+r.stdout);
      return ok?r.stdout:r.stdout+r.stderr;
    }
  };
}
/** The page without its generated token block. */
const authored=html=>{
  const parts=html.split(/<style id="gdt-tokens">[\s\S]*?<\/style>/);
  assert.equal(parts.length,2);
  return parts;
};
const page=(title,body)=>'<!doctype html>\n<html><head><title>'+title+
  '</title><style>.box{color:var(--gdt-color-text-primary)}</style></head>\n<body>'+body+'</body></html>\n';

async function edit({root,ws,run,screen}) {
  mkdirSync(join(ws,'assets'),{recursive:true});
  writeFileSync(join(ws,'assets/icon.svg'),'<svg xmlns="http://www.w3.org/2000/svg"/>');
  const asset=JSON.parse(await run(['assets'])).items[0];
  const route=screen('route');
  const original=txt(route);
  const edited=original.replace('본문 1','본문 2 <img src="asset://'+asset.id+'">');
  assert.notEqual(edited,original);
  writeFileSync(route,edited);

  const result=JSON.parse(await run(['html']));
  assert.deepEqual(result.checks.filter(c=>c.severity==='error'),[]);
  assert.deepEqual(result.screens.sort(),['inventory','route']);
  assert.ok(!existsSync(join(root,'mockups')));

  const {file}=JSON.parse(await run(['share','route']));
  assert.equal(file,join(root,'mockups/share/route.html'));
  const shared=txt(file);
  assert.ok(shared.includes('data:image/svg+xml;base64,') && shared.includes('본문 2'));
  assert.ok(!shared.includes('asset://') && !shared.includes('gdt-workspace/assets/'));
  await run(['share','missing-screen'],false);

  await run(['handoff']);
  assert.ok(!existsSync(join(root,'design-handoff/guide/assets/icon.svg')));
  await run(['handoff','--copy-assets']);
  assert.ok(txt(join(root,'design-handoff/guide/README.md')).length);
  assert.ok(txt(join(root,'design-handoff/guide/assets.md')).includes('asset://'+asset.id));
  assert.ok(existsSync(join(root,'design-handoff/guide/assets/icon.svg')));
  return '화면 파일 직접 편집, 리소스 내장, 단일 파일 공유, 구현 가이드';
}

async function files({root,ws,project,run,screen}) {
  await run(['init','다시'],false);
  await run(['tweak','--palette','old'],false);
  for (const gone of ['example','concepts','serve','import','recommend','compose']) await run([gone],false);
  await run(['list','themes'],false);
  await run(['scaffold','--screens','route,inventory,new-screen,by-hand']);
  await run(['scaffold','--screens','con'],false);
  assert.equal(json(project).plannedScreens[2].id,'new-screen');
  await run(['screen','unplanned'],false);
  assert.ok(JSON.parse(await run(['screen','new-screen','--json'])).created);
  assert.ok(!JSON.parse(await run(['screen','new-screen','--json'])).created);
  await run(['validate']);

  writeFileSync(screen('by-hand'),page('손으로 쓴 화면','<p class="box">직접 작성</p><script>window.byHand=1;</script>'));
  await run(['html']);
  assert.ok(readScreens(root).screens['by-hand'].customHtml.includes('직접 작성'));
  assert.ok(txt(screen('by-hand')).includes('id="gdt-tokens"') && txt(screen('by-hand')).includes('window.byHand=1;'));

  const before=txt(screen('by-hand'));
  await run(['set-token','color.accent.primary','{"l":0.81,"c":0.12,"h":85}']);
  const after=txt(screen('by-hand'));
  assert.notEqual(after,before);
  assert.deepEqual(authored(after),authored(before));

  // Turn a screen back into the JSON of earlier versions
  const legacy=join(ws,'screens/route.json');
  const source=JSON.stringify({...readScreens(root).screens.route,description:'예전 파일'},null,1);
  mkdirSync(dirname(legacy),{recursive:true});
  rmSync(screen('route'));
  writeFileSync(legacy,source);
  assert.deepEqual(JSON.parse(await run(['html'])).converted,['route']);
  assert.ok(!existsSync(legacy));
  assert.equal(readScreens(root).screens.route.description,'예전 파일');
  const kept=readdirSync(join(ws,'screen-history'),{recursive:true,withFileTypes:true})
    .filter(f=>f.isFile() && f.name.endsWith('.json')).map(f=>txt(join(f.parentPath??f.path,f.name)));
  assert.ok(kept.includes(source));

  const good=txt(screen('inventory'));
  writeFileSync(screen('inventory'),good.replace('id="gdt-screen">','id="gdt-screen">oops'));
  await run(['validate'],false);
  assert.ok((await run(['html'],false)).includes('screens/inventory.html'));
  writeFileSync(screen('inventory'),good);

  const readable=readScreens(root).screens.inventory;
  const rule={id:'open',target:'본문',input:'confirm',result:'열기',feedback:{soundEventId:'ui.none'},focus:'stay'};
  saveScreen(root,{...readable,behavior:{checks:{},rules:[rule]}});
  assert.ok(JSON.parse(await run(['html'],false)).checks.some(c=>c.screen==='inventory' && c.severity==='error'));
  writeFileSync(screen('inventory'),good);
  await run(['html']);
  assert.ok(!(await run(['validate'])).includes('토큰을 쓰지 않은 값'));
  writeFileSync(screen('inventory'),good.replace('color:var(--gdt-color-text-primary)','color:#ff0066'));
  assert.ok((await run(['validate'])).includes("'inventory' 화면에 토큰을 쓰지 않은 값이 1곳"));
  writeFileSync(screen('inventory'),good);
  return '새 화면과 손으로 쓴 HTML, 토큰 갱신 때 원본 유지, JSON 변환과 보존, 읽을 수 없는 파일과 규칙 위반, 토큰 밖 값 보고';
}

async function mcpAndStore({root,project,run}) {
  await run(['scaffold','--screens','route,inventory,new-screen']);
  const commands=[{method:'tools/list'},{method:'tools/call',params:{name:'refresh_screens',arguments:{}}}];
  const input=commands.map((c,i)=>JSON.stringify({...c,id:i+1,jsonrpc:'2.0'})).join('\n')+'\n';
  const proc=await node([mcp,'--workspace',root],input);
  assert.equal(proc.status,0,'MCP ('+describeExit(proc.status,proc.signal)+')\n'+proc.stderr);
  const [list,response]=proc.stdout.trim().split(/\r?\n/).map(line=>JSON.parse(line));
  assert.ok(list.result.tools.some(t=>t.name==='refresh_screens'));
  assert.deepEqual(JSON.parse(response.result.content[0].text).pending,[json(project).plannedScreens[2].name]);

  const {screens,versions}=readScreens(root);
  const signature=screensSignature(root);
  saveScreen(root,{...screens.route,customHtml:screens.route.customHtml+'<i>v2</i>'},{baseVersion:versions.route});
  assert.notEqual(screensSignature(root),signature);
  assert.throws(()=>saveScreen(root,screens.route,{baseVersion:versions.route}),{code:'screen-conflict'});
  assert.ok(readScreens(root).screens.route.customHtml.includes('<i>v2</i>'));
  assert.deepEqual(refreshScreens(root).problems,[]);

  return 'MCP 도구 호출, 편집 충돌 방지';
}

const base=workspace('예제');
await base.run(['init','시험']);
await base.run(['scaffold','--screens','route,inventory']);
for (const id of ['route','inventory']) writeFileSync(base.screen(id),page(id,'<p class="box">본문 1</p>'));
await base.run(['html']);
const results=await Promise.allSettled([edit,files,mcpAndStore].map(async part=>{
  const own=workspace('한글 '+part.name);
  cpSync(base.root,own.root,{recursive:true});
  console.log('OK · '+await part(own));
}).concat(verifyFlow({cli,mcp,root:join(temp,'한글 흐름'),profile:join(temp,'browser')}).then(m=>console.log(m))));
for (const r of results) if (r.status==='rejected') {
  console.error(r.reason);
  process.exitCode=1;
}
