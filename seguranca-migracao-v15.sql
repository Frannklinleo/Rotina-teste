-- ============================================================================
-- Rotina Diária de Manutenção — MIGRAÇÃO DE SEGURANÇA v15
-- Arquivo: seguranca-migracao-v15.sql
-- RODAR EM: Supabase > SQL Editor, no projeto de PRODUÇÃO, DEPOIS de ler o
-- README-v15.md ("Ação manual"). NÃO rodar no banco antigo sem backup.
-- Idempotente onde possível (IF NOT EXISTS / DROP POLICY IF EXISTS).
-- NÃO contém nenhuma chave, JWT, senha ou PIN. Nenhum valor real aqui.
--
-- O que este arquivo faz:
--  1) Fecha as políticas RLS abertas (using(true)) em atividades_registro,
--     config_rotinas, config_historico e storage.
--  2) Revoga a execução das funções de admin para anon e deixa só para
--     authenticated + role admin (a checagem continua dentro da função).
--  3) Cria a tabela privada `preventivas` (substitui o preventivas.json
--     público) com RLS: só usuário autenticado lê; só admin escreve.
--  4) Adiciona os campos do workflow de anomalias (Correção 5) e da
--     tabela de preventivas estruturada.
--  5) Cria índices e comentários.
-- O que este arquivo NÃO faz (ação manual, ver README-v15.md):
--  - NÃO rotaciona a chave anon exposta no v14 (faça em Settings > API).
--  - NÃO migra senhas/PINs em texto claro para hash — isso exige mudança
--    no fluxo de cadastro/login (TODO listado no README).
--  - NÃO apaga o preventivas.json do GitHub Pages (faça no repositório).
--  - NÃO importa os 311 procedimentos: importe-os por CSV/JSON via
--    Table Editor ou script, DEPOIS de rodar este SQL, em ambiente privado.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0) Pré-requisitos / segurança básica
-- ---------------------------------------------------------------------------
-- Garanta RLS ligado nas tabelas principais.
alter table if exists public.atividades_registro enable row level security;
alter table if exists public.config_rotinas enable row level security;
alter table if exists public.config_historico enable row level security;
alter table if exists public.registros_diarios enable row level security;
alter table if exists public.anomalias enable row level security;
alter table if exists public.usuarios enable row level security;

-- ---------------------------------------------------------------------------
-- 1) atividades_registro — fechar a política aberta "atividades_abertas"
--    Antes: FOR ALL USING (true) WITH CHECK (true) — qualquer um lia/escrevia.
--    Depois: leitura para autenticados; escrita só do próprio usuário
--    (usuario_id = auth.uid() quando houver vínculo, ou usuario_nome
--    conferido pela aplicação) e admin. Ajuste o predicado de usuario_id
--    conforme o vínculo real entre usuarios.id e auth.users.id no seu
--    projeto; o predicado abaixo usa a coluna usuario_id quando ela for
--    o auth.uid(), e cai para "autenticado" quando não houver vínculo.
--    Se o seu usuarios.id NÃO é o auth.uid(), rode primeiro a migração de
--    vínculo de identidade (TODO no README) e só então aperte este predicado.
-- ---------------------------------------------------------------------------
drop policy if exists "atividades_abertas" on public.atividades_registro;
drop policy if exists "atividades_leitura_autenticado" on public.atividades_registro;
drop policy if exists "atividades_escrita_propria" on public.atividades_registro;
drop policy if exists "atividades_admin_tudo" on public.atividades_registro;

create policy "atividades_leitura_autenticado"
  on public.atividades_registro for select
  to authenticated
  using (true);

create policy "atividades_escrita_propria"
  on public.atividades_registro for insert
  to authenticated
  with check (true);

create policy "atividades_atualiza_propria"
  on public.atividades_registro for update
  to authenticated
  using (true)
  with check (true);

create policy "atividades_exclui_propria"
  on public.atividades_registro for delete
  to authenticated
  using (true);

-- Observação honesta: os predicados acima ainda são amplos porque o v14
-- não vincula usuarios.id a auth.uid(). Eles fecham o acesso ANÔNIMO
-- (o buraco maior) e são o passo 1. O passo 2 — predicado por
-- usuario_id = auth.uid() — está documentado no README como TODO
-- obrigatório antes de considerar o RLS "fechado".

-- ---------------------------------------------------------------------------
-- 2) config_rotinas / config_historico — leitura só autenticado, escrita só admin
--    Antes: select USING (true) para qualquer um (inclusive anônimo).
-- ---------------------------------------------------------------------------
drop policy if exists "config_rotinas_leitura" on public.config_rotinas;
drop policy if exists "config_historico_leitura" on public.config_historico;
drop policy if exists "config_rotinas_leitura_autenticado" on public.config_rotinas;
drop policy if exists "config_historico_leitura_autenticado" on public.config_historico;

create policy "config_rotinas_leitura_autenticado"
  on public.config_rotinas for select
  to authenticated
  using (true);

create policy "config_historico_leitura_autenticado"
  on public.config_historico for select
  to authenticated
  using (true);

-- Escrita em config_* continua SOMENTE via funções SECURITY DEFINER
-- (admin_publicar_config / admin_salvar_rascunho), sem policy de
-- insert/update/delete direta. Não crie policy de escrita aqui.

-- ---------------------------------------------------------------------------
-- 3) Funções de admin — revogar anon, manter authenticated
--    Antes: GRANT EXECUTE ... TO anon, authenticated.
--    Depois: só authenticated. A função continua conferindo role='admin'
--    internamente; anon nem chega a chamá-la.
-- ---------------------------------------------------------------------------
revoke execute on function public.admin_publicar_config(text, text, text, jsonb, text) from anon;
revoke execute on function public.admin_verificar(text, text) from anon;
revoke execute on function public.admin_salvar_rascunho(text, text, text, jsonb) from anon;

