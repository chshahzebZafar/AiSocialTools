import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, verifySessionToken } from "@/lib/admin-auth";
import { pendingImages, setImageStatus, findImage, deleteImage } from "@/lib/listing-images";

/**
 * The screenshot review queue.
 *
 * The upload pipeline already proved each file is a real image and stripped
 * anything executable out of it. What it could not do is look at the picture,
 * which is the whole reason this exists: these render on public pages that are
 * indexed, and "is this a screenshot of the product" is not a question code can
 * answer.
 *
 * Declining keeps the row and the file so the owner can see what happened and
 * why. Deleting is separate and removes both.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The same cookie session the rest of /admin uses. Deliberately not a separate
// bearer token: a second way in is a second thing to get wrong.
async function requireAdmin(): Promise<NextResponse | null> {
  const jar = await cookies();
  if (!verifySessionToken(jar.get(ADMIN_COOKIE)?.value)) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }
  return null;
}

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;

  const images = await pendingImages();
  return NextResponse.json({ ok: true, images });
}

export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  // One id or many. The queue runs to hundreds after a backfill, and deciding
  // those one request at a time is the kind of work a person gives up halfway
  // through - which leaves the queue in a worse state than not starting.
  const ids = Array.isArray(body.imageIds)
    ? body.imageIds.map((v) => String(v).trim()).filter(Boolean)
    : [String(body.imageId ?? "").trim()].filter(Boolean);
  const action = String(body.action ?? "").trim();
  const note = String(body.note ?? "").trim().slice(0, 200);

  if (ids.length === 0 || !["approve", "decline", "delete"].includes(action)) {
    return NextResponse.json(
      { error: "An image id and a valid action are required." },
      { status: 400 }
    );
  }

  // A ceiling, so one request cannot turn into an unbounded run of storage
  // deletes. The client sends the rest in a second batch.
  const MAX_BATCH = 100;
  if (ids.length > MAX_BATCH) {
    return NextResponse.json(
      { error: `That is ${ids.length} images at once. The limit is ${MAX_BATCH}.` },
      { status: 400 }
    );
  }

  // Many ids: report per-id outcomes rather than failing the whole batch on one
  // bad row. A single missing image should not strand the other ninety-nine.
  if (ids.length > 1) {
    let done = 0;
    const failed: string[] = [];
    for (const id of ids) {
      const img = await findImage(id);
      if (!img) { failed.push(id); continue; }
      const ok =
        action === "delete"
          ? await deleteImage(img.id, img.storagePath)
          : await setImageStatus(
              img.id,
              action === "approve" ? "approved" : "declined",
              note || undefined
            );
      if (ok) done++;
      else failed.push(id);
    }
    return NextResponse.json({ ok: true, done, failed, total: ids.length });
  }

  const imageId = ids[0];

  const image = await findImage(imageId);
  if (!image) {
    return NextResponse.json({ error: "Image not found." }, { status: 404 });
  }

  if (action === "delete") {
    const gone = await deleteImage(image.id, image.storagePath);
    if (!gone) {
      return NextResponse.json({ error: "Could not delete that image." }, { status: 500 });
    }
    return NextResponse.json({ ok: true, deleted: true });
  }

  const ok = await setImageStatus(
    image.id,
    action === "approve" ? "approved" : "declined",
    note || undefined
  );
  if (!ok) {
    return NextResponse.json({ error: "Could not update that image." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, status: action === "approve" ? "approved" : "declined" });
}
