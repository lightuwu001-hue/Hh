/**
 * Files of one work folder, for an AI that reaches files only through MCP.
 *
 * Owns: keeping every access inside the folder, links included.
 * Must not know: MCP, what the work is.
 */
import {lstatSync,existsSync,mkdirSync,readFileSync,readdirSync,realpathSync,appendFileSync,writeFileSync} from 'node:fs';
import {dirname,extname,isAbsolute,join,relative,resolve,sep} from 'node:path';

const IMAGE_TYPES={'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif'};

export const slashes=path=>path.replaceAll('\\','/');
export const imageType=path=>IMAGE_TYPES[extname(path).toLowerCase()];

const contains=(folder,path)=>path===folder || path.startsWith(folder+sep);

/** The place of `path` in the folder. Its nearest existing parent decides where a link would really lead */
function locate(dir,path) {
  const refuse=()=>{throw Error('작업 폴더 안의 상대 경로만 쓸 수 있습니다: '+path);};
  // A colon names a drive or a hidden stream on Windows
  if(typeof path!=='string' || !path.trim() || /[:\0]/.test(path) || isAbsolute(path)) refuse();
  const folder=realpathSync(dir);
  const target=resolve(folder,path);
  if(!contains(folder,target)) refuse();
  let existing=target;
  while(!lstatSync(existing,{throwIfNoEntry:false})) existing=dirname(existing);
  // A link to nowhere has no real path; writing through it would create a file elsewhere
  if(!existsSync(existing) || !contains(folder,realpathSync(existing))) refuse();
  return target;
}

export function listFiles(dir) {
  const folder=realpathSync(dir);
  return readdirSync(folder,{recursive:true,withFileTypes:true}).filter(entry=>entry.isFile()).map(entry=>{
    const path=join(entry.parentPath??entry.path,entry.name);
    return {path:slashes(relative(folder,path)),bytes:lstatSync(path).size};
  });
}

/** @returns {{image:Buffer,mimeType:string}|{text:string}} */
export function readFile(dir,path) {
  const target=locate(dir,path);
  if(!lstatSync(target,{throwIfNoEntry:false})) throw Error('파일이 없습니다: '+path);
  const bytes=readFileSync(target);
  const mimeType=imageType(target);
  if(mimeType) return {image:bytes,mimeType};
  if(bytes.includes(0)) throw Error('글이나 이미지가 아닌 파일은 읽을 수 없습니다: '+path);
  return {text:bytes.toString('utf8')};
}

export function writeTextFile(dir,path,content,{append=false}={}) {
  if(typeof content!=='string') throw Error('content에 파일 내용을 글로 적어 주세요.');
  const target=locate(dir,path);
  mkdirSync(dirname(target),{recursive:true});
  (append?appendFileSync:writeFileSync)(target,content,'utf8');
  return lstatSync(target).size;
}
