/**
 * How the `gdt` command and the studio server of a folder find each other.
 * Owns: the record file, the check that a server really belongs to this folder.
 */
import {existsSync,mkdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {Agent,request} from 'node:http';
import {dirname,join,resolve} from 'node:path';

export const recordFile=root=>join(root,'gdt-workspace','.studio-server.json');
export const logFile=root=>join(root,'gdt-workspace','.studio-server.log');

/** The same text for every way of writing one folder */
export function folderKey(root) {
  const real=existsSync(root)?realpathSync.native(root):resolve(root);
  return process.platform==='win32'?real.toLowerCase():real;
}

export function writeRecord(root,record) {
  mkdirSync(dirname(recordFile(root)),{recursive:true});
  writeFileSync(recordFile(root),JSON.stringify(record,null,2)+'\n');
}

/** Kept open: Node 24.15 on Windows now and then dies, without a message, when every request opens its own connection */
const connections=new Agent({keepAlive:true});

export function callServer(port,method,path,{body,timeoutMs=0,signal}={}) {
  return new Promise((done,fail)=>{
    const text=body===undefined?'':JSON.stringify(body);
    const headers=text?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(text)}:{};
    // Not fetch: it gives up on an answer that takes longer than five minutes
    const req=request({host:'127.0.0.1',port,method,path,agent:connections,headers,signal},res=>{
      const chunks=[];
      res.on('data',chunk=>chunks.push(chunk));
      res.on('error',fail);
      res.on('end',()=>{
        try {done(JSON.parse(Buffer.concat(chunks).toString('utf8')));}
        catch(err) {fail(err);}
      });
    });
    if(timeoutMs) req.setTimeout(timeoutMs,()=>req.destroy(Error('응답 시간 초과')));
    req.on('error',err=>{
      // The server closes a kept connection when it is idle, which can cross with a new request
      if(req.reusedSocket && err.code==='ECONNRESET') callServer(port,method,path,{body,timeoutMs,signal}).then(done,fail);
      else fail(err);
    });
    req.end(text);
  });
}

/** @returns {{port,url,pid,pages}|null} the server on this port when it serves this folder */
export async function askServer(port,root) {
  try {
    const info=await callServer(port,'GET','/api/agent/info',{timeoutMs:10000});
    if(!info.ok || folderKey(info.workspaceDir)!==folderKey(root)) return null;
    return {port,url:'http://127.0.0.1:'+port+'/',pid:info.pid,pages:info.pages};
  } catch {
    return null;
  }
}

/** The record can be left over from a server that is gone, so it is only a hint */
export async function findServer(root) {
  let record;
  try {record=JSON.parse(readFileSync(recordFile(root),'utf8'));}
  catch {return null;}
  return Number.isInteger(record.port)?askServer(record.port,root):null;
}
