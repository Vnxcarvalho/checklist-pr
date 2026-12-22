-- PR Agenda: banco no Supabase. A tabela prs guarda PRs, Releases de PRD e Requisições para o DBA (coluna kind). Rode tudo no SQL Editor do projeto (uma vez).
--
-- Permissões (garantidas aqui, no banco; a tela só esconde o que já é proibido):
--  - Só entra quem está na lista de acesso (tabela members). O super admin adiciona e remove pessoas.
--  - Papéis: superadmin e admin (veem tudo e administram), member (cria e revisa), reviewer (só revisa) e
--    viewer (vê tudo, não muda nada). Só o super admin mexe em admins.
--  - member e reviewer veem só os PRs que subiram e os em que foram marcados como revisores.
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

-- false = removida da lista de acesso (o perfil fica, para o histórico continuar mostrando o nome)
alter table public.profiles add column if not exists active boolean not null default true;
-- false = não pode ser marcada como revisora (papel viewer)
alter table public.profiles add column if not exists can_review boolean not null default true;

-- ------------------------------------------------------------------ lista de acesso
create table if not exists public.members (
  email    text primary key check (email = lower(email) and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  role     text not null default 'member',
  added_by uuid default auth.uid(),
  added_at timestamptz not null default now()
);

alter table public.members drop constraint if exists members_role_check;
alter table public.members add constraint members_role_check
  check (role in ('superadmin', 'admin', 'member', 'reviewer', 'viewer'));

-- primeira vez: quem já usava o site continua com acesso. Só com a lista vazia, para rodar este arquivo
-- de novo não devolver o acesso de quem foi removido.
insert into public.members (email)
  select distinct lower(p.email) from public.profiles p
  where not exists (select 1 from public.members)
on conflict do nothing;

insert into public.members (email, role) values ('alanviniciuscarvalho@gmail.com', 'superadmin')
on conflict (email) do update set role = 'superadmin';

-- Papel de quem está logado: 'superadmin', 'admin', 'member', 'reviewer', 'viewer' ou null (sem acesso). O e-mail vem da identidade do
-- Google, e não do perfil, para ninguém ganhar acesso criando uma conta de outro tipo com o e-mail alheio.
create or replace function public.my_role() returns text
language sql stable security definer
set search_path = ''
as $$
  select m.role
  from auth.identities i
  join public.members m on m.email = lower(i.identity_data ->> 'email')
  where i.user_id = auth.uid() and i.provider = 'google'
  order by m.role = 'superadmin' desc
  limit 1
$$;
revoke execute on function public.my_role() from public, anon;
grant execute on function public.my_role() to authenticated;

create or replace function public.is_admin() returns boolean
language sql stable
set search_path = ''
as $$ select coalesce(public.my_role() in ('superadmin', 'admin'), false) $$;

-- Quem está logado pode dar ou tirar esse papel? Só o super admin mexe em admins; ninguém mexe no super admin.
create or replace function public.manages_role(r text) returns boolean
language sql stable
set search_path = ''
as $$
  select coalesce(case public.my_role()
    when 'superadmin' then r <> 'superadmin'
    when 'admin' then r in ('member', 'reviewer', 'viewer')
  end, false)
$$;
revoke execute on function public.is_admin(), public.manages_role(text) from public, anon;
grant execute on function public.is_admin(), public.manages_role(text) to authenticated;

alter table public.members enable row level security;
revoke all on public.members from anon, authenticated;
grant select, insert, delete, update (role) on public.members to authenticated;

drop policy if exists "acesso: super admin vê" on public.members;
drop policy if exists "acesso: super admin adiciona" on public.members;
drop policy if exists "acesso: super admin remove" on public.members;

drop policy if exists "acesso: admins veem" on public.members;
create policy "acesso: admins veem" on public.members
  for select to authenticated using ((select public.is_admin()));

drop policy if exists "acesso: admins adicionam" on public.members;
create policy "acesso: admins adicionam" on public.members
  for insert to authenticated with check (public.manages_role(role));

drop policy if exists "acesso: admins trocam o papel" on public.members;
create policy "acesso: admins trocam o papel" on public.members
  for update to authenticated using (public.manages_role(role)) with check (public.manages_role(role));

drop policy if exists "acesso: admins removem" on public.members;
create policy "acesso: admins removem" on public.members
  for delete to authenticated using (public.manages_role(role));

-- profiles.active e can_review sempre espelham a lista de acesso, mesmo que alguém tente mudar o próprio perfil
create or replace function public.profiles_flags() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  r text := (select m.role from public.members m where m.email = lower(new.email));
begin
  new.active     := r is not null;
  new.can_review := coalesce(r <> 'viewer', false);
  return new;
end;
$$;

drop trigger if exists profiles_flags on public.profiles;
create trigger profiles_flags
  before insert or update on public.profiles
  for each row execute function public.profiles_flags();

create or replace function public.members_sync() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  -- só "toca" o perfil: o gatilho acima recalcula
  update public.profiles set active = active
  where lower(email) = case when tg_op = 'DELETE' then old.email else new.email end;
  return null;
end;
$$;

drop trigger if exists members_sync on public.members;
create trigger members_sync
  after insert or delete or update of role on public.members
  for each row execute function public.members_sync();

update public.profiles set active = active;

-- ------------------------------------------------------------------ permissões dos perfis
alter table public.profiles enable row level security;

drop policy if exists "perfis: quem entrou vê" on public.profiles;
create policy "perfis: quem entrou vê" on public.profiles
  for select to authenticated using ((select public.my_role()) is not null);

drop policy if exists "perfis: cada um cria o seu" on public.profiles;
create policy "perfis: cada um cria o seu" on public.profiles
  for insert to authenticated
  with check ((select public.my_role()) is not null and id = (select auth.uid()) and email = (select auth.jwt() ->> 'email'));

drop policy if exists "perfis: cada um atualiza o seu" on public.profiles;
create policy "perfis: cada um atualiza o seu" on public.profiles
  for update to authenticated
  using ((select public.my_role()) is not null and id = (select auth.uid()))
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

-- quem já aprovou, quando o tipo exige mais de um aprovador: [{ id, name, at }]
alter table public.prs add column if not exists approvals jsonb not null default '[]';

-- o que foi pedido em "Solicitar ajustes" ou o motivo de "Reprovar"
alter table public.prs add column if not exists changes_note text not null default '' check (char_length(changes_note) <= 2000);

-- Requisição DBA: nome dos objetos do script (tabelas, colunas, procedures, views, functions…)
alter table public.prs add column if not exists objects text not null default '';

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
  using ((select public.my_role()) in ('superadmin', 'admin', 'viewer')
    or ((select public.my_role()) is not null and (author_id = (select auth.uid()) or (select auth.uid()) = any (reviewer_ids))));

drop policy if exists "prs: cria em nome próprio" on public.prs;
create policy "prs: cria em nome próprio" on public.prs
  for insert to authenticated
  with check ((select public.my_role()) in ('superadmin', 'admin', 'member') and author_id = (select auth.uid()));

-- o que cada um pode mudar no update é conferido pelo gatilho abaixo
drop policy if exists "prs: autor e revisores alteram" on public.prs;
create policy "prs: autor e revisores alteram" on public.prs
  for update to authenticated
  using ((select public.is_admin())
    or ((select public.my_role()) in ('member', 'reviewer') and (author_id = (select auth.uid()) or (select auth.uid()) = any (reviewer_ids))));

drop policy if exists "prs: só o autor exclui" on public.prs;
create policy "prs: só o autor exclui" on public.prs
  for delete to authenticated
  using ((select public.my_role()) <> 'viewer' and author_id = (select auth.uid()));

-- ------------------------------------------------------------------ equipes e regras (admins editam, todos leem)
create table if not exists public.teams (
  id        uuid primary key default gen_random_uuid(),
  name      text not null check (char_length(name) between 1 and 80),
  repos     text[] not null default '{}',   -- repositórios, projetos ou sistemas da equipe
  members   uuid[] not null default '{}',
  reviewers uuid[] not null default '{}'    -- revisores padrão
);

create table if not exists public.approval_rules (
  kind           text primary key check (kind in ('pr', 'release', 'dba')),
  min_approvals  integer not null default 1 check (min_approvals between 1 and 10),
  deadline_hours integer check (deadline_hours between 1 and 2160)   -- null = sem prazo
);
insert into public.approval_rules (kind) values ('pr'), ('release'), ('dba') on conflict do nothing;

alter table public.teams enable row level security;
alter table public.approval_rules enable row level security;
revoke all on public.teams, public.approval_rules from anon, authenticated;
grant select, insert, update, delete on public.teams to authenticated;
grant select, update on public.approval_rules to authenticated;

drop policy if exists "equipes: quem tem acesso vê" on public.teams;
create policy "equipes: quem tem acesso vê" on public.teams
  for select to authenticated using ((select public.my_role()) is not null);
drop policy if exists "equipes: admins editam" on public.teams;
create policy "equipes: admins editam" on public.teams
  for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists "regras: quem tem acesso vê" on public.approval_rules;
create policy "regras: quem tem acesso vê" on public.approval_rules
  for select to authenticated using ((select public.my_role()) is not null);
drop policy if exists "regras: admins editam" on public.approval_rules;
create policy "regras: admins editam" on public.approval_rules
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- ------------------------------------------------------------------ regras de aprovação
create or replace function public.prs_guard() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  my_name text;
  my_role text := public.my_role();
  min_ok  integer;
  who     text[] := array['reviewers', 'reviewer_links', 'reviewer_ids'];
  decided text[] := array['status', 'status_at', 'status_by', 'approved_by', 'approved_by_name', 'approved_at', 'approvals', 'changes_note'];
begin
  -- sem usuário (SQL Editor / service role): manutenção, sem regras
  if me is null then
    return new;
  end if;

  select p.name into my_name from public.profiles p where p.id = me;
  select coalesce(max(r.min_approvals), 1) into min_ok from public.approval_rules r where r.kind = new.kind;

  if tg_op = 'INSERT' then
    if new.status in ('approved', 'rejected') then
      raise exception 'Só quem foi marcado para revisar pode aprovar ou reprovar.' using errcode = '42501';
    end if;
    if min_ok > 1 and cardinality(new.reviewer_ids) < min_ok then
      raise exception 'Este tipo de item exige pelo menos % revisores com conta.', min_ok using errcode = '42501';
    end if;
    new.approvals        := '[]';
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
  if my_role = 'viewer' then
    raise exception 'Seu acesso é somente leitura.' using errcode = '42501';
  end if;
  new.approvals := old.approvals;   -- só muda pelas regras abaixo

  if me is distinct from old.author_id and public.is_admin()
     and (to_jsonb(new) - who) is not distinct from (to_jsonb(old) - who)
     and (to_jsonb(new)) is distinct from (to_jsonb(old)) then
    -- admin: troca os revisores do item de outra pessoa, e nada mais
    return new;

  elsif me = old.author_id then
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
    if new.status is distinct from old.status and new.status in ('review', 'changes') then
      new.approvals := '[]';
    end if;

  elsif me = any (old.reviewer_ids) then
    -- revisor marcado: só o status
    if (to_jsonb(new) - decided) is distinct from (to_jsonb(old) - decided) then
      raise exception 'Revisores só podem mudar o status.' using errcode = '42501';
    end if;
    if new.status not in ('review', 'changes', 'approved', 'rejected') then
      raise exception 'Só quem criou marca como concluído.' using errcode = '42501';
    end if;
    if new.status = 'approved' and old.status is distinct from 'approved' then
      -- soma esta aprovação às de quem ainda é revisor do item
      new.approvals := (
        select coalesce(jsonb_agg(a), '[]') from jsonb_array_elements(old.approvals) a
        where a ->> 'id' <> me::text and (a ->> 'id')::uuid = any (old.reviewer_ids)
      ) || jsonb_build_object('id', me, 'name', coalesce(my_name, auth.jwt() ->> 'email', ''), 'at', now());
      if jsonb_array_length(new.approvals) < min_ok then
        new.status := 'review';   -- faltam aprovações
      end if;
    elsif new.status is distinct from old.status then
      new.approvals := '[]';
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

  -- o texto só muda junto com o status: ao solicitar ajustes ou reprovar, ou quando quem fez isso desfaz
  if new.status = old.status or not (new.status in ('changes', 'rejected') or old.status_by is not distinct from me) then
    new.changes_note := old.changes_note;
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

-- ------------------------------------------------------------------ reações
-- Quem vê o item vê as reações (o "exists" passa pela RLS de prs). Cada um só põe e tira as próprias; viewer só vê.
create table if not exists public.pr_reactions (
  pr_id      uuid not null references public.prs on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  emoji      text not null check (emoji in ('👍', '🍅')),
  created_at timestamptz not null default now(),
  primary key (pr_id, user_id, emoji)
);
alter table public.pr_reactions enable row level security;
revoke all on public.pr_reactions from anon, authenticated;
grant select, delete, insert (pr_id, emoji) on public.pr_reactions to authenticated;

drop policy if exists "reações: quem vê o item vê" on public.pr_reactions;
create policy "reações: quem vê o item vê" on public.pr_reactions
  for select to authenticated using (exists (select 1 from public.prs p where p.id = pr_id));
drop policy if exists "reações: cada um põe a sua" on public.pr_reactions;
create policy "reações: cada um põe a sua" on public.pr_reactions
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.my_role()) <> 'viewer' and exists (select 1 from public.prs p where p.id = pr_id));
drop policy if exists "reações: cada um tira a sua" on public.pr_reactions;
create policy "reações: cada um tira a sua" on public.pr_reactions
  for delete to authenticated using (user_id = (select auth.uid()) and (select public.my_role()) <> 'viewer');

