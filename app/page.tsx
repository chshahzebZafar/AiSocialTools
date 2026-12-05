import Link from "next/link";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { ButtonLink } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { CountUp } from "@/components/animations/CountUp";
import { Reveal } from "@/components/animations/Reveal";
import { ToolIcon } from "@/components/ToolIcon";
import { aiDirectoryTools, isSponsored, rotateSponsored } from "@/lib/ai-directory";
import { reviewedSlugs } from "@/lib/tool-reviews";
import {
  reviewedListings,
  byFreshness,
  listingOfTheDay,
  formatChecked,
} from "@/lib/reviewed-listings";
import { ReviewedListings } from "@/components/home/ReviewedListings";
import type { Metadata } from "next";
import { getOGImageUrl } from "@/lib/og-image-generator";
import { getSiteLinksSearchBoxSchema, getAuthorSchema } from "@/lib/enhanced-schemas";
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Star,
  Coffee,
  Github,
  Twitter,
  Linkedin,
  Globe,
  QrCode,
} from "lucide-react";
import Image from "next/image";

export const metadata: Metadata = {
  title: "AI Tools Directory — Reviewed by Hand, Limitations Included",
  description:
    "An AI tools directory where someone opened each tool, used it, and wrote down what it does well and where it falls short. Paid placements are labelled.",
  keywords: [
    "ai tools directory",
    "ai tool reviews",
    "best ai tools",
    "ai tools list",
    "ai coding assistants",
    "ai video generators",
    "ai image generators",
    "free ai tools",
  ],
  openGraph: {
    title: "Best Free Social Media Tools Online & Desktop - No Signup Required 2026",
    description:
      "70+ free social media tools — content, image, video, and growth utilities, plus a curated AI directory. Browser-based & desktop apps for Windows & Mac. No signup required.",
    type: "website",
    url: "https://aisocialtools.co",
    siteName: "AISocialTools",
    images: [
      {
        url: getOGImageUrl("home"),
        width: 1200,
        height: 630,
        alt: "Social Media Tools - Free Online Tools for Social Media",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Best Free Social Media Tools Online & Desktop - No Signup Required 2026",
    description:
      "70+ free social media tools — content, image, video, and growth utilities, plus a curated AI directory. Browser-based & desktop apps. No signup required.",
    images: [getOGImageUrl("home")],
  },
  alternates: {
    canonical: "https://aisocialtools.co",
  },
  robots: { index: true, follow: true },
};

export default function Home() {
  // How many listings carry a written review. It is the number the hero claims
  // and the number that decides what is indexable, so it is read from the
  // reviews themselves rather than typed in - a figure that can drift from
  // what it describes is worse than no figure.
  const reviewedCount = reviewedSlugs().length;

  // The listings that carry a written review, newest check first. These are
  // the page's main content: everything else on it exists to get someone
  // into one of them.
  const reviewed = reviewedListings().sort(byFreshness);
  const todaysListing = listingOfTheDay(reviewed);
  const approvedCount = aiDirectoryTools.filter((t) => t.approved).length;

  // Homepage strip: paid placements first, then editorial picks to fill.
  // Two separate lists rather than one sorted list, because they are labelled
  // differently in the markup and must never silently blend into each other.
  const approvedTools = aiDirectoryTools.filter((t) => t.approved);
  // Rotated daily, not sliced: lifetime placements would otherwise fill the
  // four slots permanently and leave nothing further to sell.
  const sponsoredAITools = rotateSponsored(approvedTools.filter((t) => isSponsored(t)), 4);
  const featuredAITools = approvedTools
    .filter((t) => t.featured && !isSponsored(t))
    .slice(0, 8);

  const organizationSchema = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "AISocialTools",
    url: "https://aisocialtools.co",
    logo: {
      "@type": "ImageObject",
      url: "https://aisocialtools.co/og-default.png",
      width: 1200,
      height: 630,
    },
    description: "Free social media tools for content creation, management, and optimization. Available as web tools and desktop apps for Windows & Mac.",
    sameAs: [
      "https://github.com/chshahzebZafar/",
      "https://x.com/SHAHZEBZAFAR99",
      "https://www.linkedin.com/in/shahzaib-zafer/",
      "https://shahzebzafar.netlify.app/",
    ],
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "Customer Service",
      url: "https://aisocialtools.co/contact",
    },
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: "https://aisocialtools.co/tools?q={search_term_string}",
      },
      "query-input": "required name=search_term_string",
    },
  };

  const websiteSchema = getSiteLinksSearchBoxSchema();
  const authorSchema = getAuthorSchema();

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: [
      {
        "@type": "Question",
        name: "What are the best free social media tools online?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "The best free social media tools online include tweet generators, Instagram post generators, YouTube thumbnail downloaders, hashtag generators, bio generators, and content calendars. All our tools are 100% free with no signup required, making them perfect for content creators, marketers, and social media managers.",
        },
      },
      {
        "@type": "Question",
        name: "Are these social media tools really free?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Yes, all our social media tools are 100% free to use. There are no hidden costs, no credit card required, and no signup necessary. You can use all tools immediately without any restrictions.",
        },
      },
      {
        "@type": "Question",
        name: "Do I need to create an account to use these tools?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "No, you don't need to create an account or sign up to use any of our tools. All tools work directly in your browser without requiring any registration or login.",
        },
      },
      {
        "@type": "Question",
        name: "Is my data safe when using these tools?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Yes, your privacy is our priority. All tools work entirely in your browser without sending your data to our servers.",
        },
      },
      {
        "@type": "Question",
        name: "Can I use these tools for commercial purposes?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Yes, you can use all our tools for both personal and commercial purposes. There are no restrictions on how you use the content generated by our tools.",
        },
      },
    ],
  };


  const stats: Array<{
    value: string;
    label: string;
    countTo?: number;
    suffix?: string;
  }> = [
    { value: `${reviewedCount}`, label: "Tools reviewed by hand", countTo: reviewedCount },
    { value: `${approvedCount}`, label: "Listings in the directory", countTo: approvedCount },
    { value: "0", label: "Paid reviews", countTo: 0 },
    { value: "∞", label: "Free to browse" },
  ];

  return (
    <div className="flex flex-col min-h-screen bg-white dark:bg-zinc-950">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(authorSchema) }}
      />
      <Header />

      <main className="flex-1">
        {/* ==========================================================
             HERO — animated aurora + rotating word + dot grid
             ========================================================== */}
        <section className="relative overflow-hidden border-b border-zinc-200 dark:border-zinc-800">
          <div className="aurora" aria-hidden />
          <div className="absolute inset-0 bg-dot-grid-animated opacity-50" aria-hidden />
          <div
            className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-white dark:from-zinc-950 to-transparent pointer-events-none"
            aria-hidden
          />
          <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-24 lg:py-28">
            <div className="grid lg:grid-cols-[1.05fr_1fr] gap-12 lg:gap-16 items-center">
              <div>
                {/* text-balance rather than a hard <br />: the browser evens
                    the lines at whatever width it gets, where a forced break
                    orphaned "says" on its own line at 1440 and again at 800. */}
                <h1 className="text-4xl sm:text-5xl lg:text-[3.4rem] font-semibold text-zinc-950 dark:text-white tracking-tight leading-[1.08] text-balance mb-6">
                  We write down what each tool is bad at.
                </h1>

                <p className="text-lg sm:text-xl text-zinc-600 dark:text-zinc-400 leading-relaxed mb-8 max-w-xl">
                  Other directories reprint whatever the vendor wrote about itself. We open
                  the tool, use it, and publish the part the vendor left out — with the date
                  we checked, so you know how stale it is.
                </p>

                <div className="flex flex-col sm:flex-row gap-3">
                  {/* Not "Browse 214 listings": most of those are vendor
                      descriptions nobody has reviewed yet, and leading with the
                      big number would sell the weakest part of the site. */}
                  <ButtonLink href="/ai-directory" size="lg">
                    Browse the directory
                  </ButtonLink>
                  <ButtonLink href="/account/submit" variant="secondary" size="lg">
                    Submit a tool
                  </ButtonLink>
                </div>
              </div>

              {/* The evidence, not a claim about it. A real limitation from a
                  real review, naming a real tool, rotating by the day. If the
                  reviews ever go soft this panel goes boring, which is the
                  point: it only works while the writing is honest. */}
              {todaysListing && (
                <figure className="relative">
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 sm:p-8">
                    <div className="flex items-center gap-3 mb-6">
                      <ToolIcon
                        name={todaysListing.tool.name}
                        url={todaysListing.tool.url}
                        logoUrl={todaysListing.tool.logoUrl}
                        size={40}
                      />
                      <div>
                        <p className="font-semibold text-zinc-950 dark:text-white leading-tight">
                          {todaysListing.tool.name}
                        </p>
                        <p className="text-sm text-zinc-500 dark:text-zinc-400">
                          {todaysListing.tool.category}
                        </p>
                      </div>
                    </div>

                    <p className="text-sm font-medium text-zinc-900 dark:text-zinc-200 mb-2">
                      Where it falls short
                    </p>
                    <blockquote className="pl-4 border-l-2 border-amber-400/70 dark:border-amber-500/50">
                      <p className="text-[17px] text-zinc-700 dark:text-zinc-300 leading-relaxed">
                        {todaysListing.review.limitations[0]}
                      </p>
                    </blockquote>

                    <figcaption className="mt-6 pt-5 border-t border-zinc-100 dark:border-zinc-900 flex items-center justify-between gap-4 text-sm">
                      <span className="text-zinc-500 dark:text-zinc-400">
                        Checked {formatChecked(todaysListing.review.checkedAt)}
                      </span>
                      <Link
                        href={`/ai-directory/${todaysListing.tool.slug}`}
                        className="font-medium text-zinc-950 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                      >
                        Read the review
                      </Link>
                    </figcaption>
                  </div>
                </figure>
              )}
            </div>
          </div>
        </section>

        {/* ==========================================================
             THE REVIEWS — the page's actual content
             ========================================================== */}
        <ReviewedListings
          listings={reviewed}
          heading="Recently checked"
          intro="Newest first, because a review of an AI tool written a year ago is a guess. Each one names a limitation, so you can rule a tool out without opening it."
          limit={9}
        />

        {/* ==========================================================
             STATS — count up on scroll
             ========================================================== */}
        <section className="border-b border-zinc-200 dark:border-zinc-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
            <div className="grid grid-cols-2 md:grid-cols-4 divide-x divide-zinc-200 dark:divide-zinc-800">
              {stats.map((stat, i) => (
                <Reveal key={stat.label} delay={i * 80} className="text-center px-4">
                  <div className="text-4xl sm:text-5xl font-semibold text-zinc-950 dark:text-white tracking-tight tabular-nums">
                    {typeof stat.countTo === "number" ? (
                      <CountUp end={stat.countTo} suffix={stat.suffix ?? ""} />
                    ) : (
                      stat.value
                    )}
                  </div>
                  <div className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
                    {stat.label}
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* ==========================================================
             METHOD — what "reviewed" actually means here
             ========================================================== */}
        <section className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/30">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-24">
            <div className="grid lg:grid-cols-[0.9fr_1.1fr] gap-10 lg:gap-16">
              <h2 className="text-3xl sm:text-4xl font-semibold text-zinc-950 dark:text-white tracking-tight leading-tight">
                What a review has to
                <br className="hidden lg:block" /> contain before it goes up
              </h2>

              {/* Deliberately a list of rules rather than benefit cards. These
                  are constraints the writing is held to, and a card grid with
                  an icon on each would read as marketing for the opposite. */}
              <dl className="space-y-7">
                <div>
                  <dt className="font-medium text-zinc-950 dark:text-white mb-1.5">
                    Somebody opened it
                  </dt>
                  <dd className="text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-prose">
                    Not the pricing page — the product. The date on every listing is the day
                    that happened, and it is there so you can distrust an old one.
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-zinc-950 dark:text-white mb-1.5">
                    It names something the tool is bad at
                  </dt>
                  <dd className="text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-prose">
                    Every review. If we could not find a real limitation, the tool was not
                    used hard enough to write about yet.
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-zinc-950 dark:text-white mb-1.5">
                    No invented numbers
                  </dt>
                  <dd className="text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-prose">
                    No star ratings, no benchmark scores, no review counts. We have not run
                    the tests that would justify them, so we do not print them.
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-zinc-950 dark:text-white mb-1.5">
                    Paying changes position, never wording
                  </dt>
                  <dd className="text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-prose">
                    A featured placement moves a listing up the page and is labelled where it
                    appears. It does not buy a review, and it does not soften one.
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </section>

        {/* ==========================================================
             FEATURED PLACEMENTS — paid, and said so
             ==========================================================

             Its own section rather than four cards sharing a grid with the
             editorial picks. Mixing them made the two indistinguishable at a
             glance, which is the thing disclosure exists to prevent, and it
             gave a paid slot no more presence than any other card.

             Renders nothing when no placement is live, so the homepage never
             shows an empty shelf advertising that nobody has bought one. */}
        {sponsoredAITools.length > 0 && (
          <section className="border-b border-zinc-200 dark:border-zinc-800 bg-gradient-to-b from-amber-50/40 to-transparent dark:from-amber-500/[0.04]">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
              <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-10">
                <div className="max-w-2xl">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 px-2.5 py-1 text-xs font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300 mb-4">
                    <Star className="w-3 h-3" />
                    Featured
                  </span>
                  <h2 className="text-3xl sm:text-4xl font-semibold text-zinc-950 dark:text-white tracking-tight mb-3">
                    Featured tools
                  </h2>
                  <p className="text-lg text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    Paid placements. Each was reviewed to the same standard as every other
                    listing — paying moves a tool up the page, it does not change what we say
                    about it.
                  </p>
                </div>
                <Link
                  href="/pricing"
                  className="text-sm font-medium text-zinc-950 dark:text-white hover:text-amber-700 dark:hover:text-amber-400 transition-colors inline-flex items-center gap-1 self-start sm:self-end shrink-0"
                >
                  Feature your tool
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {sponsoredAITools.map((tool, i) => (
                  <Reveal key={tool.slug} delay={i * 70}>
                    <Link
                      href={`/ai-directory/${tool.slug}`}
                      rel="sponsored"
                      className="group relative flex flex-col h-full bg-white dark:bg-zinc-950 border border-amber-200 dark:border-amber-500/30 rounded-2xl p-6 hover:border-amber-300 dark:hover:border-amber-500/50 hover:shadow-lg hover:-translate-y-1 transition-all duration-200"
                    >
                      <div className="flex items-start justify-between gap-3 mb-4">
                        <ToolIcon name={tool.name} url={tool.url} logoUrl={tool.logoUrl} size={52} />
                        <span className="text-[10px] uppercase tracking-wider font-bold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded px-1.5 py-0.5">
                          Sponsored
                        </span>
                      </div>
                      <h3 className="font-semibold text-base text-zinc-950 dark:text-white mb-1.5 group-hover:text-amber-700 dark:group-hover:text-amber-400 transition-colors">
                        {tool.name}
                      </h3>
                      <p className="text-sm text-zinc-600 dark:text-zinc-400 line-clamp-3 leading-relaxed flex-1">
                        {tool.tagline}
                      </p>
                      <div className="flex items-center justify-between gap-2 pt-4 mt-4 border-t border-zinc-100 dark:border-zinc-800">
                        <span className="text-xs text-zinc-500 dark:text-zinc-400">{tool.category}</span>
                        <span className="text-[10px] uppercase tracking-wider font-bold text-zinc-400">
                          {tool.pricing}
                        </span>
                      </div>
                    </Link>
                  </Reveal>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* ==========================================================
             AI DIRECTORY HIGHLIGHT
             ========================================================== */}
        <section className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/40">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-24">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-12">
              <div className="max-w-2xl">
                <Badge variant="accent" className="mb-4">
                  <BadgeCheck className="w-3 h-3" />
                  AI Directory
                </Badge>
                <h2 className="text-3xl sm:text-4xl font-semibold text-zinc-950 dark:text-white tracking-tight mb-3">
                  Discover the best AI tools
                </h2>
                <p className="text-lg text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  Hand-curated, verified AI tools with honest pros, cons, and pricing. No fluff.
                </p>
              </div>
              <Link
                href="/ai-directory"
                className="text-sm font-medium text-zinc-950 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors inline-flex items-center gap-1 self-start sm:self-end shrink-0"
              >
                Browse all tools
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {featuredAITools.map((tool, i) => (
                <Reveal key={tool.slug} delay={i * 60}>
                  <Link
                    href={`/ai-directory/${tool.slug}`}
                    className="group relative flex flex-col h-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 hover:border-indigo-200 dark:hover:border-indigo-500/40 hover:shadow-md hover:-translate-y-0.5 transition-all duration-200"
                  >
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div className="relative flex-shrink-0">
                        <ToolIcon name={tool.name} url={tool.url} logoUrl={tool.logoUrl} size={44} />
                        <div className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-blue-500 border-2 border-white dark:border-zinc-950 flex items-center justify-center">
                          <BadgeCheck className="w-2.5 h-2.5 text-white" strokeWidth={3} />
                        </div>
                      </div>
                      <ArrowUpRight className="w-4 h-4 text-zinc-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors mt-1" />
                    </div>
                    <h3 className="font-semibold text-[15px] text-zinc-950 dark:text-white mb-1 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                      {tool.name}
                    </h3>
                    <p className="text-sm text-zinc-500 dark:text-zinc-400 line-clamp-2 leading-relaxed flex-1">
                      {tool.tagline}
                    </p>
                    <div className="flex items-center justify-between gap-2 pt-3 mt-3 border-t border-zinc-100 dark:border-zinc-800">
                      <span className="text-xs text-zinc-400">{tool.category}</span>
                      <span className={`text-[10px] uppercase tracking-wider font-bold ${
                        tool.pricing === "Free" || tool.pricing === "Open Source"
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-zinc-400"
                      }`}>{tool.pricing}</span>
                    </div>
                  </Link>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* ==========================================================
             CTA — confident dark block, indigo accent
             ========================================================== */}
        <section className="bg-zinc-950 dark:bg-zinc-900 border-y border-zinc-200 dark:border-zinc-800">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-28 text-center">
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-semibold text-white tracking-tight mb-5 max-w-3xl mx-auto">
              Find the right AI tool without the guesswork.
            </h2>
            <p className="text-lg text-zinc-400 max-w-2xl mx-auto mb-10 leading-relaxed">
              {reviewedCount} tools we have opened ourselves, with the limitations written
              down. Free to browse, and paid placements are labelled as such.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Link
                href="/ai-directory"
                className="inline-flex items-center justify-center gap-2 h-12 px-6 bg-white text-zinc-950 hover:bg-zinc-200 rounded-md text-base font-medium transition-colors"
              >
                Browse the directory
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/about"
                className="inline-flex items-center justify-center gap-2 h-12 px-6 bg-transparent text-white border border-zinc-700 hover:border-zinc-500 hover:bg-zinc-900 rounded-md text-base font-medium transition-colors"
              >
                How it works
              </Link>
            </div>
          </div>
        </section>

        {/* ==========================================================
             SUPPORT THE AUTHOR — quiet, elegant, not desperate
             ========================================================== */}
        <section className="border-b border-zinc-200 dark:border-zinc-800">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-start">
              <div className="lg:col-span-7">
                <Badge variant="neutral" className="mb-4">
                  Built by one person
                </Badge>
                <h2 className="text-3xl sm:text-4xl font-semibold text-zinc-950 dark:text-white tracking-tight mb-5">
                  If these tools save you time, consider buying me a coffee.
                </h2>
                <p className="text-lg text-zinc-600 dark:text-zinc-400 leading-relaxed mb-8">
                  This site is built and maintained by{" "}
                  <a
                    href="https://shahzebzafar.netlify.app/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-zinc-950 dark:text-white font-medium underline underline-offset-4 decoration-zinc-300 dark:decoration-zinc-700 hover:decoration-indigo-500"
                  >
                    Shahzeb Zafar
                  </a>
                  . There are no ads, no tracking, and no premium tier. Hosting and domain
                  fees come out of pocket. If a tool here saved you 30 minutes, that&apos;s
                  worth a coffee.
                </p>

                <div className="flex flex-wrap gap-3 mb-8">
                  <a
                    href="https://buymeacoffee.com/shahzebzafar"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 h-11 px-5 bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 hover:bg-zinc-800 dark:hover:bg-zinc-200 rounded-md text-sm font-medium transition-colors"
                  >
                    <Coffee className="w-4 h-4" />
                    Buy me a coffee
                  </a>
                  <a
                    href="mailto:shahzaibzafar093@gmail.com"
                    className="inline-flex items-center gap-2 h-11 px-5 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 rounded-md text-sm font-medium transition-colors"
                  >
                    Get in touch
                  </a>
                </div>

                <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
                  <a
                    href="https://github.com/chshahzebZafar/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors"
                  >
                    <Github className="w-4 h-4" />
                    GitHub
                  </a>
                  <a
                    href="https://x.com/SHAHZEBZAFAR99"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors"
                  >
                    <Twitter className="w-4 h-4" />
                    Twitter
                  </a>
                  <a
                    href="https://www.linkedin.com/in/shahzaib-zafer/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors"
                  >
                    <Linkedin className="w-4 h-4" />
                    LinkedIn
                  </a>
                  <a
                    href="https://shahzebzafar.netlify.app/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors"
                  >
                    <Globe className="w-4 h-4" />
                    Portfolio
                  </a>
                </div>
              </div>

              <div className="lg:col-span-5 lg:pl-10 lg:border-l lg:border-zinc-200 lg:dark:border-zinc-800">
                <div className="text-sm text-zinc-500 dark:text-zinc-400 mb-4 inline-flex items-center gap-2">
                  <QrCode className="w-4 h-4" />
                  Or scan to support
                </div>
                <div className="inline-block bg-white dark:bg-zinc-100 rounded-lg p-4 border border-zinc-200 dark:border-zinc-300">
                  <Image
                    src="/qr-code.png"
                    alt="Support QR Code"
                    width={200}
                    height={200}
                    className="object-contain rounded-md"
                  />
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-500 mt-4 max-w-xs">
                  Works with any QR-capable payment app. Donations are completely optional —
                  the tools stay free either way.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
