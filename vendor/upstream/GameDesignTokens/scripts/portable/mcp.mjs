import {createInterface} from 'node:readline';
import {handleMcpRequest,resolveMcpWorkspaceDir} from '../../packages/mcp/src/server.ts';
import {refreshAndCheck} from './export.mjs';
import {createFlow,flowTools} from './mcp-flow.mjs';
import assets from '../../studio/electron/asset-store.cjs';

// Standard output carries the protocol only
for(const name of ['log','info','debug']) console[name]=(...args)=>console.error(...args);
const send=message=>process.stdout.write(JSON.stringify(message)+'\n');
process.stdout.on('error',()=>process.exit(0));

const root=resolveMcpWorkspaceDir();
/** The copy inside the desktop program (CommonJS) has no studio files next to it; there the program is the studio */
const flow=import.meta.url?createFlow(root):null;
const extra=[
  {name:'refresh_screens',description:'Refresh the token block of every screens/<id>.html and check the screens. Writes no other page. Call it after editing a screen file; checks lists errors and warnings per screen.'},
  {name:'sync_assets',description:'Register locally added project assets and list their IDs for asset:// references.'},
].map(tool=>({...tool,inputSchema:{type:'object',properties:{},additionalProperties:false}}));
/** request id -> stops the call; only calls that can take long */
const running=new Map();

async function runFlow(req) {
  const stop=new AbortController();
  running.set(req.id,stop);
  const result=await flow.call(req.params.name,req.params.arguments??{},stop.signal);
  running.delete(req.id);
  // A canceled request gets no answer
  if(!stop.signal.aborted) send({jsonrpc:'2.0',id:req.id,result});
}

function handle(req) {
  if(req.method==='notifications/cancelled') {
    running.get(req.params?.requestId)?.abort();
    return null;
  }
  if(req.method==='tools/call' && req.id!==undefined && flow?.has(req.params?.name)) {
    void runFlow(req);
    return null;
  }
  if(req.method==='tools/call' && extra.some(t=>t.name===req.params?.name)) {
    const result=req.params.name==='refresh_screens'?refreshAndCheck(root):assets.syncManifest(root);
    return {jsonrpc:'2.0',id:req.id,result:{content:[{type:'text',text:JSON.stringify(result)}]}};
  }
  const reply=handleMcpRequest(req,root);
  if(req.method==='tools/list' && reply?.result?.tools) {
    reply.result.tools=[...(flow?flowTools:[]),...reply.result.tools,...extra];
  }
  return reply;
}

const lines=createInterface({input:process.stdin});
lines.on('line',line=>{
  let req;
  try {
    req=JSON.parse(line);
    const response=handle(req);
    if(response) send(response);
  } catch(err) {
    send({jsonrpc:'2.0',id:req?.id??null,error:{code:req?-32000:-32700,message:err.message}});
  }
});
// The chat app is gone; what it had in hand is handed out again to the next one
lines.on('close',()=>{
  for(const stop of running.values()) stop.abort();
});