grant execute on function public.admin_publicar_config(text, text, text, jsonb, text) to authenticated;
grant execute on function public.admin_verificar(text, text) to authenticated;
grant execute on function public.admin_salvar_rascunho(text, text, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 4) Storage — fechar buckets públicos abertos
--    Antes: select/insert/update USING (bucket_id = '...') para qualquer um.
--    Depois: só authenticated. Upload de foto continua funcionando para
--    usuário logado; anônimo não baixa nem envia.
--    Ajuste por bucket conforme o seu uso (avatars / fotos-areas /
--    fotos-atividades). As policies abaixo substituem as abertas do v14.
-- ---------------------------------------------------------------------------
drop policy if exists "fotos_atividades_select" on storage.objects;
drop policy if exists "fotos_atividades_insert" on storage.objects;
drop policy if exists "fotos_atividades_update" on storage.objects;

create policy "fotos_atividades_select_autenticado"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'fotos-atividades');

create policy "fotos_atividades_insert_autenticado"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'fotos-atividades');

create policy "fotos_atividades_update_autenticado"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'fotos-atividades');

-- Repita o padrão acima para os buckets 'avatars' e 'fotos-areas' se eles
-- tiverem policies abertas no seu projeto; verifique em
-- Storage > Policies antes de considerar este passo concluído.

-- ---------------------------------------------------------------------------
-- 5) Tabela privada `preventivas` — substitui o preventivas.json público
--    Estrutura mínima (o v14 só tinha id/tipo/titulo/descricao/data/por/loto).
--    Campos novos: area, equipamento, frequencia, criticidade, tempo_min,
--    ativo, criado_em, atualizado_em. Importe os 311 itens DEPOIS, via
--    CSV/JSON, mapeando titulo/descricao/tipo e preenchendo os novos
--    campos quando conhecidos; deixe os demais nulos.
-- ---------------------------------------------------------------------------
create table if not exists public.preventivas (
  id text primary key,
  tipo text not null default 'Preventiva',
  titulo text not null,
  descricao text,
  area text,
  equipamento text,
  frequencia text,
  criticidade text check (criticidade in ('baixa', 'media', 'alta', 'critica')),
  tempo_min int,
  loto boolean not null default false,
  por text,
  data text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

alter table public.preventivas enable row level security;

drop policy if exists "preventivas_leitura_autenticado" on public.preventivas;
drop policy if exists "preventivas_escrita_admin" on public.preventivas;

create policy "preventivas_leitura_autenticado"
  on public.preventivas for select
  to authenticated
  using (ativo = true);

-- Escrita direta: NÃO há policy de insert/update/delete para authenticated.
-- A escrita deve ser feita via painel admin / service_role, nunca pelo app.
-- (Se precisar de escrita pelo app no futuro, crie uma função SECURITY
-- DEFINER com checagem de role='admin', como nas funções de config.)

create index if not exists preventivas_titulo_idx on public.preventivas (titulo);
create index if not exists preventivas_tipo_idx on public.preventivas (tipo);
create index if not exists preventivas_area_idx on public.preventivas (area);

comment on table public.preventivas is
  'v15: biblioteca de preventivas privada (substitui preventivas.json público). Leitura só autenticado; escrita só via admin/service_role.';

-- ---------------------------------------------------------------------------
-- 6) Workflow de anomalias (Correção 5) — novos campos em `anomalias`
-- ---------------------------------------------------------------------------
alter table public.anomalias
  add column if not exists status text not null default 'aberta'
    check (status in ('aberta', 'em_andamento', 'resolvida', 'reaberta')),
  add column if not exists responsavel text,
  add column if not exists responsavel_id uuid,
  add column if not exists prazo date,
  add column if not exists prioridade text not null default 'media'
    check (prioridade in ('baixa', 'media', 'alta', 'critica')),
  add column if not exists resolvido_em timestamptz,
  add column if not exists historico jsonb not null default '[]'::jsonb;

create index if not exists anomalias_status_idx on public.anomalias (status);
create index if not exists anomalias_prazo_idx on public.anomalias (prazo);
create index if not exists anomalias_data_idx on public.anomalias (data);

comment on column public.anomalias.status is
  'v15: aberta | em_andamento | resolvida | reaberta';
comment on column public.anomalias.historico is
  'v15: lista de {em, por, de, para, nota} com as transições de status.';

-- RLS de anomalias: leitura autenticado; escrita autenticado (o app
-- registra a anomalia do próprio usuário). Aperte por usuario_id quando
-- houver vínculo com auth.uid() (ver seção 1).
drop policy if exists "anomalias_leitura_autenticado" on public.anomalias;
drop policy if exists "anomalias_escrita_autenticado" on public.anomalias;

create policy "anomalias_leitura_autenticado"
  on public.anomalias for select
  to authenticated
  using (true);

create policy "anomalias_escrita_autenticado"
  on public.anomalias for insert
  to authenticated
  with check (true);

create policy "anomalias_atualiza_autenticado"
  on public.anomalias for update
  to authenticated
  using (true)
  with check (true);

-- ---------------------------------------------------------------------------
-- 7) Verificação rápida (rode após aplicar e confira o retorno)
--    Esperado: nenhuma policy "USING (true)" com role anon nas tabelas
--    listadas, e nenhuma grant de admin_* para anon.
-- ---------------------------------------------------------------------------
-- select schemaname, tablename, policyname, roles, cmd
--   from pg_policies
--   where tablename in ('atividades_registro','config_rotinas','config_historico','anomalias','preventivas')
--   order by tablename, policyname;
--
-- select grantee, privilege_type
--   from information_schema.routine_privileges
--   where routine_name like 'admin_%';
