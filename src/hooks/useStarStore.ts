"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useUser } from "@clerk/nextjs";

/**
 * One in-memory store for song stars, keyed by viewer and song, so every button
 * for the same song stays in sync. Lookups made in the same tick are grouped
 * into a single call to /api/songs/stars/batch.
 */

export interface StarState {
  starCount?: number;
  isStarred?: boolean;
  pending?: boolean;
  failed?: boolean;
}

interface Entry extends StarState {
  loading?: boolean;
  fetchedAt?: number;
}

const STALE_AFTER_MS = 60_000;
const BATCH_LIMIT = 100;
const EMPTY: Entry = {};

const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
const queues = new Map<string, Set<string>>();

const keyFor = (viewer: string, songId: string) => `${viewer}:${songId}`;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function update(key: string, patch: Partial<Entry>) {
  entries.set(key, { ...entries.get(key), ...patch });
  listeners.forEach((listener) => listener());
}

async function flush(viewer: string) {
  const queued = queues.get(viewer);
  queues.delete(viewer);
  if (!queued) return;
  const ids = [...queued];

  for (let start = 0; start < ids.length; start += BATCH_LIMIT) {
    const songIds = ids.slice(start, start + BATCH_LIMIT);
    try {
      const response = await fetch("/api/songs/stars/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ songIds }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      for (const songId of songIds) {
        const key = keyFor(viewer, songId);
        const star = data.stars?.[songId];
        // A toggle that started meanwhile has the newer answer.
        if (entries.get(key)?.pending) update(key, { loading: false });
        else if (star) update(key, { ...star, loading: false, failed: false, fetchedAt: Date.now() });
        else update(key, { loading: false, failed: true });
      }
    } catch (error) {
      console.error("Error fetching star status:", error);
      songIds.forEach((songId) => update(keyFor(viewer, songId), { loading: false, failed: true }));
    }
  }
}

function load(viewer: string, songId: string) {
  const key = keyFor(viewer, songId);
  const entry = entries.get(key);
  if (entry?.loading || entry?.pending) return;
  if (entry?.fetchedAt && Date.now() - entry.fetchedAt < STALE_AFTER_MS) return;

  update(key, { loading: true, failed: false });
  let queue = queues.get(viewer);
  if (!queue) {
    queue = new Set();
    queues.set(viewer, queue);
    setTimeout(() => void flush(viewer), 0);
  }
  queue.add(songId);
}

interface Seed {
  /** Pass only values that really came from the database. */
  starCount?: number;
  isStarred?: boolean;
}

export function useSongStar(songId: string, seed: Seed = {}) {
  const { user, isLoaded, isSignedIn } = useUser();
  const viewer = !isLoaded ? null : isSignedIn && user ? user.id : "anon";
  const key = viewer ? keyFor(viewer, songId) : null;

  const entry = useSyncExternalStore(
    subscribe,
    () => (key ? entries.get(key) ?? EMPTY : EMPTY),
    () => EMPTY,
  );

  const hasSeedCount = seed.starCount !== undefined;

  useEffect(() => {
    // Anonymous visitors cannot have starred anything; a known count is enough.
    if (!viewer || (viewer === "anon" && hasSeedCount)) return;
    load(viewer, songId);
  }, [viewer, songId, hasSeedCount]);

  const starCount = entry.starCount ?? seed.starCount;
  const isStarred = viewer === "anon" ? false : entry.isStarred ?? seed.isStarred;

  const retry = useCallback(() => {
    if (viewer) load(viewer, songId);
  }, [viewer, songId]);

  /** Resolves with the new state, or throws with a message that can be shown. */
  const toggle = useCallback(async () => {
    if (!viewer || viewer === "anon" || isStarred === undefined) return null;
    const current = keyFor(viewer, songId);
    if (entries.get(current)?.pending) return null;

    update(current, { pending: true });
    try {
      const response = await fetch(`/api/songs/${songId}/star`, {
        method: isStarred ? "DELETE" : "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        // Most failures mean our copy is out of date, so ask again.
        update(current, { pending: false, fetchedAt: undefined });
        load(viewer, songId);
        throw new Error(data?.error || "Erro ao atualizar o favorito");
      }
      update(current, {
        pending: false,
        failed: false,
        isStarred: Boolean(data.starred),
        starCount: data.starCount,
        fetchedAt: Date.now(),
      });
      return Boolean(data.starred);
    } catch (error) {
      update(current, { pending: false });
      throw error;
    }
  }, [viewer, songId, isStarred]);

  return {
    starCount,
    isStarred,
    pending: Boolean(entry.pending),
    failed: Boolean(entry.failed),
    ready: viewer !== null,
    signedIn: viewer !== null && viewer !== "anon",
    toggle,
    retry,
  };
}
