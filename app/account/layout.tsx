import type { Metadata } from "next";

/**
 * Everything under /account is somebody's own data or a step in getting to it.
 *
 * These pages are client components, which cannot export metadata themselves,
 * so without this layout they inherited the site's default title and robots
 * tag - a password-reset page was telling Google it was "Best Free Online
 * Tools — No Signup Required 2026" and asking to be indexed.
 *
 * robots.txt already disallows /account, but that only asks a crawler not to
 * fetch the page; a URL can still be indexed from a link without being
 * fetched. noindex is the instruction that actually keeps it out, and it is
 * the one that matters for a page carrying a recovery token in its URL.
 */
export const metadata: Metadata = {
  title: "Your account — AISocialTools",
  robots: { index: false, follow: false },
};

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
