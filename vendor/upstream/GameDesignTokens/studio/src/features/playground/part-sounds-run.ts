/**
 * @gdt/studio — One AI run that makes the sounds of the parts, or makes them again.
 *
 * Owns: the material of the run, putting its result on the project as it is by then.
 * Must not know: how the sounds are made, stored or played.
 */
import type { AuthoredParts, AuthoredSounds, ProjectCompositionSpec } from '@gdt/schema';
import { getActiveCliInfo, getCliShortLabel, runAiTask } from '../../app/ai-client.js';
import type { StudioContext } from '../../app/context.js';
import { refreshMockupAssets } from '../assets/mockup-assets.js';

/** What a run read when it started and a reloaded page cannot read back from the workspace */
export interface SoundRunInputs {
  parts: AuthoredParts;
}

const isSamePage = (a: AuthoredParts, b: AuthoredParts) => a.html === b.html && a.css === b.css;

/**
 * Puts finished sounds on the project as it is now: the run takes minutes and the user can edit meanwhile.
 * @param before the parts the run started from
 * @returns null when the project has no parts any more. `isConnected` is false when the parts were replaced during the
 * run: the sounds are kept then, but a script written for other parts is not put over the new ones
 */
export function applySounds(
  live: ProjectCompositionSpec,
  before: AuthoredParts,
  sounds: AuthoredSounds,
  partsJs: string
): { project: ProjectCompositionSpec; isConnected: boolean } | null {
  const design = live.authoredDesign;
  if (!design) return null;
  const js = design.parts.js ?? '';
  // After a reload the result can already be there
  const isConnected = isSamePage(design.parts, before) && (js === (before.js ?? '') || js === partsJs);
  const parts = isConnected ? { ...design.parts, js: partsJs } : design.parts;
  return { project: { ...live, authoredDesign: { ...design, parts, sounds } }, isConnected };
}

/** @param resume the inputs of a run that is already on the server */
export async function runSoundTask(context: StudioContext, resume?: SoundRunInputs): Promise<void> {
  const { state, playSfx, render, showToast } = context;
  if (state.aiBusyLabel) return;
  const parts = resume?.parts ?? state.project.authoredDesign?.parts;
  if (!parts) return;
  const activeCli = state.aiMode === 'cli' || resume ? getActiveCliInfo(state.aiStatus, state.selectedCli) : null;
  if (!activeCli) {
    state.aiModalOpen = true;
    render();
    showToast('소리는 연결된 AI 도우미가 만듭니다. AI 연결 설정에서 도우미를 골라 주세요.');
    return;
  }

  const workspace = state.workspaceDir;
  const cliLabel = getCliShortLabel(activeCli.id);
  const { soundNote } = state.pg;
  // The list may have changed since the note was aimed, for example with another folder
  const soundAbout = state.project.authoredDesign?.sounds?.items.find(({ name }) => name === state.pg.soundAbout)?.name;
  state.aiBusyLabel = `${cliLabel}가 부품의 소리를 만드는 중...`;
  playSfx('ui.press');
  render();

  const res = await runAiTask({
    cliId: activeCli.id,
    task: 'sounds',
    inputs: { parts: structuredClone(parts) } satisfies SoundRunInputs,
    payload: {
      project: state.project,
      prompt: state.project.conceptStyleReference?.prompt || state.draftSession.prompt,
      note: soundNote.trim() || undefined,
      about: soundAbout,
    },
  });

  state.aiBusyLabel = null;
  if (res.canceled) return;
  if (!res.ok || !res.sounds || res.partsJs === undefined) {
    render();
    showToast(`${cliLabel} 오류: ${res.error || '소리를 만들지 못했습니다.'}`);
    return;
  }
  if (state.workspaceDir !== workspace) {
    render();
    showToast('작업 폴더가 바뀌어 만든 소리를 적용하지 않았습니다. 소리 파일은 이전 폴더의 리소스에 있습니다.');
    return;
  }
  const applied = applySounds(state.project, parts, res.sounds, res.partsJs);
  if (!applied) {
    render();
    showToast('작업하는 동안 시안 부품이 없어져 소리를 적용하지 않았습니다. 소리 파일은 리소스에 있습니다.');
    return;
  }
  state.project = applied.project;
  // A note written during the run is about the next one
  if (state.pg.soundNote === soundNote) state.pg.soundNote = '';
  if (!res.sounds.items.some(({ name }) => name === state.pg.soundAbout)) state.pg.soundAbout = '';
  state.pg.missingSounds = [];
  context.recomputeAndPersist();
  render();
  void refreshMockupAssets(context);
  showToast(
    [
      `${cliLabel}가 부품의 소리 ${res.sounds.items.length}개를 만들었습니다.`,
      applied.isConnected ? '' : '그동안 부품이 바뀌어 부품에는 연결하지 않았습니다. 다시 만들면 연결됩니다.',
      res.warnings?.length ? `확인 필요: ${res.warnings.join(' / ')}` : '',
    ]
      .filter(Boolean)
      .join(' ')
  );
}
