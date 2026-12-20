import { notFound } from "next/navigation";
import Link from "next/link";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import Breadcrumbs from "@/components/Breadcrumbs";
import { Badge } from "@/components/ui/Badge";
import { ToolIcon } from "@/components/ToolIcon";
import { ButtonLink } from "@/components/ui/Button";
import {
  aiDirectoryTools,
  getDirectoryToolBySlug,
} from "@/lib/ai-directory";
import { getCategorySlug } from "@/lib/directory-categories";
import { getToolReview } from "@/lib/tool-reviews";
import { ArrowLeft, ArrowRight, ArrowUpRight, BadgeCheck, Calendar, Check, ExternalLink, Sparkles, Tag, TrendingUp, Twitter, X } from "lucide-react";
import type { Metadata } from "next";
import { getPublishedToolBySlug } from "@/lib/directory-store";
import { approvedImages, approvedImagesForSlug } from "@/lib/listing-images";
import { VideoEmbed } from "@/components/VideoEmbed";
import { outboundRel } from "@/lib/outbound-rel";
import { getOGImageUrl } from "@/lib/og-image-generator";

// Approved submissions are published from Firestore without a deploy, so this
// route must also serve slugs that did not exist at build time. Those render on
// demand and are cached for 5 minutes.
export const revalidate = 300;

/**
 * Curated entries win; anything else falls back to an approved submission.
 * Returns undefined when neither has it, so callers still 404.
 */
async function resolveTool(slug: string) {
  const curated = getDirectoryToolBySlug(slug);
  if (curated) return curated;
  return getPublishedToolBySlug(slug);
}

