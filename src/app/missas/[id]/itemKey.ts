import { detectKey } from '@/lib/music';
import type { MassItem } from '@/types/mass';

export function getItemOriginalKey(item: MassItem) {
  const source = item.song?.currentVersion?.sourceText;
  return source ? detectKey(source) : null;
}
