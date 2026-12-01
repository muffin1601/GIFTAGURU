"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { formatIst, splitDuration } from "@/lib/campaign/engine";

/**
 * Live countdown to the server-stored cycle end.
 *
 * Isolated on purpose: it is the only component that re-renders every
 * second, so the kit grid and cart never re-render with it. The target is the
 * `ends_at` of the shared cycle row, so every visitor in every browser counts
 * down to the same instant; refreshing changes nothing. `serverNow` corrects
 * for a device clock that is minutes off.
 *
 * At zero it asks the server for a fresh render once. The server activates
 * the next cycle (or reports the campaign ended) and the page updates.
 */
export default function Countdown({
  endsAt,
  serverNow,
  label,
  compact = false,
  inline = false,
  tone = "dark",
}: {
  endsAt: string;
  serverNow: string;
  label: string;
  compact?: boolean;
  /** One-line text form for the sticky bars: "Ends in 1d 23h 59m 52s". */
  inline?: boolean;
  tone?: "dark" | "light";
}) {
  const router = useRouter();
  const target = new Date(endsAt).getTime();
  const skew = useRef<number | null>(null);
  const refreshed = useRef(false);
  // Rendered on the server with the server's own clock, so the first client
  // paint matches the HTML and nothing shifts while hydrating.
  const [remaining, setRemaining] = useState(() => target - new Date(serverNow).getTime());

  useEffect(() => {
    refreshed.current = false;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    if (skew.current === null) skew.current = new Date(serverNow).getTime() - Date.now();
    const tick = () => {
      const left = target - (Date.now() + (skew.current ?? 0));
      setRemaining(left);
      // Only the main countdown refreshes the page; the inline copies in the
      // sticky bars just display, so the page is re-read once, not three times.
      if (left <= 0 && !refreshed.current && !inline) {
        refreshed.current = true;
        // Small delay so the first request after the boundary activates the
        // next cycle server-side before this page re-reads it.
        refreshTimer = setTimeout(() => router.refresh(), 1500);
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => { clearInterval(id); clearTimeout(refreshTimer); };
  }, [inline, router, serverNow, target]);

  const parts = splitDuration(remaining);
  const units: [string, number][] = [
    ["Hours", parts.days * 24 + parts.hours],
    ["Mins", parts.minutes],
    ["Secs", parts.seconds],
  ];
  const light = tone === "light";

  if (inline) {
    const pad = (value: number) => String(value).padStart(2, "0");
    return (
      <span role="timer" aria-label={`${label}: ends ${formatIst(endsAt)}`} className="whitespace-nowrap tabular-nums">
        {parts.done ? "Refreshing offers…" : `${label} ${parts.days > 0 ? `${parts.days}d ` : ""}${pad(parts.hours)}h ${pad(parts.minutes)}m ${pad(parts.seconds)}s`}
      </span>
    );
  }

  return (
    <div className={compact ? "flex items-center gap-2" : ""}>
      <p className={`${compact ? "text-xs" : "text-[0.7rem]"} font-semibold uppercase tracking-[0.14em] ${light ? "text-pine-800" : "text-champagne-300"}`}>
        {parts.done ? "Refreshing offers…" : label}
      </p>
      {/* role="timer" without aria-live: announcing every second would drown
          screen-reader users. The ending time is stated in text instead. */}
      <div role="timer" aria-label={`${label}: ends ${formatIst(endsAt)}`} className={`${compact ? "" : "mt-2"} flex items-center gap-1.5 sm:gap-2`}>
        {units.map(([unit, value], index) => (
          <div key={unit} className="flex items-center gap-1.5 sm:gap-2">
            <span
              className={`${compact ? "min-w-8 px-1.5 py-1 text-sm" : "min-w-[3.25rem] px-2 py-2 text-2xl sm:min-w-[3.75rem] sm:text-3xl"} flex flex-col items-center rounded-lg font-display tabular-nums leading-none ${
                light ? "bg-pine-900 text-ivory" : "bg-white/10 text-ivory ring-1 ring-champagne-300/30"
              }`}
            >
              {String(value).padStart(2, "0")}
              {!compact ? <span className="mt-1 font-sans text-[0.6rem] font-medium uppercase tracking-wider text-champagne-200/80">{unit}</span> : null}
            </span>
            {index < units.length - 1 && !compact ? <span aria-hidden="true" className={light ? "text-pine-800" : "text-champagne-300/70"}>:</span> : null}
          </div>
        ))}
      </div>
      {!compact ? (
        <p className={`mt-2 text-xs ${light ? "text-ink-600" : "text-champagne-100/75"}`}>Ends {formatIst(endsAt)}</p>
      ) : null}
    </div>
  );
}
