/**
 * Turning an owner-supplied video URL into something safe to embed.
 *
 * An iframe hands the framed page a window on ours, so the host is checked
 * against a list rather than trusted because the URL looked like a video.
 * Anything not on the list still gets shown - as a link out, not an iframe.
 * That way an owner who hosts on something we have never heard of is not
 * silently ignored, and we are not embedding an arbitrary stranger's page.
 *
 * Every provider here is addressed by its privacy-preserving endpoint where
 * one exists: youtube-nocookie rather than youtube, and Vimeo with its
 * tracking parameter off.
 */

export interface VideoEmbed {
  /** The src for an iframe, when the host is one we embed. */
  embedUrl: string | null;
  /** The original, always safe to link to. */
  href: string;
  provider: string;
}

function idFromYouTube(u: URL): string | null {
  const host = u.hostname.replace(/^www\./, "").toLowerCase();
  if (host === "youtu.be") {
    const id = u.pathname.slice(1).split("/")[0];
    return /^[\w-]{11}$/.test(id) ? id : null;
  }
  if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
    if (u.pathname === "/watch") {
      const id = u.searchParams.get("v") ?? "";
      return /^[\w-]{11}$/.test(id) ? id : null;
    }
    const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([\w-]{11})/);
    if (m) return m[1];
  }
  return null;
}

function idFromVimeo(u: URL): string | null {
  const host = u.hostname.replace(/^www\./, "").toLowerCase();
  if (host !== "vimeo.com" && host !== "player.vimeo.com") return null;
  const m = u.pathname.match(/\/(\d{6,})/);
  return m ? m[1] : null;
}

function idFromLoom(u: URL): string | null {
  if (u.hostname.replace(/^www\./, "").toLowerCase() !== "loom.com") return null;
  const m = u.pathname.match(/^\/(?:share|embed)\/([0-9a-f]{20,})/i);
  return m ? m[1] : null;
}

/**
 * Parse a video URL. Returns null only when the input is not a usable http
 * address at all - a valid URL we cannot embed still comes back, as a link.
 */
export function parseVideoUrl(raw: string | undefined | null): VideoEmbed | null {
  if (!raw) return null;
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;

  const yt = idFromYouTube(u);
  if (yt) {
    return {
      embedUrl: `https://www.youtube-nocookie.com/embed/${yt}?rel=0`,
      href: u.toString(),
      provider: "YouTube",
    };
  }

  const vimeo = idFromVimeo(u);
  if (vimeo) {
    return {
      embedUrl: `https://player.vimeo.com/video/${vimeo}?dnt=1`,
      href: u.toString(),
      provider: "Vimeo",
    };
  }

  const loom = idFromLoom(u);
  if (loom) {
    return {
      embedUrl: `https://www.loom.com/embed/${loom}`,
      href: u.toString(),
      provider: "Loom",
    };
  }

  return { embedUrl: null, href: u.toString(), provider: u.hostname.replace(/^www\./, "") };
}
