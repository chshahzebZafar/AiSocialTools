import { randomUUID } from "crypto";
import { supabaseAdmin } from "@/lib/supabase";
import { processUpload, MAX_CAPTURE_BYTES } from "@/lib/image-pipeline";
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
  | {
      ok: true;
      url: string;
      imageId: string;
      provider: string;
      /** True when the capture was stored as pending rather than published. */
      held: boolean;
      heldReason: string | null;
    }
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
 * Does this capture look like a bot check rather than the site?
 *
 * Cloudflare and friends serve a real page with HTTP 200, so the fetch
 * succeeds and the image decodes: measured against nine live sites, four of
 * them - ChatGPT, Claude, Perplexity, Leonardo - came back as "Performing
 * security verification" and nothing downstream could tell.
 *
 * The signal that separates them is where the content sits, not how much of
 * it there is. An interstitial is a small centred box in a field of white, so
 * almost every row of the image is empty. A real page spreads content down the
 * viewport even when it is sparse. Measured on those nine: the four block
 * pages covered 0.118-0.221 of rows, while the flattest genuine page (DALL-E,
 * a white article page) covered 0.382. The threshold sits in that gap.
 *
 * Judging by flatness alone would not work - that same DALL-E page is 0.921
 * dominant with 13 distinct colours, flatter than two of the block pages.
 * Dominance is kept only as a backstop for a near-blank capture.
 *
 * Being wrong in the cautious direction costs one glance in the admin; being
 * wrong the other way puts a Cloudflare screenshot on a public listing. So a
 * capture we cannot measure counts as suspect.
 */
const MIN_INK_ROWS = 0.3;
const MAX_DOMINANT = 0.97;

export async function assessCapture(
  webp: Buffer
): Promise<{ suspect: boolean; reason: string | null }> {
  try {
    const sharp = (await import("sharp")).default;
    const W = 120, H = 68;
    const { data } = await sharp(webp)
      .resize(W, H, { fit: "fill" })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    // Quantise to 16 levels a channel so anti-aliasing and JPEG-ish noise do
    // not read as separate colours.
    const bucket = (i: number) =>
      ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);

    const counts = new Map<number, number>();
    for (let i = 0; i < data.length; i += 3) {
      const k = bucket(i);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    let background = 0, top = 0;
    for (const [k, v] of counts) if (v > top) { top = v; background = k; }

    let inkRows = 0;
    for (let y = 0; y < H; y++) {
      let ink = 0;
      for (let x = 0; x < W; x++) if (bucket((y * W + x) * 3) !== background) ink++;
      if (ink > W * 0.02) inkRows++;
    }

    const rows = inkRows / H;
    const dominant = top / (W * H);

    if (rows < MIN_INK_ROWS) {
      return {
        suspect: true,
        reason: `Content fills only ${Math.round(rows * 100)}% of the page height - this is usually a bot check or a cookie wall rather than the site.`,
      };
    }
    if (dominant > MAX_DOMINANT) {
      return {
        suspect: true,
        reason: `${Math.round(dominant * 100)}% of the image is a single flat colour - the page looks blank.`,
      };
    }
    return { suspect: false, reason: null };
  } catch {
    return { suspect: true, reason: "The capture could not be measured, so it is held for review." };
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

  /**
   * One attempt that produced a usable file, and what we think of it.
   */
  type Attempt = {
    provider: string;
    data: Buffer;
    width: number;
    height: number;
    bytes: number;
    verdict: { suspect: boolean; reason: string | null };
  };

  /*
   * Each provider is judged before the next is considered.
   *
   * The loop used to stop at the first provider that returned anything, which
   * sounds right until you look at what a Cloudflare interstitial is: HTTP
   * 200, a valid image, the dimensions we asked for. "Did this provider return
   * an image" cannot tell a bot check from a site, so the first provider
   * always won and the second was never tried - including on every one of the
   * sites where it was the only one that could have helped.
   *
   * A block is usually that provider's network being known to the site rather
   * than the site refusing everyone, so a second provider on different
   * infrastructure is a real second chance. The cost of looking first is one
   * extra re-encode, and only on the captures that were going to be held
   * anyway.
   */
  let chosen: Attempt | null = null;
  let fallback: Attempt | null = null;
  let attempts = 0;

  for (const p of PROVIDERS) {
    const raw = await fetchShot(p, target);
    if (!raw) continue;

    // Through the same pipeline an upload went through: re-encoded to WebP,
    // metadata stripped, dimensions checked. A capture is still a file from
    // the internet and gets no more trust than one a stranger sent us.
    const processed = await processUpload(raw, { maxBytes: MAX_CAPTURE_BYTES });
    if (!processed.ok) continue;

    attempts++;
    const attempt: Attempt = {
      provider: p.name,
      data: processed.image.data,
      width: processed.image.width,
      height: processed.image.height,
      bytes: processed.image.bytes,
      verdict: await assessCapture(processed.image.data),
    };

    if (!attempt.verdict.suspect) {
      chosen = attempt;
      break;
    }
    // Keep the first blocked one. If every provider is blocked we still want a
    // capture on file for the reviewer to look at, rather than nothing.
    fallback ??= attempt;
  }

  const result = chosen ?? fallback;
  if (!result) return { ok: false, reason: "No provider could capture that site." };

  // Worth saying when more than one provider was tried and all were blocked:
  // it tells whoever reads it that a retake is unlikely to change anything.
  const heldReason =
    result.verdict.suspect && attempts > 1
      ? `${result.verdict.reason} Every provider returned the same, so a retake is unlikely to help.`
      : result.verdict.reason;

  const key = opts.slug ? `auto/${opts.slug}` : `auto/${opts.submissionId}`;
  const path = `${key}/${randomUUID()}.webp`;

  const { error: upErr } = await db.storage.from(BUCKET).upload(path, result.data, {
    contentType: "image/webp",
    cacheControl: "31536000",
    upsert: false,
  });
  if (upErr) return { ok: false, reason: "Could not store the capture." };

  const row = await insertImage({
    submissionId: opts.submissionId ?? null,
    slug: opts.slug ?? null,
    storagePath: path,
    width: result.width,
    height: result.height,
    bytes: result.bytes,
    caption: null,
    position: 0,
  });
  if (!row) {
    await db.storage.from(BUCKET).remove([path]);
    return { ok: false, reason: "Could not record the capture." };
  }

  // We chose the URL and the site drew the picture, so most captures need no
  // moderation. The exception is the ones that are not the site at all.
  // The row inserts as 'pending', so holding one back means leaving it alone.
  if (!result.verdict.suspect) await setImageStatus(row.id, "approved");

  return {
    ok: true,
    url: row.url,
    imageId: row.id,
    provider: result.provider,
    held: result.verdict.suspect,
    heldReason,
  };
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
