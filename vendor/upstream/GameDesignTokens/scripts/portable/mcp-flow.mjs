/**
 * The flow of `gdt drafts … done` for a chat app that has MCP but no shell and no access to files.
 *
 * Owns: the tools, the work in hand, one waiting call at a time.
 * Must not know: JSON-RPC, how the studio is started or asked (studio-command.mjs).
 */
import {readFileSync,realpathSync} from 'node:fs';
import {join,relative,isAbsolute,sep} from 'node:path';
import {runStudioCommand,studioCommands} from './studio-command.mjs';
import {imageType,listFiles,readFile,slashes,writeTextFile} from './work-files.mjs';

/** Chat apps cut a call at about a minute */
const DEFAULT_WAIT_S=40;
const ANSWER_MS=40000;
/** Chat apps refuse a reply of more than about 1 MB. The other pictures are then read one by one */
const IMAGE_BYTES_PER_REPLY=600000;

const string=description=>({type:'string',description});
const workId=string('Id of the work whose folder is meant. Needed only while you have several pieces of work');
const tool=(name,description,properties={},required=[])=>
  ({name,description,inputSchema:{type:'object',properties,required,additionalProperties:false}});

export const flowTools=[
  tool('studio_flow',`Makes a game's UI together with the user: concept drafts → the user picks one → tokens and parts → the user chooses screens → screens as HTML mockups. Use it when the user asks for game UI or a game screen. It opens a page on the user's computer that shows the results; the user may click there or tell you. YOU do the design work: each reply may hand you work: a brief, pictures and a folder. Work on that folder with list_work_files, read_work_file and write_work_file, then call command "done" with the work id; the reply holds the next work. Several pieces handed out together do not depend on each other: do them at the same time or in turn, and name the piece in the "work" argument of the file tools.
Before the first drafts of a project (get_draft_session shows whether it has any), tell the user briefly what the steps are and that they can give pictures, such as their own mockup or game screenshots, to guide the look. Ask once whether they have any, unless they gave some or want to start right away. Pictures have to be in the project folder, or the user adds them on the page, which "studio" opens.
Commands and args:
- drafts ["<the user's words, unaltered>"], optionally "--ref", "<picture inside the project folder>" for each reference
- refine ["<the user's words>"], optionally "--base", "<draft number>", and "--ref" as above to add pictures: another round of drafts
- pick ["<draft number>"]: confirm the draft the user chose
- screens ["<id>" or "<id>:<name>:<what it is for>", ..., "--make"]: add the screens the user wants and make them
- make ["<id>", ...]; revise ["<id>", "<the user's words>"]; show ["<1-4>", "<screen id>"]: what the page shows
- next []: wait for work or for clicks on the page. "Nothing yet" is normal: call it again while the user is working on the page
- done ["<work id>", ...], or ["<work id>", "--error", "<reason>"]
- studio [] opens the page and gives its address; ["--stop"] ends it
A call waits up to ${DEFAULT_WAIT_S} seconds for work; add "--wait", "<seconds>" to change that. Unfinished work is handed out again, so nothing is lost when a call is cut off. Leave choices to the user, and tell them in plain words what they can now see.`,
    {command:{type:'string',enum:[...studioCommands]},args:{type:'array',items:{type:'string'}}},['command']),
  tool('list_work_files','Lists the files in the folder of the work studio_flow handed you, with their sizes in bytes.',{work:workId}),
  tool('read_work_file','Reads a text file or picture from the folder of the work in hand. A long text can be read in parts.',{
    path:string('Path as in list_work_files, or a picture path from the work'),
    offset:{type:'integer',minimum:0,description:'First character to read (default 0)'},
    length:{type:'integer',minimum:1,description:'How many characters to read (default: to the end)'},
    work:workId
  },['path']),
  tool('write_work_file','Writes a text file in the folder of the work in hand, making folders as needed. Replaces the file unless append is true.',{
    path:string('Path relative to the work folder'),
    content:string('The whole content, or the next part of it with append'),
    append:{type:'boolean',description:'Add to the end of the file, to write a long file in parts'},
    work:workId
  },['path','content'])
];

const text=value=>({type:'text',text:value});
const picture=(bytes,mimeType)=>({type:'image',data:bytes.toString('base64'),mimeType});

