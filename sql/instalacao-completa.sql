-- =====================================================================
-- INSTALAÇÃO COMPLETA — para um projeto Supabase NOVO (vazio).
-- Rode UMA vez: SQL Editor > New query > cole TUDO > Run.
-- Substitui todos os outros arquivos .sql (não precisa rodar mais nenhum,
-- só o criar-master.sql depois de criar o login do master).
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- A) TABELAS
-- ---------------------------------------------------------------------
create table if not exists public.historico_bipagens (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  code        text not null,                 -- código de barras ('TODOS' no "zerar estoque")
  sku         text,
  produto     text,
  descricao   text,
  tipo        text not null check (tipo in ('entrada', 'saida', 'ajuste', 'zerar', 'devolucao')),
  delta       integer not null default 0,    -- +1 entrada/devolução, -1 saída, variação no ajuste
  username    text,
  funcao      text                           -- perfil de quem bipou (admin, entrada, saida, devolucao)
);
create index if not exists historico_bipagens_created_at_idx
  on public.historico_bipagens (created_at desc);

create table if not exists public.contagem_reinicios (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  username    text
);

create table if not exists public.colaborador_reinicios (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  colaborador text not null,
  username    text
);
create index if not exists colaborador_reinicios_idx
  on public.colaborador_reinicios (colaborador, created_at desc);

alter table public.historico_bipagens    enable row level security;
alter table public.contagem_reinicios    enable row level security;
alter table public.colaborador_reinicios enable row level security;

do $$
begin
  alter publication supabase_realtime add table public.historico_bipagens;
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------
-- B) RELATÓRIOS DA EQUIPE (respeitam "zerar equipe" e "zerar colaborador")
-- ---------------------------------------------------------------------
create or replace function public.desempenho_diario(
  p_inicio date,
  p_fim    date,
  p_tz     text default 'America/Sao_Paulo'
)
returns table (dia date, username text, entradas bigint, saidas bigint)
language sql
stable
as $$
  select
    (h.created_at at time zone p_tz)::date                       as dia,
    coalesce(h.username, '—')                                    as username,
    count(*) filter (where h.tipo in ('entrada', 'devolucao'))   as entradas,
    count(*) filter (where h.tipo = 'saida')                     as saidas
  from public.historico_bipagens h
  where h.tipo in ('entrada', 'saida', 'devolucao')
    and p_fim >= p_inicio
    and (p_fim - p_inicio) <= 29
    and h.created_at >= (p_inicio::timestamp at time zone p_tz)
    and h.created_at <  ((p_fim + 1)::timestamp at time zone p_tz)
    and h.created_at >= coalesce(
          (select max(r.created_at) from public.contagem_reinicios r),
          '-infinity'::timestamptz)
    and h.created_at >= coalesce(
          (select max(c.created_at) from public.colaborador_reinicios c
            where c.colaborador = coalesce(h.username, '—')),
          '-infinity'::timestamptz)
  group by 1, 2
  order by 1 desc, 2;
$$;

create or replace function public.desempenho_total()
returns table (username text, entradas bigint, saidas bigint)
language sql
stable
as $$
  select
    coalesce(h.username, '—')                                    as username,
    count(*) filter (where h.tipo in ('entrada', 'devolucao'))   as entradas,
    count(*) filter (where h.tipo = 'saida')                     as saidas
  from public.historico_bipagens h
  where h.tipo in ('entrada', 'saida', 'devolucao')
    and h.created_at >= coalesce(
          (select max(r.created_at) from public.contagem_reinicios r),
          '-infinity'::timestamptz)
    and h.created_at >= coalesce(
          (select max(c.created_at) from public.colaborador_reinicios c
            where c.colaborador = coalesce(h.username, '—')),
          '-infinity'::timestamptz)
  group by 1
  order by count(*) desc, 1;
$$;

-- =====================================================================
-- C) SEGURANÇA (igual ao sql/seguranca.sql)
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1) PERFIS: um por login do Supabase Auth
-- ---------------------------------------------------------------------
create table if not exists public.perfis (
  id           uuid primary key references auth.users (id) on delete cascade,
  username     text not null unique,
  role         text not null check (role in ('entrada', 'saida', 'devolucao', 'admin', 'master')),
  created_at   timestamptz not null default now(),
  ultimo_login timestamptz
);

