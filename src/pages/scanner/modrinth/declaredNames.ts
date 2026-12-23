import type { Descriptor } from '../../../scan/metadata/descriptor';
import { maxNames, nameShape } from './reply';

/** Guesses the slug: "Xaero's Minimap" -> `xaeros-minimap` */
export function declaredNames(descriptors: readonly Descriptor[]): string[] {
  const mods = descriptors.flatMap((descriptor) => descriptor.mods);
  const names = mods.flatMap(({ id, name }) => [id, name]).flatMap(addresses);
  return [...new Set(names)].filter((name) => nameShape.test(name)).slice(0, maxNames);
}

function addresses(text: string | null): string[] {
  // dropping the other letters could give the name of another mod
  if (text === null || /\P{ASCII}/u.test(text)) return [];
  const lower = text.toLowerCase();
  const joined = lower.replace(/['`]/g, '').replace(/[^a-z0-9]+/g, '-');
  return [lower, joined.replace(/^-|-$/g, '')];
}
