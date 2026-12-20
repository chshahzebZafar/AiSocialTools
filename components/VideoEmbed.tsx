import { parseVideoUrl } from "@/lib/video-embed";

/**
 * The listing's video.
 *
 * A 16:9 iframe for a host we embed, and an honest link for one we do not.
 * `loading="lazy"` keeps a third-party player off the critical path: the
 * frame is not fetched until someone scrolls to it, so a listing with a
 * video costs the same to open as one without.
 */
export function VideoEmbed({ url, toolName }: { url?: string | null; toolName: string }) {
  const video = parseVideoUrl(url);
  if (!video) return null;

  return (
    <div>
      <h2 className="text-xl font-semibold text-zinc-950 dark:text-white tracking-tight mb-4">
        Watch {toolName} in action
      </h2>

      {video.embedUrl ? (
        <div className="relative w-full overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-950 aspect-video">
          <iframe
            src={video.embedUrl}
            title={`${toolName} video`}
            loading="lazy"
            allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
            className="absolute inset-0 w-full h-full border-0"
          />
        </div>
      ) : (
        <a
          href={video.href}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="inline-flex items-center gap-2 text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
        >
          Watch on {video.provider}
          <span aria-hidden="true">&rarr;</span>
        </a>
      )}
    </div>
  );
}
