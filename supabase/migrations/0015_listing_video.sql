-- A video for a listing.
--
-- Independent of the other migrations: it adds one nullable column to the
-- submissions table and nothing else, so it can be applied on its own and in
-- any order relative to 0013 and 0014.
--
-- Stores whatever URL the owner gave us, verbatim. The decision about which
-- hosts may be embedded belongs in the application, not in the column: a host
-- we are willing to put in an iframe today is not necessarily one we will
-- still trust next year, and rewriting a check constraint to change that
-- would mean a migration every time. Anything we will not embed is rendered
-- as a plain link instead, so an unexpected value degrades rather than breaks.

alter table public.submissions
  add column if not exists video_url text;

comment on column public.submissions.video_url is
  'Owner-supplied video URL (YouTube, Vimeo, Loom, ...). Embedded when the host is on the application allowlist, otherwise shown as a link.';

notify pgrst, 'reload schema';
