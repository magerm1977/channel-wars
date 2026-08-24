-- Storage bucket for advertiser logos. Reject client-side writes except through signed uploads if used.
insert into storage.buckets (id, name, public)
values ('logos', 'logos', true)
on conflict (id) do nothing;

create policy "public read logos"
on storage.objects for select
to anon, authenticated
using (bucket_id = 'logos');
