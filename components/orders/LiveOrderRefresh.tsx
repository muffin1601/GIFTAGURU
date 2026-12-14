"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** How long a page keeps polling on its own before it waits for the visitor. */
const DEFAULT_MAX_POLL_MS = 30 * 60_000;
/**
 * Keeps a server-rendered order page current: re-renders it every
 * `intervalMs` while the tab is visible, and immediately when the visitor
 * returns to the tab. Payment confirmation and admin status changes then show
 * without a manual reload. Stops once the order can no longer change.
 *
 * Every tick is a full server render, and an order can take days to reach a
 * final state, so timed polling stops after `maxPollMs` (30 minutes by
 * default). A tab left open after that refreshes when it is looked at again,
 * through the visibilitychange handler, instead of rendering on a timer.
 */
export default function LiveOrderRefresh({
  active = true,
  intervalMs = 15_000,
  maxPollMs = DEFAULT_MAX_POLL_MS,
}: {
  active?: boolean;
  intervalMs?: number;
  maxPollMs?: number;
}) {
  const router = useRouter();

  useEffect(() => {
    if (!active) return;
    const tick = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = window.setInterval(tick, intervalMs);
    const stop = window.setTimeout(() => window.clearInterval(timer), maxPollMs);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(stop);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [active, intervalMs, maxPollMs, router]);

  return null;
}
