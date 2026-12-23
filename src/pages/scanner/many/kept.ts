import type { ManyView } from '../useScan';

// survives navigation, not a reload
let kept: ManyView | null = null;

export function keepMany(view: ManyView | null): void {
  kept = view;
}

export const keptMany = () => kept;
