"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { StatTile, SubmissionsOverTime, TopCategories } from "@/components/admin/Charts";
import { ImagesTab } from "@/components/admin/ImagesTab";
import { AdminShell, type AdminSection } from "@/components/admin/AdminShell";
import { AccountsSplit } from "@/components/admin/AccountsSplit";
import { isBlockedEmailDomain } from "@/lib/blocked-domains";

/**
 * Submission inbox.
 *
 * Every read and write goes through /api/admin/*, which verifies the session
 * cookie server-side. Nothing here is trusted: hiding the UI is not security,
 * so the API refuses unauthenticated requests regardless of what this renders.
 */

type Status = "new" | "approved" | "declined" | "spam";

interface Submission {
  id: string;
  reference?: string;
  submittedAt?: string;
  name?: string;
  url?: string;
  tagline?: string;
  description?: string;
  category?: string;
  pricing?: string;
  pricingDetails?: string;
  features?: string;
  twitter?: string;
  founder?: string;
  submitterName?: string;
  submitterEmail?: string;
  submitterRole?: string;
  status?: Status;
  notes?: string;
  sponsored?: boolean;
  sponsoredUntil?: string;
  sponsoredLifetime?: boolean;
  /** Assigned on first approval; the public page lives at /ai-directory/<slug>. */
  slug?: string;
  sponsorshipNote?: string;
  notifiedStatus?: string;
  notifiedAt?: string;
  source?: string;
  reviewedAt?: string;
}

const STATUSES: Status[] = ["new", "approved", "declined", "spam"];

const STATUS_STYLE: Record<Status, string> = {
  new: "bg-blue-50 text-blue-700 border-blue-200",
  approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  declined: "bg-zinc-100 text-zinc-600 border-zinc-300",
  spam: "bg-red-50 text-red-700 border-red-200",
};

