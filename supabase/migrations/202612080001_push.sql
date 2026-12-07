create table public.church_push_keys (id int primary key check(id=1), keys jsonb not null);
create table public.church_push_devices (endpoint text primary key, member uuid not null references public.church_members(id) on delete cascade, keys jsonb not null, groups text[] not null);
alter table public.church_push_keys enable row level security;
alter table public.church_push_devices enable row level security;
revoke all on public.church_push_keys,public.church_push_devices from public,anon,authenticated;
grant all on public.church_push_keys,public.church_push_devices to service_role;
