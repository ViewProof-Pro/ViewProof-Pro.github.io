-- ViewProof shared database
-- Run this once in Supabase: Dashboard → SQL Editor → New query → paste → Run.
-- Safe to run again (it only creates what is missing and replaces the functions).

create table if not exists public.viewproof_state (
  id          text primary key,
  rev         bigint      not null default 0,
  data        jsonb       not null,
  updated_at  timestamptz not null default now()
);

-- Row Level Security: the browser may read the row, but may only change it
-- through the two functions below (which enforce the revision check).
alter table public.viewproof_state enable row level security;

drop policy if exists "viewproof read" on public.viewproof_state;
create policy "viewproof read" on public.viewproof_state
  for select to anon, authenticated using (true);

revoke insert, update, delete on public.viewproof_state from anon, authenticated;
grant select on public.viewproof_state to anon, authenticated;

-- Save the workspace only if nobody else saved since `p_expected`.
-- Returns {ok:true, rev} on success or {ok:false, rev, data} with the newer copy.
create or replace function public.vp_save(p_id text, p_expected bigint, p_data jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  cur public.viewproof_state%rowtype;
begin
  if p_data is null or jsonb_typeof(p_data) <> 'object' or (p_data->>'version') is distinct from '2' then
    raise exception 'invalid workspace payload';
  end if;

  select * into cur from public.viewproof_state where id = p_id for update;

  if not found then
    if p_expected <> 0 then
      return jsonb_build_object('ok', false, 'rev', 0, 'data', null);
    end if;
    insert into public.viewproof_state (id, rev, data) values (p_id, 1, p_data)
      on conflict (id) do nothing;
    if not found then
      select * into cur from public.viewproof_state where id = p_id;
      return jsonb_build_object('ok', false, 'rev', cur.rev, 'data', cur.data);
    end if;
    return jsonb_build_object('ok', true, 'rev', 1);
  end if;

  if cur.rev <> p_expected then
    return jsonb_build_object('ok', false, 'rev', cur.rev, 'data', cur.data);
  end if;

  update public.viewproof_state
     set rev = cur.rev + 1, data = p_data, updated_at = now()
   where id = p_id;
  return jsonb_build_object('ok', true, 'rev', cur.rev + 1);
end;
$$;

-- Wipe the workspace (the app re-creates and re-seeds it on next load).
create or replace function public.vp_reset(p_id text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.viewproof_state where id = p_id;
$$;

revoke all on function public.vp_save(text, bigint, jsonb) from public;
revoke all on function public.vp_reset(text) from public;
grant execute on function public.vp_save(text, bigint, jsonb) to anon, authenticated;
grant execute on function public.vp_reset(text) to anon, authenticated;

-- Make the new table/functions visible to the REST API immediately.
notify pgrst, 'reload schema';
