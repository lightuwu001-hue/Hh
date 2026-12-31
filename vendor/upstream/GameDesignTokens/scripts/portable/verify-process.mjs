/** What the verification scripts share about processes: every wait ends, with an error that names what was waited for. */
import {spawn} from 'node:child_process';

/**
 * Node 24.15 on Windows sometimes ends itself in the middle of a TCP connection, with this code and without a message.
 * A program with nothing but node:http does so too, so the name helps to tell it from a mistake of ours.
 */
const NATIVE_ABORT=0xC0000409;
export const describeExit=(status,signal)=>signal?'신호 '+signal
  :status===NATIVE_ABORT?'종료 코드 0xC0000409: Node 자체가 멈춤, Node '+process.version:'종료 코드 '+status;

/** Asks the system, which knows before the process's own exit and close events arrive */
export function isRunning(pid) {
  try {process.kill(pid,0); return true;}
  catch(error) {return error.code!=='ESRCH';}
}

/** @returns what `promise` gives, or an error after `ms` */
export function within(promise,ms,name) {
  let timer;
  const late=new Promise((_,fail)=>{timer=setTimeout(()=>fail(Error(ms/1000+'초 안에 끝나지 않았습니다: '+name)),ms);});
  return Promise.race([promise,late]).finally(()=>clearTimeout(timer));
}

/** Runs Node to its end. @returns {Promise<{status,signal,stdout,stderr}>} */
export async function runNode(args,{input='',cwd,timeoutMs,name}) {
  const child=spawn(process.execPath,args,{cwd,windowsHide:true});
  let stdout='',stderr='';
  child.stdout.setEncoding('utf8').on('data',s=>{stdout+=s;});
  child.stderr.setEncoding('utf8').on('data',s=>{stderr+=s;});
  // It may end before it has read its input; how it ended is what counts
  child.stdin.on('error',()=>{});
  const ended=new Promise((done,fail)=>{
    child.on('error',fail).on('close',(status,signal)=>done({status,signal,stdout,stderr}));
  });
  child.stdin.end(input);
  try {return await within(ended,timeoutMs,name);}
  catch(error) {
    child.kill();
    error.message+='\n'+stdout+stderr;
    throw error;
  }
}
