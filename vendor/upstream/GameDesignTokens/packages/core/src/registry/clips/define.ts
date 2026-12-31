import type { MotionClipTracksValue, TokenNode } from '@gdt/schema';

/** A built-in clip must say when to use it, so `usage` is required here. */
export function defineClip(
  description: string,
  value: MotionClipTracksValue & Required<Pick<MotionClipTracksValue, 'usage'>>
): TokenNode<'motion.clip'> {
  return { $type: 'motion.clip', $value: value, $description: description };
}

/** Theme timing and easing shared by the built-in clips. */
export const INSTANT = '{motion.duration.instant}';
export const FAST = '{motion.duration.fast}';
export const NORMAL = '{motion.duration.normal}';
export const DELIBERATE = '{motion.duration.deliberate}';
export const DRAMATIC = '{motion.duration.dramatic}';

export const SNAPPY = '{motion.easing.snappy}';
export const SMOOTH = '{motion.easing.smooth}';
export const OVERSHOOT = '{motion.easing.overshoot}';
export const HEAVY_IN = '{motion.easing.heavyIn}';
export const EXIT_IN = '{motion.easing.exitIn}';
