import { supabaseAdmin } from "@/lib/supabase";

/**
 * Reading and writing the screenshot gallery.
 *
 * Every public read goes through approvedImages(), which filters on
 * status = 'approved'. There is deliberately no function that returns images
 * regardless of state to a public caller - the one that does, ownerImages(), is
 * named for who it is for and takes an owner id.
 */

export const BUCKET = "listing-images";

/**
 * One per listing. The tiered slots - one free, four featured - went with the
 * owner uploader: a listing now carries a single screenshot taken from its
 * own site, and the page shows exactly one. A second would be a file nobody
 * ever sees.
 */
export const MAX_IMAGES_PER_LISTING = 1;

export interface ListingImage {
  id: string;
  /**
   * Exactly one of these is set, enforced by a check constraint. A submission
   * id means an owner uploaded it; a slug means we did, for a curated listing
   * that has no owner to upload anything.
   */
  submissionId: string | null;
  slug: string | null;
  storagePath: string;
  url: string;
  width: number;
  height: number;
  bytes: number;
  caption: string | null;
  status: "pending" | "approved" | "declined";
  declineNote: string | null;
  position: number;
  uploadedAt: string;
}

interface Row {
  id: string;
  submission_id: string | null;
  slug: string | null;
  storage_path: string;
  width: number;
  height: number;
  bytes: number;
  caption: string | null;
  status: string;
  decline_note: string | null;
  position: number;
  uploaded_at: string;
}

function publicUrl(path: string): string {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  return `${base}/storage/v1/object/public/${BUCKET}/${path}`;
}

function toImage(r: Row): ListingImage {
  return {
    id: r.id,
    submissionId: r.submission_id,
    slug: r.slug,
    storagePath: r.storage_path,
    url: publicUrl(r.storage_path),
    width: r.width,
    height: r.height,
    bytes: r.bytes,
    caption: r.caption,
    status: (r.status as ListingImage["status"]) ?? "pending",
    declineNote: r.decline_note,
    position: r.position,
    uploadedAt: r.uploaded_at,
  };
}

/**
 * The gallery a visitor sees. Approved only, in the owner's chosen order.
 *
 * Returns [] rather than throwing when the store is unavailable: a tool page
 * that cannot reach Supabase should render without a gallery, not 500. The
 * gallery is an enhancement to the page, never the page itself.
 */
export async function approvedImages(submissionId: string): Promise<ListingImage[]> {
  const db = supabaseAdmin();
  if (!db) return [];
  const { data, error } = await db
    .from("listing_images")
    .select("*")
    .eq("submission_id", submissionId)
    .eq("status", "approved")
    .order("position", { ascending: true });
  if (error || !data) return [];
  return (data as Row[]).map(toImage);
}

/**
 * The gallery for a CURATED listing, which has no submissions row.
 *
 * These are screenshots we took while reviewing the tool, uploaded from
 * /admin. Same approval gate as an owner's, because the same thing is true of
 * both: they render on an indexed public page.
 */
export async function approvedImagesForSlug(slug: string): Promise<ListingImage[]> {
  const db = supabaseAdmin();
  if (!db || !slug) return [];
  const { data, error } = await db
    .from("listing_images")
    .select("*")
    .eq("slug", slug)
    .eq("status", "approved")
    .order("position", { ascending: true });
  if (error || !data) return [];
  return (data as Row[]).map(toImage);
}

/** Approved curated galleries for several slugs at once, keyed by slug. */
/**
 * Every image for these slugs, whatever its status.
 *
 * Distinct from approvedImagesForSlugs on purpose. A public page asks "what may
 * I show", so it wants approved only. The capture backfill asks a different
 * question - "has anyone looked at this listing yet" - and a capture that was
 * held or declined has been looked at. Answering that one with the approved-only
 * list is what made the backfill re-capture every Cloudflare block page on every
 * run, hold it again, and grow the queue without ever making progress.
 */
export async function anyImagesForSlugs(
  slugs: string[]
): Promise<Record<string, ListingImage[]>> {
  const out: Record<string, ListingImage[]> = {};
  const db = supabaseAdmin();
  if (!db || slugs.length === 0) return out;
  const CHUNK = 100;
  for (let i = 0; i < slugs.length; i += CHUNK) {
    const { data, error } = await db
      .from("listing_images")
      .select("*")
      .in("slug", slugs.slice(i, i + CHUNK))
      .order("position", { ascending: true });
    if (error || !data) continue;
    for (const r of data as Row[]) {
      if (r.slug) (out[r.slug] ??= []).push(toImage(r));
    }
  }
  return out;
}

export async function approvedImagesForSlugs(
  slugs: string[]
): Promise<Record<string, ListingImage[]>> {
  const out: Record<string, ListingImage[]> = {};
  const db = supabaseAdmin();
  if (!db || slugs.length === 0) return out;
  const { data, error } = await db
    .from("listing_images")
    .select("*")
    .in("slug", slugs)
    .eq("status", "approved")
    .order("position", { ascending: true });
  if (error || !data) return out;
  for (const r of data as Row[]) {
    if (r.slug) (out[r.slug] ??= []).push(toImage(r));
  }
  return out;
}

