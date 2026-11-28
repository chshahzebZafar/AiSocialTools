import { isSponsored, type AIDirectoryTool } from "@/lib/ai-directory";
import { getToolReview } from "@/lib/tool-reviews";

/**
 * What a link out to a listed tool vouches for.
 *
 * Every outbound link used to be a plain dofollow, which meant anyone who
 * submitted a tool got PageRank from this domain for free, with nothing
 * checked. That is both the reason submissions arrive at ten to twenty a day
 * and a problem in itself: a domain handing out hundreds of dofollow links to
 * unvetted sites that submitted themselves is the shape of a link farm, and
 * Google discounts whole domains for it.
 *
 * Three tiers, and the rule in each case is what we can honestly say:
 *
 *   sponsored - the placement was paid for. Required, not optional: a paid
 *     link that passes PageRank is a link scheme, so this is the one tier
 *     where the markup is non-negotiable however the listing got here.
 *
 *   dofollow  - somebody opened the tool, used it, and wrote about it,
 *     including what it is bad at. That is an editorial endorsement and is
 *     what a dofollow link is supposed to mean. It is also the only tier we
 *     can defend if asked.
 *
 *   nofollow  - listed, not vouched for. The vendor described it, nobody
 *     checked, and the page is noindex for the same reason.
 *
 * Note that the dofollow tier is driven by the same review gate that decides
 * indexing. Writing a review earns the page its place in the index and the
 * link its weight at the same time, from one source of truth, which is the
 * point - there is no way to have one without the other.
 */
export function outboundRel(
  tool: Pick<AIDirectoryTool, "slug" | "sponsored" | "sponsoredUntil" | "sponsoredLifetime">
): string {
  const base = "noopener noreferrer";

  if (isSponsored(tool)) return `${base} sponsored`;
  if (getToolReview(tool.slug)) return base;
  return `${base} nofollow`;
}