alter table public.perfis enable row level security;
revoke all on public.perfis from anon;
revoke insert, update, delete on public.perfis from authenticated;
grant select on public.perfis to authenticated;


-- Perfil de quem está logado (null = sem perfil = sem acesso).
-- "security definer" = roda com permissão do dono, para conseguir ler a tabela
-- sem cair na própria regra de RLS (evita recursão).
create or replace function public.meu_perfil()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.perfis where id = auth.uid();
$$;

create or replace function public.e_master()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.meu_perfil() = 'master', false);
$$;

create or replace function public.e_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.meu_perfil() in ('admin', 'master'), false);
$$;

-- Cada um vê o próprio perfil; o master vê todos (aba Logins).
drop policy if exists "perfis_select" on public.perfis;
create policy "perfis_select" on public.perfis
  for select to authenticated
  using (id = auth.uid() or public.e_master());

-- Grava o horário do login (chamada pelo app logo depois de entrar).
create or replace function public.registrar_login()
returns void
language sql
security definer
set search_path = public
as $$
  update public.perfis set ultimo_login = now() where id = auth.uid();
$$;


-- ---------------------------------------------------------------------
-- 2) ESTOQUE: só leitura direta; escrita só pelas funções abaixo
-- ---------------------------------------------------------------------
create table if not exists public.estoque (
  code        text primary key,
  qty         integer not null default 0,
  last_action text
);

alter table public.estoque enable row level security;
revoke all on public.estoque from anon;
revoke insert, update, delete on public.estoque from authenticated;
grant select on public.estoque to authenticated;

-- Apaga TODAS as regras antigas da tabela (as antigas liberavam tudo para anon).
do $$
declare p record;
begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'estoque' loop
    execute format('drop policy %I on public.estoque', p.policyname);
  end loop;
end $$;

create policy "estoque_select" on public.estoque
  for select to authenticated
  using (public.meu_perfil() is not null);

-- Nunca deixa o estoque ficar negativo, mesmo que alguém tente.
alter table public.estoque drop constraint if exists estoque_qty_nao_negativa;
alter table public.estoque add constraint estoque_qty_nao_negativa check (qty >= 0) not valid;


-- ---------------------------------------------------------------------
-- 3) HISTÓRICO: só leitura direta; gravado pelas funções
-- ---------------------------------------------------------------------
alter table public.historico_bipagens add column if not exists funcao text;
alter table public.historico_bipagens enable row level security;
revoke all on public.historico_bipagens from anon;
revoke insert, update, delete on public.historico_bipagens from authenticated;
grant select on public.historico_bipagens to authenticated;

drop policy if exists "historico_select" on public.historico_bipagens;
drop policy if exists "historico_insert" on public.historico_bipagens;
create policy "historico_select" on public.historico_bipagens
  for select to authenticated
  using (public.meu_perfil() is not null);


