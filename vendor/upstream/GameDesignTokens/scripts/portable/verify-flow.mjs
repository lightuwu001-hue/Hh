/**
 * The whole flow as a user and the AI of their conversation go through it, with the real page in a headless browser:
 * drafts → pick → tokens and parts → screens → revision. Only the AI is replaced: this script writes its files.
 */
import {strict as assert} from 'node:assert';
import {execFileSync,spawn} from 'node:child_process';
import {existsSync,mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {crc32,deflateSync} from 'node:zlib';
import {CORRECTED,DRAFT_COUNT,NEW_TOKEN,RAW_COLOR,answerFor,answerKind,readWorks} from './verify-fake-ai.mjs';
import {verifyMcpFlow} from './verify-mcp-flow.mjs';
import {describeExit,isRunning,runNode,within} from './verify-process.mjs';

const {findInstalledBrowser}=createRequire(import.meta.url)('../../studio/electron/headless-browser.cjs');
const COMMAND_TIMEOUT_MS=180000;
const CLOSE_TIMEOUT_MS=15000;
/** More rounds than any request leads to, so work that is handed out forever is noticed */
const MAX_ROUNDS=12;
const NEW_VARIABLE='--gdt-'+NEW_TOKEN.replaceAll('.','-');
const UI_REGION={refIndex:0,label:'창틀',x:0.1,y:0.1,w:0.4,h:0.4};

const put=(dir,files)=>{
  mkdirSync(dir,{recursive:true});
  for (const [name,content] of Object.entries(files)) {
    writeFileSync(join(dir,name),typeof content==='string'?content:JSON.stringify(content));
  }
};

/** A plain picture, large enough for a region to be cut out of it */
function makePng(width,height) {
  const chunk=(type,data)=>{
    const body=Buffer.concat([Buffer.from(type),data]);
    const size=Buffer.alloc(4),sum=Buffer.alloc(4);
    size.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([size,body,sum]);
  };
  const header=Buffer.alloc(13);
  header.writeUInt32BE(width,0);
  header.writeUInt32BE(height,4);
  header.set([8,2],8);
  const row=Buffer.alloc(1+width*3,0x66);
  row[0]=0;
  return Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),chunk('IHDR',header),
    chunk('IDAT',deflateSync(Buffer.concat(Array(height).fill(row)))),chunk('IEND',Buffer.alloc(0))]);
}

function writeDesign(dir) {
  put(join(dir,'target'),{
    'tokens.json':{'color.surface.panel':'#123456'},
    'parts.html':'<button class="flow-button">확인</button>',
    'parts.css':'.flow-button{background:var(--gdt-color-surface-panel);color:var(--gdt-color-text-primary);padding:12px}',
    'meta.json':{summary:'시험 부품',fontImports:[]}
  });
}

/** The vault first gets a colour written directly. Told so in the review, the AI adds a token for it */
function writeScreen({dir,brief},text) {
  const isVault=brief.includes('(vault, ');
  const isToldOfColor=brief.includes(RAW_COLOR);
  const isFirst=isVault && text==='처음 화면';
  const color=!isVault?'var(--gdt-color-text-primary)':isFirst && !isToldOfColor?RAW_COLOR:'var('+NEW_VARIABLE+')';
  put(join(dir,'target'),{
    'screen.html':'<p class="flow-screen">'+text+'</p>',
    'screen.css':'.flow-screen{color:'+color+';font-size:40px}',
    'meta.json':{summary:'시험 화면',description:'시험',fontImports:[],acts:[{id:'default',label:'기본',description:''}]},
    ...(isFirst && isToldOfColor?{'tokens.json':{[NEW_TOKEN]:{$type:'color',$value:RAW_COLOR,$description:'시험 글자색'}}}:{})
  });
}

function doWork(work,screenText) {
  const kind=answerKind(work.brief);
  if (kind) return put(work.dir,answerFor(kind,{uiRegions:[UI_REGION]}));
  if (work.brief.includes('- screen.html — ')) return writeScreen(work,screenText);
  return writeDesign(work.dir);
}

