import Link from "next/link";
import { ToolIcon } from "@/components/ToolIcon";
import { formatChecked, type ReviewedListing } from "@/lib/reviewed-listings";

/**
 * The listings, shown as what they are rather than as taglines.
 *
 * Every card carries three things no competing directory puts on its grid: the
 * verdict in one sentence, one thing the tool is actually bad at, and the date
 * someone last opened it. The limitation is the whole argument of this site, so
 * it travels on the card instead of being buried on the detail page.
 *
 * The limitation is set off by a rule down its left edge rather than a tinted
 * box. A warning-coloured panel would read as a defect notice; this is a fair
 * description of a tool worth listing, and the typography should say so.
 *
 * No hover lift and no shadow. A grid where every card rises under the cursor
 * is decoration that fires forty times a page; the border darkening is enough
 * to show which one is live.
 */
export function ReviewedListings({
  listings,
  heading,
  intro,
  limit,
}: {
  listings: ReviewedListing[];
  heading: string;
  intro: string;
  limit?: number;
}) {
  const shown = typeof limit === "number" ? listings.slice(0, limit) : listings;
  if (shown.length === 0) return null;

  return (
    <section className="border-b border-zinc-200 dark:border-zinc-800">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-24">
        <div className="max-w-2xl mb-12">
          <h2 className="text-3xl sm:text-4xl font-semibold text-zinc-950 dark:text-white tracking-tight mb-3">
            {heading}
          </h2>
          <p className="text-lg text-zinc-600 dark:text-zinc-400 leading-relaxed">{intro}</p>
        </div>

        <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-px bg-zinc-200 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
          {shown.map(({ tool, review }) => (
            <li key={tool.slug} className="bg-white dark:bg-zinc-950">
              <Link
                href={`/ai-directory/${tool.slug}`}
                className="group flex flex-col h-full p-6 hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors"
              >
                <div className="flex items-start gap-3 mb-4">
                  <ToolIcon name={tool.name} url={tool.url} logoUrl={tool.logoUrl} size={36} />
                  <div className="min-w-0">
                    <h3 className="font-semibold text-zinc-950 dark:text-white leading-tight group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                      {tool.name}
                    </h3>
                    <p className="text-sm text-zinc-500 dark:text-zinc-400">
                      {tool.category}
                      {tool.pricing ? ` · ${tool.pricing}` : ""}
                    </p>
                  </div>
                </div>

                <p className="text-[15px] text-zinc-700 dark:text-zinc-300 leading-relaxed mb-5">
                  {review.verdict}
                </p>

                {review.limitations[0] && (
                  <div className="mt-auto pl-3.5 border-l-2 border-amber-400/70 dark:border-amber-500/50">
                    <p className="text-sm font-medium text-zinc-900 dark:text-zinc-200 mb-0.5">
                      Where it falls short
                    </p>
                    <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      {review.limitations[0]}
                    </p>
                  </div>
                )}

                <p className="mt-5 text-xs text-zinc-400 dark:text-zinc-500">
                  Checked {formatChecked(review.checkedAt)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
