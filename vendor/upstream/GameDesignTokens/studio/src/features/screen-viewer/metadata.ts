export const PREVIEW_BACKGROUND_LABELS = {
  'dark-gray': '어두운 무채색',
  gray: '중간 회색',
  'light-gray': '밝은 무채색',
  black: '검은색',
  white: '흰색',
} as const;

export type PreviewBackground = keyof typeof PREVIEW_BACKGROUND_LABELS;
