import { MetadataRoute } from 'next'
import { directoryCollections } from '@/lib/directory-collections'
import { toolReviews } from '@/lib/tool-reviews'
import { indexableCategories } from '@/lib/category-indexing'
import type { AIDirectoryTool } from '@/lib/ai-directory'

// Async because the directory category counts come from the live store, so a
// category that crosses the threshold when a tool is approved in /admin starts
// being advertised without waiting for a deploy.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = 'https://aisocialtools.co'

  // Static date groups — avoids every page appearing "modified today" on every deploy.
  // Update CONTENT_REFRESHED when you do a meaningful content pass.
  // 4e9be5b rewrote every page template listed here - shell widths, palette,
  // headings, copy and the dead /tools links - so this is the honest date for
  // anything whose content is the template. It was '2026-06-12', which told
  // Google the site was six months staler than it actually is.
  const CONTENT_REFRESHED = new Date('2026-12-19')
  const STATIC_PAGE_DATE  = new Date('2026-12-19')  // about / contact - copy changed in the same pass
  // Legal text itself is unchanged; only its palette moved. Claiming a content
  // change here would be untrue and buys nothing.
  const LEGAL_PAGE_DATE   = new Date('2025-06-01')

  /**
   * The later of the editorial date and the newest tool on the page.
   *
   * A category's content genuinely changes when a tool joins it, and that
   * happens on approval in /admin rather than on deploy - so a hardcoded date
   * would go stale the moment someone approves a submission.
   */
  const newestChange = (tools: AIDirectoryTool[], floor: Date): Date => {
    let newest = floor
    for (const t of tools) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(t.addedAt ?? '')) continue
      const d = new Date(t.addedAt)
      if (!Number.isNaN(d.getTime()) && d > newest) newest = d
    }
    return newest
  }

  // Homepage - Highest priority
  const homepage: MetadataRoute.Sitemap[0] = {
    url: baseUrl,
    lastModified: CONTENT_REFRESHED,
    changeFrequency: 'daily',
    priority: 1.0
  }

  // Static pages with optimized priorities and frequencies
  const staticPages: MetadataRoute.Sitemap = [
    // The free tools and the blog were removed; those URLs return 410 from
    // middleware.ts. The directory is the site, so it leads here.
    {
      url: `${baseUrl}/ai-directory`,
      lastModified: CONTENT_REFRESHED,
      changeFrequency: 'daily',
      priority: 1.0
    },
    {
      url: `${baseUrl}/pricing`,
      lastModified: CONTENT_REFRESHED,
      changeFrequency: 'monthly',
      priority: 0.7
    },
    // The human sitemap. Listed because it is a genuine index page, and it is
    // the second internal link for every article - they had exactly one each.
    {
      url: `${baseUrl}/site-map`,
      lastModified: CONTENT_REFRESHED,
      changeFrequency: 'weekly',
      priority: 0.6,
    },
    // Medium priority pages
    {
      url: `${baseUrl}/about`,
      lastModified: STATIC_PAGE_DATE,
      changeFrequency: 'monthly',
      priority: 0.7
    },
    {
      url: `${baseUrl}/contact`,
      lastModified: STATIC_PAGE_DATE,
      changeFrequency: 'monthly',
      priority: 0.7
    },
    {
      url: `${baseUrl}/faq`,
      lastModified: CONTENT_REFRESHED,
      changeFrequency: 'monthly',
      priority: 0.75,
    },
    // Low priority legal pages
    {
      url: `${baseUrl}/privacy`,
      lastModified: LEGAL_PAGE_DATE,
      changeFrequency: 'yearly',
      priority: 0.3
    },
    {
      url: `${baseUrl}/terms`,
      lastModified: LEGAL_PAGE_DATE,
      changeFrequency: 'yearly',
      priority: 0.3
    }
  ]

  // AI Directory detail pages are deliberately absent from this sitemap.
  // They are noindex (see app/ai-directory/[slug]/page.tsx) until they carry
  // original analysis, and advertising noindex URLs in a sitemap sends Google
  // contradictory signals. The /ai-directory hub itself stays listed via
  // staticPages so the section remains discoverable.
  //
  // Context: GSC shows crawl budget on this domain is extremely scarce — some
  // tool pages are still "unknown to Google" months after launch. Spending it
  // on 179 thin stubs was actively harmful.
  //
  // When individual entries earn real review content and flip back to
  // index: true, re-add just those slugs here.

  // Reviewed tool pages. Only entries with a written review in
  // lib/tool-reviews.ts appear: the rest are noindex, and advertising a
  // noindex URL in a sitemap sends Google contradictory signals. The same
  // gate drives both, so this list cannot drift from what is indexable.
  const reviewedToolPages: MetadataRoute.Sitemap = Object.entries(toolReviews).map(
    ([slug, review]) => ({
      url: `${baseUrl}/ai-directory/${slug}`,
      lastModified: new Date(review.checkedAt),
      changeFrequency: 'monthly' as const,
      priority: 0.75,
    })
  )

  // AI directory category pages - the directory's indexable surface.
  // Only those with enough tools are listed; the rest render for visitors but
  // are noindex, so they do not belong in the sitemap either.
  //
  // This reads indexableCategorySlugs(), the same function the category page's
  // robots tag reads. It used to apply its own narrower filter - curated tools
  // only, ignoring the live Supabase set and subcategory matches - so
  // ai-models-apis and ai-agents-automation served "index, follow" with 7 and
  // 15 tools on them while being absent from this file entirely.
  const indexableCats = await indexableCategories()
  const directoryCategoryPages: MetadataRoute.Sitemap = indexableCats.map(({ slug, tools }) => ({
    url: `${baseUrl}/ai-directory/category/${slug}`,
    lastModified: newestChange(tools, CONTENT_REFRESHED),
    changeFrequency: 'weekly' as const,
    priority: 0.8,
  }))

  // AI directory collection pages - hand-written editorial lists ("best free
  // AI video generators"). Every pick carries a written reason, so unlike the
  // category pages there is no tool-count threshold to clear; all are indexable.
  const directoryCollectionPages: MetadataRoute.Sitemap = directoryCollections.map((c) => ({
    url: `${baseUrl}/ai-directory/collections/${c.slug}`,
    lastModified: CONTENT_REFRESHED,
    changeFrequency: 'weekly' as const,
    priority: 0.85,
  }))

  // Sort by priority (highest first) for better SEO
  const allPages: MetadataRoute.Sitemap = [
    homepage,
    ...staticPages,
    ...directoryCategoryPages,
    ...directoryCollectionPages,
    ...reviewedToolPages,
  ]

  return allPages
}

