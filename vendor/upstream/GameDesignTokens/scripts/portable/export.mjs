import {join} from 'node:path';
import {existsSync} from 'node:fs';
import {portableScreenId,validateProject} from '@gdt/core';
import {buildShareHtml,refreshScreens,screenPath,withRawValueWarnings} from '@gdt/workspace';
import {openProject,write} from './project.mjs';

/** Brings the generated blocks of every screens/<id>.html up to date and reports what breaks a rule. Writes no other page. */
export function refreshAndCheck(root) {
  const {updated,converted,problems}=refreshScreens(root);
  const broken=problems.filter(p=>p.severity==='error');
  if (broken.length) throw Error('화면 파일을 읽을 수 없습니다.\n'+broken.map(p=>p.file+': '+p.message).join('\n'));
  const {registry,spec,plan}=openProject(root);
  const made=plan.filter(p=>registry.screens[p.id]);
  const ids=made.map(p=>p.id);
  const checked={...spec,selectedScreens:[...new Set([...spec.selectedScreens,...ids])]};
  const checks=[
    ...problems.map(p=>({screen:p.file,severity:p.severity,message:p.message})),
    ...withRawValueWarnings(validateProject(registry,checked),registry,checked).issues.map(i=>
      ({screen:ids.find(id=>i.path===`screens.${id}`||i.path.startsWith(`screens.${id}.`))??'project',
        severity:i.severity,message:i.message,hint:i.agentFixHint}))
  ];
  return {screens:made.map(p=>portableScreenId(p.id)),pending:plan.filter(p=>!registry.screens[p.id]).map(p=>p.name),
    updated,converted,checks};
}

/** A standalone screen is shareable without any review notes, history or neighbouring screens. */
export function shareScreen(root,id) {
  refreshScreens(root);
  if (!existsSync(screenPath(root,portableScreenId(id)))) throw Error('공유할 screens/'+id+'.html이 없습니다.');
  const file=join(root,'mockups','share',id+'.html');
  write(file,buildShareHtml(root,id));
  return file;
}