-- ---------------------------------------------------------------------
-- 4) BIPAGEM: soma/subtrai no próprio banco (sem perder bipagens
--    simultâneas) e grava o histórico na mesma transação.
-- ---------------------------------------------------------------------
create or replace function public.registrar_bipagem(
  p_code      text,
  p_tipo      text,
  p_sku       text default null,
  p_produto   text default null,
  p_descricao text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role  text := public.meu_perfil();
  v_user  text;
  v_tipo  text;
  v_delta int;
  v_qty   int;
  v_acao  text;
  v_hist  public.historico_bipagens;
begin
  if v_role is null then
    raise exception 'Sem permissao' using errcode = '42501';
  end if;
  if coalesce(trim(p_code), '') = '' then
    raise exception 'Codigo invalido';
  end if;

  select username into v_user from public.perfis where id = auth.uid();

  -- O TIPO vem do perfil; só o master escolhe.
  v_tipo := case v_role
    when 'entrada'   then 'entrada'
    when 'saida'     then 'saida'
    when 'devolucao' then 'devolucao'
    when 'admin'     then 'entrada'
    when 'master'    then p_tipo
  end;
  if v_tipo not in ('entrada', 'saida', 'devolucao') then
    raise exception 'Tipo invalido';
  end if;

  v_delta := case when v_tipo = 'saida' then -1 else 1 end;
  v_acao := case v_tipo
    when 'entrada'   then 'Entrada (+1) — '
    when 'saida'     then 'Saida (-1) — '
    else                  'Devolução (+1) — '
  end || v_user;

  if v_delta < 0 then
    -- Só subtrai se houver saldo; tudo numa linha só (atômico).
    update public.estoque
       set qty = qty - 1, last_action = v_acao
     where code = p_code and qty > 0
    returning qty into v_qty;
    if v_qty is null then
      raise exception 'Sem saldo' using errcode = 'P0001';
    end if;
  else
    insert into public.estoque as e (code, qty, last_action)
    values (p_code, 1, v_acao)
    on conflict (code) do update
      set qty = e.qty + 1, last_action = excluded.last_action
    returning qty into v_qty;
  end if;

  insert into public.historico_bipagens (code, sku, produto, descricao, tipo, delta, username, funcao)
  values (p_code, p_sku, p_produto, p_descricao, v_tipo, v_delta, v_user,
          case when v_role = 'master' then 'admin' else v_role end)
  returning * into v_hist;

  return json_build_object('qty', v_qty, 'historico', row_to_json(v_hist));
end;
$$;


-- Ajuste manual de quantidade (só master).
create or replace function public.ajustar_estoque(
  p_code      text,
  p_qty       int,
  p_sku       text default null,
  p_produto   text default null,
  p_descricao text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user  text;
  v_antes int;
  v_acao  text;
  v_hist  public.historico_bipagens;
begin
  if not public.e_master() then
    raise exception 'Sem permissao' using errcode = '42501';
  end if;
  if p_qty is null or p_qty < 0 then
    raise exception 'Quantidade invalida';
  end if;

  select username into v_user from public.perfis where id = auth.uid();
  v_acao := 'Ajuste Admin — ' || v_user;

  select qty into v_antes from public.estoque where code = p_code for update;
  v_antes := coalesce(v_antes, 0);
  if v_antes = p_qty then
    return json_build_object('qty', p_qty, 'historico', null);
  end if;

  insert into public.estoque (code, qty, last_action) values (p_code, p_qty, v_acao)
  on conflict (code) do update set qty = excluded.qty, last_action = excluded.last_action;

  insert into public.historico_bipagens (code, sku, produto, descricao, tipo, delta, username, funcao)
  values (p_code, p_sku, p_produto, p_descricao, 'ajuste', p_qty - v_antes, v_user, 'admin')
  returning * into v_hist;

  return json_build_object('qty', p_qty, 'historico', row_to_json(v_hist));
end;
$$;


-- Zerar TODO o estoque (só master).
create or replace function public.zerar_estoque()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user  text;
  v_total int;
  v_acao  text;
  v_hist  public.historico_bipagens;
begin
  if not public.e_master() then
    raise exception 'Sem permissao' using errcode = '42501';
  end if;

  select username into v_user from public.perfis where id = auth.uid();
  v_acao := 'Estoque zerado — ' || v_user;

  select coalesce(sum(qty), 0) into v_total from public.estoque;
  update public.estoque set qty = 0, last_action = v_acao where true;

  if v_total > 0 then
    insert into public.historico_bipagens (code, produto, tipo, delta, username, funcao)
    values ('TODOS', 'Todos os produtos', 'zerar', -v_total, v_user, 'admin')
    returning * into v_hist;
  end if;

  return json_build_object('total_antes', v_total, 'historico', row_to_json(v_hist));
end;
$$;


-- ---------------------------------------------------------------------
-- 5) EQUIPE: zerar só pelo master (confere o login, não uma senha solta)
-- ---------------------------------------------------------------------
-- Remove a brecha: antes qualquer um podia inserir direto e zerar a equipe.
drop policy if exists "reinicios_insert" on public.contagem_reinicios;
drop policy if exists "reinicios_select" on public.contagem_reinicios;
revoke all on public.contagem_reinicios from anon;
revoke insert, update, delete on public.contagem_reinicios from authenticated;
grant select on public.contagem_reinicios to authenticated;
create policy "reinicios_select" on public.contagem_reinicios
  for select to authenticated using (public.e_admin());

drop policy if exists "colab_reinicios_select" on public.colaborador_reinicios;
revoke all on public.colaborador_reinicios from anon;
revoke insert, update, delete on public.colaborador_reinicios from authenticated;
grant select on public.colaborador_reinicios to authenticated;
create policy "colab_reinicios_select" on public.colaborador_reinicios
  for select to authenticated using (public.e_admin());

drop function if exists public.zerar_equipe(text, text);
create or replace function public.zerar_equipe()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.e_master() then
    raise exception 'Sem permissao' using errcode = '42501';
  end if;
  insert into public.contagem_reinicios (username)
  select username from public.perfis where id = auth.uid();
end;
$$;

drop function if exists public.zerar_colaborador(text, text, text);
create or replace function public.zerar_colaborador(p_colaborador text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.e_master() then
    raise exception 'Sem permissao' using errcode = '42501';
  end if;
  if coalesce(trim(p_colaborador), '') = '' then
    raise exception 'Colaborador invalido';
  end if;
  insert into public.colaborador_reinicios (colaborador, username)
  select p_colaborador, username from public.perfis where id = auth.uid();
end;
$$;


-- ---------------------------------------------------------------------
-- 6) PERMISSÕES DAS FUNÇÕES: nada para anon; só usuários logados
-- ---------------------------------------------------------------------
revoke all on function public.meu_perfil()                                  from public, anon;
revoke all on function public.e_master()                                    from public, anon;
revoke all on function public.e_admin()                                     from public, anon;
revoke all on function public.registrar_login()                             from public, anon;
revoke all on function public.registrar_bipagem(text, text, text, text, text) from public, anon;
revoke all on function public.ajustar_estoque(text, int, text, text, text)  from public, anon;
revoke all on function public.zerar_estoque()                               from public, anon;
revoke all on function public.zerar_equipe()                                from public, anon;
revoke all on function public.zerar_colaborador(text)                       from public, anon;

grant execute on function public.meu_perfil()                                  to authenticated;
grant execute on function public.e_master()                                    to authenticated;
grant execute on function public.e_admin()                                     to authenticated;
grant execute on function public.registrar_login()                             to authenticated;
grant execute on function public.registrar_bipagem(text, text, text, text, text) to authenticated;
grant execute on function public.ajustar_estoque(text, int, text, text, text)  to authenticated;
grant execute on function public.zerar_estoque()                               to authenticated;
grant execute on function public.zerar_equipe()                                to authenticated;
grant execute on function public.zerar_colaborador(text)                       to authenticated;

-- Relatórios da equipe: só logados (rodam com as regras de RLS de quem chama).
do $$
begin
  execute 'revoke all on function public.desempenho_diario(date, date, text) from public, anon';
  execute 'grant execute on function public.desempenho_diario(date, date, text) to authenticated';
  execute 'revoke all on function public.desempenho_total() from public, anon';
  execute 'grant execute on function public.desempenho_total() to authenticated';
exception when undefined_function then null;
end $$;

-- Funções de login antigas: desligadas (a chave pública não pode mais chamá-las).
do $$
begin
  execute 'revoke all on function public.login_usuario(text, text) from public, anon, authenticated';
exception when undefined_function then null;
end $$;
do $$
begin
  execute 'revoke all on function public.master_login(text) from public, anon, authenticated';
exception when undefined_function then null;
end $$;

-- Tabela antiga de logins (senhas em texto puro): ninguém mais lê pela chave pública.
-- Depois de recriar todos os logins no app novo, apague-a com:  drop table public.usuarios;
do $$
begin
  execute 'revoke all on public.usuarios from anon, authenticated';
exception when undefined_table then null;
end $$;


-- ---------------------------------------------------------------------
-- 7) TEMPO REAL da tabela de estoque (outros aparelhos veem mudar)
-- ---------------------------------------------------------------------
do $$
begin
  alter publication supabase_realtime add table public.estoque;
exception when duplicate_object then null;
end $$;
