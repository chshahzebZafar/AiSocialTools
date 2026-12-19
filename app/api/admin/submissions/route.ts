import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, verifySessionToken } from "@/lib/admin-auth";
import { getDb, SUBMISSIONS, type SubmissionStatus } from "@/lib/firebase-admin";
import { slugify } from "@/lib/directory-live";
import {
  listSubmissions,
  countSubmissions,
  getSubmission,
  updateSubmission,
  submissionsOnSupabase,
} from "@/lib/submission-store";
import { sendDecisionEmail } from "@/lib/submission-emails";
import { aiDirectoryTools } from "@/lib/ai-directory";
import { imagesForSubmissions } from "@/lib/listing-images";

export const runtime = "nodejs";
// Always read live data; an admin inbox must never be served from a cache.
export const dynamic = "force-dynamic";

const STATUSES: SubmissionStatus[] = ["new", "approved", "declined", "spam"];
// Per request, not per table. The caller walks the whole table with `offset`;
// this only bounds how much one response may carry.
const MAX_LIMIT = 500;

async function requireAdmin(): Promise<NextResponse | null> {
  const jar = await cookies();
  if (!verifySessionToken(jar.get(ADMIN_COOKIE)?.value)) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }
  return null;
}

/**
 * GET /api/admin/submissions?limit=200
 *
 * Returns the most recent submissions, newest first.
 *
 * Status and text filtering happen in the browser rather than here. Firestore
 * cannot do substring search at all, and combining a status filter with an
 * ordering would require a composite index — extra setup for no benefit at a
 * few hundred rows.
 */
export async function GET(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const db = getDb();
  if (!db) {
    return NextResponse.json(
      { error: "Storage is not configured. Set FIREBASE_SERVICE_ACCOUNT_JSON." },
      { status: 503 }
    );
  }

  const url = new URL(req.url);
  const limit = Math.min(
    Math.max(Number(url.searchParams.get("limit")) || 200, 1),
    MAX_LIMIT
  );
  const offset = Math.max(Number(url.searchParams.get("offset")) || 0, 0);

  try {
    const [items, total] = await Promise.all([
      listSubmissions(limit, offset),
      countSubmissions(),
    ]);

    // Screenshots ride along with the submissions they belong to, so the admin
    // can approve a tool and its image in one place instead of hunting through
    // a separate queue. One batched query per page, not one per row.
    const images = await imagesForSubmissions(items.map((i) => String(i.id)));

    return NextResponse.json({
      ok: true,
      count: items.length,
      total,
      offset,
      limit,
      // Named so a zero count can be diagnosed without guessing which store
      // answered - the same instrumentation that found the Firestore quota.
      source: submissionsOnSupabase() ? "supabase" : "firestore",
      items: items.map((i) => ({ ...i, images: images[String(i.id)] ?? [] })),
    });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("[admin] failed to read submissions:", err);
    return NextResponse.json({ error: "Could not read submissions." }, { status: 500 });
  }
}

