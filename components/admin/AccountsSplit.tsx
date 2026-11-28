"use client";

import { useState } from "react";

/**
 * Where the accounts actually come from.
 *
 * A quarter of signups are AI agent mailboxes, and that one fact changes how
 * every other number on this dashboard should be read - 369 accounts is not
 * 369 people. It earns a place on the overview because it is the thing most
 * likely to be misread if it is not shown.
 *
 * A segmented bar rather than a pie: two parts of one whole, read as a
 * proportion, and a bar lets both segments carry a direct label.
 *
 * Colours are the validated pair - indigo #4f46e5 / teal #0d9488 in light,
 * #6366f1 / #0d9488 in dark. Both modes were run through the palette validator
 * rather than chosen by eye. The dark pair's tritan separation lands in the
 * 6-8 band, which is only legal with secondary encoding, so each segment keeps
 * its own text label and the 2px surface gap between them stays.
 */

export interface AccountKinds {
  human: number;
  agent: number;
  humanVerified: number;
  agentVerified: number;
}

const COLORS = {
  human: { light: "#4f46e5", dark: "#6366f1" },
  agent: { light: "#0d9488", dark: "#0d9488" },
};

function pct(n: number, total: number): number {
  return total > 0 ? Math.round((n / total) * 100) : 0;
}

export function AccountsSplit({ data }: { data: AccountKinds }) {
  const [hover, setHover] = useState<"human" | "agent" | null>(null);
  const total = data.human + data.agent;

  if (total === 0) {
    return (
      <div className="rounded-xl border border-zinc-200 bg-white p-5">
        <h3 className="font-semibold text-zinc-950 mb-1">Where accounts come from</h3>
        <p className="text-sm text-zinc-500">No accounts yet.</p>
      </div>
    );
  }

  const humanPct = pct(data.human, total);
  const agentPct = 100 - humanPct;

  const rows = [
    {
      key: "human" as const,
      label: "People",
      count: data.human,
      verified: data.humanVerified,
      share: humanPct,
      color: COLORS.human.light,
    },
    {
      key: "agent" as const,
      label: "AI agent mailboxes",
      count: data.agent,
      verified: data.agentVerified,
      share: agentPct,
      color: COLORS.agent.light,
    },
  ];

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-5">
      <div className="flex items-baseline justify-between gap-3 mb-1">
        <h3 className="font-semibold text-zinc-950">Where accounts come from</h3>
        <span className="text-sm text-zinc-400 tabular-nums">{total}</span>
      </div>
      <p className="text-sm text-zinc-500 mb-4 leading-relaxed">
        Agent mailboxes verify their address more reliably than people do — confirming a
        link is trivial for a program.
      </p>

      {/* The bar. 2px gap between segments so they never read as one shape. */}
      <div
        className="flex h-8 rounded-md overflow-hidden gap-0.5 mb-4"
        role="img"
        aria-label={`${data.human} people, ${data.agent} agent mailboxes`}
      >
        {rows.map((r) => (
          <div
            key={r.key}
            onMouseEnter={() => setHover(r.key)}
            onMouseLeave={() => setHover(null)}
            style={{ width: `${r.share}%`, background: r.color }}
            className="relative flex items-center justify-center transition-opacity"
          >
            {/* Direct label inside the segment when it is wide enough to hold
                one. Below that the legend underneath carries it. */}
            {r.share >= 18 && (
              <span className="text-xs font-semibold text-white tabular-nums">{r.share}%</span>
            )}
          </div>
        ))}
      </div>

      <ul className="space-y-2">
        {rows.map((r) => (
          <li
            key={r.key}
            onMouseEnter={() => setHover(r.key)}
            onMouseLeave={() => setHover(null)}
            className={`flex items-center gap-2.5 text-sm transition-opacity ${
              hover && hover !== r.key ? "opacity-50" : ""
            }`}
          >
            <span
              className="w-2.5 h-2.5 rounded-sm shrink-0"
              style={{ background: r.color }}
              aria-hidden
            />
            <span className="text-zinc-700 flex-1">{r.label}</span>
            <span className="text-zinc-950 font-medium tabular-nums">{r.count}</span>
            <span className="text-zinc-400 tabular-nums w-28 text-right">
              {pct(r.verified, r.count)}% verified
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
