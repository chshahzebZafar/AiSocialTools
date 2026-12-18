-- Images for curated listings, and tiered upload slots.
--
-- Why this exists: every one of the 36 written reviews is a CURATED entry from
-- lib/ai-directory.ts, and curated entries have no submissions row. Uploads
-- hang off submission_id, so the set of reviewed listings and the set of
-- listings that can hold an image were disjoint by construction - a homepage
-- carousel of "reviewed listings with their image" would have rendered empty
-- forever.
--
-- The fix is to let a row be owned by EITHER a submission or a curated slug.
-- A curated image has no owner to upload it, so those are admin-uploaded:
-- screenshots we took while reviewing the tool. That is the right shape for
-- this site anyway - it keeps the most prominent images on the homepage ours
-- rather than vendor marketing.
--
-- Independent of the other pending migrations: it only alters the
-- listing_images table created in 0009. Idempotent.

-- ---------------------------------------------------------------------------
-- Either owner, never both, never neither.
-- ---------------------------------------------------------------------------
alter table public.listing_images
  alter column submission_id drop not null;

alter table public.listing_images
  add column if not exists slug text;

-- Existing rows all carry a submission_id and a null slug, so they satisfy
-- this already and the constraint applies without a rewrite of the data.
do $$ begin
  alter table public.listing_images
    add constraint listing_images_one_owner
    check (num_nonnulls(submission_id, slug) = 1);
exception when duplicate_object then null; end $$;

-- The curated gallery reads "approved images for this slug, in order".
create index if not exists listing_images_curated_gallery_idx
  on public.listing_images (slug, position)
  where status = 'approved' and slug is not null;

-- ---------------------------------------------------------------------------
-- The owner read policy referenced submission_id directly, which is now
-- nullable. A null submission_id makes the EXISTS fall through to false, so a
-- curated image is simply not an owner's to see - which is correct, nobody
-- owns it but us. Recreated only to say so out loud and to be explicit that
-- the null case was considered rather than overlooked.
-- ---------------------------------------------------------------------------
drop policy if exists listing_images_owner_read on public.listing_images;
create policy listing_images_owner_read on public.listing_images
  for select to authenticated
  using (
    listing_images.submission_id is not null
    and exists (
      select 1 from public.submissions s
      where s.id = listing_images.submission_id
        and s.owner_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- Public read for approved curated images.
--
-- Submission-owned images are read server-side with the service role, so they
-- never needed an anon policy. Curated ones are read the same way today, but
-- this makes the intent explicit: an approved image on a public listing is
-- public, and anything not approved is not readable by anon at all.
-- ---------------------------------------------------------------------------
drop policy if exists listing_images_public_approved_read on public.listing_images;
create policy listing_images_public_approved_read on public.listing_images
  for select to anon, authenticated
  using (status = 'approved');

notify pgrst, 'reload schema';