-- ------------------------------------------------------------------ trocar revisor (admins)
-- Troca p_from por p_to nos itens ainda sem decisão (ou só no item p_pr). Pula os itens criados por p_to, que
-- não pode revisar o que criou. Roda com as permissões de quem chama. Devolve quantos itens mudaram.
create or replace function public.swap_reviewer(p_from uuid, p_to uuid, p_pr uuid default null) returns integer
language plpgsql
set search_path = ''
as $$
declare
  to_name text;
  r public.prs;
  n integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Só administradores trocam revisores.' using errcode = '42501';
  end if;
  select p.name into to_name from public.profiles p where p.id = p_to and p.active and p.can_review;
  if to_name is null or p_from = p_to then
    raise exception 'Escolha outra pessoa que possa revisar.' using errcode = '42501';
  end if;
  for r in
    select * from public.prs
    where p_from = any (reviewer_ids) and status in ('review', 'changes') and author_id <> p_to
      and (p_pr is null or id = p_pr)
    for update
  loop
    update public.prs x set
      (reviewers, reviewer_links) = (
        select coalesce(array_agg(case when u.link = p_from then to_name else u.name end order by u.i), '{}'),
               coalesce(array_agg(case when u.link = p_from then p_to else u.link end order by u.i), '{}')
        from unnest(r.reviewers, r.reviewer_links) with ordinality u(name, link, i)
        -- quem entra já era revisor: só tira quem sai
        where not (u.link is not distinct from p_from and p_to = any (r.reviewer_ids))
      ),
      reviewer_ids = array(select distinct case when i = p_from then p_to else i end from unnest(r.reviewer_ids) i)
    where x.id = r.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke execute on function public.swap_reviewer(uuid, uuid, uuid) from public, anon;
