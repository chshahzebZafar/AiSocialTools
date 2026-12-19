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
  /** Screenshots this listing uploaded, in every state. Sent with the row. */
  images?: AdminImage[];
}

interface AdminImage {
  id: string;
  url: string;
  width: number;
  height: number;
  bytes: number;
  caption: string | null;
  status: "pending" | "approved" | "declined";
  uploadedAt: string;
}

type SortKey = "newest" | "oldest" | "name" | "status" | "images";

const SORTS: { key: SortKey; label: string }[] = [
  { key: "newest", label: "Newest" },
  { key: "oldest", label: "Oldest" },
  { key: "name", label: "Name" },
  { key: "status", label: "Status" },
  { key: "images", label: "Most images" },
];

/** Rows drawn at once. The list is long; the DOM does not need all of it. */
const PAGE_SIZE = 50;
/** Rows per request while walking the table. Bounded by the API at 500. */
const FETCH_PAGE = 250;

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
  const [sortBy, setSortBy] = useState<SortKey>("newest");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(0);
  const [loadingAll, setLoadingAll] = useState(false);
  const [imgBusy, setImgBusy] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [shotBusy, setShotBusy] = useState<string | null>(null);
  const [backfill, setBackfill] = useState<{
    missing: number;
    running: boolean;
    note: string;
  }>({ missing: -1, running: false, note: "" });

  /**
   * Walks the whole table rather than taking the first page.
   *
   * The old call asked for 500 and stopped there, which was not a display
   * limit: everything past the 500th row was invisible to the person meant to
   * be moderating it. Counts, search and bulk actions all work across the full
   * set, so the full set has to be here; rendering is paged separately.
   *
   * Rows land as each page arrives, so a long list fills in rather than
   * showing nothing until the end.
   */
  const load = useCallback(async () => {
    setLoadError("");
    setLoadingAll(true);
    try {
      const all: Submission[] = [];
      for (let offset = 0; ; offset += FETCH_PAGE) {
        const res = await fetch(
          `/api/admin/submissions?limit=${FETCH_PAGE}&offset=${offset}`,
          { cache: "no-store" }
        );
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
        const batch: Submission[] = data.items || [];
        all.push(...batch);
        setAuthed(true);
        setItems([...all]);
        // Stop on a short page as well as on the count, so a wrong total
        // cannot spin this forever.
        if (!batch.length || all.length >= (Number(data.total) || all.length)) break;
      }
    } finally {
      setLoadingAll(false);
    }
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
   * Sets the same status on every selected row.
   *
   * Rows that saved keep the new status; only the ones that failed roll back,
   * because throwing away work that succeeded to keep the code simple would
   * mean redoing it by hand.
   */
  async function bulkStatus(status: Status) {
    const ids = [...selected];
    if (!ids.length) return;
    setBulkBusy(true);
    const before = items;
    setItems((prev) => prev.map((s) => (selected.has(s.id) ? { ...s, status } : s)));
    const settled = await Promise.all(
      ids.map(async (id) => ({
        id,
        ok: await fetch("/api/admin/submissions", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, status }),
        })
          .then((r) => r.ok)
          .catch(() => false),
      }))
    );
    const bad = new Set(settled.filter((r) => !r.ok).map((r) => r.id));
    if (bad.size) {
      setItems((prev) =>
        prev.map((s) => (bad.has(s.id) ? before.find((b) => b.id === s.id) ?? s : s))
      );
      setLoadError(`${bad.size} of ${ids.length} could not be updated.`);
    }
    setSelected(new Set());
    setBulkBusy(false);
  }

  /**
   * Take (or retake) a listing's screenshot from its own URL.
   *
   * A retake replaces: a listing carries one screenshot, and a site that has
   * been redesigned should not leave the old one behind.
   */
  async function captureShot(id: string, url: string) {
    setShotBusy(id);
    const res = await fetch("/api/admin/screenshots", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "one", id, url }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.image) {
      setItems((prev) =>
        prev.map((s) =>
          s.id === id
            ? {
                ...s,
                images: [
                  {
                    id: data.image.id,
                    url: data.image.url,
                    width: 0,
                    height: 0,
                    bytes: 0,
                    caption: null,
                    status: (data.image.status || "approved") as "approved" | "pending",
                    uploadedAt: new Date().toISOString(),
                  },
                ],
              }
            : s
        )
      );
      if (data.held) {
        setLoadError(
          `Captured, but held for review: ${data.heldReason || "it did not look like the site."}`
        );
      } else {
        setLoadError("");
      }
    } else {
      setLoadError(data.error || "Could not capture that site.");
    }
    setShotBusy(null);
  }

  /** How many approved listings still have no screenshot. */
  const loadBackfillCount = useCallback(async () => {
    const res = await fetch("/api/admin/screenshots", { cache: "no-store" });
    if (!res.ok) return;
    const d = await res.json().catch(() => ({}));
    setBackfill((b) => ({ ...b, missing: Number(d.missing) || 0 }));
  }, []);

  useEffect(() => {
    if (authed) void loadBackfillCount();
  }, [authed, loadBackfillCount]);

  /**
   * Work through the listings with no screenshot, a few at a time.
   *
   * The capture services are free and we would rather take a while over the
   * backlog than be blocked partway through it, so each round is small and
   * the server spaces the captures inside it.
   */
  async function runBackfill() {
    setBackfill((b) => ({ ...b, running: true, note: "Capturing…" }));
    let done = 0;
    let heldTotal = 0;
    for (;;) {
      const res = await fetch("/api/admin/screenshots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "backfill" }),
      });
      if (!res.ok) {
        setBackfill((b) => ({ ...b, running: false, note: "That round failed." }));
        return;
      }
      const d = await res.json().catch(() => ({}));
      done += Number(d.captured) || 0;
      heldTotal += Number(d.held) || 0;
      setBackfill({
        missing: Number(d.remaining) || 0,
        running: true,
        note: `${done} published, ${heldTotal} held for review, ${d.remaining} to go`,
      });
      if (!d.remaining || (!d.captured && !d.failed)) break;
    }
    setBackfill((b) => ({
      ...b,
      running: false,
      note: heldTotal
        ? `Done. ${done} published, ${heldTotal} held for you to check below.`
        : `Done. ${done} published.`,
    }));
    await load();
  }

  /** Delete one screenshot. */
  async function imageAct(imageId: string, action: "approve" | "decline" | "delete") {
    if (action === "delete" && !window.confirm("Delete this image permanently?")) return;
    setImgBusy(imageId);
    const res = await fetch("/api/admin/images", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageId, action }),
    });
    if (res.ok) {
      setItems((prev) =>
        prev.map((s) => ({
          ...s,
          images:
            action === "delete"
              ? (s.images ?? []).filter((i) => i.id !== imageId)
              : (s.images ?? []).map((i) =>
                  i.id === imageId
                    ? { ...i, status: action === "approve" ? "approved" : "declined" }
                    : i
                ),
        }))
      );
    } else {
      const d = await res.json().catch(() => ({}));
      setLoadError(d.error || "Could not update that image.");
    }
    setImgBusy(null);
  }

  /**
   * Dashboard figures. Derived from the rows already loaded rather than
   * fetched separately.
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

  const sorted = useMemo(() => {
    const arr = [...visible];
    const by = {
      newest: (a: Submission, b: Submission) =>
        (b.submittedAt || "").localeCompare(a.submittedAt || ""),
      oldest: (a: Submission, b: Submission) =>
        (a.submittedAt || "").localeCompare(b.submittedAt || ""),
      name: (a: Submission, b: Submission) =>
        (a.name || "").localeCompare(b.name || "", undefined, { sensitivity: "base" }),
      status: (a: Submission, b: Submission) =>
        (a.status || "new").localeCompare(b.status || "new"),
      images: (a: Submission, b: Submission) =>
        (b.images?.length || 0) - (a.images?.length || 0),
    }[sortBy];
    return arr.sort(by);
  }, [visible, sortBy]);

  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const pageSafe = Math.min(page, pageCount - 1);
  const paged = sorted.slice(pageSafe * PAGE_SIZE, pageSafe * PAGE_SIZE + PAGE_SIZE);

  // Narrowing the list invalidates whatever page you were on.
  useEffect(() => {
    setPage(0);
  }, [filter, plan, search, sortBy]);

  /** Selection follows what you can see: never act on a hidden row. */
  const pageIds = paged.map((s) => s.id);
  const allOnPageSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(id));
  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function togglePage() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allOnPageSelected) for (const id of pageIds) next.delete(id);
      else for (const id of pageIds) next.add(id);
      return next;
    });
  }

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

      {/* Screenshots are taken from each listing's own site. This is the
          backlog of approved listings that have not had one yet. */}
      {backfill.missing > 0 && (
        <div className="flex flex-wrap items-center gap-3 mb-3 p-3 rounded-lg border border-amber-200 bg-amber-50 text-sm">
          <span className="text-amber-900">
            <strong className="tabular-nums">{backfill.missing}</strong> approved
            {backfill.missing === 1 ? " listing has" : " listings have"} no screenshot.
          </span>
          <button
            onClick={() => void runBackfill()}
            disabled={backfill.running}
            className="h-7 px-2.5 text-xs font-medium rounded-md bg-zinc-950 text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            {backfill.running ? "Capturing\u2026" : "Capture them"}
          </button>
          {backfill.note && (
            <span className="text-xs text-amber-800 tabular-nums">{backfill.note}</span>
          )}
        </div>
      )}

      {/* Sort, selection and how much of the list you are looking at. */}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <span className="text-xs uppercase tracking-wider text-zinc-400">Sort</span>
        {SORTS.map((o) => (
          <button
            key={o.key}
            onClick={() => setSortBy(o.key)}
            aria-pressed={sortBy === o.key}
            className={`h-7 px-2.5 text-xs font-medium rounded-md border transition-colors ${
              sortBy === o.key
                ? "bg-zinc-950 text-white border-zinc-950"
                : "bg-white text-zinc-700 border-zinc-300 hover:border-zinc-400"
            }`}
          >
            {o.label}
          </button>
        ))}

        <span className="ml-auto text-xs text-zinc-500 tabular-nums">
          {sorted.length === 0
            ? "No rows"
            : `${pageSafe * PAGE_SIZE + 1}\u2013${pageSafe * PAGE_SIZE + paged.length} of ${sorted.length}`}
          {loadingAll && " \u00b7 still loading\u2026"}
        </span>
      </div>

      {/* Bulk actions. Only ever act on rows you can currently see. */}
      {sorted.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-3 text-sm">
          <label className="inline-flex items-center gap-2 text-zinc-600">
            <input
              type="checkbox"
              checked={allOnPageSelected}
              onChange={togglePage}
              className="w-4 h-4 accent-zinc-900"
            />
            Select page
          </label>
          {selected.size > 0 && (
            <>
              <span className="text-zinc-500 tabular-nums">{selected.size} selected</span>
              {STATUSES.map((st) => (
                <button
                  key={st}
                  onClick={() => void bulkStatus(st)}
                  disabled={bulkBusy}
                  className="h-7 px-2.5 text-xs font-medium rounded-md border border-zinc-300 bg-white hover:border-zinc-400 disabled:opacity-50"
                >
                  Mark {st}
                </button>
              ))}
              <button
                onClick={() => setSelected(new Set())}
                className="h-7 px-2.5 text-xs rounded-md text-zinc-500 hover:text-zinc-800"
              >
                Clear
              </button>
            </>
          )}
        </div>
      )}

      {sorted.length === 0 ? (
        <p className="text-sm text-zinc-500 py-16 text-center border border-dashed border-zinc-300 rounded-lg">
          Nothing here.
        </p>
      ) : (
        <div className="space-y-2">
          {paged.map((s) => {
            const status = (s.status || "new") as Status;
            const open = openId === s.id;
            return (
              <div key={s.id} className="bg-white border border-zinc-200 rounded-lg">
                {/* The checkbox sits outside the disclosure button: a control
                    inside a button cannot be clicked without also toggling it. */}
                <div className="flex items-start">
                <label className="pl-4 pt-4 shrink-0 cursor-pointer" aria-label={`Select ${s.name || "listing"}`}>
                  <input
                    type="checkbox"
                    checked={selected.has(s.id)}
                    onChange={() => toggleOne(s.id)}
                    className="w-4 h-4 accent-zinc-900 align-middle"
                  />
                </label>
                <button
                  onClick={() => setOpenId(open ? null : s.id)}
                  className="flex-1 min-w-0 text-left p-4 flex items-start gap-3"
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
                  {(s.images?.length ?? 0) > 0 && (
                    <span
                      className={`text-[10px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap ${
                        s.images!.some((i) => i.status === "pending")
                          ? "bg-amber-50 text-amber-700 border-amber-200"
                          : "bg-zinc-50 text-zinc-500 border-zinc-200"
                      }`}
                    >
                      {s.images!.some((i) => i.status === "pending") ? "pending" : "shot"}
                    </span>
                  )}
                  <span className="text-xs text-zinc-400 whitespace-nowrap">
                    {s.submittedAt ? new Date(s.submittedAt).toLocaleDateString() : ""}
                  </span>
                </button>
                </div>

                {open && (
                  <div className="border-t border-zinc-200 p-4 space-y-4 text-sm">
                    {/* Screenshots, on the card rather than in a queue of their
                        own. Judging a tool and judging the picture it sent are
                        the same decision, and splitting them across two tabs
                        meant doing the same triage twice. */}
                    {(s.images?.length ?? 0) === 0 && (
                      <div className="rounded-md border border-dashed border-zinc-300 p-3 flex items-center gap-3">
                        <p className="text-zinc-500 text-xs flex-1">
                          No screenshot yet. We take it from the listing&rsquo;s own URL.
                        </p>
                        <button
                          onClick={() => void captureShot(s.id, s.url || "")}
                          disabled={shotBusy === s.id || !s.url}
                          className="h-7 px-2.5 text-xs font-medium rounded-md bg-zinc-950 text-white hover:bg-zinc-800 disabled:opacity-50"
                        >
                          {shotBusy === s.id ? "Capturing\u2026" : "Capture now"}
                        </button>
                      </div>
                    )}

                    {(s.images?.length ?? 0) > 0 && (
                      <div>
                        <p className="font-medium text-zinc-700 mb-2">
                          Screenshot
                        </p>
                        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {s.images!.map((img) => (
                            <li
                              key={img.id}
                              className="rounded-lg border border-zinc-200 overflow-hidden"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={img.url}
                                alt={img.caption || "Listing screenshot"}
                                className="w-full h-auto bg-zinc-50 block"
                              />
                              <div className="p-3">
                                <div className="flex items-center gap-2 mb-1.5">
                                  <span
                                    className={`text-[10px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded-full border ${
                                      img.status === "approved"
                                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                        : img.status === "declined"
                                          ? "bg-red-50 text-red-700 border-red-200"
                                          : "bg-amber-50 text-amber-700 border-amber-200"
                                    }`}
                                  >
                                    {img.status}
                                  </span>
                                  <span className="text-xs text-zinc-400 tabular-nums">
                                    {img.width}&times;{img.height} &middot;{" "}
                                    {(img.bytes / 1024).toFixed(0)} KB
                                  </span>
                                </div>
                                {img.status === "pending" && (
                                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1.5 mb-2">
                                    This did not look like the site - often a bot check or
                                    cookie wall. It stays off the listing until you say otherwise.
                                  </p>
                                )}
                                {img.caption && (
                                  <p className="text-xs text-zinc-600 mb-2">{img.caption}</p>
                                )}
                                <div className="flex items-center gap-2">
                                  {img.status === "pending" && (
                                    <button
                                      onClick={() => void imageAct(img.id, "approve")}
                                      disabled={imgBusy === img.id}
                                      className="h-7 px-2.5 text-xs font-medium rounded-md bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                                    >
                                      Looks right
                                    </button>
                                  )}
                                  <button
                                    onClick={() => void captureShot(s.id, s.url || "")}
                                    disabled={shotBusy === s.id || !s.url}
                                    className="h-7 px-2.5 text-xs font-medium rounded-md bg-zinc-950 text-white hover:bg-zinc-800 disabled:opacity-50"
                                  >
                                    {shotBusy === s.id ? "Capturing\u2026" : "Retake"}
                                  </button>
                                  <button
                                    onClick={() => void imageAct(img.id, "delete")}
                                    disabled={imgBusy === img.id}
                                    className="h-7 px-2 text-xs rounded-md border border-zinc-300 text-zinc-500 hover:text-red-600 hover:border-red-300 disabled:opacity-50 ml-auto"
                                  >
                                    Delete
                                  </button>
                                </div>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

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

      {pageCount > 1 && (
        <div className="flex items-center justify-between gap-3 mt-4">
          <button
            onClick={() => setPage((n) => Math.max(0, n - 1))}
            disabled={pageSafe === 0}
            className="h-8 px-3 text-sm rounded-md border border-zinc-300 bg-white hover:border-zinc-400 disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-xs text-zinc-500 tabular-nums">
            Page {pageSafe + 1} of {pageCount}
          </span>
          <button
            onClick={() => setPage((n) => Math.min(pageCount - 1, n + 1))}
            disabled={pageSafe >= pageCount - 1}
            className="h-8 px-3 text-sm rounded-md border border-zinc-300 bg-white hover:border-zinc-400 disabled:opacity-40"
          >
            Next
          </button>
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
