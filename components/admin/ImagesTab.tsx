"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, X, Trash2, Loader2 } from "lucide-react";
import type { ListingImage } from "@/lib/listing-images";

/**
 * The screenshot review queue.
 *
 * The upload pipeline has already proved every file here is a real image with
 * nothing executable left in it. The only question left is the one no code can
 * answer: does this picture belong on a public page. So the job here is to look
 * at the image, large enough to actually see it, and say yes or no.
 *
 * Decline keeps the file and shows the owner the reason. Delete removes it for
 * good, and is the right choice only for something that should not sit in
 * storage at all.
 */
import { CuratedImageUpload } from "@/components/admin/CuratedImageUpload";

export function ImagesTab() {
  const [images, setImages] = useState<ListingImage[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/images", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not load the queue.");
        return;
      }
      setImages(data.images ?? []);
      setError("");
    } catch {
      setError("Could not load the queue.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(imageId: string, action: "approve" | "decline" | "delete") {
    let note = "";
    if (action === "decline") {
      // The owner sees this, so it should say something they can act on.
      note = window.prompt("Why? (shown to the listing owner)") ?? "";
      if (note === null) return;
    }
    if (action === "delete" && !window.confirm("Delete this image permanently?")) return;

    setBusy(imageId);
    try {
      const res = await fetch("/api/admin/images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageId, action, note }),
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "That did not work.");
        return;
      }
      setImages((prev) => prev.filter((i) => i.id !== imageId));
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(imageId);
        return next;
      });
    } catch {
      setError("That did not work.");
    } finally {
      setBusy(null);
    }
  }

  /**
   * The same three decisions, applied to everything ticked.
   *
   * Sent in chunks because the route caps a batch, and because a single
   * request holding a hundred storage deletes is one timeout away from
   * leaving the queue in a state nobody can reason about.
   */
  async function bulk(action: "approve" | "decline" | "delete") {
    const ids = [...selected];
    if (ids.length === 0) return;

    let note = "";
    if (action === "decline") {
      note = window.prompt(`Why? (shown to the owner of all ${ids.length})`) ?? "";
      if (note === null) return;
    }
    if (
      action === "delete" &&
      !window.confirm(
        `Delete ${ids.length} image${ids.length === 1 ? "" : "s"} permanently? This cannot be undone.`
      )
    ) {
      return;
    }

    setBulkBusy(true);
    const CHUNK = 100;
    let done = 0;
    try {
      for (let i = 0; i < ids.length; i += CHUNK) {
        const slice = ids.slice(i, i + CHUNK);
        const res = await fetch("/api/admin/images", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageIds: slice, action, note }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "That did not work.");
          break;
        }
        done += data.done ?? slice.length;
      }
      // Drop what actually went through, and keep the rest visible rather than
      // pretending a partial run was a clean one.
      const gone = new Set(ids.slice(0, done));
      setImages((prev) => prev.filter((i) => !gone.has(i.id)));
      setSelected(new Set());
      if (done < ids.length) {
        setError(`${done} of ${ids.length} went through. The rest are still listed.`);
      }
    } catch {
      setError("That did not work.");
    } finally {
      setBulkBusy(false);
    }
  }

  if (loading) return <p className="text-sm text-zinc-500">Loading…</p>;

  return (
    <div>
      <CuratedImageUpload />

      {error && (
        <div className="mb-5 p-3 rounded-md border border-red-200 bg-red-50 text-sm text-red-700">
          {error}
        </div>
      )}

      {images.length === 0 ? (
        <div className="rounded-xl border border-zinc-200 p-8 text-center">
          <p className="text-sm text-zinc-500">
            Nothing waiting. Screenshots an owner uploads are reviewed on their
            listing, under Submissions \u2014 the tool and its picture are one
            decision. Images you add above for curated listings land here.
          </p>
        </div>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="inline-flex items-center gap-2 text-sm text-zinc-700 cursor-pointer select-none">
              <input
                type="checkbox"
                className="w-4 h-4 rounded border-zinc-300 accent-zinc-900"
                checked={selected.size === images.length && images.length > 0}
                ref={(el) => {
                  // Part-selected reads as neither ticked nor empty, so the box
                  // says what it means instead of rounding to one of the two.
                  if (el) el.indeterminate = selected.size > 0 && selected.size < images.length;
                }}
                onChange={() =>
                  setSelected(
                    selected.size === images.length
                      ? new Set()
                      : new Set(images.map((i) => i.id))
                  )
                }
              />
              Select all {images.length}
            </label>

            {selected.size > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-zinc-500 tabular-nums">
                  {selected.size} selected
                </span>
                <button
                  onClick={() => void bulk("approve")}
                  disabled={bulkBusy}
                  className="h-8 px-3 text-sm font-medium rounded-md bg-zinc-950 text-white hover:bg-zinc-800 disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  {bulkBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  Approve
                </button>
                <button
                  onClick={() => void bulk("decline")}
                  disabled={bulkBusy}
                  className="h-8 px-3 text-sm font-medium rounded-md border border-zinc-300 text-zinc-700 hover:border-zinc-400 disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  <X className="w-3.5 h-3.5" />
                  Decline
                </button>
                <button
                  onClick={() => void bulk("delete")}
                  disabled={bulkBusy}
                  className="h-8 px-3 text-sm font-medium rounded-md border border-red-300 text-red-600 hover:bg-red-50 disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete {selected.size}
                </button>
              </div>
            ) : (
              <p className="text-sm text-zinc-500">
                {images.length} waiting. Each has already been re-encoded and stripped of
                metadata — what is left is whether it belongs on a public page.
              </p>
            )}
          </div>
          <ul className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {images.map((img) => (
              <li
                key={img.id}
                className={`rounded-xl border overflow-hidden ${
                  selected.has(img.id)
                    ? "border-zinc-900 ring-1 ring-zinc-900"
                    : "border-zinc-200"
                }`}
              >
                <div className="relative">
                  {/* Clicking the picture ticks it: at a hundred rows the
                      checkbox alone is a small target to hit repeatedly. */}
                  <label className="absolute top-3 left-3 z-10 inline-flex items-center justify-center w-7 h-7 rounded-md bg-white/95 border border-zinc-300 shadow-sm cursor-pointer">
                    <input
                      type="checkbox"
                      className="w-4 h-4 rounded border-zinc-300 accent-zinc-900"
                      checked={selected.has(img.id)}
                      onChange={() => toggle(img.id)}
                      aria-label={`Select ${img.caption || "screenshot"}`}
                    />
                  </label>
                  {/* Shown large: a thumbnail is not enough to judge by. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img.url}
                    alt={img.caption || "Pending screenshot"}
                    onClick={() => toggle(img.id)}
                    className="w-full h-auto bg-zinc-50 block cursor-pointer"
                  />
                </div>
                <div className="p-4">
                  {img.caption && (
                    <p className="text-sm text-zinc-700 mb-1">{img.caption}</p>
                  )}
                  <p className="text-xs text-zinc-400 mb-3 tabular-nums">
                    {img.width}×{img.height} · {(img.bytes / 1024).toFixed(0)} KB ·{" "}
                    {new Date(img.uploadedAt).toLocaleDateString()}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => void act(img.id, "approve")}
                      disabled={busy === img.id}
                      className="h-8 px-3 text-sm font-medium rounded-md bg-zinc-950 text-white hover:bg-zinc-800 disabled:opacity-50 inline-flex items-center gap-1.5"
                    >
                      {busy === img.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                      Approve
                    </button>
                    <button
                      onClick={() => void act(img.id, "decline")}
                      disabled={busy === img.id}
                      className="h-8 px-3 text-sm font-medium rounded-md border border-zinc-300 text-zinc-700 hover:border-zinc-400 disabled:opacity-50 inline-flex items-center gap-1.5"
                    >
                      <X className="w-3.5 h-3.5" />
                      Decline
                    </button>
                    <button
                      onClick={() => void act(img.id, "delete")}
                      disabled={busy === img.id}
                      aria-label="Delete permanently"
                      className="h-8 px-2 text-sm rounded-md border border-zinc-300 text-zinc-500 hover:text-red-600 hover:border-red-300 disabled:opacity-50 ml-auto"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
