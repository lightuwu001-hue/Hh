/** A round of drafts by an AI that has only the MCP tools: no shell, no files. Part of verify-flow.mjs, which has the page open. */
import {strict as assert} from 'node:assert';
import {spawn} from 'node:child_process';
import {existsSync,readFileSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {CORRECTED,DRAFT_COUNT,answerFor,answerKind,readWorks} from './verify-fake-ai.mjs';
import {describeExit,within} from './verify-process.mjs';

const REPLY_TIMEOUT_MS=90000;
const CLOSE_TIMEOUT_MS=15000;
const MAX_ROUNDS=6;

function connect(mcp,root) {
  const child=spawn(process.execPath,[mcp,'--workspace',root],{windowsHide:true,stdio:['pipe','pipe','inherit']});
  /** request id -> {name, done, fail} */
  const waiting=new Map();
  const answered=[];
  let id=0;
  let broken=null;
  // A server that is gone answers nothing any more, so everything that waits for it ends now
  const breakOff=why=>{
    broken??=why;
    for (const {name,fail} of waiting.values()) fail(Error(broken+'. 기다리던 답: '+name));
    waiting.clear();
  };
  const ended=new Promise(done=>{
    child.once('error',error=>{breakOff('MCP 서버를 켜지 못했습니다: '+error.message);done();});
    child.once('exit',(status,signal)=>{breakOff('MCP 서버가 끝났습니다 ('+describeExit(status,signal)+')');done();});
  });
  // Writing to a server that has just ended; its exit says why
  child.stdin.on('error',()=>{});
  createInterface({input:child.stdout}).on('line',line=>{
    let reply;
    try {reply=JSON.parse(line);}
    catch {return breakOff('MCP 서버가 JSON이 아닌 줄을 썼습니다: '+line);}
    answered.push(reply.id);
    waiting.get(reply.id)?.done(reply);
    waiting.delete(reply.id);
  });
  const post=message=>child.stdin.write(JSON.stringify({jsonrpc:'2.0',...message})+'\n');
  const request=(method,params)=>{
    const mine=++id;
    const name=method+' '+JSON.stringify(params??{}).slice(0,200);
    const answer=new Promise((done,fail)=>{
      if (broken) fail(Error(broken+'. 보내려던 요청: '+name));
      else waiting.set(mine,{name,done,fail});
    });
    const reply=within(answer,REPLY_TIMEOUT_MS,'MCP '+name);
    // The canceled request is never awaited
    reply.catch(()=>{});
    if (!broken) post({id:mine,method,params});
    return {id:mine,reply};
  };
  return {
    answered,post,request,
    async tool(name,args={}) {
      const {result}=await request('tools/call',{name,arguments:args}).reply;
      return {...result,text:result.content.filter(part=>part.type==='text').map(part=>part.text).join('\n')};
    },
    /** Also right when the server has already ended */
    async close() {
      child.stdin.end();
      try {await within(ended,CLOSE_TIMEOUT_MS,'MCP 서버 닫기');}
      catch (error) {
        child.kill();
        console.error('[정리] '+error.message);
      }
    }
  };
}

/** The file tools stay inside the work folder, links included */
async function verifyFolderLimits(tool,root,dir) {
  const outside=join(root,'gdt-workspace','밖.txt');
  const link=join(dir,'link');
  writeFileSync(outside,'비밀');
  symlinkSync(join(root,'gdt-workspace'),link,'junction');
  for (const path of ['../../밖.txt',outside,'link/밖.txt','C:밖.txt','BRIEF.md:stream','']) {
    assert.ok((await tool('read_work_file',{path})).isError,path);
    assert.ok((await tool('write_work_file',{path,content:'바뀜'})).isError,path);
  }
  assert.ok((await tool('write_work_file',{path:'link/새.txt',content:'바뀜'})).isError);
  assert.equal(readFileSync(outside,'utf8'),'비밀');
  assert.ok(!existsSync(join(root,'gdt-workspace','새.txt')));
  rmSync(link);
  rmSync(outside);
}

export async function verifyMcpFlow({mcp,root}) {
  const client=connect(mcp,root);
  const {tool}=client;
  const flow=(command,...args)=>tool('studio_flow',{command,args});
  try {
    const {result}=await client.request('tools/list').reply;
    for (const name of ['studio_flow','read_work_file','get_draft_session']) assert.ok(result.tools.some(t=>t.name===name));
    assert.ok((await tool('list_work_files')).isError);

    // Others are answered during a wait, and a canceled wait gets no answer
    const wait=client.request('tools/call',{name:'studio_flow',arguments:{command:'next',args:[]}});
    await client.request('ping').reply;
    client.post({method:'notifications/cancelled',params:{requestId:wait.id}});

    assert.ok((await flow('drafts','시험','--ref',process.execPath)).isError);
    let reply=await flow('drafts','MCP로 만드는 시안');
    let sawPicture=false;
    let sawRequest=false;
    const rounds=[];
    for (let works;(works=readWorks(reply.text)).length>0;) {
      assert.ok(!reply.isError,reply.text);
      assert.ok(rounds.length<MAX_ROUNDS,'할 일이 끝나지 않습니다\n'+reply.text);
      sawPicture||=reply.content.some(part=>part.type==='image' && part.data.length>0);
      if (works.length>1) {
        const unnamed=await tool('read_work_file',{path:'BRIEF.md'});
        assert.ok(unnamed.isError && unnamed.text.includes(works[0].id),unnamed.text);
      }
      const kinds=[];
      for (const {id,dir} of works) {
        // The id is needed only while there are several
        const work=works.length>1?{work:id}:{};
        const brief=(await tool('read_work_file',{path:'BRIEF.md',...work})).text;
        const kind=answerKind(brief);
        kinds.push(kind);
        sawRequest||=brief.includes('MCP로 만드는 시안');
        if (kind==='contract') await verifyFolderLimits(tool,root,dir);
        for (const [path,text] of Object.entries(answerFor(kind,{title:'대화 시안',html:'대화만으로'}))) {
          await tool('write_work_file',{path,content:text.slice(0,10),...work});
          await tool('write_work_file',{path,content:text.slice(10),append:true,...work});
          assert.equal((await tool('read_work_file',{path,offset:8,length:5,...work})).text,text.slice(8,13));
          assert.ok((await tool('list_work_files',work)).text.includes(path));
        }
      }
      rounds.push(kinds);
      reply=await flow('done',...works.map(work=>work.id));
    }
    assert.match(reply.text,/시안 4개가 나왔습니다/);
    assert.deepEqual(rounds,[['contract'],Array(DRAFT_COUNT).fill('draft'),Array(DRAFT_COUNT).fill('correction')]);
    assert.ok(sawRequest && sawPicture);
    assert.ok((await tool('read_work_file',{path:'BRIEF.md'})).isError);
    assert.ok(!client.answered.includes(wait.id));

    const {drafts}=JSON.parse(readFileSync(join(root,'gdt-workspace','draft-session.json'),'utf8'));
    assert.deepEqual(drafts.map(d=>d.title),['A','B','C','D'].map(letter=>letter+'. 대화 시안'));
    for (const draft of drafts) assert.ok(draft.previewHtml.includes('대화만으로') && draft.previewCss.includes(CORRECTED));
  } finally {
    await client.close();
  }
}
