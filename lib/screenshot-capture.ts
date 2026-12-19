import { randomUUID } from "crypto";
import { supabaseAdmin } from "@/lib/supabase";
import { processUpload } from "@/lib/image-pipeline";
import { BUCKET, insertImage, setImageStatus } from "@/lib/listing-images";

/**
 * Screenshots, taken from the listing's own URL rather than uploaded.
 *
 * Owners used to upload these. Almost nobody did, and the ones who did sent
 * logos and marketing banners rather than the interface, which is the one
 * thing a visitor cannot get from the description. Capturing the site itself
 * gives every listing a picture of the actual product, with nothing to
 * moderate: the only thing it can show is what the site shows.
 *
 * We capture once and keep our own copy. Hotlinking a free service would mean
 * its rate limit, its uptime and its latency sitting in front of every page
 * view - and a service that disappears taking every screenshot with it.
 *
 * Two providers, tried in order. Both were checked by hand: neither
 * watermarks a free capture and neither needs an account.
 */

/** 16:9, which is the shape the listing page reserves for it. */
const SHOT_WIDTH = 1280;
const SHOT_HEIGHT = 720;

/** A slow site must not hold a request open indefinitely. */
const CAPTURE_TIMEOUT_MS = 30_000;

type Provider = { name: string; url: (target: string) => string };

const PROVIDERS: Provider[] = [
  {
    name: "thum.io",
    url: (t) => `https://image.thum.io/get/width/${SHOT_WIDTH}/crop/${SHOT_HEIGHT}/${t}`,
  },
  {
    name: "microlink",
    url: (t) =>
      `https://api.microlink.io/?url=${encodeURIComponent(t)}&screenshot=true&meta=false&embed=screenshot.url`,
  },
];

export type CaptureResult =
  | { ok: true; url: string; imageId: string; provider: string }
  | { ok: false; reason: string };

/** Only ever point a capture service at a public http(s) address. */
function normaliseTarget(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  // Nothing private: the provider fetches this, but a listing pointing at a
  // local address is broken data either way and worth refusing outright.
  const h = u.hostname.toLowerCase();
  if (
    h === "localhost" ||
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    /^\d+\.\d+\.\d+\.\d+$/.test(h)
  ) {
    return null;
  }
  return u.toString();
}

async function fetchShot(provider: Provider, target: string): Promise<Buffer | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CAPTURE_TIMEOUT_MS);
  try {
    const res = await fetch(provider.url(target), {
      signal: controller.signal,
      redirect: "follow",
      // A generic client name. The listing's own details are not theirs to log.
      headers: { "User-Agent": "Mozilla/5.0 (compatible; screenshot-fetcher)" },
    });
    if (!res.ok) return null;
    const type = res.headers.get("content-type") || "";
    if (!type.startsWith("image/")) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Capture one listing and store the result.
 *
 * `submissionId` for a listing somebody submitted, `slug` for a curated one -
 * the same either/or the listing_images table already enforces.
 */
export async function captureListingShot(opts: {
  targetUrl: string;
  submissionId?: string | null;
  slug?: string | null;
}): Promise<CaptureResult> {
  const db = supabaseAdmin();
  if (!db) return { ok: false, reason: "Storage is not configured." };

  const target = normaliseTarget(opts.targetUrl);
  if (!target) return { ok: false, reason: "That listing has no usable public URL." };

  let raw: Buffer | null = null;
  let used = "";
  for (const p of PROVIDERS) {
    raw = await fetchShot(p, target);
    if (raw) {
      used = p.name;
      break;
    }
  }
  if (!raw) return { ok: false, reason: "No provider could capture that site." };

  // Through the same pipeline an upload went through: re-encoded to WebP,
  // metadata stripped, dimensions checked. A capture is still a file from the
  // internet and gets no more trust than one a stranger sent us.
  const processed = await processUpload(raw);
  if (!processed.ok) return { ok: false, reason: processed.reason };

  const key = opts.slug ? `auto/${opts.slug}` : `auto/${opts.submissionId}`;
  const path = `${key}/${randomUUID()}.webp`;

  const { error: upErr } = await db.storage.from(BUCKET).upload(path, processed.image.data, {
    contentType: "image/webp",
    cacheControl: "31536000",
    upsert: false,
  });
  if (upErr) return { ok: false, reason: "Could not store the capture." };

  const row = await insertImage({
    submissionId: opts.submissionId ?? null,
    slug: opts.slug ?? null,
    storagePath: path,
    width: processed.image.width,
    height: processed.image.height,
    bytes: processed.image.bytes,
    caption: null,
    position: 0,
  });
  if (!row) {
    await db.storage.from(BUCKET).remove([path]);
    return { ok: false, reason: "Could not record the capture." };
  }

  // Nothing to moderate: we chose the URL and the site drew the picture.
  await setImageStatus(row.id, "approved");

  return { ok: true, url: row.url, imageId: row.id, provider: used };
}

/**
 * Drop whatever images a listing already has.
 *
 * Re-capturing replaces rather than accumulates - a listing has one
 * screenshot, and a site that redesigns should not leave the old one behind.
 */
export async function clearListingShots(opts: {
  submissionId?: string | null;
  slug?: string | null;
}): Promise<void> {
  const db = supabaseAdmin();
  if (!db) return;
  const column = opts.slug ? "slug" : "submission_id";
  const value = opts.slug ?? opts.submissionId;
  if (!value) return;

  const { data } = await db.from("listing_images").select("id,storage_path").eq(column, value);
  const rows = (data ?? []) as Array<{ id: string; storage_path: string }>;
  if (!rows.length) return;

  await db.storage.from(BUCKET).remove(rows.map((r) => r.storage_path));
  await db
    .from("listing_images")
    .delete()
    .in(
      "id",
      rows.map((r) => r.id)
    );
}
