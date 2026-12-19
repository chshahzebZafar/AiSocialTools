import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, verifySessionToken } from "@/lib/admin-auth";
import { supabaseAdmin } from "@/lib/supabase";
import { processUpload, MAX_UPLOAD_BYTES } from "@/lib/image-pipeline";
import {
  BUCKET,
  curatedImages,
  insertImage,
  setImageStatus,
  MAX_IMAGES_PER_LISTING,
} from "@/lib/listing-images";
import { getDirectoryToolBySlug } from "@/lib/ai-directory";

/**
 * Images for curated listings — the ones written up in lib/ai-directory.ts.
 *
 * Curated entries have no submissions row and therefore no owner, so nobody
 * can upload to them through the account route. These are ours: screenshots
 * taken while reviewing the tool. Every one of the 36 written reviews is a
 * curated entry, so without this the homepage carousel of reviewed listings
 * has nothing to show.
 *
 * Uploaded through the same pipeline as an owner's - re-encoded, EXIF
 * stripped, magic bytes checked - because the pipeline is where the file is
 * made safe, and "we uploaded it ourselves" is not a security property.
 *
 * Auto-approved. The approval queue exists to stop a stranger publishing
 * something to an indexed page; an admin uploading through an
 * admin-authenticated route has already made that judgement.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_CAPTION = 140;

async function requireAdmin(): Promise<NextResponse | null> {
  const jar = await cookies();
  if (!verifySessionToken(jar.get(ADMIN_COOKIE)?.value)) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }
  return null;
}

export async function GET(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const slug = new URL(req.url).searchParams.get("slug")?.trim().toLowerCase() ?? "";
  if (!slug) return NextResponse.json({ error: "slug is required." }, { status: 400 });

  return NextResponse.json({
    ok: true,
    images: await curatedImages(slug),
    limit: MAX_IMAGES_PER_LISTING,
  });
}

export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Invalid upload." }, { status: 400 });
  }

  const slug = String(form.get("slug") ?? "").trim().toLowerCase();
  if (!slug || !/^[a-z0-9][a-z0-9-]*$/.test(slug)) {
    return NextResponse.json({ error: "A valid slug is required." }, { status: 400 });
  }

  // Must be a real curated entry. Without this check a typo creates images
  // attached to a slug no page will ever read, which then sit in the bucket
  // costing storage and showing up nowhere.
  if (!getDirectoryToolBySlug(slug)) {
    return NextResponse.json(
      { error: "That is not a curated listing. Owner uploads go through the account route." },
      { status: 404 }
    );
  }

  const existing = await curatedImages(slug);
  const live = existing.filter((i) => i.status !== "declined");
  if (live.length >= MAX_IMAGES_PER_LISTING) {
    return NextResponse.json(
      { error: `This listing already holds ${MAX_IMAGES_PER_LISTING} images.` },
      { status: 409 }
    );
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No image was attached." }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      { error: `Images must be under ${Math.floor(MAX_UPLOAD_BYTES / 1024 / 1024)} MB.` },
      { status: 413 }
    );
  }

  const caption = String(form.get("caption") ?? "").trim().slice(0, MAX_CAPTION);

  const processed = await processUpload(Buffer.from(await file.arrayBuffer()));
  if (!processed.ok) {
    return NextResponse.json({ error: processed.reason }, { status: 400 });
  }

  const db = supabaseAdmin();
  if (!db) {
    return NextResponse.json({ error: "Uploads are unavailable right now." }, { status: 503 });
  }

  // Namespaced under curated/ so the bucket stays legible: a path tells you
  // which kind of row owns it without a database lookup.
  const path = `curated/${slug}/${randomUUID()}.webp`;

  const { error: upErr } = await db.storage.from(BUCKET).upload(path, processed.image.data, {
    contentType: processed.image.contentType,
    cacheControl: "31536000",
    upsert: false,
  });
  if (upErr) {
    return NextResponse.json({ error: "Could not store that image." }, { status: 500 });
  }

  const record = await insertImage({
    slug,
    storagePath: path,
    width: processed.image.width,
    height: processed.image.height,
    bytes: processed.image.bytes,
    caption: caption || null,
    position: live.length,
  });

  if (!record) {
    await db.storage.from(BUCKET).remove([path]);
    return NextResponse.json({ error: "Could not save that image." }, { status: 500 });
  }

  const approved = await setImageStatus(record.id, "approved");
  if (!approved) {
    // The file and row are fine, it just is not live yet. Say so rather than
    // reporting a failure that would tempt a re-upload and leave a duplicate.
    return NextResponse.json({
      ok: true,
      image: record,
      message: "Uploaded, but it still needs approving in the Screenshots queue.",
    });
  }

  return NextResponse.json({
    ok: true,
    image: { ...record, status: "approved" as const },
    message: "Uploaded and published.",
  });
}