/** PATCH /api/admin/submissions — update status, notes or paid placement. */
export async function PATCH(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const db = getDb();
  if (!db) {
    return NextResponse.json({ error: "Storage is not configured." }, { status: 503 });
  }

  let body: {
    id?: string;
    status?: string;
    notes?: string;
    sponsored?: boolean;
    sponsoredUntil?: string;
    sponsoredLifetime?: boolean;
    sponsorshipNote?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  if (!body.id || typeof body.id !== "string") {
    return NextResponse.json({ error: "id is required." }, { status: 400 });
  }

  const update: Record<string, unknown> = { reviewedAt: new Date().toISOString() };
  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status as SubmissionStatus)) {
      return NextResponse.json(
        { error: `status must be one of: ${STATUSES.join(", ")}` },
        { status: 400 }
      );
    }
    update.status = body.status;
  }
  if (body.notes !== undefined) {
    if (typeof body.notes !== "string" || body.notes.length > 5000) {
      return NextResponse.json({ error: "notes must be a string under 5000 chars." }, { status: 400 });
    }
    update.notes = body.notes;
  }

  // Paid placement, sold manually. Validated here rather than trusted from the
  // form: a bad date would otherwise store a placement that either never shows
  // or never expires, and neither failure is visible until someone complains.
  if (body.sponsored !== undefined) {
    if (typeof body.sponsored !== "boolean") {
      return NextResponse.json({ error: "sponsored must be true or false." }, { status: 400 });
    }
    update.sponsored = body.sponsored;
  }
  if (body.sponsoredUntil !== undefined) {
    const raw = body.sponsoredUntil;
    if (raw === "") {
      update.sponsoredUntil = "";
    } else if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      return NextResponse.json(
        { error: "sponsoredUntil must be a YYYY-MM-DD date." },
        { status: 400 }
      );
    } else if (!Number.isFinite(Date.parse(`${raw}T00:00:00Z`))) {
      return NextResponse.json({ error: "sponsoredUntil is not a real date." }, { status: 400 });
    } else {
      update.sponsoredUntil = raw;
    }
  }
  if (body.sponsoredLifetime !== undefined) {
    if (typeof body.sponsoredLifetime !== "boolean") {
      return NextResponse.json({ error: "sponsoredLifetime must be true or false." }, { status: 400 });
    }
    update.sponsoredLifetime = body.sponsoredLifetime;
  }
  if (body.sponsorshipNote !== undefined) {
    if (typeof body.sponsorshipNote !== "string" || body.sponsorshipNote.length > 2000) {
      return NextResponse.json(
        { error: "sponsorshipNote must be a string under 2000 chars." },
        { status: 400 }
      );
    }
    update.sponsorshipNote = body.sponsorshipNote;
  }

  // Turning a placement on without an end date would run forever. Reject it
  // rather than inventing a date on the admin's behalf.
  if (update.sponsored === true) {
    const lifetime = update.sponsoredLifetime === true;
    const until =
      typeof update.sponsoredUntil === "string" ? update.sponsoredUntil : undefined;
    if (!lifetime && (until === undefined || until === "")) {
      return NextResponse.json(
        { error: "A sponsored listing needs an end date." },
        { status: 400 }
      );
    }
  }

  try {
    // Read once, up front: the slug assignment below needs it, and so does
    // deciding whether this is a real decision or the same button pressed
    // twice. Without the "before" state a second click would send a second
    // email saying the same thing.
    const data = await getSubmission(body.id);

    // Approving publishes the tool, so it needs a stable slug. Assigned once,
    // on first approval, and kept afterwards so a published URL never moves.
    // Curated entries own their slugs, so a clash gets a suffix rather than
    // shadowing the code file.
    if (update.status === "approved" && data && !data.slug) {
      const base = slugify(String(data.name ?? "")) || body.id.toLowerCase();
      const taken = new Set(aiDirectoryTools.map((t) => t.slug));
      let slug = base;
      let n = 2;
      while (taken.has(slug)) slug = `${base}-${n++}`;
      update.slug = slug;
    }

    // Tell the submitter, once, when the decision actually changes. The guard
    // is the status we last emailed about rather than the previous status:
    // approved -> declined -> approved is two genuine decisions to communicate,
    // but approved -> approved is not.
    const newStatus = typeof update.status === "string" ? update.status : "";
    const shouldNotify =
      !!data &&
      (newStatus === "approved" || newStatus === "declined") &&
      data.notifiedStatus !== newStatus;

    await updateSubmission(body.id, update);

    if (shouldNotify && data) {
      const outcome = await sendDecisionEmail(newStatus, {
        to: String(data.submitterEmail ?? ""),
        toolName: String(data.name ?? "your tool"),
        reference: String(data.reference ?? body.id),
        slug: String(update.slug ?? data.slug ?? ""),
      });
      // Recorded only on success, so a provider outage leaves it retryable
      // rather than marking someone as told when they were not. Written
      // separately from the main update: the decision is already saved and
      // must not be rolled back because a bookkeeping write failed.
      if (outcome === "sent") {
        await updateSubmission(body.id, {
          notifiedStatus: newStatus,
          notifiedAt: new Date().toISOString(),
        }).catch(() => {});
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("[admin] failed to update submission:", err);
    return NextResponse.json({ error: "Could not update submission." }, { status: 500 });
  }
}
