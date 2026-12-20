import "server-only";
import { supabaseAdmin } from "@/lib/supabase";
import { getDb, SUBMISSIONS } from "@/lib/firebase-admin";
import { aiDirectoryTools } from "@/lib/ai-directory";

/**
 * Submission storage: Supabase when configured, Firestore otherwise.
 *
 * Same switch as the read path in directory-store.ts, for the same reason -
 * the cutover is a config change and the rollback is removing one variable.
 *
 * The two stores name fields differently (camelCase documents vs snake_case
 * columns), so the mapping lives here rather than being repeated at every call
 * site. Private reviewer notes live in their own Supabase table, because RLS
 * is row-level and a notes column would be readable by the submitter the
 * moment the browser queried their own row.
 */

/** One submission as the app works with it, whichever store holds it. */
export interface StoredRow {
  id: string;
  reference: string;
  submittedAt: string;
  name: string;
  url: string;
  tagline: string;
  description: string;
  category: string;
  pricing: string;
  pricingDetails: string;
  features: string;
  twitter: string;
  founder: string;
  /** Owner-supplied video URL. Embedded on the listing when we know the host. */
  videoUrl: string;
  submitterName: string;
  submitterEmail: string;
  submitterRole: string;
  status: string;
  slug?: string;
  source: string;
  sponsored?: boolean;
  sponsoredUntil?: string;
  sponsoredLifetime?: boolean;
  notifiedStatus?: string;
  notifiedAt?: string;
  reviewedAt?: string;
  /** When the owner last changed the listing content, if ever. */
  lastEditedAt?: string;
  /** The provider payment that bought the placement, for reversing it. */
  sponsoredPaymentRef?: string;
  /** Private. Returned to the admin only, never to a submitter. */
  notes?: string;
  sponsorshipNote?: string;
}

/** True once submissions live in Supabase rather than Firestore. */
export function submissionsOnSupabase(): boolean {
  return supabaseAdmin() !== null;
}

const str = (v: unknown) => (v == null ? "" : String(v));

function rowFromSupabase(
  r: Record<string, unknown>,
  note?: Record<string, unknown>
): StoredRow {
  return {
    id: str(r.id),
    reference: str(r.reference),
    submittedAt: str(r.submitted_at),
    name: str(r.name),
    url: str(r.url),
    tagline: str(r.tagline),
    description: str(r.description),
    category: str(r.category),
    pricing: str(r.pricing),
    pricingDetails: str(r.pricing_details),
    features: str(r.features),
    twitter: str(r.twitter),
    founder: str(r.founder),
    videoUrl: str(r.video_url),
    submitterName: str(r.submitter_name),
    submitterEmail: str(r.submitter_email),
    submitterRole: str(r.submitter_role),
    status: str(r.status) || "new",
    slug: r.slug ? str(r.slug) : undefined,
    source: str(r.source) || "form",
    sponsored: r.sponsored === true,
    sponsoredUntil: r.sponsored_until ? str(r.sponsored_until) : undefined,
    sponsoredLifetime: r.sponsored_lifetime === true,
    notifiedStatus: r.notified_status ? str(r.notified_status) : undefined,
    notifiedAt: r.notified_at ? str(r.notified_at) : undefined,
    reviewedAt: r.reviewed_at ? str(r.reviewed_at) : undefined,
    lastEditedAt: r.last_edited_at ? str(r.last_edited_at) : undefined,
    sponsoredPaymentRef: r.sponsored_payment_ref ? str(r.sponsored_payment_ref) : undefined,
    notes: note ? str(note.notes) : undefined,
    sponsorshipNote: note ? str(note.sponsorship_note) : undefined,
  };
}

/**
 * How many rows listSubmissions would return across every page. The admin UI
 * needs this to know when it has them all; a page of results cannot say.
 */
export async function countSubmissions(): Promise<number> {
  const db = supabaseAdmin();
  if (!db) {
    const fs = getDb();
    if (!fs) return 0;
    const snap = await fs.collection(SUBMISSIONS).count().get();
    return (snap.data() as { count: number }).count;
  }
  const { count, error } = await db
    .from("submissions")
    .select("id", { count: "exact", head: true })
    .neq("status", "awaiting_payment");
  if (error) throw new Error(error.message);
  return count ?? 0;
}

