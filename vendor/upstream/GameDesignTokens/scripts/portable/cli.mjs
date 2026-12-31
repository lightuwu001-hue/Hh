#!/usr/bin/env node
import {resolve} from 'node:path';
import {runCli} from '../../packages/cli/src/index.ts';
import assets from '../../studio/electron/asset-store.cjs';
import {init} from './project.mjs';
import {refreshAndCheck,shareScreen} from './export.mjs';
import {runStudioCommand,studioCommands} from './studio-command.mjs';

const usage=`
만드는 순서 (시안 → 토큰과 부품 → 화면 고르기 → 화면 목업)
  gdt drafts "<게임 설명>"          시안 요청. 작업 페이지가 없으면 엽니다. 참고 이미지는 --ref <파일>
  gdt refine "<의견>"               의견을 반영한 다음 시안. 기준 시안은 --base <번호>, 더할 이미지는 --ref <파일>
  gdt pick <번호>                  시안 확정. 토큰과 부품 만들기 시작
  gdt screens <id> ... --make      필요한 화면을 더하고 하나씩 만들기. 새 화면은 "<id>:<이름>:<설명>"
  gdt make <id> ...                계획한 화면 만들기
  gdt revise <id> "<의견>"          만든 화면 고치기
  gdt show <1-4> [화면 id]          페이지에서 보여줄 단계 바꾸기
  gdt next [--wait <초>]           다음 할 일 받기. 없으면 기다립니다
  gdt done [<id> ...] [--error "<이유>"]  받은 일을 마치고 다음 할 일 받기
  gdt studio [--no-open] [--stop]  작업 페이지만 열기 또는 끄기

파일 다루기
  gdt init <name>                  새 프로젝트
  gdt assets                       gdt-workspace/assets/에 넣은 리소스 등록
  gdt screen <screen-id>           screens/<screen-id>.html 생성 또는 검사. 이 파일을 직접 편집
  gdt html                         screens/*.html의 토큰을 갱신하고 검사. 오류가 있으면 종료 코드 1
  gdt share <screen-id>            리소스까지 담은 파일 하나를 mockups/share/에 출력
  모두 --workspace <folder> 사용 가능.`;

async function main(args) {
  const rest=[];
  let root=process.env.GDT_WORKSPACE_DIR||process.cwd();
  for (let i=0;i<args.length;i++) {
    const a=args[i];
    if (a==='--workspace'||a.startsWith('--workspace=')) {
      root=a==='--workspace'?args[++i]:a.slice(12);
      if (!root?.trim() || root.startsWith('--')) throw Error('--workspace <folder>');
    } else rest.push(a);
  }
  root=resolve(root);
  const [cmd='help',...values]=rest;
  const help=values.includes('--help');
  if (studioCommands.has(cmd) && !help) {
    if (!(await runStudioCommand(cmd,values,root)).ok) process.exitCode=1;
    return;
  }
  if (!['init','assets','html','share'].includes(cmd) || help) {
    const code=await runCli(rest,{cwd:root});
    if(cmd==='help'||help||cmd==='--help') console.log(usage);
    process.exitCode=code;
    return;
  }
  if (cmd==='init') {
    init(root,values.join(' '));
    return {workspace:root};
  }
  if (cmd==='assets') return assets.syncManifest(root);
  if (cmd==='share') {
    if (values.length!==1) throw Error('share <screen-id>');
    return {file:shareScreen(root,values[0])};
  }
  const result=refreshAndCheck(root);
  // The exit code tells an agent that a screen still breaks a rule.
  if(result.checks.some(c=>c.severity==='error')) process.exitCode=1;
  return result;
}
main(process.argv.slice(2)).then(result=>{
  if(result) console.log(JSON.stringify(result,null,2));
}).catch(e=>{
  console.error('[gdt]',e.message);
  process.exitCode=1;
});
