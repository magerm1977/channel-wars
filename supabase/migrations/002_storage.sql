-- Logo bucket. Public read of approved images only.
-- Uploads are performed by the Next.js service role after PNG/JPEG/WebP
-- validation and sharp re-encode. SVG and HTML are never accepted.
-- Anon/authenticated cannot insert, update, or delete objects.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'logos',
  'logos',
  true,
  1000000,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "public read logos" on storage.objects;
drop policy if exists "authenticated upload logos" on storage.objects;
drop policy if exists "anon upload logos" on storage.objects;
drop policy if exists "public insert logos" on storage.objects;
drop policy if exists "public update logos" on storage.objects;
drop policy if exists "public delete logos" on storage.objects;
drop policy if exists "Give users authenticated access to folder 1oj01fe_0" on storage.objects;

create policy "public read logos"
on storage.objects
for select
to anon, authenticated
using (
  bucket_id = 'logos'
  and coalesce(metadata->>'mimetype', 'image/webp') in (
    'image/png',
    'image/jpeg',
    'image/webp'
  )
);

-- Intentionally no INSERT/UPDATE/DELETE policies for anon or authenticated.
