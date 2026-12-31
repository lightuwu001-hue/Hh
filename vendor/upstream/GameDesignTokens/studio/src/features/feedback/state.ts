import type { FeedbackStatus } from '@gdt/schema';
import type { LabMemoTarget } from './model.js';

export interface LabMemoDraft {
  target: LabMemoTarget;
  comment: string;
  /** Position of the composer on the page */
  left: number;
  top: number;
}

export interface FeedbackUiState {
  listOpen: boolean;
  filter: FeedbackStatus;
  reviewItemId: string | null;
  reopenNote: string;
  /** Memo whose text is being changed in the list */
  edit: { itemId: string; comment: string } | null;
  /** Memo the user is asked about before it is deleted */
  deleteItemId: string | null;
  labDraft: LabMemoDraft | null;
}

export function createInitialFeedbackUiState(): FeedbackUiState {
  return {
    listOpen: false,
    filter: 'open',
    reviewItemId: null,
    reopenNote: '',
    edit: null,
    deleteItemId: null,
    labDraft: null,
  };
}
