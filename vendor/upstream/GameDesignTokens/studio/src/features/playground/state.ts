import type { ComponentStateId } from '@gdt/schema';

export type LabMotionTier = 'full' | 'reduced' | 'off';
export type LabInputModality = 'pointer' | 'gamepad' | 'touch';
export type LabMotionScheme = 'productive' | 'expressive';

export interface PlaygroundState {
  /** 시안에서 만든 부품과 기본 부품 중 보고 있는 쪽 */
  partSource: 'authored' | 'builtin';
  category: string;
  query: string;
  selectedId: string;
  /** 토큰 패널에서 보고 있는 component.style 경로. 비어 있으면 구역의 첫 부품 */
  stylePart: string;
  styleState: ComponentStateId;
  motionTier: LabMotionTier;
  loopsPaused: boolean;
  inputModality: LabInputModality;
  motionScheme: LabMotionScheme;
  slotCount: 6 | 12;
  loadingSkeleton: boolean;
  /** 소리를 다시 만들 때 함께 보낼 메모와, 메모가 가리키는 소리. 비어 있으면 전체 */
  soundNote: string;
  soundAbout: string;
  /** 리소스에서 파일이 사라져 들을 수 없는 소리 */
  missingSounds: string[];
}

export function createInitialPlaygroundState(): PlaygroundState {
  return {
    partSource: 'authored',
    category: '',
    query: '',
    selectedId: '',
    stylePart: '',
    styleState: 'normal',
    motionTier: 'full',
    loopsPaused: false,
    inputModality: 'pointer',
    motionScheme: 'productive',
    slotCount: 6,
    loadingSkeleton: false,
    soundNote: '',
    soundAbout: '',
    missingSounds: [],
  };
}