export function createFlow(root) {
  /** The pieces of work the AI has now: {id, dir, images} */
  let hand=[];
  let waiting=null;
  let last=Promise.resolve();

  function folder(id) {
    if(!hand.length) throw Error('지금 맡은 일이 없습니다. studio_flow의 next로 할 일을 받으세요.');
    const ids=hand.map(work=>work.id).join(', ');
    if(!id && hand.length>1) throw Error('맡은 일이 여러 개입니다. work에 할 일의 id를 적으세요: '+ids);
    const mine=id?hand.find(work=>work.id===id):hand[0];
    if(!mine) throw Error('지금 맡은 일이 아닙니다: '+id+'. 맡은 일: '+ids);
    let dir;
    try {dir=realpathSync(mine.dir);}
    catch {throw Error('이 일의 폴더가 없습니다. 끝났거나 취소된 일입니다. studio_flow의 next로 확인하세요.');}
    if(!dir.startsWith(realpathSync(join(root,'gdt-workspace','.work'))+sep)) throw Error('작업 폴더가 프로젝트 밖에 있습니다.');
    return dir;
  }

  /** How the AI names a picture of its work: by its place in the folder when it lies there */
  function pictureName(dir,path) {
    const inside=relative(dir,path);
    return slashes(inside.startsWith('..') || isAbsolute(inside)?path:inside);
  }

  /** Pieces of one job share most of their pictures, so each is sent once */
  function pictures(works) {
    const names=new Map(works.flatMap(work=>work.images.filter(imageType).map(path=>[path,pictureName(work.dir,path)])));
    const content=[];
    const left=[];
    let room=IMAGE_BYTES_PER_REPLY;
    for(const [path,name] of names) {
      let bytes;
      try {bytes=readFileSync(path);}
      catch {continue;}
      if(bytes.length>room) left.push(name);
      else {
        room-=bytes.length;
        content.push(text(name),picture(bytes,imageType(path)));
      }
    }
    if(left.length) content.push(text('한 번에 담지 못한 이미지입니다. read_work_file로 보세요:\n'+left.map(name=>'- '+name).join('\n')));
    return content;
  }

  async function run({command,args=[]},signal) {
    if(!studioCommands.has(command)) throw Error('알 수 없는 명령입니다: '+command);
    if(!Array.isArray(args) || args.some(arg=>typeof arg!=='string')) throw Error('args는 글의 목록이어야 합니다.');
    const printed=[];
    const io={
      print:line=>printed.push(line),
      call:(name,...rest)=>'studio_flow '+JSON.stringify({command:name,args:rest}),
      folderNote:'이 폴더의 파일은 list_work_files, read_work_file, write_work_file로 읽고 쓰세요.',
      foldersNote:'각 폴더의 파일은 list_work_files, read_work_file, write_work_file로, work에 할 일의 id를 적어 읽고 쓰세요.',
      imagesOnly:true,
      answerMs:ANSWER_MS,
      signal
    };
    const wait=command==='studio' || args.some(arg=>/^--wait(=|$)/.test(arg))?[]:['--wait',String(DEFAULT_WAIT_S)];
    try {
      const {ok,work,finished=[]}=await runStudioCommand(command,[...args,...wait],root,io);
      hand=work===undefined?hand.filter(mine=>!finished.includes(mine.id)):work??[];
      if(signal.aborted && !work) printed.push('기다리기를 멈췄습니다. 이어서 기다리려면: '+io.call('next'));
      return {content:[text(printed.join('\n')),...(work?pictures(work):[])],...(ok?{}:{isError:true})};
    } catch(err) {
      return {content:[text([...printed,err.message].join('\n'))],isError:true};
    }
  }

  /** A newer call takes over from one that still waits: its caller may have given up without saying so */
  function takeTurn(args,signal) {
    waiting?.abort();
    const mine=waiting=new AbortController();
    const turn=last.then(()=>run(args,AbortSignal.any([signal,mine.signal])));
    last=turn.catch(()=>{});
    return turn;
  }

  const tools={
    studio_flow:takeTurn,
    list_work_files:({work})=>({content:[text(JSON.stringify(listFiles(folder(work)),null,1))]}),
    read_work_file({path,offset=0,length,work}) {
      const given=hand.flatMap(mine=>mine.images).find(image=>imageType(image) && slashes(image)===slashes(String(path)));
      const file=given?{image:readFileSync(given),mimeType:imageType(given)}:readFile(folder(work),path);
      if(file.image) return {content:[picture(file.image,file.mimeType)]};
      return {content:[text(file.text.slice(offset,length===undefined?undefined:offset+length))]};
    },
    write_work_file({path,content,append,work}) {
      const bytes=writeTextFile(folder(work),path,content,{append:append===true});
      return {content:[text(JSON.stringify({path,bytes}))]};
    }
  };

  return {
    has:name=>Object.hasOwn(tools,name),
    /** @returns {Promise<object>} the MCP tool result; a mistake of the AI comes back as an error it can read */
    async call(name,args,signal) {
      try {return await tools[name](args,signal);}
      catch(err) {return {content:[text(err.message)],isError:true};}
    }
  };
}