/**
 * Newest-first list for /admin, including the private notes.
 *
 * Takes an offset so the caller can walk the whole table. It used to be
 * limit-only, capped at 500, which silently hid every submission past the
 * 500th - invisible to the admin who is supposed to be moderating them, not
 * just to visitors.
 */
export async function listSubmissions(limit = 200, offset = 0): Promise<StoredRow[]> {
  const db = supabaseAdmin();
  if (!db) {
    const fs = getDb();
    if (!fs) return [];
    const snap = await fs
      .collection(SUBMISSIONS)
      .orderBy("submittedAt", "desc")
      .offset(offset)
      .limit(limit)
      .get();
    // Typed structurally rather than leaning on Firestore's own types.
    // @google-cloud/firestore is an OPTIONAL dependency of firebase-admin, so
    // on a host that skips optional packages it is absent, Firestore degrades
    // to any, and this chain fails the build with implicit-any on both
    // callbacks. Naming the two members actually used keeps the build working
    // whether or not that package is installed.
    const docs = snap.docs as Array<{ id: string; data: () => unknown }>;
    return docs
      .map((d) => ({ id: d.id, ...(d.data() as object) }) as StoredRow)
      .filter((r) => r.status !== "awaiting_payment");
  }

  const { data, error } = await db
    .from("submissions")
    .select("*")
    // Unpaid featured submissions are not review work: nobody has paid for
    // them and publishing one would give away the thing being sold. They stay
    // visible to their owner, who is the only person who can resolve them.
    .neq("status", "awaiting_payment")
    .order("submitted_at", { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) throw new Error(error.message);

  const ids = (data ?? []).map((r) => String(r.id));
  const notesById = new Map<string, Record<string, unknown>>();
  if (ids.length) {
    const { data: notes } = await db
      .from("submission_notes")
      .select("*")
      .in("submission_id", ids);
    for (const n of notes ?? []) notesById.set(String(n.submission_id), n);
  }
  return (data ?? []).map((r) => rowFromSupabase(r, notesById.get(String(r.id))));
}

/** One submission by id. */
export async function getSubmission(id: string): Promise<StoredRow | null> {
  const db = supabaseAdmin();
  if (!db) {
    const fs = getDb();
    if (!fs) return null;
    const snap = await fs.collection(SUBMISSIONS).doc(id).get();
    const d = snap.data();
    return d ? ({ id: snap.id, ...(d as object) } as StoredRow) : null;
  }
  const { data } = await db.from("submissions").select("*").eq("id", id).maybeSingle();
  if (!data) return null;
  const { data: note } = await db
    .from("submission_notes")
    .select("*")
    .eq("submission_id", id)
    .maybeSingle();
  return rowFromSupabase(data, note ?? undefined);
}

/**
 * Look a submission up by its public reference (SC-20260920-AB12).
 *
 * Needed by the payment webhook, which knows the reference it put in checkout
 * metadata but not the storage id - those differ between the two backends
 * (Firestore uses the reference as the document id, Supabase has a uuid).
 */
export async function getSubmissionByReference(reference: string): Promise<StoredRow | null> {
  const db = supabaseAdmin();
  if (!db) {
    const fs = getDb();
    if (!fs) return null;
    // Firestore keyed new submissions by reference, so try that first, then
    // fall back to a field query for anything backfilled under another id.
    const direct = await fs.collection(SUBMISSIONS).doc(reference).get();
    if (direct.exists) return { id: direct.id, ...(direct.data() as object) } as StoredRow;
    const q = await fs.collection(SUBMISSIONS).where("reference", "==", reference).limit(1).get();
    const doc = q.docs[0];
    return doc ? ({ id: doc.id, ...(doc.data() as object) } as StoredRow) : null;
  }

  const { data } = await db
    .from("submissions")
    .select("*")
    .eq("reference", reference)
    .maybeSingle();
  return data ? rowFromSupabase(data) : null;
}

/**
 * Find a listing by the payment that bought its placement.
 *
 * A refund webhook names the payment it reverses, not necessarily the
 * checkout metadata that named the listing, so this is how a refund finds
 * what to undo.
 */
export async function getSubmissionByPaymentRef(ref: string): Promise<StoredRow | null> {
  const db = supabaseAdmin();
  if (!db) return null;
  const { data } = await db
    .from("submissions")
    .select("*")
    .eq("sponsored_payment_ref", ref)
    .maybeSingle();
  return data ? rowFromSupabase(data) : null;
}

/** Bare domain, lower case, www stripped - what "the same tool" means here. */
export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

/**
 * One listing's identity: the domain plus the path that distinguishes it.
 *
 * Everything that varies without changing which page you land on is dropped -
 * the www prefix, a trailing slash, the scheme, a ?ref= campaign tag, a #hash.
 * So https://x.com, https://www.x.com/ and https://x.com/?ref=hn all reduce to
 * the same thing, which is what the domain-only check got right.
 *
 * What it keeps is the path, because two products genuinely do live under one
 * domain - web2labs.com/studio is not web2labs.com/hook-rater - and treating
 * those as the same listing shut the second one out with no way through but
 * email.
 */
export function urlIdentityOf(url: string): string {
  const domain = domainOf(url);
  if (!domain) return "";
  try {
    const path = new URL(url).pathname.replace(/\/+$/, "").toLowerCase();
    return domain + path;
  } catch {
    return domain;
  }
}

export type DuplicateHit = {
  where: "curated" | "submission";
  name: string;
  slug?: string;
  status?: string;
  /**
   * "exact" - the same page, already listed. Blocks.
   * "domain" - a different page on a domain that already has a listing. Does
   * not block: it is reported so a caller can mention the neighbour, not
   * refuse the submission.
   */
  kind: "exact" | "domain";
};

/**
 * Is this tool already here?
 *
 * Matched on the normalised URL - domain plus path - because the same tool
 * arrives as https://x.com, https://www.x.com/ and https://x.com/?ref=something,
 * and all three are one listing.
 *
 * It used to match on the domain alone, which also collapsed two different
 * products under one domain into "already listed". The only way past it was
 * the "get in touch" line in the message, so every company with a second
 * product had to email and wait for a human. A domain collision is now
 * reported rather than enforced: it is a reason for the reviewer to look, not
 * a reason to refuse the submission.
 *
 * A DECLINED submission never blocks: the decline email invites a resubmission
 * once the tool has changed, and refusing it would make that an empty promise.
 * Everything else does - approved, in review, awaiting payment, and spam.
 * Spam blocks silently with the same wording as any other duplicate, so a
 * spammer learns nothing about what tripped the filter.
 */
/**
 * Thrown when a submission would duplicate one that already exists.
 *
 * Its own class so a route can answer 409 for this and 500 for a real failure.
 * Carries the hit, so the message can name what it collided with.
 */
export class DuplicateSubmissionError extends Error {
  readonly hit: DuplicateHit;
  constructor(hit: DuplicateHit) {
    super(`${hit.name || "That tool"} is already in the directory.`);
    this.name = "DuplicateSubmissionError";
    this.hit = hit;
  }
}

export async function findDuplicate(url: string): Promise<DuplicateHit | null> {
  const domain = domainOf(url);
  if (!domain) return null;
  const identity = urlIdentityOf(url);

  // An exact match anywhere outranks a domain match anywhere, so both passes
  // run before either answers. Returning the first domain neighbour found
  // would hide the real duplicate sitting behind it and let it through.
  let neighbour: DuplicateHit | null = null;

  // The curated file is the oldest half of the directory and still the part
  // most likely to be resubmitted.
  for (const t of aiDirectoryTools) {
    if (!t.approved || domainOf(t.url) !== domain) continue;
    const hit: DuplicateHit = {
      where: "curated",
      name: t.name,
      slug: t.slug,
      status: "approved",
      kind: urlIdentityOf(t.url) === identity ? "exact" : "domain",
    };
    if (hit.kind === "exact") return hit;
    neighbour ??= hit;
  }

  const db = supabaseAdmin();
  if (!db) return neighbour;

  const { data } = await db
    .from("submissions")
    .select("name,slug,status,url")
    .neq("status", "declined")
    .limit(1000);

  for (const row of data ?? []) {
    const rowUrl = String(row.url ?? "");
    if (domainOf(rowUrl) !== domain) continue;
    const hit: DuplicateHit = {
      where: "submission",
      name: String(row.name ?? ""),
      slug: row.slug ? String(row.slug) : undefined,
      status: String(row.status ?? ""),
      kind: urlIdentityOf(rowUrl) === identity ? "exact" : "domain",
    };
    if (hit.kind === "exact") return hit;
    neighbour ??= hit;
  }

  return neighbour;
}

/** Fields the admin may change. Notes are routed to their own table. */
export interface SubmissionPatch {
  /* --- content the owner may change. The URL is deliberately absent: it is
     what was reviewed, and allowing it to move after approval would let a
     listing be repointed at anything once published. --- */
  name?: string;
  tagline?: string;
  description?: string;
  category?: string;
  pricing?: string;
  pricingDetails?: string;
  features?: string;
  twitter?: string;
  founder?: string;
  videoUrl?: string;
  lastEditedAt?: string;

  /* --- moderation and billing: service role only --- */
  status?: string;
  slug?: string;
  sponsored?: boolean;
  sponsoredUntil?: string;
  sponsoredLifetime?: boolean;
  notifiedStatus?: string;
  notifiedAt?: string;
  reviewedAt?: string;
  sponsoredPaymentRef?: string | null;
  notes?: string;
  sponsorshipNote?: string;
}

export async function updateSubmission(id: string, patch: SubmissionPatch): Promise<void> {
  const db = supabaseAdmin();
  if (!db) {
    const fs = getDb();
    if (!fs) throw new Error("Storage is not configured.");
    await fs.collection(SUBMISSIONS).doc(id).update(patch as Record<string, unknown>);
    return;
  }

  const row: Record<string, unknown> = {};
  if (patch.name !== undefined) row.name = patch.name;
  if (patch.tagline !== undefined) row.tagline = patch.tagline;
  if (patch.description !== undefined) row.description = patch.description;
  if (patch.category !== undefined) row.category = patch.category;
  if (patch.pricing !== undefined) row.pricing = patch.pricing;
  if (patch.pricingDetails !== undefined) row.pricing_details = patch.pricingDetails;
  if (patch.features !== undefined) row.features = patch.features;
  if (patch.twitter !== undefined) row.twitter = patch.twitter;
  if (patch.founder !== undefined) row.founder = patch.founder;
  if (patch.videoUrl !== undefined) row.video_url = patch.videoUrl;
  if (patch.lastEditedAt !== undefined) row.last_edited_at = patch.lastEditedAt;
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.slug !== undefined) row.slug = patch.slug;
  if (patch.sponsored !== undefined) row.sponsored = patch.sponsored;
  // An empty string clears the placement; a date column rejects "" outright.
  if (patch.sponsoredUntil !== undefined) {
    row.sponsored_until = patch.sponsoredUntil === "" ? null : patch.sponsoredUntil;
  }
  if (patch.sponsoredLifetime !== undefined) row.sponsored_lifetime = patch.sponsoredLifetime;
  if (patch.notifiedStatus !== undefined) row.notified_status = patch.notifiedStatus;
  if (patch.notifiedAt !== undefined) row.notified_at = patch.notifiedAt;
  if (patch.reviewedAt !== undefined) row.reviewed_at = patch.reviewedAt;
  if (patch.sponsoredPaymentRef !== undefined) {
    row.sponsored_payment_ref = patch.sponsoredPaymentRef;
  }

  if (Object.keys(row).length) {
    const { error } = await db.from("submissions").update(row).eq("id", id);
    if (error) throw new Error(error.message);
  }

  if (patch.notes !== undefined || patch.sponsorshipNote !== undefined) {
    const note: Record<string, unknown> = {
      submission_id: id,
      updated_at: new Date().toISOString(),
    };
    if (patch.notes !== undefined) note.notes = patch.notes;
    if (patch.sponsorshipNote !== undefined) note.sponsorship_note = patch.sponsorshipNote;
    const { error } = await db
      .from("submission_notes")
      .upsert(note, { onConflict: "submission_id" });
    if (error) throw new Error(error.message);
  }
}

