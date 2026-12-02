/** Server-only: expires the cached public catalogue after a song changes. */
import { revalidateTag } from 'next/cache';

/** Never fails the request: the cache also expires on its own. */
export async function revalidateSongs(): Promise<void> {
  try {
    // `expire: 0`: the next read must see the change.
    await revalidateTag('songs', { expire: 0 });
  } catch (error) {
    console.warn('[REVALIDATE_SONGS] failed', { message: (error as { message?: string })?.message });
  }
}
