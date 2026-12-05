import { NextResponse, type NextRequest } from "next/server";

/**
 * 410 Gone for the free tools and the blog.
 *
 * The site is a directory now. Those 59 tool pages and 27 posts were removed
 * deliberately, and 410 is how you say that: 404 means "not found, maybe try
 * later" and Google rechecks it for a long time, while 410 means "removed on
 * purpose" and drops the URL from the index far faster. For a planned removal
 * of half a site, the distinction is the whole point.
 *
 * Not a redirect to /ai-directory, which was the other option. A hashtag
 * generator and an AI tools directory are not the same page, and Google treats
 * a mass redirect to an unrelated destination as a soft 404 anyway - it would
 * preserve nothing while making the removal harder to read in Search Console.
 *
 * The source is not lost: tag `before-tools-removal` and branch
 * `backup/before-tools-removal` hold every deleted file, and
 * D:\Personal Projects\backups\ has a zip. Restore one with
 *   git checkout before-tools-removal -- app/tools/<name>
 * and delete its line from the matcher below.
 */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  return new NextResponse(
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>This page has been removed</title>
<style>
  :root { color-scheme: light dark; }
  body {
    font: 16px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    margin: 0; min-height: 100vh; display: grid; place-items: center;
    padding: 24px; background: #fff; color: #18181b;
  }
  @media (prefers-color-scheme: dark) { body { background: #09090b; color: #fafafa; } }
  main { max-width: 32rem; }
  h1 { font-size: 1.5rem; letter-spacing: -0.01em; margin: 0 0 .75rem; }
  p { color: #52525b; margin: 0 0 1.5rem; }
  @media (prefers-color-scheme: dark) { p { color: #a1a1aa; } }
  a.btn {
    display: inline-block; text-decoration: none; font-weight: 500; font-size: .875rem;
    padding: .625rem 1rem; border-radius: .375rem; background: #18181b; color: #fff;
  }
  @media (prefers-color-scheme: dark) { a.btn { background: #fafafa; color: #18181b; } }
</style>
</head>
<body>
  <main>
    <h1>This page has been removed</h1>
    <p>
      We retired the free tools and the blog to concentrate on the AI directory —
      tools we have opened ourselves and written about honestly, including what
      each one is bad at.
    </p>
    <a class="btn" href="/ai-directory">Browse the AI directory</a>
  </main>
</body>
</html>`,
    {
      status: 410,
      headers: {
        "content-type": "text/html; charset=utf-8",
        // Belt and braces: the meta tag above can only be read by something
        // that parses the body, and a 410 body often is not parsed at all.
        "x-robots-tag": "noindex",
        // Removal is permanent, so the answer is cacheable. Without this every
        // crawl of 86 dead URLs reaches the function.
        "cache-control": "public, max-age=3600",
        "x-removed-path": pathname,
      },
    }
  );
}

/**
 * Scoped tightly on purpose. Middleware runs on every matched request, and a
 * loose pattern here would 410 pages that still exist.
 */
export const config = {
  matcher: ["/tools", "/tools/:path*", "/blog", "/blog/:path*"],
};
