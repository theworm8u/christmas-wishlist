begin;
alter table public.gifts add column if not exists recipient text not null default 'David';
alter table public.gifts add constraint gifts_recipient_check
  check (recipient in ('David','Katie','Arthur','Oscar','Ernest','Buffy'));
create index if not exists gifts_recipient_order_idx on public.gifts(recipient,position,created_at,id);
grant insert(recipient), update(recipient) on public.gifts to authenticated;

create or replace function public.reorder_recipient_gifts(p_recipient text,p_ids uuid[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then raise exception 'Forbidden'; end if;
  if p_recipient is null or p_recipient not in ('David','Katie','Arthur','Oscar','Ernest','Buffy') or p_ids is null then
    raise exception 'Invalid recipient or list';
  end if;
  lock table public.gifts in share row exclusive mode;
  if cardinality(p_ids) <> (select count(*) from public.gifts where recipient=p_recipient)
     or cardinality(p_ids) <> (select count(distinct x) from unnest(p_ids) x)
     or exists(select 1 from unnest(p_ids) x where not exists(select 1 from public.gifts where id=x and recipient=p_recipient))
  then raise exception 'List changed; refresh and try again'; end if;
  update public.gifts g set position=u.n
  from unnest(p_ids) with ordinality u(id,n)
  where g.id=u.id and g.recipient=p_recipient;
end $$;
revoke all on function public.reorder_recipient_gifts(text,uuid[]) from public,anon,authenticated;
grant execute on function public.reorder_recipient_gifts(text,uuid[]) to authenticated;
commit;
