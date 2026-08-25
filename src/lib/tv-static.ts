export const TUNE_STATIC_MS = 180;
export const UNCLAIMED_STATIC_VOLUME = 0.28;

export function shouldPlayStatic(options: {
  soundEnabled: boolean;
  reducedMotion: boolean;
  visible: boolean;
  tuning: boolean;
  claimed: boolean;
}): boolean {
  if (!options.soundEnabled) return false;
  if (options.reducedMotion) return false;
  if (!options.visible) return false;
  if (options.tuning) return true;
  return !options.claimed;
}