grant execute on function public.swap_reviewer(uuid, uuid, uuid) to authenticated;

-- ------------------------------------------------------------------ histórico (só admins leem; só o banco escreve)
create table if not exists public.audit_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  actor_id   uuid,
  actor_name text not null,
  action     text not null,
  target     text not null default '',
  detail     jsonb not null default '{}'
);
alter table public.audit_log enable row level security;
revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;
drop policy if exists "histórico: admins veem" on public.audit_log;
create policy "histórico: admins veem" on public.audit_log
  for select to authenticated using ((select public.is_admin()));

create or replace function public.audit() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  cur jsonb := coalesce(n, o);
  act text;
  tgt text;
  det jsonb := '{}';
begin
  if o is not distinct from n then return null; end if;

  if tg_table_name = 'prs' then
    tgt := cur ->> 'title';
    det := jsonb_build_object('kind', cur ->> 'kind', 'repo', cur ->> 'repo');
    if tg_op = 'INSERT' then act := 'pr_create';
    elsif tg_op = 'DELETE' then act := 'pr_delete';
    elsif n -> 'status' is distinct from o -> 'status' then
      act := 'pr_status';
      det := det || jsonb_build_object('from', o ->> 'status', 'to', n ->> 'status');
      if n ->> 'status' in ('changes', 'rejected') and n ->> 'changes_note' <> '' then
        det := det || jsonb_build_object('note', n ->> 'changes_note');
      end if;
    elsif jsonb_array_length(n -> 'approvals') > jsonb_array_length(o -> 'approvals') then act := 'pr_approval';
    elsif n -> 'reviewers' is distinct from o -> 'reviewers' or n -> 'reviewer_ids' is distinct from o -> 'reviewer_ids' then
      act := 'pr_reviewers';
      det := det || jsonb_build_object('from', o -> 'reviewers', 'to', n -> 'reviewers');
    else act := 'pr_edit';
    end if;
  elsif tg_table_name = 'members' then
    tgt := cur ->> 'email';
    act := case tg_op when 'INSERT' then 'member_add' when 'DELETE' then 'member_remove' else 'member_role' end;
    det := jsonb_build_object('from', o ->> 'role', 'to', n ->> 'role');
  elsif tg_table_name = 'teams' then
    tgt := cur ->> 'name';
    act := case tg_op when 'INSERT' then 'team_add' when 'DELETE' then 'team_remove' else 'team_edit' end;
  else
    tgt := cur ->> 'kind';
    act := 'rule_edit';
    det := jsonb_build_object('min', n -> 'min_approvals', 'hours', n -> 'deadline_hours');
  end if;

  insert into public.audit_log (actor_id, actor_name, action, target, detail)
  values (me, coalesce((select p.name from public.profiles p where p.id = me), auth.jwt() ->> 'email', 'Sistema'), act, coalesce(tgt, ''), det);
  return null;
end;
$$;

drop trigger if exists audit on public.prs;
create trigger audit after insert or update or delete on public.prs for each row execute function public.audit();
drop trigger if exists audit on public.members;
create trigger audit after insert or update or delete on public.members for each row execute function public.audit();
drop trigger if exists audit on public.teams;
create trigger audit after insert or update or delete on public.teams for each row execute function public.audit();
drop trigger if exists audit on public.approval_rules;
create trigger audit after update on public.approval_rules for each row execute function public.audit();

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
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'teams') then
    alter publication supabase_realtime add table public.teams;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'approval_rules') then
    alter publication supabase_realtime add table public.approval_rules;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'pr_reactions') then
    alter publication supabase_realtime add table public.pr_reactions;
  end if;
end $$;
