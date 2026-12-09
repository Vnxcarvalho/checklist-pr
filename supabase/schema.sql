-- PR Agenda: banco no Supabase. A tabela prs guarda PRs, Releases de PRD e Requisições para o DBA (coluna kind). Rode tudo no SQL Editor do projeto (uma vez).
--
-- Permissões (garantidas aqui, no banco; a tela só esconde o que já é proibido):
--  - Cada pessoa vê só os PRs que subiu e os em que foi marcada como revisora.
--  - O autor edita, move e exclui o próprio PR, mas nunca o aprova nem o reprova.
--  - Só um revisor marcado no PR aprova, reprova ou pede ajustes, e só mexendo no status.

-- ------------------------------------------------------------------ perfis
-- lista de quem já entrou: usada para ligar o "@Nome" da mensagem do Chat a uma conta
create table if not exists public.profiles (
  id         uuid primary key references auth.users on delete cascade,
  name       text not null check (char_length(name) between 1 and 120),
  email      text not null,
  name_key   text not null default '',
  photo      text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "perfis: quem entrou vê" on public.profiles;
create policy "perfis: quem entrou vê" on public.profiles
  for select to authenticated using (true);

drop policy if exists "perfis: cada um cria o seu" on public.profiles;
create policy "perfis: cada um cria o seu" on public.profiles
  for insert to authenticated
  with check (id = (select auth.uid()) and email = (select auth.jwt() ->> 'email'));

drop policy if exists "perfis: cada um atualiza o seu" on public.profiles;
create policy "perfis: cada um atualiza o seu" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()) and email = (select auth.jwt() ->> 'email'));

-- ------------------------------------------------------------------ PRs
create table if not exists public.prs (
  id               uuid primary key default gen_random_uuid(),
  author_id        uuid not null default auth.uid() references auth.users on delete cascade,
  author_name      text not null default '',
  author_email     text not null default '',
  repo             text not null check (char_length(repo) between 1 and 200),
  tags             text[] not null default '{}',
  title            text not null check (char_length(title) between 1 and 500),
  kind             text not null default 'pr',     -- pr | release (Release de PRD) | dba (Requisição para o DBA)
  url              text not null default '',
  number           integer,
  project          text not null default '',
  reviewers        text[] not null default '{}',   -- como veio do Chat: "Nome - cargo"
  reviewer_links   uuid[] not null default '{}',   -- conta de cada revisor acima (null = sem conta)
  reviewer_ids     uuid[] not null default '{}' check (cardinality(reviewer_ids) <= 20),
  status           text not null default 'review' constraint prs_status_check check (status in ('review', 'changes', 'approved', 'rejected', 'merged')),
  status_at        timestamptz,
  status_by        uuid,
  approved_by      uuid,
  approved_by_name text,
  approved_at      timestamptz,
  sent_at          timestamptz not null,
  raw              text not null default '',
  created_at       timestamptz not null default now(),
  -- o autor não pode se marcar como revisor do próprio PR
  constraint author_not_reviewer check (not (author_id = any (reviewer_ids)))
);

-- bancos criados antes do status "Reprovado": atualiza a lista de status permitidos
alter table public.prs drop constraint if exists prs_status_check;
alter table public.prs add constraint prs_status_check
  check (status in ('review', 'changes', 'approved', 'rejected', 'merged'));

-- tipos de item: PR, Release de PRD e Requisição para o DBA (só o PR exige link)
alter table public.prs add column if not exists kind text not null default 'pr';
alter table public.prs alter column url set default '';
alter table public.prs drop constraint if exists prs_kind_check;
alter table public.prs add constraint prs_kind_check check (kind in ('pr', 'release', 'dba'));
alter table public.prs drop constraint if exists prs_url_check;
alter table public.prs add constraint prs_url_check
  check (char_length(url) <= 2000 and (kind <> 'pr' or char_length(url) >= 1));

create index if not exists prs_author_idx on public.prs (author_id);
create index if not exists prs_reviewers_idx on public.prs using gin (reviewer_ids);

alter table public.prs enable row level security;

drop policy if exists "prs: autor e revisores veem" on public.prs;
create policy "prs: autor e revisores veem" on public.prs
  for select to authenticated
  using (author_id = (select auth.uid()) or (select auth.uid()) = any (reviewer_ids));

