/**
 * The browser host: serves the studio page and its API for one folder, in a process of its own.
 * Started by studio-command.mjs as: node studio-host.cjs <folder> <built page folder> <app root>
 *
 * Owns: the port, the record file, when this process ends.
 * Must not know: the API (studio-server.cjs), how the agent's work is printed (studio-command.mjs).
 */
import {createHash} from 'node:crypto';
import {rmSync} from 'node:fs';
import {createServer} from 'node:http';
import {join} from 'node:path';
import aiBridge from '../../studio/electron/ai-bridge.cjs';
import chat from '../../studio/electron/chat-agent.cjs';
import headless from '../../studio/electron/headless-capture.cjs';
import studioServer from '../../studio/electron/studio-server.cjs';
import workspaceFiles from '../../studio/electron/workspace-files.cjs';
import * as screenBundle from './host.mjs';
import {askServer,folderKey,recordFile,writeRecord} from './studio-link.mjs';

const FIRST_PORT=43000;
const PORT_COUNT=4000;
const PORT_TRIES=50;
/** With no open page and no agent calling, the user has gone */
const IDLE_MS=Number(process.env.GDT_STUDIO_IDLE_MS)||2*60*60*1000;

const [root,distDir,appRoot]=process.argv.slice(2);
workspaceFiles.setMockupsLoader(()=>screenBundle);

const agent=chat.createChatAgent();
aiBridge.setChatAgent(agent);
const capture=headless.createHeadlessCapture();
if(capture) aiBridge.setVisualHelpers(capture);
else console.warn('[gdt] Chrome이나 Edge가 없어 AI가 만든 화면을 찍어 확인하지 못합니다.');

const studio=studioServer.createStudioServer({
  host:'browser',
  getWorkspaceDir:()=>root,
  distDir,
  getMcpSetup:()=>aiBridge.resolveMcpSetup(root,appRoot),
  chatAgent:agent,
  onStopRequest:()=>setTimeout(()=>stop('요청을 받아'),100)
});

let lastSeen=Date.now();
const server=createServer((req,res)=>{
  lastSeen=Date.now();
  studio.handle(req,res);
});
server.requestTimeout=0;
server.headersTimeout=0;

let stopping=false;
async function stop(why) {
  if(stopping) return;
  stopping=true;
  console.log(new Date().toISOString(),why,'끝냅니다.');
  aiBridge.cancelActiveAiTasks();
  studio.close();
  server.close();
  server.closeAllConnections();
  rmSync(recordFile(root),{force:true});
  await capture?.close();
  process.exit(0);
}

function listen(port) {
  return new Promise((done,fail)=>{
    server.once('error',fail);
    server.listen(port,'127.0.0.1',()=>{
      server.off('error',fail);
      done();
    });
  });
}

/** The same folder gets the same port, so the page keeps its browser storage and an open page reconnects */
async function choosePort() {
  const start=createHash('sha256').update(folderKey(root)).digest().readUInt32BE(0)%PORT_COUNT;
  for(let i=0;i<PORT_TRIES;i++) {
    const port=FIRST_PORT+(start+i)%PORT_COUNT;
    try {
      await listen(port);
      return port;
    } catch(err) {
      if(err.code!=='EADDRINUSE' && err.code!=='EACCES') throw err;
      const other=await askServer(port,root);
      if(!other) continue;
      // Two commands started a server at the same time; the first one stays
      writeRecord(root,other);
      process.exit(0);
    }
  }
  throw Error('비어 있는 포트를 찾지 못했습니다.');
}

async function start() {
  const port=await choosePort();
  // Jobs do not outlive their server, so folders found now belong to nobody
  try {rmSync(join(root,'gdt-workspace','.work'),{recursive:true,force:true,maxRetries:5,retryDelay:100});}
  catch(err) {console.warn('[gdt] 지난 작업 폴더를 지우지 못했습니다: '+err.message);}
  studio.openWorkspace(root);
  writeRecord(root,{port,url:'http://127.0.0.1:'+port+'/',pid:process.pid,startedAt:new Date().toISOString()});
  console.log(new Date().toISOString(),'http://127.0.0.1:'+port+'/',root);
}

setInterval(()=>{
  if(studio.pageCount()>0 || agent.isListening()) lastSeen=Date.now();
  else if(Date.now()-lastSeen>IDLE_MS) void stop('오래 쓰지 않아');
},Math.min(60000,IDLE_MS));
for(const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>void stop(signal));
void start().catch(err=>{
  console.error('[gdt]',err);
  process.exit(1);
});
