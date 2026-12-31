/**
 * The studio commands of `gdt`: opening the page, sending it requests, and handing work to the AI of this conversation.
 * Everything here may be killed at any moment, so nothing is kept: the server remembers.
 *
 * Two callers: the `gdt` command line, and the MCP server (mcp-flow.mjs). What differs between them is in `io`:
 *   print(text)      where the text for the AI goes
 *   call(...args)    how the AI runs a command again, as text
 *   folderNote       how the AI works on the files of a work folder
 *   foldersNote      the same when it has several pieces of work, each with a folder
 *   imagesOnly       references must be pictures inside the project folder
 *   signal           aborted to stop waiting for work; nothing is lost then
 *   answerMs         how long to wait for the page's answer to a request
 */
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {closeSync,copyFileSync,existsSync,mkdirSync,openSync,readFileSync,realpathSync} from 'node:fs';
import {homedir} from 'node:os';
import {basename,dirname,extname,join,relative,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {callServer,findServer,logFile,recordFile} from './studio-link.mjs';

const DEFAULT_WAIT_S=480;
const POLL_MS=25000;
const START_TIMEOUT_MS=20000;
/** An open page reconnects by itself a few seconds after its server is back */
const RECONNECT_MS=6000;
/** A stopping server closes its capture browser before it ends, which takes at most about 40 s */
const STOP_TIMEOUT_MS=45000;

const sleep=ms=>new Promise(done=>setTimeout(done,ms));
const isRunning=pid=>{
  try {process.kill(pid,0); return true;}
  catch(err) {return err.code!=='ESRCH';}
};
const lines=(...parts)=>parts.join('\n');
const slashes=path=>path.replaceAll('\\','/');

const commandLine=root=>({
  print:text=>console.log(text),
  call:(...args)=>['node','"'+slashes(resolve(process.argv[1]))+'"',...args.map(text=>/\s/.test(text)?'"'+text+'"':text),
    '--workspace','"'+slashes(root)+'"'].join(' '),
  folderNote:'이 폴더의 파일을 직접 읽고 쓰세요.',
  foldersNote:'각 폴더의 파일을 직접 읽고 쓰세요.'
});

function parse(values,{flags=[],options=[]}={}) {
  const rest=[];
  const given={};
  for(let i=0;i<values.length;i++) {
    const [name,...inline]=values[i].split('=');
    if(!name.startsWith('--')) rest.push(values[i]);
    else if(flags.includes(name)) given[name.slice(2)]=true;
    else if(options.includes(name)) {
      const value=inline.length?inline.join('='):values[++i];
      if(!value) throw Error(name+' 뒤에 값을 적어 주세요.');
      (given[name.slice(2)]??=[]).push(value);
    } else throw Error('알 수 없는 옵션입니다: '+name);
  }
  return {rest,given};
}

/** A draft is named by its id or by its number on the page */
const draftRef=text=>/^\d+$/.test(text)?Number(text):text;

function required(rest,usage) {
  const text=rest.join(' ').trim();
  if(!text) throw Error('사용법: gdt '+usage);
  return text;
}

/** The page shows references from this folder only. A name it cannot use in an address, or that another image has, is replaced. */
function addReference(root,path,{imagesOnly}) {
  let source=resolve(imagesOnly?root:'.',path);
  if(!existsSync(source)) throw Error('참고 이미지가 없습니다: '+source);
  if(imagesOnly) {
    source=realpathSync(source);
    if(!source.startsWith(realpathSync(root)+sep) || !/\.(png|jpe?g|webp|gif)$/i.test(source)) {
      throw Error('참고 이미지는 작업 폴더 안의 이미지 파일이어야 합니다: '+path);
    }
  }
  const dir=join(root,'gdt-workspace','references');
  let name=basename(source);
  const image=readFileSync(source);
  const isTaken=file=>file!==source && existsSync(file) && !readFileSync(file).equals(image);
  if(/[^a-zA-Z0-9._-]/.test(name) || isTaken(join(dir,name))) {
    name='ref-'+createHash('sha256').update(image).digest('hex').slice(0,10)+extname(source).toLowerCase();
  }
  const target=join(dir,name);
  if(target!==source) {
    mkdirSync(dir,{recursive:true});
    copyFileSync(source,target);
  }
  return relative(root,target).split(sep).join('/');
}

const addReferences=(given,root,io)=>{
  const references=(given.ref??[]).map(path=>addReference(root,path,io));
  return references.length?{references}:{};
};

/** command -> what the page is asked to do */
const requests={
  drafts(rest,given,root,io) {
    const prompt=required(rest,'drafts "<게임 설명>" [--ref <이미지 파일>]');
    return {prompt,...addReferences(given,root,io)};
  },
  refine:(rest,given,root,io)=>({
    note:required(rest,'refine "<의견>" [--base <시안 번호>] [--ref <이미지 파일>]'),
    ...(given.base?{base:draftRef(given.base.at(-1))}:{}),
    ...addReferences(given,root,io)
  }),
  pick:rest=>({draft:draftRef(required(rest,'pick <시안 번호>'))}),
  screens(rest,given) {
    required(rest,'screens <id> 또는 "<id>:<이름>:<설명>" ... [--make]');
    const add=rest.map(text=>{
      const [id,name,...summary]=text.split(':');
      return {id:id.trim(),...(name?{name:name.trim()}:{}),...(summary.length?{summary:summary.join(':').trim()}:{})};
    });
    return {add,make:Boolean(given.make)};
  },
  make(rest) {
    required(rest,'make <화면 id> ...');
    return {screens:rest};
  },
  revise([screen,...note]) {
    const usage='revise <화면 id> "<의견>"';
    return {screen:required([screen??''],usage),note:required(note,usage)};
  },
  show([stage,screen]) {
    if(!/^[1-4]$/.test(stage??'')) throw Error('사용법: gdt show <1-4> [화면 id]');
    return {stage:Number(stage),...(screen?{screen}:{})};
  }
};
const requestOptions={drafts:['--ref'],refine:['--base','--ref']};

export const studioCommands=new Set(['studio','next','done',...Object.keys(requests)]);

function hostFiles() {
  const here=dirname(fileURLToPath(import.meta.url));
  // Next to the command, or for the MCP server of a source checkout in the package of the command
  const beside=join(here,'studio-host.cjs');
  const host=existsSync(beside)?beside:resolve(here,'../../cli/dist/studio-host.cjs');
  if(!existsSync(host)) throw Error('스튜디오 서버 파일이 없습니다: '+host+'\n소스 저장소라면 npm run build:web을 실행하고, 내려받은 스킬이라면 다시 받아 주세요.');
  // The downloaded skill carries the page next to this file; a source checkout builds it into studio/dist
  const packed=join(here,'studio-web');
  const web=existsSync(packed)?packed:resolve(here,'../../../studio/dist');
  if(!existsSync(join(web,'index.html'))) {
    throw Error('스튜디오 화면이 아직 만들어지지 않았습니다. 소스 저장소라면 npm run build:web을 실행하고, 내려받은 스킬이라면 다시 받아 주세요.\n찾은 위치: '+web);
  }
  return {host,web,appRoot:web===packed?here:resolve(here,'../../..')};
}

function openBrowser(url) {
  const [command,args]=process.platform==='win32'?['rundll32',['url.dll,FileProtocolHandler',url]]
    :process.platform==='darwin'?['open',[url]]:['xdg-open',[url]];
  const child=spawn(command,args,{detached:true,stdio:'ignore'});
  child.on('error',()=>console.error('브라우저를 열지 못했습니다. 직접 열어 주세요: '+url));
  child.unref();
}

async function startServer(root) {
  const {host,web,appRoot}=hostFiles();
  mkdirSync(join(root,'gdt-workspace'),{recursive:true});
  const log=openSync(logFile(root),'a');
  let exited=false;
  const child=spawn(process.execPath,[host,root,web,appRoot],{
    // Not the project folder, which could then not be moved or deleted
    cwd:homedir(),detached:true,windowsHide:true,stdio:['ignore',log,log]
  });
  closeSync(log);
  child.on('error',()=>{exited=true;});
  child.on('exit',()=>{exited=true;});
  child.unref();
  for(const until=Date.now()+START_TIMEOUT_MS;Date.now()<until;) {
    const wasRunning=!exited;
    const found=await findServer(root);
    if(found) return found;
    if(!wasRunning) break;
    await sleep(150);
  }
  const reason=readFileSync(logFile(root),'utf8').split('\n').findLast(line=>/^(\[gdt\]|\w*Error:)/.test(line))??'';
  throw Error('스튜디오 서버를 켜지 못했습니다. '+reason.trim()+'\n기록: '+logFile(root));
}

/**
 * @param openPage opens the page when none is open
 * @param freshOnly only when the server was just started; a page the user closed stays closed
 */
async function ensureServer(root,{openPage,freshOnly=false}) {
  let server=await findServer(root);
  const fresh=!server;
  if(fresh) {
    const hadServer=existsSync(recordFile(root));
    server=await startServer(root);
    for(const until=Date.now()+RECONNECT_MS;hadServer && server.pages===0 && Date.now()<until;) {
      await sleep(500);
      server=await findServer(root)??server;
    }
  }
  if(openPage && server.pages===0 && (fresh || !freshOnly)) openBrowser(server.url);
  return server;
}

const TASK_NAMES={drafts:'시안 만들기',materialize:'토큰과 부품 만들기','screen-mockup':'화면 만들기','apply-feedback':'화면 고치기',sounds:'부품 소리 만들기'};

const workName=work=>(TASK_NAMES[work.task]??work.task??'작업')+(work.stage==='review'?' · 결과를 보고 다듬기':'');
const listImages=work=>work.images.length?['볼 이미지:',...work.images.map(path=>'- '+path)]:[];

/** Several pieces of one job. Their tasks are long, so each stays in its folder */
function describeWorks(io,works) {
  const ids=works.map(work=>work.id);
  return lines(
    '할 일이 '+works.length+'개 있습니다: '+workName(works[0]),
    ...(works.some(work=>work.again)?['이미 드린 일도 있습니다. 하던 중이었다면 이어서 하세요.']:[]),
    '서로 독립된 일입니다. 동시에 해도 되고 하나씩 해도 됩니다. 각각 따로 판단하고, 다른 일의 결과에 맞추지 마세요.',
    '지시는 각 폴더의 BRIEF.md에 있습니다. '+io.foldersNote+' 지시의 경로는 그 폴더 기준입니다.',
    ...works.flatMap(work=>['','[할 일 '+work.id+']','폴더: '+work.dir,...listImages(work)]),
    '',
    '모두 끝나면 한 번에 알리세요. 다음 할 일도 이 명령이 알려 줍니다:',
    '  '+io.call('done',...ids),
    '끝난 일의 id만 적으면 남은 일을 다시 알려 줍니다. 할 수 없는 일은 따로 알리세요:',
    '  '+io.call('done',ids[0],'--error','못 한 이유')
  );
}

function describeWork(io,work) {
  return lines(
    '[할 일 '+work.id+'] '+workName(work),
    ...(work.again?['이미 한 번 드린 일입니다. 하던 중이었다면 이어서 하세요.']:[]),
    '',
    '폴더: '+work.dir,
    io.folderNote+' 아래 지시의 경로는 이 폴더 기준이고, 같은 내용이 BRIEF.md에도 있습니다.',
    ...(work.images.length?['',...listImages(work)]:[]),
    '','===== 지시 시작 =====',work.prompt,'===== 지시 끝 =====','',
    '끝나면 실행하세요. 다음 할 일도 이 명령이 알려 줍니다:',
    '  '+io.call('done',work.id),
    '할 수 없으면:',
    '  '+io.call('done',work.id,'--error','못 한 이유')
  );
}

function describeOutcome({task,screen,ok,canceled,error,drafts,warnings}) {
  const what=(screen?"'"+screen.name+"' ":'')+(TASK_NAMES[task]??task);
  if(canceled) return ['- 취소됨: '+what];
  if(!ok) return ['- 실패: '+what+' ('+error+')'];
  const done={
    drafts:'시안'+(drafts?' '+drafts+'개가':'이')+' 나왔습니다. 사용자가 보고 고르거나 의견을 말할 수 있습니다.',
    materialize:'고른 시안으로 토큰과 부품을 만들었습니다. 페이지는 화면 고르는 곳으로 넘어갑니다. 사용자에게 거기서 만들 화면을 골라 달라고 하세요.',
    'screen-mockup':"'"+screen?.name+"' 화면을 만들었습니다. 사용자가 보고 의견을 말할 수 있습니다.",
    'apply-feedback':"'"+screen?.name+"' 화면을 고쳤습니다. 사용자가 다시 확인할 수 있습니다.",
    sounds:'부품의 소리를 만들었습니다. 사용자가 부품 페이지에서 듣고 의견을 적을 수 있습니다.'
  };
  return ['- '+(done[task]??what+' 완료'),...warnings.map(text=>'  확인할 점: '+text)];
}

const pageHint=(server,pages)=>pages>0?[]:['지금 열려 있는 페이지가 없습니다. 만든 결과는 페이지가 열려 있어야 보이고 저장됩니다. 사용자에게 이 주소를 열어 달라고 알려 주세요: '+server.url];

/** @returns the pieces of work handed out, or null; undefined when the wait was stopped */
async function waitForWork(io,server,seconds) {
  const until=Date.now()+seconds*1000;
  let pages=server.pages;
  // Short turns, so that a server that is gone is noticed soon
  for(let first=true;first || Date.now()<until;first=false) {
    if(io.signal?.aborted) return undefined;
    let reply;
    try {
      reply=await callServer(server.port,'GET','/api/agent/next?wait='+Math.max(0,Math.min(POLL_MS,until-Date.now())),{signal:io.signal});
    } catch {
      if(io.signal?.aborted) return undefined;
      throw Error('스튜디오 서버가 꺼졌습니다. 다시 켜고 이어 가려면: '+io.call('next'));
    }
    pages=reply.pages;
    if(reply.work) {
      io.print(reply.work.length===1?describeWork(io,reply.work[0]):describeWorks(io,reply.work));
      return reply.work;
    }
    if(reply.news) {
      io.print(lines('지금까지 끝난 일:',...reply.news.flatMap(describeOutcome),...pageHint(server,pages),'',
        '사용자에게 지금 볼 수 있는 것을 알려 주세요. 페이지에서 누른 요청도 받으려면 이어서 실행하세요:',
        '  '+io.call('next')));
      return null;
    }
  }
  io.print(lines('아직 요청된 일이 없습니다.',...pageHint(server,pages),'계속 기다리려면 다시 실행하세요:','  '+io.call('next')));
  return null;
}

async function studio(root,given) {
  if(!given.stop) {
    const {url}=await ensureServer(root,{openPage:!given['no-open']});
    return {url,workspace:root};
  }
  const server=await findServer(root);
  if(!server) return {stopped:false,message:'켜져 있는 스튜디오가 없습니다.'};
  await callServer(server.port,'POST','/api/agent/stop',{body:{}});
  // The server stops answering first; until its process ends it holds its log in the folder, which then cannot be deleted
  if(!server.pid) return {stopped:true,message:'스튜디오에 끄라고 알렸습니다. 서버가 프로세스 번호를 알려 주지 않아 끝났는지는 확인하지 못했습니다.'};
  for(const until=Date.now()+STOP_TIMEOUT_MS;Date.now()<until;await sleep(100)) {
    if(!isRunning(server.pid)) return {stopped:true,message:'스튜디오를 껐습니다.'};
  }
  return {stopped:false,message:'스튜디오 서버가 '+STOP_TIMEOUT_MS/1000+'초 안에 끝나지 않았습니다 (pid '+server.pid+'). 기록: '+logFile(root)};
}

/** Gives up after `ms`, though the page may still carry the request out */
function withTimeLimit(answer,ms) {
  let timer;
  const late=new Promise(done=>{timer=setTimeout(()=>done(null),ms);});
  return Promise.race([answer,late]).finally(()=>clearTimeout(timer));
}

/**
 * Prints what the AI has to know.
 * @returns {Promise<{ok:boolean, work?:object[]|null, finished?:string[]}>} ok is false when the page refused the
 *   request; work is what the AI now has in hand, null for nothing, and missing when the wait was stopped; finished are
 *   the ids this command reported as done
 */
export async function runStudioCommand(cmd,values,root,caller={}) {
  const io={...commandLine(root),...caller};
  if(cmd==='studio') {
    io.print(JSON.stringify(await studio(root,parse(values,{flags:['--no-open','--stop']}).given),null,2));
    return {ok:true};
  }
  const {rest,given}=parse(values,{
    flags:['--no-open',...(cmd==='screens'?['--make']:[])],
    options:['--wait',...(cmd==='done'?['--error']:[]),...(requestOptions[cmd]??[])]
  });
  const seconds=given.wait?Number(given.wait.at(-1)):DEFAULT_WAIT_S;
  if(!(seconds>=0)) throw Error('--wait 뒤에는 초를 숫자로 적어 주세요.');
  // Checked before anything is started
  const request=requests[cmd]?.(rest,given,root,io);

  const server=await ensureServer(root,{openPage:!given['no-open'],freshOnly:!request});
  if(request) {
    io.print('스튜디오: '+server.url);
    const asked=callServer(server.port,'POST','/api/agent/command',{body:{action:cmd,...request}});
    const answer=await(io.answerMs?withTimeLimit(asked,io.answerMs):asked);
    if(!answer) {
      io.print(lines('아직 페이지가 답하지 않았습니다. 사용자에게 이 주소를 열어 달라고 알려 주세요: '+server.url,
        '요청은 곧 시작될 수도 있으니 다시 보내기 전에 확인하세요:','  '+io.call('next')));
      return {ok:false};
    }
    if(!answer.ok) {
      io.print(lines(answer.message??answer.error,'맡은 일이 있는지 보려면: '+io.call('next')));
      return {ok:false};
    }
    io.print(answer.message+'\n');
  }
  let finished=[];
  if(cmd==='done') {
    const answer=await callServer(server.port,'POST','/api/agent/done',{
      body:{ids:rest,ok:!given.error,error:given.error?.join(' ')}
    });
    finished=answer.finished;
    io.print(lines(...(finished.length?['일을 마쳤습니다.']:[]),...(answer.ok?[]:[answer.message]))+'\n');
  }
  const work=await waitForWork(io,server,seconds);
  return {ok:true,finished,...(work===undefined?{}:{work})};
}
