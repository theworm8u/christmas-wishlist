create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table private.owners (id uuid primary key references auth.users(id) on delete cascade);
create function public.is_owner() returns boolean language sql stable security definer set search_path = '' as $$ select exists(select 1 from private.owners where id=auth.uid()) $$;
revoke all on function public.is_owner() from public;
grant execute on function public.is_owner() to authenticated;
create table public.wishlist_settings (
 id boolean primary key default true check(id), name text not null default 'Christmas Wishlist' check(length(name) between 1 and 100)
);
insert into public.wishlist_settings default values;
create table public.gifts (
 id uuid primary key default gen_random_uuid(),
 name text not null check(length(name) between 1 and 200),
 description text not null default '' check(length(description)<=3000),
 notes text not null default '' check(length(notes)<=1000),
 image_url text check(length(image_url)<=2048 and image_url ~ '^https://'),
 product_url text check(length(product_url)<=2048 and product_url ~ '^https?://'),
 price text check(length(price)<=80),
 claimed boolean not null default false,
 position integer not null default 0,
 created_at timestamptz not null default now()
);
create index gifts_order_idx on public.gifts(position,created_at,id);
create table private.claims(gift_id uuid primary key references public.gifts(id) on delete cascade, secret_hash text not null);
alter table public.gifts enable row level security;
alter table public.wishlist_settings enable row level security;
revoke all on public.gifts,public.wishlist_settings from anon,authenticated;
grant select on public.gifts,public.wishlist_settings to anon,authenticated;
grant insert(name,description,notes,image_url,product_url,price,position),update(name,description,notes,image_url,product_url,price,position),delete on public.gifts to authenticated;
grant update(name) on public.wishlist_settings to authenticated;
create policy read_gifts on public.gifts for select using(true);
create policy owner_insert on public.gifts for insert to authenticated with check(public.is_owner());
create policy owner_update on public.gifts for update to authenticated using(public.is_owner()) with check(public.is_owner());
create policy owner_delete on public.gifts for delete to authenticated using(public.is_owner());
create policy read_settings on public.wishlist_settings for select using(true);
create policy owner_settings on public.wishlist_settings for update to authenticated using(public.is_owner()) with check(public.is_owner());
create function public.claim_gift(p_id uuid,p_secret text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_secret is null or p_secret !~ '^[a-f0-9]{64}$' then return false; end if;
 update public.gifts set claimed=true where id=p_id and claimed=false;
 if not found then return false; end if;
 insert into private.claims values(p_id,encode(extensions.digest(p_secret,'sha256'),'hex'));
 return true;
end $$;
create function public.release_gift(p_id uuid,p_secret text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.gifts where id=p_id for update;
 if not found then return false; end if;
 if not exists(select 1 from private.claims where gift_id=p_id and secret_hash=encode(extensions.digest(p_secret,'sha256'),'hex')) then return false; end if;
 delete from private.claims where gift_id=p_id;
 update public.gifts set claimed=false where id=p_id;
 return true;
end $$;
create function public.reset_gift(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_owner() then raise exception 'Forbidden'; end if;
 perform 1 from public.gifts where id=p_id for update;
 delete from private.claims where gift_id=p_id;
 update public.gifts set claimed=false where id=p_id;
end $$;
create function public.reorder_gifts(p_ids uuid[]) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_owner() then raise exception 'Forbidden'; end if;
 lock table public.gifts in share row exclusive mode;
 if cardinality(p_ids) != (select count(*) from public.gifts) or cardinality(p_ids) != (select count(distinct x) from unnest(p_ids) x) or exists(select 1 from unnest(p_ids) x where not exists(select 1 from public.gifts where id=x)) then raise exception 'List changed; refresh'; end if;
 update public.gifts g set position=u.n from unnest(p_ids) with ordinality u(id,n) where g.id=u.id;
end $$;
revoke all on function public.claim_gift(uuid,text),public.release_gift(uuid,text),public.reset_gift(uuid),public.reorder_gifts(uuid[]) from public;
grant execute on function public.claim_gift(uuid,text),public.release_gift(uuid,text) to anon,authenticated;
grant execute on function public.reset_gift(uuid),public.reorder_gifts(uuid[]) to authenticated;
create table private.metadata_quota(owner_id uuid primary key,window_start timestamptz not null,hits integer not null);
create function public.consume_metadata_quota() returns boolean language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if not public.is_owner() then return false; end if;
 insert into private.metadata_quota values(auth.uid(),now(),1)
 on conflict(owner_id) do update set hits=case when private.metadata_quota.window_start < now()-interval '1 minute' then 1 else private.metadata_quota.hits+1 end,
 window_start=case when private.metadata_quota.window_start < now()-interval '1 minute' then now() else private.metadata_quota.window_start end returning hits into n;
 return n<=10;
end $$;
revoke all on function public.consume_metadata_quota() from public;
grant execute on function public.consume_metadata_quota() to authenticated;
alter publication supabase_realtime add table public.gifts,public.wishlist_settings;
