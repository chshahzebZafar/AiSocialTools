"use client";

import { useState } from "react";
import { Loader2, Upload, Check } from "lucide-react";

/**
 * Uploading a screenshot against a curated listing.
 *
 * Curated entries have no owner, so nothing in the account area can add an
 * image to one — and every written review is a curated entry, which is why
 * the homepage carousel has nothing to show until this is used.
 *
 * The slug is typed rather than picked from a list: the curated file holds
 * hundreds of entries and the person using this already knows which tool they
 * just screenshotted. The server rejects a slug that is not a real curated
 * listing, so a typo fails loudly instead of creating an orphan.
 */
export function CuratedImageUpload({ onDone }: { onDone?: () => void }) {
  const [slug, setSlug] = useState("");
  const [caption, setCaption] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setDone("");

    if (!slug.trim()) return setError("Which listing is this for?");
    if (!file) return setError("Attach an image.");

    const body = new FormData();
    body.set("slug", slug.trim().toLowerCase());
    body.set("file", file);
    if (caption.trim()) body.set("caption", caption.trim());

    setBusy(true);
    try {
      const res = await fetch("/api/admin/curated-images", { method: "POST", body });
      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) throw new Error(data.error || "Upload failed.");
      setDone(data.message || "Uploaded.");
      setFile(null);
      setCaption("");
      onDone?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  const field =
    "w-full h-9 px-3 rounded-md border border-zinc-300 bg-white text-sm text-zinc-950 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500";

  return (
    <form onSubmit={submit} className="rounded-xl border border-zinc-200 bg-white p-5 mb-5">
      <h2 className="font-semibold text-zinc-950 mb-1">Add a screenshot to a reviewed listing</h2>
      <p className="text-sm text-zinc-500 mb-4 leading-relaxed">
        For curated listings, which have no owner to upload one. These are the images the
        homepage carousel draws from, so they are published as soon as they land here.
      </p>

      <div className="grid sm:grid-cols-2 gap-3 mb-3">
        <div>
          <label htmlFor="cu-slug" className="block text-sm font-medium text-zinc-900 mb-1.5">
            Listing slug
          </label>
          <input
            id="cu-slug"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="cursor"
            className={field}
          />
        </div>
        <div>
          <label htmlFor="cu-cap" className="block text-sm font-medium text-zinc-900 mb-1.5">
            Caption <span className="font-normal text-zinc-400">(optional)</span>
          </label>
          <input
            id="cu-cap"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Composer editing three files at once"
            className={field}
          />
        </div>
      </div>

      <div className="mb-4">
        <label htmlFor="cu-file" className="block text-sm font-medium text-zinc-900 mb-1.5">
          Image
        </label>
        <input
          id="cu-file"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="block w-full text-sm text-zinc-600 file:mr-3 file:h-9 file:px-3 file:rounded-md file:border-0 file:bg-zinc-950 file:text-white file:text-sm file:font-medium hover:file:bg-zinc-800"
        />
        <p className="mt-1.5 text-xs text-zinc-400">
          Under 2 MB. Re-encoded to WebP and stripped of metadata on the way in.
        </p>
      </div>

      <button
        type="submit"
        disabled={busy}
        className="inline-flex items-center gap-1.5 h-9 px-3 text-sm font-medium rounded-md bg-zinc-950 text-white hover:bg-zinc-800 transition-colors disabled:opacity-50"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
        {busy ? "Uploading…" : "Upload"}
      </button>

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      {done && (
        <p className="mt-3 text-sm text-emerald-700 inline-flex items-center gap-1.5">
          <Check className="w-4 h-4" /> {done}
        </p>
      )}
    </form>
  );
}
