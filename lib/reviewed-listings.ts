import { aiDirectoryTools, type AIDirectoryTool } from "@/lib/ai-directory";
import { getToolReview, reviewedSlugs, type ToolReview } from "@/lib/tool-reviews";

/**
 * Listings that carry a written review, joined to the review itself.
 *
 * The homepage shows these rather than taglines, because a tagline is the
 * vendor's sentence and every other directory already has it. What this site
 * has that they do not is the limitation, so the limitation travels with the
 * listing everywhere it appears.
 *
 * A slug with a review but no approved listing is skipped silently: that pair
 * can only come apart when a tool is unapproved after being written up (which
 * happened once, when ResumeRank Pro went dead), and in that case the page
 * should quietly show one fewer card rather than a broken one.
 */
import type { CarouselItem } from "@/components/home/ReviewedCarousel";

export interface ReviewedListing {
  tool: AIDirectoryTool;
  review: ToolReview;
}

export function reviewedListings(): ReviewedListing[] {
  const out: ReviewedListing[] = [];
  for (const slug of reviewedSlugs()) {
    const review = getToolReview(slug);
    const tool = aiDirectoryTools.find((t) => t.slug === slug && t.approved);
    if (review && tool) out.push({ tool, review });
  }
  return out;
}

/**
 * Newest check first, so the page leads with what was most recently verified.
 *
 * checkedAt is the day someone actually opened the tool, and on a directory
 * the age of that date is the whole value of the entry - a review of an AI
 * tool from a year ago is a guess. Ties break on name so the order is stable
 * between builds rather than depending on object order.
 */
export function byFreshness(a: ReviewedListing, b: ReviewedListing): number {
  const ta = Date.parse(a.review.checkedAt);
  const tb = Date.parse(b.review.checkedAt);
  // Clamp rather than compare NaN: an unparseable date sorts last instead of
  // poisoning the comparator, which is non-transitive once NaN is involved and
  // scrambles the whole list rather than misplacing one row.
  const fa = Number.isFinite(ta) ? ta : 0;
  const fb = Number.isFinite(tb) ? tb : 0;
  if (fa !== fb) return fb - fa;
  return a.tool.name.localeCompare(b.tool.name);
}

/**
 * One listing to quote in the hero, chosen by the day rather than at random.
 *
 * Stable for a whole UTC day so the page does not reshuffle on every ISR
 * regeneration, and so a vendor who looks at the homepage twice sees the same
 * thing. Only listings that actually name a limitation are eligible - the hero
 * exists to show one, and a review with nothing critical in it would make the
 * page say the opposite of what it means.
 */
export function listingOfTheDay(
  listings: ReviewedListing[],
  now: Date = new Date()
): ReviewedListing | undefined {
  const eligible = listings.filter((l) => l.review.limitations.length > 0);
  if (eligible.length === 0) return undefined;
  const dayNumber = Math.floor(now.getTime() / 86_400_000);
  return eligible[dayNumber % eligible.length];
}

/** "2 October 2026" — written out, because 02/10/2026 means two things. */
export function formatChecked(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * The homepage carousel's data: reviewed listings that have a picture.
 *
 * Every written review is a curated entry, so these images come from the
 * admin uploader rather than from a vendor - which is the only reason a
 * carousel of product screenshots belongs on this homepage at all.
 *
 * Returns [] when nothing has an image yet, and the carousel renders nothing
 * rather than an empty frame. That is the state today and will be until
 * screenshots are uploaded in /admin.
 */
export async function carouselItems(limit = 12): Promise<CarouselItem[]> {
  const reviewed = reviewedListings().sort(byFreshness);
  const slugs = reviewed.map((r) => r.tool.slug);

  const { approvedImagesForSlugs } = await import("@/lib/listing-images");
  const bySlug = await approvedImagesForSlugs(slugs);

  const out: CarouselItem[] = [];
  for (const { tool, review } of reviewed) {
    const img = bySlug[tool.slug]?.[0];
    const limitation = review.limitations[0];
    // Both are required: a slide with no picture is a worse version of the
    // grid below it, and one with no limitation is an advert.
    if (!img || !limitation) continue;
    out.push({
      slug: tool.slug,
      name: tool.name,
      category: tool.category,
      limitation,
      checkedAt: review.checkedAt,
      image: {
        url: img.url,
        width: img.width,
        height: img.height,
        caption: img.caption,
      },
    });
    if (out.length >= limit) break;
  }
  return out;
}
