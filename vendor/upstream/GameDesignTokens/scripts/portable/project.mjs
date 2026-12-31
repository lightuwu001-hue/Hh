import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  DEFAULT_REGISTRY, createEmptyFeedbackDoc, createTasteComposition, getProjectPlannedScreens, mergeRegistryOverlay
} from '@gdt/core';
import { loadWorkspaceOverlay } from '@gdt/workspace';

const read = file => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
export function write(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = file + '.' + randomUUID() + '.tmp';
  writeFileSync(tmp, typeof data === 'string' ? data : JSON.stringify(data, null, 2) + '\n', {flag:'wx'});
  try { renameSync(tmp, file); }
  finally { if (existsSync(tmp)) unlinkSync(tmp); }
}

function workspace(root) {
  return {
    dir: join(root, 'gdt-workspace'),
    screens: join(root, 'screens'),
    project: join(root, 'gdt.project.json'),
    feedback: join(root, 'ui-feedback.json')
  };
}

export function openProject(root) {
  const files = workspace(root);
  if (!existsSync(files.project)) throw Error('gdt.project.json 없음. --workspace 경로를 확인하거나 init으로 시작하세요.');
  const spec = read(files.project);
  const registry = mergeRegistryOverlay(DEFAULT_REGISTRY, loadWorkspaceOverlay(root,true));
  return {spec, registry, plan: getProjectPlannedScreens(spec, registry)};
}

export function init(root, name) {
  const files = workspace(root);
  if (!name || [files.project,files.dir,files.screens,files.feedback].some(existsSync)) {
    throw Error('init <프로젝트명>에는 새 작업 폴더를 지정하세요.');
  }
  write(files.project, createTasteComposition(name));
  write(files.feedback, createEmptyFeedbackDoc(name));
  mkdirSync(files.screens, {recursive:true});
}