drop policy if exists "prs: cria em nome próprio" on public.prs;
create policy "prs: cria em nome próprio" on public.prs
  for insert to authenticated
  with check (author_id = (select auth.uid()));

-- o que cada um pode mudar no update é conferido pelo gatilho abaixo
drop policy if exists "prs: autor e revisores alteram" on public.prs;
create policy "prs: autor e revisores alteram" on public.prs
  for update to authenticated
  using (author_id = (select auth.uid()) or (select auth.uid()) = any (reviewer_ids));

drop policy if exists "prs: só o autor exclui" on public.prs;
create policy "prs: só o autor exclui" on public.prs
  for delete to authenticated
  using (author_id = (select auth.uid()));

-- ------------------------------------------------------------------ regras de aprovação
create or replace function public.prs_guard() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  my_name text;
begin
  -- sem usuário (SQL Editor / service role): manutenção, sem regras
  if me is null then
    return new;
  end if;

  select p.name into my_name from public.profiles p where p.id = me;

  if tg_op = 'INSERT' then
    if new.status in ('approved', 'rejected') then
      raise exception 'Só quem foi marcado para revisar pode aprovar ou reprovar.' using errcode = '42501';
    end if;
    new.author_id        := me;
    new.author_name      := coalesce(my_name, auth.jwt() ->> 'email', '');
    new.author_email     := coalesce(auth.jwt() ->> 'email', '');
    new.approved_by      := null;
    new.approved_by_name := null;
    new.approved_at      := null;
    new.status_at        := now();
    new.status_by        := me;
    new.created_at       := now();
    return new;
  end if;

  -- UPDATE
  if me = old.author_id then
    -- autor: muda tudo, menos o dono e a decisão dos revisores (aprovar / reprovar)
    if new.author_id is distinct from old.author_id then
      raise exception 'O autor não pode ser trocado.' using errcode = '42501';
    end if;
    if new.status in ('approved', 'rejected') and new.status is distinct from old.status then
      raise exception 'Só quem foi marcado para revisar pode aprovar ou reprovar.' using errcode = '42501';
    end if;
    new.author_name      := old.author_name;
    new.author_email     := old.author_email;
    new.created_at       := old.created_at;
    new.approved_by      := old.approved_by;
    new.approved_by_name := old.approved_by_name;
    new.approved_at      := old.approved_at;

  elsif me = any (old.reviewer_ids) then
    -- revisor marcado: só o status
    if (to_jsonb(new) - array['status', 'status_at', 'status_by', 'approved_by', 'approved_by_name', 'approved_at'])
       is distinct from
       (to_jsonb(old) - array['status', 'status_at', 'status_by', 'approved_by', 'approved_by_name', 'approved_at']) then
      raise exception 'Revisores só podem mudar o status.' using errcode = '42501';
    end if;
    if new.status not in ('review', 'changes', 'approved', 'rejected') then
      raise exception 'Só quem criou marca como concluído.' using errcode = '42501';
    end if;
    if new.status = 'approved' and old.status is distinct from 'approved' then
      new.approved_by      := me;
      new.approved_by_name := coalesce(my_name, auth.jwt() ->> 'email', '');
      new.approved_at      := now();
    else
      new.approved_by      := old.approved_by;
      new.approved_by_name := old.approved_by_name;
      new.approved_at      := old.approved_at;
    end if;

  else
    raise exception 'Você não está marcado neste item.' using errcode = '42501';
  end if;

  if new.status is distinct from old.status then
    new.status_at := now();
    new.status_by := me;
  else
    new.status_at := old.status_at;
    new.status_by := old.status_by;
  end if;
  return new;
end;
$$;

drop trigger if exists prs_guard on public.prs;
create trigger prs_guard
  before insert or update on public.prs
  for each row execute function public.prs_guard();

-- ------------------------------------------------------------------ tempo real
-- a agenda de todo mundo atualiza sozinha quando um PR muda
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'prs') then
    alter publication supabase_realtime add table public.prs;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'profiles') then
    alter publication supabase_realtime add table public.profiles;
  end if;
end $$;