/**
 * Every image for several submissions at once, keyed by submission id, in all
 * states - pending, approved and declined.
 *
 * The admin list uses this. Reviewing a tool and the screenshot it sent are
 * the same decision, so they belong on the same card; fetching per row would
 * mean one query per submission on a page of fifty.
 */
export async function imagesForSubmissions(
  ids: string[]
): Promise<Record<string, ListingImage[]>> {
  const out: Record<string, ListingImage[]> = {};
  const db = supabaseAdmin();
  if (!db || ids.length === 0) return out;
  // Chunked: a few hundred ids in one `in` filter makes a URL long enough for
  // PostgREST to reject it.
  const CHUNK = 100;
  for (let i = 0; i < ids.length; i += CHUNK) {
    const { data, error } = await db
      .from("listing_images")
      .select("*")
      .in("submission_id", ids.slice(i, i + CHUNK))
      .order("position", { ascending: true });
    if (error || !data) continue;
    for (const r of data as Row[]) {
      if (r.submission_id) (out[r.submission_id] ??= []).push(toImage(r));
    }
  }
  return out;
}

/** Everything uploaded for a curated slug, including pending and declined. */
export async function curatedImages(slug: string): Promise<ListingImage[]> {
  const db = supabaseAdmin();
  if (!db || !slug) return [];
  const { data, error } = await db
    .from("listing_images")
    .select("*")
    .eq("slug", slug)
    .order("position", { ascending: true });
  if (error || !data) return [];
  return (data as Row[]).map(toImage);
}

/** Approved galleries for several listings at once, keyed by submission id. */
export async function approvedImagesFor(
  submissionIds: string[]
): Promise<Record<string, ListingImage[]>> {
  const out: Record<string, ListingImage[]> = {};
  const db = supabaseAdmin();
  if (!db || submissionIds.length === 0) return out;
  const { data, error } = await db
    .from("listing_images")
    .select("*")
    .in("submission_id", submissionIds)
    .eq("status", "approved")
    .order("position", { ascending: true });
  if (error || !data) return out;
  for (const r of data as Row[]) {
    // submission_id is nullable since 0014 (curated images carry a slug
    // instead), and the query filtered on it, so this is defensive only.
    if (r.submission_id) (out[r.submission_id] ??= []).push(toImage(r));
  }
  return out;
}

/** Everything the owner uploaded, including pending and declined. */
export async function ownerImages(submissionId: string): Promise<ListingImage[]> {
  const db = supabaseAdmin();
  if (!db) return [];
  const { data, error } = await db
    .from("listing_images")
    .select("*")
    .eq("submission_id", submissionId)
    .order("position", { ascending: true });
  if (error || !data) return [];
  return (data as Row[]).map(toImage);
}

/** The reviewer's queue: oldest pending first, across every listing. */
export async function pendingImages(limit = 100): Promise<ListingImage[]> {
  const db = supabaseAdmin();
  if (!db) return [];
  const { data, error } = await db
    .from("listing_images")
    .select("*")
    .eq("status", "pending")
    .order("uploaded_at", { ascending: true })
    .limit(limit);
  if (error || !data) return [];
  return (data as Row[]).map(toImage);
}

export async function insertImage(fields: {
  /** Exactly one of submissionId or slug. */
  submissionId?: string | null;
  slug?: string | null;
  storagePath: string;
  width: number;
  height: number;
  bytes: number;
  caption?: string | null;
  position: number;
}): Promise<ListingImage | null> {
  const db = supabaseAdmin();
  if (!db) return null;
  const { data, error } = await db
    .from("listing_images")
    .insert({
      submission_id: fields.submissionId ?? null,
      slug: fields.slug ?? null,
      storage_path: fields.storagePath,
      width: fields.width,
      height: fields.height,
      bytes: fields.bytes,
      caption: fields.caption ?? null,
      position: fields.position,
    })
    .select("*")
    .single();
  if (error || !data) return null;
  return toImage(data as Row);
}

export async function setImageStatus(
  id: string,
  status: "approved" | "declined",
  declineNote?: string
): Promise<boolean> {
  const db = supabaseAdmin();
  if (!db) return false;
  const { error } = await db
    .from("listing_images")
    .update({
      status,
      decline_note: status === "declined" ? declineNote ?? null : null,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", id);
  return !error;
}

/**
 * Removes an image from both the table and the bucket.
 *
 * Storage first: a row with no file renders a broken image on a public page,
 * while a file with no row is invisible and costs a few KB. If the storage
 * delete fails we stop, leaving the row intact and the gallery consistent.
 */
export async function deleteImage(id: string, storagePath: string): Promise<boolean> {
  const db = supabaseAdmin();
  if (!db) return false;
  const { error: storageErr } = await db.storage.from(BUCKET).remove([storagePath]);
  if (storageErr) return false;
  const { error } = await db.from("listing_images").delete().eq("id", id);
  return !error;
}

export async function findImage(id: string): Promise<ListingImage | null> {
  const db = supabaseAdmin();
  if (!db) return null;
  const { data, error } = await db.from("listing_images").select("*").eq("id", id).single();
  if (error || !data) return null;
  return toImage(data as Row);
}
