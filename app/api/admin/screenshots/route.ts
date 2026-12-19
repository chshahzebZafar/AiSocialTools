import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, verifySessionToken } from "@/lib/admin-auth";
import { listSubmissions } from "@/lib/submission-store";
import { imagesForSubmissions, approvedImagesForSlugs, pendingImages } from "@/lib/listing-images";
import { aiDirectoryTools } from "@/lib/ai-directory";
import { captureListingShot, clearListingShots } from "@/lib/screenshot-capture";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Taking listing screenshots.
 *
 * One at a time for a single listing, or a batch to fill in the ones that
 * have none. Batches are small and spaced out: the capture services are free
 * and we would rather take a week over the backlog than get blocked on the
 * first afternoon.
 */

/** Listings per backfill call. The caller repeats until `remaining` is 0. */
const BATCH = 10;
/** Between captures in a batch. */
const SPACING_MS = 1200;

/**
 * Every listing that should have a screenshot, from both halves of the
 * directory.
 *
 * Curated entries live in a file and have no submissions row, so their images
 * are keyed by slug rather than by id. Leaving them out would have meant the
 * 214 tools that lead the directory - the ones with hand-written reviews -
 * being the only ones with no picture.
 */
type Target = { key: string; name: string; url: string; bySlug: boolean };

async function missingTargets(): Promise<Target[]> {
  const rows = await listSubmissions(1000, 0);
  const approved = rows.filter((s) => s.status === "approved" && s.url);
  const haveShot = await imagesForSubmissions(approved.map((s) => String(s.id)));

  const curated = aiDirectoryTools.filter((t) => t.approved !== false && t.url && !t.submissionId);
  const haveSlugShot = await approvedImagesForSlugs(curated.map((t) => t.slug));

  return [
    ...curated
      .filter((t) => !(haveSlugShot[t.slug] ?? []).length)
      .map((t) => ({ key: t.slug, name: t.name, url: t.url, bySlug: true })),
    ...approved
      .filter((s) => !(haveShot[String(s.id)] ?? []).length)
      .map((s) => ({ key: String(s.id), name: s.name, url: s.url, bySlug: false })),
  ];
}

async function requireAdmin(): Promise<NextResponse | null> {
  const jar = await cookies();
  if (!verifySessionToken(jar.get(ADMIN_COOKIE)?.value)) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }
  return null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const mode = String(body.mode ?? "one");

  // ── One listing, on demand ──────────────────────────────────────────────
  if (mode === "one") {
    const id = String(body.id ?? "").trim();
    const url = String(body.url ?? "").trim();
    if (!id || !url) {
      return NextResponse.json({ error: "id and url are required." }, { status: 400 });
    }
    // A re-capture replaces; a listing carries one screenshot.
    await clearListingShots({ submissionId: id });
    const result = await captureListingShot({ targetUrl: url, submissionId: id });
    if (!result.ok) return NextResponse.json({ error: result.reason }, { status: 422 });
    return NextResponse.json({
      ok: true,
      image: {
        id: result.imageId,
        url: result.url,
        status: result.held ? "pending" : "approved",
      },
      held: result.held,
      heldReason: result.heldReason,
    });
  }

  // ── Fill in whatever has none ───────────────────────────────────────────
  if (mode === "backfill") {
    const missing = await missingTargets();
    const slice = missing.slice(0, BATCH);
    const results: Array<{
      key: string;
      name: string;
      ok: boolean;
      held?: boolean;
      reason?: string;
    }> = [];

    for (const [i, t] of slice.entries()) {
      if (i > 0) await sleep(SPACING_MS);
      const r = await captureListingShot({
        targetUrl: t.url,
        submissionId: t.bySlug ? null : t.key,
        slug: t.bySlug ? t.key : null,
      });
      results.push({
        key: t.key,
        name: t.name,
        ok: r.ok,
        held: r.ok ? r.held : undefined,
        reason: r.ok ? r.heldReason ?? undefined : r.reason,
      });
    }

    return NextResponse.json({
      ok: true,
      // Captured and published vs captured but held back for a look.
      captured: results.filter((r) => r.ok && !r.held).length,
      held: results.filter((r) => r.ok && r.held).length,
      failed: results.filter((r) => !r.ok).length,
      // What is left after this batch, so the caller knows to come back.
      remaining: Math.max(0, missing.length - slice.length),
      results,
    });
  }

  return NextResponse.json({ error: "Unknown mode." }, { status: 400 });
}

/** How many approved listings still have no screenshot. */
export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;

  const [missing, pending] = await Promise.all([missingTargets(), pendingImages(500)]);
  return NextResponse.json({
    ok: true,
    missing: missing.length,
    // Captures that did not look like the site and are waiting on a human.
    held: pending.length,
  });
}
