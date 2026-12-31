/**
 * The AI of the verification: reads what a chat is told to do and writes files a real AI could write.
 * Used by verify-flow.mjs (command line) and verify-mcp-flow.mjs (MCP).
 */

/** The page always asks for this many drafts, at the same time */
export const DRAFT_COUNT=4;
/** A colour written directly in a screen the first time, and the token that takes its place */
export const RAW_COLOR='#ff0066';
export const NEW_TOKEN='color.ink.flow';

/** @returns {{id:string,dir:string,images:string[]}[]} the pieces of work in one printout, empty when there is none */
export function readWorks(printed) {
  const starts=[...printed.matchAll(/^\[할 일 (\S+)\]/gm)];
  return starts.map((start,i)=>{
    const block=printed.slice(start.index,starts[i+1]?.index).split('===== 지시 시작 =====')[0];
    const images=block.match(/^볼 이미지:\r?\n((?:- .+\r?\n?)+)/m)?.[1]??'';
    return {
      id:start[1],
      dir:block.match(/^폴더: (.+)$/m)[1].trim(),
      images:[...images.matchAll(/^- (.+)$/gm)].map(match=>match[1].trim())
    };
  });
}

/** Which piece of the draft step a brief is; null when it belongs to another step */
export function answerKind(brief) {
  if(brief.includes('answer.txt')) return 'contract';
  if(!brief.includes('target/specimen.css')) return null;
  return brief.includes('CURRENT CSS:')?'correction':'draft';
}

/** Text only the corrected CSS has */
export const CORRECTED='--flow-corrected:1';
const answers={
  contract:({uiRegions})=>({'answer.txt':JSON.stringify({sourceSummary:'요약',designThesis:'설명',...(uiRegions?{uiRegions}:{})})}),
  draft:({title,html})=>({
    'target/meta.json':JSON.stringify({title,pillars:{}}),
    'target/specimen.html':'<div class="panel">'+html+'</div>',
    'target/specimen.css':'.panel{color:#fff}'
  }),
  correction:()=>({'target/specimen.css':'.panel{'+CORRECTED+';color:#fff}'})
};
/** @returns {Record<string,string>} the files to write, by their path in the work folder */
export const answerFor=(kind,{title='시험 시안',html='시안',uiRegions}={})=>answers[kind]({title,html,uiRegions});