export async function generateStaticParams() {
  return aiDirectoryTools
    .filter((t) => t.approved)
    .map((t) => ({ slug: t.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const tool = await resolveTool(slug);
  if (!tool) {
    return {
      title: "Tool not found",
      description: "This AI tool isn't in our directory.",
    };
  }
  const url = `https://aisocialtools.co/ai-directory/${tool.slug}`;
  // Description is the tool's own tagline, unpadded. The previous version
  // appended "review with pros, cons, pricing, and alternatives" to clear an
  // Ahrefs minimum-length warning — but this page renders none of those things.
  // Ahrefs measures string length; Google reads the page. GSC confirmed the
  // cost: these URLs are "Crawled — currently not indexed" or never crawled.
  const description =
    tool.tagline.length > 155 ? tool.tagline.slice(0, 152) + "…" : tool.tagline;

  return {
    // Plain descriptive title. The previous "X Review 2026" pattern advertised
    // editorial content this page does not contain. Restore the review wording
    // only when real review content ships with it.
    // Categories added in Sept 2026 ("AI Models & APIs", "AI Agents &
    // Automation") already start with "AI", so don't prefix it again.
    title: `${tool.name} — ${/^AI\b/.test(tool.category) ? "" : "AI "}${tool.category} Tool`,
    description,
    keywords: [
      tool.name,
      `${tool.name} alternatives`,
      ...(tool.tags || []),
      tool.category.toLowerCase(),
    ],
    openGraph: {
      title: `${tool.name} — ${tool.tagline}`,
      description,
      type: "article",
      url,
      siteName: "AISocialTools",
      images: [getOGImageUrl("default")],
    },
    twitter: {
      card: "summary_large_image",
      title: `${tool.name} — ${tool.tagline}`,
      description,
      images: [getOGImageUrl("default")],
    },
    alternates: { canonical: url },
    // Directory entries are noindex until they carry original analysis —
    // hands-on testing, pricing breakdown, real pros and cons. At ~66 words of
    // third-party description they were already being declined by Google
    // ("Crawled — currently not indexed"); noindex makes that explicit and
    // stops 179 thin URLs consuming a very scarce crawl budget.
    //
    // Now automatic rather than manual: an entry with a review in
    // lib/tool-reviews.ts carries original analysis and is indexed; everything
    // else stays out. The gate is the review, so writing one is the only step
    // needed to publish a page - no second edit here, and no way to index a
    // stub by forgetting.
    robots: getToolReview(slug)
      ? { index: true, follow: true }
      : { index: false, follow: true },
  };
}

export default async function AIDirectoryDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const tool = await resolveTool(slug);
  if (!tool) notFound();

  // Present only for tools that have been written up; drives both the
  // review block below and whether this page is indexable.
  const review = getToolReview(slug);

  // Approved screenshots, from whichever of the two owners this listing has.
  // A submitted listing's images hang off its submissions row; a curated one
  // has no such row, so its images are keyed by slug and uploaded from /admin.
  // Only one can ever match, so the order of the two is arbitrary.
  //
  // Both return [] rather than throwing when the store is unreachable: a
  // gallery failing should never take the page down with it.
  // One screenshot per listing, captured from the site itself. The owner
  // upload that used to fill a gallery is gone: people sent logos and banners
  // rather than the interface, which is the one thing the description cannot
  // give you.
  const shots = tool.submissionId
    ? await approvedImages(tool.submissionId)
    : await approvedImagesForSlug(slug);
  const shot = shots[0] ?? null;

  const alternatives = (tool.alternatives || [])
    .map((altSlug) => getDirectoryToolBySlug(altSlug))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  /* Schemas */
  const softwareSchema = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: tool.name,
    description: tool.tagline,
    url: tool.url,
    applicationCategory: tool.category,
    operatingSystem: "Web",
    offers: {
      "@type": "Offer",
      price:
        tool.pricing === "Free" || tool.pricing === "Open Source"
          ? "0"
          : undefined,
      priceCurrency: "USD",
      description: tool.pricingDetails,
    },
    publisher: tool.founder
      ? { "@type": "Organization", name: tool.founder }
      : undefined,
    sameAs: tool.twitter ? [`https://twitter.com/${tool.twitter}`] : undefined,
  };

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: "https://aisocialtools.co" },
      {
        "@type": "ListItem",
        position: 2,
        name: "AI Directory",
        item: "https://aisocialtools.co/ai-directory",
      },
      {
        "@type": "ListItem",
        position: 3,
        name: tool.name,
        item: `https://aisocialtools.co/ai-directory/${tool.slug}`,
      },
    ],
  };

  const isFree = tool.pricing === "Free" || tool.pricing === "Open Source";

  return (
    <div className="flex flex-col min-h-screen bg-white dark:bg-zinc-950">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(softwareSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      <Header />

      <main className="flex-1">
        {/* ============================================================
             HERO — same aurora + dot-grid pattern as other pages
             ============================================================ */}
        <section className="relative overflow-hidden border-b border-zinc-200 dark:border-zinc-800">
          <div className="aurora" aria-hidden />
          <div className="absolute inset-0 bg-dot-grid-animated opacity-50" aria-hidden />
          <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
            <Breadcrumbs embedded schema={false} />
            <Link
              href="/ai-directory"
              className="inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-950 dark:hover:text-white transition-colors mb-8"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to directory
            </Link>

            <div className="flex flex-col sm:flex-row sm:items-start gap-6 sm:gap-8 mb-8">
              {/* The tool's own favicon, falling back to its initial. */}
              <ToolIcon
                name={tool.name}
                url={tool.url}
                logoUrl={tool.logoUrl}
                size={88}
                className="ring-1 ring-zinc-200 dark:ring-zinc-800"
              />

              {/* Title block */}
              <div className="flex-1 min-w-0">
                {/* Badge row — uses Badge component, consistent variants */}
                <div className="flex flex-wrap items-center gap-2 mb-4">
                  {/* Links out to the category hub - a tool page was a dead
                      end before, with no route back into the directory. */}
                  {getCategorySlug(tool.category) ? (
                    <Link href={`/ai-directory/category/${getCategorySlug(tool.category)}`}>
                      <Badge variant="neutral" className="hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors">
                        {tool.category}
                      </Badge>
                    </Link>
                  ) : (
                    <Badge variant="neutral">{tool.category}</Badge>
                  )}
                  <Badge variant={isFree ? "success" : "neutral"}>
                    {tool.pricing}
                  </Badge>
                  {tool.approved && (
                    <Badge variant="accent">
                      <BadgeCheck className="w-3 h-3" strokeWidth={2.5} />
                      Verified
                    </Badge>
                  )}
                  {tool.featured && (
                    <Badge variant="accent">
                      <Sparkles className="w-3 h-3" />
                      Featured
                    </Badge>
                  )}
                  {tool.trending && (
                    <Badge variant="warning">
                      <TrendingUp className="w-3 h-3" />
                      Trending
                    </Badge>
                  )}
                  {tool.isNew && <Badge variant="success">New</Badge>}
                </div>

                {/* Tool name — site standard typography */}
                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-semibold text-zinc-950 dark:text-white tracking-tight leading-tight mb-3">
                  {tool.name}
                </h1>
                <p className="text-lg sm:text-xl text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-2xl">
                  {tool.tagline}
                </p>
              </div>
            </div>

            {/* CTAs — site standard buttons */}
            <div className="flex flex-wrap gap-3">
              <ButtonLink href={tool.url} external rel={outboundRel(tool)} size="lg">
                Visit {tool.name}
                <ExternalLink className="w-4 h-4" />
              </ButtonLink>
              {tool.twitter && (
                <ButtonLink
                  href={`https://twitter.com/${tool.twitter}`}
                  external
                  variant="secondary"
                  size="lg"
                >
                  <Twitter className="w-4 h-4" />
                  @{tool.twitter}
                </ButtonLink>
              )}
            </div>
          </div>
        </section>

        {/* ============================================================
             BODY — description + features + pros/cons + sidebar
             ============================================================ */}
        <section className="border-b border-zinc-200 dark:border-zinc-800">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-10 lg:gap-16">
              {/* Main column */}
              <div className="lg:col-span-2 space-y-12">
                {/* Our review. Above the vendor's own description on purpose:
                    it is the part a reader cannot get from the tool's homepage,
                    and the reason this page is worth indexing at all. */}
                {review && (
                  <div>
                    <div className="flex flex-wrap items-center gap-3 mb-4">
                      <h2 className="text-xl font-semibold text-zinc-950 dark:text-white tracking-tight">
                        Our review
                      </h2>
                      <span className="text-xs text-zinc-500 dark:text-zinc-400">
                        Checked {review.checkedAt}
                      </span>
                    </div>

                    <p className="text-base sm:text-lg text-zinc-950 dark:text-white font-medium leading-relaxed mb-5">
                      {review.verdict}
                    </p>

                    <div className="space-y-4 mb-7">
                      {review.body.map((para, i) => (
                        <p key={i} className="text-zinc-700 dark:text-zinc-300 leading-relaxed">
                          {para}
                        </p>
                      ))}
                    </div>

                    <div className="grid sm:grid-cols-2 gap-5">
                      <div className="rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/50 dark:bg-emerald-500/5 p-4">
                        <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-300 mb-2.5">
                          Best for
                        </p>
                        <ul className="space-y-2">
                          {review.bestFor.map((b) => (
                            <li key={b} className="flex gap-2 text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
                              <Check className="w-4 h-4 mt-0.5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" strokeWidth={2.5} />
                              <span>{b}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {/* The limitations are the part competitors do not
                          publish, so they are given equal weight, not a
                          footnote. */}
                      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/40 p-4">
                        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-200 mb-2.5">
                          Where it falls short
                        </p>
                        <ul className="space-y-2">
                          {review.limitations.map((l) => (
                            <li key={l} className="flex gap-2 text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
                              <X className="w-4 h-4 mt-0.5 text-zinc-400 flex-shrink-0" strokeWidth={2.5} />
                              <span>{l}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                )}

                {/* The screenshot moved to the sidebar, where it sits beside
                    the Visit button rather than below the fold. What stays
                    here is the owner's own video, which is worth the width. */}
                <VideoEmbed url={tool.videoUrl} toolName={tool.name} />

                {/* About */}
                <div>
                  <h2 className="text-xl font-semibold text-zinc-950 dark:text-white tracking-tight mb-4">
                    About {tool.name}
                  </h2>
                  <p className="text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                    {tool.description}
                  </p>
                </div>

                {/* Features */}
                {tool.features.length > 0 && (
                  <div>
                    <h2 className="text-xl font-semibold text-zinc-950 dark:text-white tracking-tight mb-4">
                      Key features
                    </h2>
                    <ul className="space-y-3">
                      {tool.features.map((f, i) => (
                        <li
                          key={i}
                          className="flex items-start gap-3 text-zinc-700 dark:text-zinc-300 leading-relaxed"
                        >
                          <Check
                            className="w-4 h-4 text-indigo-600 dark:text-indigo-400 mt-1 flex-shrink-0"
                            strokeWidth={2.5}
                          />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Pros / Cons — hairline-grid pattern like /landing features */}
                {(tool.pros || tool.cons) && (
                  <div>
                    <h2 className="text-xl font-semibold text-zinc-950 dark:text-white tracking-tight mb-4">
                      Pros &amp; limitations
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-px bg-zinc-200 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden">
                      {tool.pros && tool.pros.length > 0 && (
                        <div className="bg-white dark:bg-zinc-950 p-6">
                          <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 mb-4">
                            Pros
                          </h3>
                          <ul className="space-y-2.5">
                            {tool.pros.map((p, i) => (
                              <li
                                key={i}
                                className="flex items-start gap-2.5 text-sm text-zinc-700 dark:text-zinc-300"
                              >
                                <Check
                                  className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 mt-1 flex-shrink-0"
                                  strokeWidth={2.5}
                                />
                                <span>{p}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {tool.cons && tool.cons.length > 0 && (
                        <div className="bg-white dark:bg-zinc-950 p-6">
                          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-500 mb-4">
                            Limitations
                          </h3>
                          <ul className="space-y-2.5">
                            {tool.cons.map((c, i) => (
                              <li
                                key={i}
                                className="flex items-start gap-2.5 text-sm text-zinc-700 dark:text-zinc-300"
                              >
                                <X
                                  className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 mt-1 flex-shrink-0"
                                  strokeWidth={2.5}
                                />
                                <span>{c}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Sidebar — hairline border, rounded-lg, restrained */}
              <aside className="lg:col-span-1">
                <div className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg p-6 lg:sticky lg:top-24">
                  {/* The product itself, first. Someone choosing between two
                      tools learns more from one look at the interface than
                      from any amount of copy, so it goes where the eye lands
                      and where the Visit button already is. */}
                  {shot && (
                    <a
                      href={tool.url}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="block mb-5 rounded-lg overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={shot.url}
                        alt={`${tool.name} screenshot`}
                        width={shot.width}
                        height={shot.height}
                        loading="lazy"
                        className="w-full h-auto block"
                      />
                    </a>
                  )}

                  <h3 className="text-xs uppercase tracking-wider text-zinc-500 dark:text-zinc-500 font-semibold mb-4">
                    Quick facts
                  </h3>
                  <dl className="space-y-4 text-sm">
                    <div>
                      <dt className="text-zinc-500 dark:text-zinc-500 mb-1">
                        Pricing
                      </dt>
                      <dd className="text-zinc-950 dark:text-white font-medium">
                        {tool.pricing}
                      </dd>
                      {tool.pricingDetails && (
                        <dd className="text-xs text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
                          {tool.pricingDetails}
                        </dd>
                      )}
                    </div>
                    <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800">
                      <dt className="text-zinc-500 dark:text-zinc-500 mb-1">
                        Category
                      </dt>
                      <dd className="text-zinc-950 dark:text-white font-medium">
                        {getCategorySlug(tool.category) ? (
                          <Link
                            href={`/ai-directory/category/${getCategorySlug(tool.category)}`}
                            className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                          >
                            {tool.category}
                          </Link>
                        ) : (
                          tool.category
                        )}
                      </dd>
                    </div>
                    {tool.founder && (
                      <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800">
                        <dt className="text-zinc-500 dark:text-zinc-500 mb-1">
                          Made by
                        </dt>
                        <dd className="text-zinc-950 dark:text-white font-medium">
                          {tool.founder}
                        </dd>
                      </div>
                    )}
                    {tool.launchedAt && (
                      <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800">
                        <dt className="text-zinc-500 dark:text-zinc-500 mb-1 inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          Launched
                        </dt>
                        <dd className="text-zinc-950 dark:text-white font-medium">
                          {new Date(tool.launchedAt).getFullYear()}
                        </dd>
                      </div>
                    )}
                    {tool.tags && tool.tags.length > 0 && (
                      <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800">
                        <dt className="text-zinc-500 dark:text-zinc-500 mb-2 inline-flex items-center gap-1">
                          <Tag className="w-3 h-3" />
                          Tags
                        </dt>
                        <dd className="flex flex-wrap gap-1.5">
                          {tool.tags.map((tag) => (
                            <span
                              key={tag}
                              className="inline-block px-2 py-0.5 text-[10px] bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 rounded"
                            >
                              {tag}
                            </span>
                          ))}
                        </dd>
                      </div>
                    )}
                  </dl>

                  <div className="mt-6 pt-6 border-t border-zinc-200 dark:border-zinc-800">
                    <a
                      href={tool.url}
                      target="_blank"
                      rel={outboundRel(tool)}
                      className="inline-flex items-center justify-center gap-2 w-full h-10 px-4 bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 hover:bg-zinc-800 dark:hover:bg-zinc-200 rounded-md text-sm font-medium transition-colors"
                    >
                      Try {tool.name}
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              </aside>
            </div>
          </div>
        </section>

        {/* ============================================================
             ALTERNATIVES — matches /tools card design exactly
             ============================================================ */}
        {alternatives.length > 0 && (
          <section className="border-b border-zinc-200 dark:border-zinc-800">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
              <Badge variant="neutral" className="mb-4">
                Alternatives
              </Badge>
              <h2 className="text-2xl sm:text-3xl font-semibold text-zinc-950 dark:text-white tracking-tight mb-3">
                Tools similar to {tool.name}
              </h2>
              <p className="text-zinc-600 dark:text-zinc-400 mb-10 max-w-2xl">
                If {tool.name} doesn&apos;t fit, here are the closest alternatives in
                our directory.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {alternatives.map((alt) => {
                  const altIsFree =
                    alt.pricing === "Free" || alt.pricing === "Open Source";
                  return (
                    <Link
                      key={alt.slug}
                      href={`/ai-directory/${alt.slug}`}
                      className="group relative block h-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg p-5 hover:border-zinc-300 dark:hover:border-zinc-700 hover:shadow-sm hover:-translate-y-0.5 transition-all duration-200"
                    >
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <ToolIcon name={alt.name} url={alt.url} logoUrl={alt.logoUrl} size={40} rounded="rounded-md" />
                        <ArrowUpRight className="w-4 h-4 text-zinc-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                      </div>
                      <h3 className="font-semibold text-[15px] text-zinc-950 dark:text-white mb-1">
                        {alt.name}
                      </h3>
                      <p className="text-sm text-zinc-600 dark:text-zinc-400 line-clamp-2 mb-3 leading-relaxed">
                        {alt.tagline}
                      </p>
                      <div className="flex items-center justify-between gap-2 pt-3 border-t border-zinc-100 dark:border-zinc-900">
                        <span className="text-xs text-zinc-500 dark:text-zinc-500">
                          {alt.category}
                        </span>
                        <span
                          className={`text-[10px] uppercase tracking-wider font-semibold ${
                            altIsFree
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-zinc-500 dark:text-zinc-500"
                          }`}
                        >
                          {alt.pricing}
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* ============================================================
             SUBMIT CTA — same dark block pattern as landing page
             ============================================================ */}
        <section className="bg-zinc-950 dark:bg-zinc-900 border-y border-zinc-200 dark:border-zinc-800">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 text-center">
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-semibold text-white tracking-tight mb-4 max-w-2xl mx-auto">
              Know a tool that should be here?
            </h2>
            <p className="text-lg text-zinc-400 max-w-xl mx-auto mb-8 leading-relaxed">
              Submit any AI tool — yours or one you love. Free listing, no link demands,
              reviewed within 7 days.
            </p>
            <Link
              href="/ai-directory/submit"
              className="inline-flex items-center justify-center gap-2 h-12 px-6 bg-white text-zinc-950 hover:bg-zinc-200 rounded-md text-base font-medium transition-colors"
            >
              Submit a tool
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
