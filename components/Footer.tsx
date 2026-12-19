import Link from "next/link";
import { Coffee, Mail, Github, Twitter, Linkedin, Globe } from "lucide-react";

interface FooterLink {
  href: string;
  label: string;
  badge?: string;
}

interface FooterSection {
  title: string;
  links: FooterLink[];
}

/**
 * Four columns, and each link appears in exactly one of them.
 *
 * The previous version carried Pricing twice, and Chat & writing and Image
 * generation twice each, because the directory column and the categories
 * column had grown to cover the same ground. A footer repeating itself is not
 * a second chance to find something - it reads as a site that has lost track
 * of its own shape, and it splits the internal link weight for those pages
 * across two anchors instead of pointing once, clearly.
 */
const linkSections: FooterSection[] = [
  {
    title: "Product",
    links: [
      { href: "/", label: "Home" },
      { href: "/ai-directory", label: "AI directory" },
      { href: "/pricing", label: "Pricing" },
      { href: "/faq", label: "FAQ" },
    ],
  },
  {
    // Site-wide route into the directory's indexable pages. Without this the
    // only path to a collection was scrolling to the bottom of /ai-directory -
    // so every one of them sat 2 clicks deep at best.
    title: "Collections",
    links: [
      { href: "/ai-directory/collections/free-ai-video-generators", label: "Free AI video" },
      { href: "/ai-directory/collections/ai-coding-assistants", label: "Coding assistants" },
      { href: "/ai-directory/collections/open-source-ai-tools", label: "Open source AI" },
      { href: "/ai-directory/submit", label: "Submit a tool" },
    ],
  },
  {
    // Directory categories now the free tools are gone. Each of these is an
    // indexable page with written orientation on it, which the old /tools
    // shortcuts were not.
    title: "Categories",
    links: [
      { href: "/ai-directory/category/chat-writing", label: "Chat & writing" },
      { href: "/ai-directory/category/image-generation", label: "Image generation" },
      { href: "/ai-directory/category/video", label: "Video" },
      { href: "/ai-directory/category/code", label: "Code" },
      { href: "/ai-directory/category/audio-voice", label: "Audio & voice" },
    ],
  },
  {
    title: "Company",
    links: [
      { href: "/about", label: "About" },
      { href: "/contact", label: "Contact" },
      // Sitewide, so every indexable page is reachable in two clicks from
      // anywhere. The articles had one internal link each before this.
      { href: "/site-map", label: "Site map" },
      { href: "/privacy", label: "Privacy" },
      { href: "/terms", label: "Terms" },
    ],
  },
];

const socialLinks = [
  { href: "https://github.com/chshahzebZafar/", icon: Github, label: "GitHub" },
  { href: "https://x.com/SHAHZEBZAFAR99", icon: Twitter, label: "Twitter" },
  { href: "https://www.linkedin.com/in/shahzaib-zafer/", icon: Linkedin, label: "LinkedIn" },
  { href: "https://shahzebzafar.netlify.app/", icon: Globe, label: "Website" },
  { href: "mailto:shahzaibzafar093@gmail.com", icon: Mail, label: "Email" },
];

export default function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="bg-white dark:bg-zinc-950 border-t border-zinc-200 dark:border-zinc-800">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
        {/*
          Brand anchored left, four link columns to its right, all on one row.
          Twelve columns divide as 4 + 2 + 2 + 2 + 2, so the four lists are
          evenly spaced and the brand gets the width its sentence needs. The
          old layout gave the links three columns to hold four lists, which put
          the fourth on a row of its own beside two columns of nothing.
        */}
        <div className="grid grid-cols-2 gap-x-8 gap-y-12 lg:grid-cols-12 lg:gap-x-8">
          <div className="col-span-2 lg:col-span-4 lg:pr-8">
            <Link href="/" className="inline-flex items-center gap-2.5 mb-5">
              <div className="w-7 h-7 bg-zinc-950 dark:bg-white rounded-md flex items-center justify-center">
                <div className="w-2.5 h-2.5 bg-white dark:bg-zinc-950 rounded-sm" />
              </div>
              <span className="text-[15px] font-semibold text-zinc-950 dark:text-white tracking-tight">
                AI Social Tools
              </span>
            </Link>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-xs mb-7">
              A directory of AI tools, each one checked by a person before it goes
              live — including what it is bad at.
            </p>
            <a
              href="https://buymeacoffee.com/shahzebzafar"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 h-10 text-sm font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-md transition-colors"
            >
              <Coffee className="w-4 h-4" />
              Buy me a coffee
            </a>
          </div>

          {linkSections.map((section) => (
            <div key={section.title} className="lg:col-span-2">
              <h3 className="text-xs font-semibold text-zinc-950 dark:text-white uppercase tracking-wider mb-5">
                {section.title}
              </h3>
              <ul className="space-y-3">
                {section.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="text-sm text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors inline-flex items-center gap-1.5"
                    >
                      {link.label}
                      {link.badge && (
                        <span className="inline-flex items-center px-1.5 h-4 rounded text-[10px] font-semibold bg-indigo-600 text-white leading-none">
                          {link.badge}
                        </span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Bottom */}
        <div className="mt-16 pt-8 border-t border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <p className="text-xs text-zinc-500 dark:text-zinc-500">
            © {currentYear} AI Social Tools. Built by{" "}
            <a
              href="https://shahzebzafar.netlify.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition-colors"
            >
              Shahzeb Zafar
            </a>
            .
          </p>
          <div className="flex items-center gap-1">
            {socialLinks.map((s) => (
              <a
                key={s.label}
                href={s.href}
                target={s.href.startsWith("http") ? "_blank" : undefined}
                rel={s.href.startsWith("http") ? "noopener noreferrer" : undefined}
                aria-label={s.label}
                className="w-8 h-8 flex items-center justify-center rounded-md text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors"
              >
                <s.icon className="w-4 h-4" />
              </a>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