export async function verifyFlow({cli,mcp,root,profile}) {
  const executable=findInstalledBrowser();
  if (!executable) return '건너뜀 · 페이지를 거치는 흐름 (Chrome이나 Edge가 없음)';
  mkdirSync(root,{recursive:true});
  const json=name=>JSON.parse(readFileSync(join(root,name),'utf8'));
  const screen=id=>readFileSync(join(root,'screens',id+'.html'),'utf8');

  async function gdt(...args) {
    const name='gdt '+args.join(' ');
    const {status,signal,stdout,stderr}=await runNode([cli,'--workspace',root,...args],{timeoutMs:COMMAND_TIMEOUT_MS,name});
    if (status!==0) throw Error(name+' ('+describeExit(status,signal)+')\n'+stdout+stderr);
    return stdout+stderr;
  }

  let sawRefusal=false;
  /** Sends a request, then does all the work it leads to. @returns the rounds: the pieces handed out together, as they were */
  async function step(args,screenText) {
    const name='gdt '+args.join(' ');
    const rounds=[];
    const done=new Set();
    let output=await gdt(...args,'--no-open','--wait','60');
    for (let works;(works=readWorks(output)).length>0;) {
      assert.ok(rounds.length<MAX_ROUNDS,name+': 할 일이 끝나지 않습니다\n'+output);
      const ids=works.map(work=>work.id);
      assert.ok(!ids.some(id=>done.has(id)),name+': 마친 일을 다시 받았습니다\n'+output);
      for (const work of works) {
        work.brief=readFileSync(join(work.dir,'BRIEF.md'),'utf8');
        for (const path of work.images) assert.ok(existsSync(path),name+': 볼 이미지가 없습니다: '+path);
        doWork(work,screenText);
      }
      rounds.push(works);
      if (works.length>1 && !sawRefusal) {
        // Without an id it is not clear which piece is done, so all of them stay
        const refused=await gdt('done','--no-open','--wait','60');
        assert.ok(refused.includes('여러 개입니다'),refused);
        assert.deepEqual(readWorks(refused).map(work=>work.id),ids);
        sawRefusal=true;
      }
      ids.forEach(id=>done.add(id));
      output=await gdt('done',...ids,'--no-open','--wait','60');
    }
    assert.match(output,/지금까지 끝난 일:/,name);
    assert.doesNotMatch(output,/- (실패|취소됨):/,name);
    return rounds;
  }

  let browser;
  try {
    const {url}=JSON.parse(await gdt('studio','--no-open'));
    browser=spawn(executable,['--headless=new','--remote-debugging-port=0','--no-first-run','--mute-audio',
      '--user-data-dir='+profile,url],{stdio:'ignore',windowsHide:true});

    const request='시험용 게임 UI, "따옴표"와 줄표 — 그대로';
    const reference=join(root,'참고 화면.png');
    writeFileSync(reference,makePng(400,300));
    const [contract,made,corrected,...more]=await step(['drafts',request,'--ref',reference]);
    assert.deepEqual([contract,made,corrected].map(works=>works?.map(work=>answerKind(work.brief))),
      [['contract'],Array(DRAFT_COUNT).fill('draft'),Array(DRAFT_COUNT).fill('correction')]);
    assert.equal(more.length,0);
    assert.equal(contract[0].images.length,1);
    for (const work of made) assert.deepEqual(work.images.map(path=>path.split(/[\\/]/).at(-1)),['reference-1.png']);
    const session=json('gdt-workspace/draft-session.json');
    assert.equal(session.prompt,request);
    assert.deepEqual(session.drafts.map(d=>d.title),['A','B','C','D'].map(letter=>letter+'. 시험 시안'));
    for (const draft of session.drafts) assert.ok(draft.previewCss.includes(CORRECTED),draft.title);

    const added=join(root,'더할 화면.png');
    writeFileSync(added,makePng(320,200));
    const [again]=await step(['refine','이 그림도 참고','--ref',added]);
    assert.equal(again[0].images.length,2);
    const refined=json('gdt-workspace/draft-session.json');
    assert.equal(refined.round,2);
    assert.equal(refined.references.length,2);
    session.drafts=refined.drafts;

    await step(['pick',String(DRAFT_COUNT)]);
    const {authoredDesign}=json('gdt.project.json');
    assert.equal(authoredDesign.draftId,session.drafts[DRAFT_COUNT-1].id);
    assert.ok(authoredDesign.parts.html.includes('flow-button'));
    assert.ok(authoredDesign.tokens['color.surface.panel']);

    const screenWorks=(await step(['screens','title-screen','vault:보관함:물건을 맡긴다','--make'],'처음 화면')).flat();
    assert.deepEqual(readdirSync(join(root,'screens')).sort(),['title-screen.html','vault.html']);
    for (const id of ['title-screen','vault']) assert.ok(screen(id).includes('처음 화면'));
    assert.equal(json('gdt.project.json').plannedScreens.find(p=>p.id==='vault').name,'보관함');

    const told=screenWorks.filter(work=>work.brief.includes(RAW_COLOR));
    assert.equal(told.length,1,'직접 쓴 색을 알리는 다듬기는 한 번이어야 합니다');
    assert.match(told[0].brief,/target\/screen\.css:1 .*#ff0066/);
    assert.equal(json('gdt.project.json').authoredDesign.tokens[NEW_TOKEN]?.$type,'color');
    assert.ok(screen('vault').match(/<style id="gdt-tokens">[\s\S]*?<\/style>/)[0].includes(NEW_VARIABLE+':'));
    assert.doesNotMatch(await gdt('validate'),/토큰을 쓰지 않은 값/);

    await step(['revise','vault','한 줄 더'],'고친 화면');
    assert.ok(screen('vault').includes('고친 화면') && screen('title-screen').includes('처음 화면'));
    await gdt('html');
    await verifyMcpFlow({mcp,root});
    return 'OK · 참고 이미지와 시안 4개, 확정, 토큰과 부품, 화면 두 개와 새 토큰, 화면 고치기, MCP만으로 시안 한 번';
  } catch (error) {
    const log=join(root,'gdt-workspace','.studio-server.log');
    if (existsSync(log)) error.message+='\n서버 기록:\n'+readFileSync(log,'utf8').slice(-2000);
    throw error;
  } finally {
    // A cleanup that fails is only noted, so that it does not hide why the flow failed
    const note=error=>console.error('[정리] '+error.message);
    if (browser?.pid && browser.exitCode===null) {
      const closed=new Promise(done=>browser.once('close',done));
      if (process.platform==='win32') {
        try {execFileSync('taskkill',['/PID',String(browser.pid),'/T','/F'],{stdio:'ignore',timeout:CLOSE_TIMEOUT_MS});}
        catch {/* it has ended by itself; if not, the wait below says so */}
      } else browser.kill('SIGKILL');
      // The system is asked too: on a busy Windows machine the close event came long after the process had ended
      let poll;
      const gone=new Promise(done=>{poll=setInterval(()=>{if(!isRunning(browser.pid)) done();},100);});
      await within(Promise.race([closed,gone]),CLOSE_TIMEOUT_MS,'브라우저 닫기')
        .catch(error=>{browser.unref();note(error);})
        .finally(()=>clearInterval(poll));
    }
    await gdt('studio','--stop').then(out=>{
      const {stopped,message}=JSON.parse(out);
      if(stopped===false) note(Error(message));
    }).catch(note);
  }
}