function slugify(name: string): string {
  return name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/** Build a paste-ready entry for lib/ai-directory.ts. */
function toDirectoryEntry(s: Submission): string {
  const features = (s.features || "")
    .split(/\r?\n|\s\|\s/)
    .map((f) => f.trim())
    .filter(Boolean)
    .map((f) => `      ${JSON.stringify(f)},`)
    .join("\n");
  const lines = [
    "  {",
    `    slug: ${JSON.stringify(slugify(s.name || ""))},`,
    `    name: ${JSON.stringify(s.name || "")},`,
    `    tagline: ${JSON.stringify(s.tagline || "")},`,
    `    description: ${JSON.stringify(s.description || "")},`,
    `    url: ${JSON.stringify(s.url || "")},`,
    `    category: ${JSON.stringify(s.category || "")},`,
    `    pricing: ${JSON.stringify(s.pricing || "")},`,
    s.pricingDetails ? `    pricingDetails: ${JSON.stringify(s.pricingDetails)},` : null,
    features ? `    features: [\n${features}\n    ],` : null,
    `    addedAt: ${JSON.stringify(new Date().toISOString().slice(0, 10))},`,
    "    isNew: true,",
    "    approved: true,",
    s.twitter && s.twitter !== "(none)"
      ? `    twitter: ${JSON.stringify(s.twitter.replace(/^@/, ""))},`
      : null,
    s.founder && s.founder !== "(none)" ? `    founder: ${JSON.stringify(s.founder)},` : null,
    "  },",
  ].filter(Boolean);
  return lines.join("\n");
}

export default function AdminPage() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [busy, setBusy] = useState(false);

  const [items, setItems] = useState<Submission[]>([]);
  const [loadError, setLoadError] = useState("");
  const [filter, setFilter] = useState<"all" | Status>("all");
  /** Free vs paid. Separate from status: a listing can be paid and still new. */
  const [plan, setPlan] = useState<"all" | "free" | "featured">("all");
  const [tab, setTab] = useState<AdminSection>("overview");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError("");
    const res = await fetch("/api/admin/submissions?limit=500", { cache: "no-store" });
    if (res.status === 401) {
      setAuthed(false);
      return;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setAuthed(true);
      setLoadError(data.error || "Could not load submissions.");
      return;
    }
    setAuthed(true);
    setItems(data.items || []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setLoginError("");
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoginError(data.error || "Sign in failed.");
        return;
      }
      setPassword("");
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await fetch("/api/admin/login", { method: "DELETE" });
    setItems([]);
    setAuthed(false);
  }

  async function patch(
    id: string,
    patchBody: {
      status?: Status;
      notes?: string;
      sponsored?: boolean;
      sponsoredUntil?: string;
      sponsoredLifetime?: boolean;
      sponsorshipNote?: string;
    }
  ) {
    // Optimistic: the list updates immediately and rolls back if the save fails.
    const before = items;
    setItems((prev) => prev.map((s) => (s.id === id ? { ...s, ...patchBody } : s)));
    const res = await fetch("/api/admin/submissions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...patchBody }),
    });
    if (!res.ok) {
      setItems(before);
      const data = await res.json().catch(() => ({}));
      setLoadError(data.error || "Could not save that change.");
    }
  }

  /**
   * Dashboard figures. Derived from the rows already loaded rather than
   * fetched separately: the list is capped at a few hundred, so a second
   * round trip would buy nothing.
   */
  type AdminUser = {
    id: string;
    email: string;
    name: string;
    createdAt: string;
    lastSignInAt: string;
    confirmed: boolean;
    submissions: number;
    published: number;
    featured: number;
    unclaimed: number;
  };
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [usersError, setUsersError] = useState("");

  // Loaded on first visit to the tab rather than up front: it is a separate
  // round trip into the auth schema and most admin visits never need it.
  useEffect(() => {
    if (tab !== "users" || users !== null) return;
    fetch("/api/admin/users")
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) setUsers(d.users);
        else setUsersError(d.error || "Could not read users.");
      })
      .catch(() => setUsersError("Could not read users."));
  }, [tab, users]);

  /**
   * People vs agent mailboxes, computed from the same list the Accounts tab
   * shows so the two can never disagree. isBlockedEmailDomain is the one
   * definition of "agent" in the codebase - the signup gate reads it too.
   */
  const accountKinds = useMemo(() => {
    const out = { human: 0, agent: 0, humanVerified: 0, agentVerified: 0 };
    for (const u of users ?? []) {
      const agent = isBlockedEmailDomain(u.email || "");
      if (agent) {
        out.agent += 1;
        if (u.confirmed) out.agentVerified += 1;
      } else {
        out.human += 1;
        if (u.confirmed) out.humanVerified += 1;
      }
    }
    return out;
  }, [users]);

  const stats = useMemo(() => {
    const byStatus = (st: string) => items.filter((i) => (i.status ?? "new") === st).length;
    const featured = items.filter((i) => i.sponsored).length;

    // Last 30 days, including days with nothing - a gap in a time series must
    // read as zero, not as a missing point.
    const days: Array<{ date: string; count: number }> = [];
    const today = new Date();
    for (let d = 29; d >= 0; d--) {
      const day = new Date(today.getTime() - d * 86400000).toISOString().slice(0, 10);
      days.push({ date: day, count: 0 });
    }
    const index = new Map(days.map((d, i) => [d.date, i]));
    for (const it of items) {
      const day = String(it.submittedAt ?? "").slice(0, 10);
      const i = index.get(day);
      if (i !== undefined) days[i].count += 1;
    }

    const cat = new Map<string, number>();
    for (const it of items) {
      const k = (it.category || "Uncategorised").trim();
      cat.set(k, (cat.get(k) ?? 0) + 1);
    }
    const categories = [...cat.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count);

    return {
      total: items.length,
      waiting: byStatus("new"),
      published: byStatus("approved"),
      featured,
      days,
      categories,
    };
  }, [items]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: items.length };
    for (const s of items) c[s.status || "new"] = (c[s.status || "new"] || 0) + 1;
    return c;
  }, [items]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((s) => {
      if (filter !== "all" && (s.status || "new") !== filter) return false;
      if (plan === "featured" && !s.sponsored) return false;
      if (plan === "free" && s.sponsored) return false;
      if (!q) return true;
      return [s.name, s.url, s.tagline, s.category, s.submitterName, s.submitterEmail, s.reference]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [items, filter, plan, search]);

  if (authed === null) {
    return <p className="p-8 text-sm text-zinc-500">Loading…</p>;
  }

  if (!authed) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <form onSubmit={signIn} className="w-full max-w-sm bg-white border border-zinc-200 rounded-xl p-6">
          <h1 className="text-lg font-semibold tracking-tight mb-1">Admin</h1>
          <p className="text-sm text-zinc-500 mb-5">Submission inbox for aisocialtools.co.</p>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Admin password"
            autoComplete="current-password"
            className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md focus:outline-none focus:ring-2 focus:ring-zinc-900 mb-3"
          />
          {loginError && <p className="text-sm text-red-600 mb-3">{loginError}</p>}
          <button
            type="submit"
            disabled={busy || !password}
            className="w-full h-10 rounded-md bg-zinc-950 text-white text-sm font-medium disabled:opacity-50"
          >
            {busy ? "Checking…" : "Sign in"}
          </button>
        </form>
      </div>
    );
  }

  const TITLES: Record<AdminSection, string> = {
    overview: "Overview",
    submissions: "Submissions",
    screenshots: "Screenshots",
    users: "Accounts",
  };

  return (
    <AdminShell
      section={tab}
      onSection={setTab}
      onSignOut={() => void signOut()}
      badges={{ submissions: stats.waiting }}
    >
      <div className="flex items-center justify-between gap-4 mb-6 flex-wrap">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{TITLES[tab]}</h1>
          <p className="text-sm text-zinc-500">{items.length} submissions total</p>
        </div>
        <button onClick={() => void load()} className="h-9 px-3 text-sm rounded-md border border-zinc-300 bg-white">
          Refresh
        </button>
      </div>

      {loadError && (
        <div className="mb-5 p-3 rounded-md border border-red-200 bg-red-50 text-sm text-red-700">{loadError}</div>
      )}

      {tab === "overview" ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatTile label="Total submissions" value={stats.total} />
            <StatTile
              label="Awaiting review"
              value={stats.waiting}
              tone={stats.waiting > 0 ? "attention" : "neutral"}
            />
            <StatTile label="Published" value={stats.published} />
            <StatTile label="Featured (paid)" value={stats.featured} />
          </div>

          <SubmissionsOverTime points={stats.days} />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <AccountsSplit data={accountKinds} />
            <TopCategories rows={stats.categories} />
          </div>
        </div>
      ) : tab === "screenshots" ? (
        <ImagesTab />
      ) : tab === "users" ? (
        <UsersTab users={users} error={usersError} />
      ) : (
      <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <StatTile label="Total submissions" value={stats.total} />
        <StatTile
          label="Awaiting review"
          value={stats.waiting}
          tone={stats.waiting > 0 ? "attention" : "neutral"}
          hint={stats.waiting > 0 ? "Needs a decision" : "All clear"}
        />
        <StatTile label="Published" value={stats.published} tone="good" />
        <StatTile label="Featured" value={stats.featured} hint="Paid placements" />
      </div>

      <div className="grid lg:grid-cols-2 gap-3 mb-6">
        <SubmissionsOverTime points={stats.days} />
        <TopCategories rows={stats.categories} />
      </div>

      <div className="flex items-center gap-2 mb-4 flex-wrap">
        {(["all", ...STATUSES] as const).map((s) => (
          <button
            key={s}
            onClick={() => setFilter(s)}
            className={`h-8 px-3 text-xs font-medium rounded-full border transition-colors ${
              filter === s ? "bg-zinc-950 text-white border-zinc-950" : "bg-white text-zinc-600 border-zinc-300"
            }`}
          >
            {s} ({counts[s] ?? 0})
          </button>
        ))}
        <span className="w-px h-5 bg-zinc-200 mx-1" aria-hidden />
        {/* Free vs paid is a different question from status - a listing can be
            paid for and still waiting on review - so it is its own control. */}
        {(
          [
            ["all", "All plans"],
            ["free", "Free"],
            ["featured", "Featured"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setPlan(key)}
            aria-pressed={plan === key}
            className={`h-8 px-3 text-xs font-medium rounded-full border transition-colors ${
              plan === key
                ? "bg-indigo-600 text-white border-indigo-600"
                : "bg-white text-zinc-600 border-zinc-300"
            }`}
          >
            {label}
            {key !== "all" && ` (${key === "featured" ? stats.featured : items.length - stats.featured})`}
          </button>
        ))}
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, URL, email, reference…"
          className="ml-auto h-8 px-3 text-sm border border-zinc-300 rounded-md min-w-[240px]"
        />
      </div>

      {visible.length === 0 ? (
        <p className="text-sm text-zinc-500 py-16 text-center border border-dashed border-zinc-300 rounded-lg">
          Nothing here.
        </p>
      ) : (
        <div className="space-y-2">
          {visible.map((s) => {
            const status = (s.status || "new") as Status;
            const open = openId === s.id;
            return (
              <div key={s.id} className="bg-white border border-zinc-200 rounded-lg">
                <button
                  onClick={() => setOpenId(open ? null : s.id)}
                  className="w-full text-left p-4 flex items-start gap-3"
                >
                  <span className={`mt-0.5 text-[10px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded-full border ${STATUS_STYLE[status]}`}>
                    {status}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="font-medium text-sm">{s.name || "(no name)"}</span>
                    <span className="block text-xs text-zinc-500 truncate">{s.tagline}</span>
                    {/* Who sent it, visible without opening the row - it is the
                        first thing worth knowing when triaging a queue. */}
                    <span className="block text-xs text-zinc-400 truncate mt-0.5">
                      {s.submitterName || "Unknown"}
                      {s.submitterEmail ? ` · ${s.submitterEmail}` : ""}
                    </span>
                  </span>
                  <span className="text-xs text-zinc-400 whitespace-nowrap">
                    {s.submittedAt ? new Date(s.submittedAt).toLocaleDateString() : ""}
                  </span>
                </button>

                {open && (
                  <div className="border-t border-zinc-200 p-4 space-y-4 text-sm">
                    {/* Where it actually landed. Knowing a tool was approved is
                        not the same as being able to open the page it produced,
                        and the slug alone is not a link. */}
                    {status === "approved" && (
                      <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3">
                        {s.slug ? (
                          <>
                            <p className="text-xs font-medium text-emerald-900 mb-1.5">
                              Live in the directory
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              <a
                                href={`https://aisocialtools.co/ai-directory/${s.slug}`}
                                target="_blank"
                                rel="noopener"
                                className="text-xs font-mono text-emerald-900 underline break-all"
                              >
                                aisocialtools.co/ai-directory/{s.slug}
                              </a>
                              <button
                                onClick={() => {
                                  navigator.clipboard
                                    ?.writeText(`https://aisocialtools.co/ai-directory/${s.slug}`)
                                    .catch(() => {});
                                }}
                                className="h-7 px-2 text-[11px] rounded border border-emerald-300 bg-white text-emerald-900"
                              >
                                Copy
                              </button>
                              {s.category && (
                                <a
                                  href={`https://aisocialtools.co/ai-directory/category/${categorySlug(s.category)}`}
                                  target="_blank"
                                  rel="noopener"
                                  className="h-7 px-2 inline-flex items-center text-[11px] rounded border border-emerald-300 bg-white text-emerald-900"
                                >
                                  In {s.category}
                                </a>
                              )}
                            </div>
                          </>
                        ) : (
                          <p className="text-xs text-emerald-900">
                            Approved, but no slug was assigned — it will not appear publicly.
                            Set the status to new and approve it again to assign one.
                          </p>
                        )}
                      </div>
                    )}

                    <div className="grid sm:grid-cols-2 gap-x-6 gap-y-1">
                      <Row label="Reference" value={s.reference} mono />
                      <div className="py-1">
                        <span className="text-zinc-500">Tool link</span>{" "}
                        <a
                          href={s.url}
                          target="_blank"
                          rel="noopener nofollow"
                          className="text-indigo-600 underline break-all"
                        >
                          {s.url}
                        </a>
                      </div>
                      <Row label="Submitted" value={s.submittedAt} />
                      <Row label="Category" value={s.category} />
                      <Row label="Pricing" value={`${s.pricing || ""}${s.pricingDetails ? ` — ${s.pricingDetails}` : ""}`} />
                      <Row label="From" value={`${s.submitterName || ""} (${s.submitterRole || ""})`} />
                      <Row label="Email" value={s.submitterEmail} />
                      {s.founder && <Row label="Founder" value={s.founder} />}
                      {s.twitter && <Row label="Twitter" value={s.twitter} />}
                    </div>

                    <p>
                      <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline break-all">
                        {s.url}
                      </a>
                    </p>

                    {s.description && <p className="text-zinc-700 whitespace-pre-wrap">{s.description}</p>}
                    {s.features && (
                      <pre className="text-xs bg-zinc-50 border border-zinc-200 rounded p-2 whitespace-pre-wrap">{s.features}</pre>
                    )}

                    <div className="flex items-center gap-2 flex-wrap">
                      {STATUSES.map((st) => (
                        <button
                          key={st}
                          onClick={() => void patch(s.id, { status: st })}
                          className={`h-8 px-3 text-xs rounded-md border ${
                            status === st ? "bg-zinc-950 text-white border-zinc-950" : "bg-white border-zinc-300"
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                      <button
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(toDirectoryEntry(s));
                            setCopiedId(s.id);
                            setTimeout(() => setCopiedId(null), 2000);
                          } catch {
                            setLoadError("Clipboard blocked — select the entry text manually.");
                          }
                        }}
                        className="h-8 px-3 text-xs rounded-md border border-zinc-300 bg-white ml-auto"
                      >
                        {copiedId === s.id ? "Copied" : "Copy directory entry"}
                      </button>
                    </div>

                    {/* Paid placement. Sold by hand: agree a price, take the
                        money, set the end date here. The listing promotes
                        itself to the homepage strip and the top of the
                        directory, labelled Sponsored, and drops off by itself
                        the day after the date below. */}
                    <div className="rounded-md border border-amber-200 bg-amber-50/60 p-3">
                      <div className="flex flex-wrap items-center gap-3 mb-2">
                        <label className="flex items-center gap-2 text-sm font-medium text-amber-900">
                          <input
                            type="checkbox"
                            checked={!!s.sponsored}
                            onChange={(e) => {
                              const on = e.target.checked;
                              // The API rejects a placement with no end date, so
                              // default to 30 days out rather than bouncing the
                              // admin with an error they then have to fix.
                              const fallback = new Date(Date.now() + 30 * 864e5)
                                .toISOString()
                                .slice(0, 10);
                              void patch(s.id, {
                                sponsored: on,
                                sponsoredUntil: on ? s.sponsoredUntil || fallback : s.sponsoredUntil,
                              });
                            }}
                            disabled={s.status !== "approved"}
                          />
                          Sponsored placement
                        </label>
                        <label className="flex items-center gap-2 text-xs text-amber-900">
                          <input
                            type="checkbox"
                            checked={!!s.sponsoredLifetime}
                            onChange={(e) =>
                              void patch(s.id, { sponsoredLifetime: e.target.checked })
                            }
                          />
                          Lifetime
                        </label>
                        <label
                          className={`flex items-center gap-2 text-xs text-amber-900 ${
                            s.sponsoredLifetime ? "opacity-40" : ""
                          }`}
                        >
                          Runs until
                          <input
                            type="date"
                            defaultValue={s.sponsoredUntil || ""}
                            disabled={!!s.sponsoredLifetime}
                            onBlur={(e) => {
                              if (e.target.value !== (s.sponsoredUntil || "")) {
                                void patch(s.id, { sponsoredUntil: e.target.value });
                              }
                            }}
                            className="px-2 py-1 text-xs border border-amber-300 rounded"
                          />
                        </label>
                      </div>
                      {s.status !== "approved" && (
                        <p className="text-xs text-amber-800 mb-2">
                          Approve the listing first — an unapproved tool is not published, so a
                          placement on it would show nowhere.
                        </p>
                      )}
                      {s.sponsored && s.sponsoredLifetime && (
                        <p className="text-xs text-amber-800 mb-2">
                          Lifetime placement — never expires.
                        </p>
                      )}
                      {s.sponsored && !s.sponsoredLifetime && s.sponsoredUntil && (
                        <p className="text-xs text-amber-800 mb-2">
                          {Date.parse(`${s.sponsoredUntil}T23:59:59Z`) < Date.now()
                            ? "Expired — no longer showing anywhere on the site."
                            : `Live until ${s.sponsoredUntil}.`}
                        </p>
                      )}
                      <input
                        defaultValue={s.sponsorshipNote || ""}
                        onBlur={(e) => {
                          if (e.target.value !== (s.sponsorshipNote || "")) {
                            void patch(s.id, { sponsorshipNote: e.target.value });
                          }
                        }}
                        className="w-full px-3 py-2 text-xs border border-amber-300 rounded-md bg-white"
                        placeholder="What was charged, invoice ref, who paid — private"
                      />
                    </div>

                    {(s.status === "approved" || s.status === "declined") && (
                      <p className="text-xs text-zinc-500">
                        {s.notifiedStatus === s.status && s.notifiedAt
                          ? `Submitter emailed ${s.notifiedAt.slice(0, 10)}.`
                          : "Submitter not emailed yet — set the status again to retry."}
                      </p>
                    )}

                    <div>
                      <label className="block text-xs font-medium text-zinc-500 mb-1">Private notes</label>
                      <textarea
                        defaultValue={s.notes || ""}
                        onBlur={(e) => {
                          if (e.target.value !== (s.notes || "")) void patch(s.id, { notes: e.target.value });
                        }}
                        rows={2}
                        className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md"
                        placeholder="Why approved or declined…"
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      </>
      )}
    </AdminShell>
  );
}

function Row({ label, value, mono }: { label: string; value?: string; mono?: boolean }) {
  if (!value) return null;
  return (
    <p className="flex gap-2">
      <span className="text-zinc-500 w-24 shrink-0">{label}</span>
      <span className={mono ? "font-mono" : ""}>{value}</span>
    </p>
  );
}

/**
 * Registered accounts.
 *
 * "Unclaimed" is the useful column: submissions made under this address that
 * are not yet attached to the account, because the address has not been
 * confirmed. A person emailing to say their tool is missing from their
 * dashboard is almost always a row with a number in it here.
 */
function UsersTab({
  users,
  error,
}: {
  users: Array<{
    id: string;
    email: string;
    name: string;
    createdAt: string;
    lastSignInAt: string;
    confirmed: boolean;
    submissions: number;
    published: number;
    featured: number;
    unclaimed: number;
  }> | null;
  error: string;
}) {
  if (error) {
    return (
      <div className="p-3 rounded-md border border-red-200 bg-red-50 text-sm text-red-700">{error}</div>
    );
  }
  if (users === null) {
    return <p className="text-sm text-zinc-500 py-16 text-center">Loading users…</p>;
  }
  if (users.length === 0) {
    return (
      <p className="text-sm text-zinc-500 py-16 text-center border border-dashed border-zinc-300 rounded-lg">
        No accounts yet.
      </p>
    );
  }

  const confirmed = users.filter((u) => u.confirmed).length;
  const withSubs = users.filter((u) => u.submissions > 0).length;

  return (
    <div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <StatTile label="Accounts" value={users.length} />
        <StatTile
          label="Email confirmed"
          value={confirmed}
          hint={confirmed < users.length ? `${users.length - confirmed} not confirmed` : "All confirmed"}
          tone={confirmed < users.length ? "attention" : "good"}
        />
        <StatTile label="Have submitted" value={withSubs} />
        <StatTile
          label="Paid placements"
          value={users.reduce((n, u) => n + u.featured, 0)}
        />
      </div>

      <div className="overflow-x-auto border border-zinc-200 rounded-lg">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-zinc-200 bg-zinc-50 text-left">
              <th className="py-2.5 px-4 font-medium text-zinc-700">Account</th>
              <th className="py-2.5 px-4 font-medium text-zinc-700 whitespace-nowrap">Joined</th>
              <th className="py-2.5 px-4 font-medium text-zinc-700 whitespace-nowrap">Last seen</th>
              <th className="py-2.5 px-4 font-medium text-zinc-700 text-right whitespace-nowrap">Listings</th>
              <th className="py-2.5 px-4 font-medium text-zinc-700 text-right whitespace-nowrap">Paid</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b border-zinc-100 last:border-0 align-top">
                <td className="py-3 px-4">
                  <span className="block font-medium text-zinc-950">{u.name || u.email || "(no email)"}</span>
                  {u.name && <span className="block text-xs text-zinc-500">{u.email}</span>}
                  <span className="flex flex-wrap items-center gap-1.5 mt-1">
                    {!u.confirmed && (
                      <span className="text-[10px] uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded-full border bg-amber-50 text-amber-700 border-amber-200">
                        Unconfirmed
                      </span>
                    )}
                    {u.unclaimed > 0 && (
                      <span className="text-[10px] uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded-full border bg-zinc-100 text-zinc-600 border-zinc-200">
                        {u.unclaimed} unclaimed
                      </span>
                    )}
                  </span>
                </td>
                <td className="py-3 px-4 text-zinc-600 whitespace-nowrap">
                  {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : "—"}
                </td>
                <td className="py-3 px-4 text-zinc-600 whitespace-nowrap">
                  {u.lastSignInAt ? new Date(u.lastSignInAt).toLocaleDateString() : "Never"}
                </td>
                <td className="py-3 px-4 text-right tabular-nums text-zinc-950">
                  {u.submissions}
                  {u.published > 0 && (
                    <span className="block text-xs text-zinc-500">{u.published} live</span>
                  )}
                </td>
                <td className="py-3 px-4 text-right tabular-nums text-zinc-950">
                  {u.featured || "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}


/** Mirrors lib/directory-categories slugs for linking out of the admin. */
function categorySlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
