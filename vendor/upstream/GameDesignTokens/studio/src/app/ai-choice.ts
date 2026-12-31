/**
 * @gdt/studio — Which AI the page works with.
 *
 * Owns: how the saved preference, the AIs found on this PC and an attached conversation decide the choice.
 * Must not know: how an AI is run.
 */

import {
  loadSavedAiPreferences,
  saveAiPreferences,
  type AiConnectionMode,
  type AiStatusResponse,
  type LocalCliId,
} from './ai-client.js';
import type { AppState } from './state.js';

type AiChoice = { mode: AiConnectionMode; cliId: LocalCliId };

const PICKED_KEY = 'gdt_studio_ai_picked_here';

/** A choice made by hand in this window stays, also across a reload */
function wasPickedByHand(): boolean {
  try {
    return sessionStorage.getItem(PICKED_KEY) === '1';
  } catch {
    return false;
  }
}

function hasConversationAi(status: AiStatusResponse): boolean {
  return status.host === 'browser' && status.clis.some((c) => c.id === 'chat' && c.available);
}

export function resolveAiChoice(
  status: AiStatusResponse,
  saved: { mode: AiConnectionMode | null; cliId: LocalCliId | null },
  current: AiChoice,
  pickedByHand: boolean
): AiChoice {
  const available = status.clis.filter((c) => c.available);
  if (hasConversationAi(status) && !pickedByHand) return { mode: 'cli', cliId: 'chat' };

  // The conversation of an earlier visit is gone, so that preference says nothing about this one
  const savedMode = saved.cliId === 'chat' && !available.some((c) => c.id === 'chat') ? null : saved.mode;
  const cliId = available.some((c) => c.id === current.cliId) ? current.cliId : available[0]?.id ?? current.cliId;
  // Beginners without any AI installed immediately get the working built-in engine ("바로 체험 모드")
  return { mode: savedMode ?? (available.length > 0 ? 'cli' : 'local-engine'), cliId };
}

/** Takes over a fresh status and settles on an AI */
export function applyAiStatus(state: AppState, status: AiStatusResponse): void {
  state.aiStatus = status;
  state.workspaceDir = status.mcp.workspaceDir;
  const pickedByHand = wasPickedByHand();
  const choice = resolveAiChoice(
    status,
    loadSavedAiPreferences(),
    { mode: state.aiMode, cliId: state.selectedCli },
    pickedByHand
  );
  state.aiMode = choice.mode;
  state.selectedCli = choice.cliId;
  // An automatic switch to the conversation must not replace the preference for later visits without one
  if (pickedByHand || !hasConversationAi(status)) saveAiPreferences(choice.mode, choice.cliId);
}

export function pickAi(state: AppState, choice: Partial<AiChoice>): void {
  state.aiMode = choice.mode ?? state.aiMode;
  state.selectedCli = choice.cliId ?? state.selectedCli;
  saveAiPreferences(state.aiMode, state.selectedCli);
  try {
    sessionStorage.setItem(PICKED_KEY, '1');
  } catch {
    // Ignore storage error
  }
}

/** A request typed in the conversation needs an AI; without a chosen one the conversation itself does it */
export function ensureAiForConversation(state: AppState): void {
  const status = state.aiStatus;
  if (state.aiMode === 'cli' && status?.clis.some((c) => c.available)) return;
  if (!status?.clis.some((c) => c.id === 'chat' && c.available)) return;
  state.aiMode = 'cli';
  state.selectedCli = 'chat';
}