/**
 * Store a new submission from the public form.
 *
 * ownerId is the signed-in account, when there is one. It is taken from a
 * verified token on the server, never from the request body - a uid in the
 * body would let anyone claim someone else's submission.
 */
export async function createSubmission(
  reference: string,
  fields: Record<string, unknown>,
  ownerId?: string,
  /**
   * Starting status. 'awaiting_payment' keeps a featured submission out of the
   * review queue until its payment lands - otherwise cancelling checkout
   * leaves an unpaid listing waiting to be reviewed and published for free.
   */
  status: "new" | "awaiting_payment" = "new"
): Promise<void> {
  /*
   * The duplicate check lives here, not only in the route that calls this.
   *
   * It was in /api/account/submit alone, and /api/submit-ai-tool - the older
   * anonymous endpoint, still live and reachable even though the page that
   * used to post to it now redirects away - called this directly without it.
   * Three duplicates reached the directory that way: contentspilot.com,
   * arvow.com and argorant.com each listed twice with identical URLs, the
   * second one slugged "-2" by the collision handling that was never supposed
   * to be reached.
   *
   * Putting it at the single point every path funnels through means the next
   * route somebody adds cannot forget it. The caller may still check first to
   * give a better message; this is the backstop, not the user-facing check.
   */
  const url = typeof fields.url === "string" ? fields.url : "";
  // Carried down to the insert: letting a second product on a known domain
  // through is right, letting it through silently is not. Three listings on
  // one domain is either a company with three tools or someone working out
  // that the check stopped looking - and only a person can tell which.
  let neighbour: DuplicateHit | null = null;
  if (url) {
    const hit = await findDuplicate(url);
    // Only an exact collision is refused here. A neighbour on the same domain
    // is a different product and has to be allowed through, or this backstop
    // reinstates the very block the caller just decided not to apply.
    if (hit?.kind === "exact") throw new DuplicateSubmissionError(hit);
    if (hit) neighbour = hit;
  }

  const db = supabaseAdmin();
  if (!db) {
    const fs = getDb();
    if (!fs) throw new Error("Storage is not configured.");
    await fs
      .collection(SUBMISSIONS)
      .doc(reference)
      .set({
        ...fields,
        status,
        notes: "",
        source: "form",
        ...(ownerId ? { submitterUid: ownerId } : {}),
      });
    return;
  }

  const f = (k: string) => str(fields[k]);
  const { data: inserted, error } = await db.from("submissions").insert({
    reference,
    owner_id: ownerId ?? null,
    name: f("name"),
    url: f("url"),
    tagline: f("tagline"),
    description: f("description"),
    category: f("category"),
    pricing: f("pricing"),
    pricing_details: f("pricingDetails"),
    features: f("features"),
    twitter: f("twitter"),
    founder: f("founder"),
    video_url: f("videoUrl"),
    submitter_name: f("submitterName"),
    submitter_email: f("submitterEmail"),
    submitter_role: f("submitterRole"),
    status,
    source: "form",
    submitted_at: f("submittedAt") || new Date().toISOString(),
  })
    .select("id")
    .single();
  if (error) throw new Error(error.message);

  // Best effort, and deliberately after the insert: the submission is the
  // thing that matters, and a note that failed to write is not a reason to
  // lose it or to show the submitter an error for something they cannot act on.
  if (neighbour && inserted?.id) {
    try {
      const where =
        neighbour.status === "approved" && neighbour.slug
          ? `/ai-directory/${neighbour.slug}`
          : neighbour.status === "approved"
            ? "already published"
            : "in review";
      await db.from("submission_notes").upsert(
        {
          submission_id: inserted.id,
          notes: `Another listing already exists on ${domainOf(url)}: ${neighbour.name || "unnamed"} (${where}). Submitted as a separate product - worth confirming it is one.`,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "submission_id" }
      );
    } catch {
      // Swallowed on purpose. See above.
    }
  }
}
