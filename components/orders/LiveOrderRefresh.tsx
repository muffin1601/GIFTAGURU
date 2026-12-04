"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Keeps a server-rendered order page current: re-renders it every
 * `intervalMs` while the tab is visible, and immediately when the visitor
 * returns to the tab. Payment confirmation and admin status changes then show
 * without a manual reload. Stops once the order can no longer change.
 */
export default function LiveOrderRefresh({ active = true, intervalMs = 15_000 }: { active?: boolean; intervalMs?: number }) {
  const router = useRouter();

  useEffect(() => {
    if (!active) return;
    const tick = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = window.setInterval(tick, intervalMs);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [active, intervalMs, router]);

  return null;
}
