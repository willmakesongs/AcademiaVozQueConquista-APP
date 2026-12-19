-- Trilha da Teoria Musical: progresso "Entendi este assunto" por aluno e
-- liberacao de nivel pelo professor. Tabelas novas, aditivas.
-- NAO APLICAR em producao sem aprovacao de Wilson e backup antes.
-- Enquanto nao aplicada, o cliente guarda tudo em localStorage por aluno
-- (services/teoria/trilha.ts) e tenta sincronizar em silencio.
-- Papeis: public.profiles.role in ('student', 'teacher', 'admin').

create table if not exists public.teoria_progresso (
  user_id uuid not null references auth.users(id) on delete cascade,
  topico_id text not null check (char_length(topico_id) between 1 and 80),
  entendi boolean not null default false,
  atualizado_em timestamptz not null default now(),
  primary key (user_id, topico_id)
);

create table if not exists public.teoria_liberacoes (
  student_id uuid not null references auth.users(id) on delete cascade,
  nivel int not null check (nivel between 2 and 4),
  liberado boolean not null default false,
  liberado_por uuid references auth.users(id) on delete set null,
  liberado_por_nome text check (char_length(liberado_por_nome) <= 120),
  atualizado_em timestamptz not null default now(),
  primary key (student_id, nivel)
);

comment on table public.teoria_progresso is 'Teoria Musical: aulas marcadas como entendidas por aluno';
comment on table public.teoria_liberacoes is 'Teoria Musical: liberacao de nivel por aluno, feita pelo professor';

create index if not exists teoria_progresso_user_idx
  on public.teoria_progresso (user_id);
create index if not exists teoria_liberacoes_student_idx
  on public.teoria_liberacoes (student_id);

alter table public.teoria_progresso enable row level security;
alter table public.teoria_liberacoes enable row level security;

grant select, insert, update, delete on public.teoria_progresso to authenticated;
grant select, insert, update, delete on public.teoria_liberacoes to authenticated;

-- teoria_progresso: aluno gerencia o proprio; professor e admin leem para acompanhar
drop policy if exists "teoria_progresso owner select" on public.teoria_progresso;
create policy "teoria_progresso owner select"
  on public.teoria_progresso for select
  using (auth.uid() = user_id);
drop policy if exists "teoria_progresso owner insert" on public.teoria_progresso;
create policy "teoria_progresso owner insert"
  on public.teoria_progresso for insert
  with check (auth.uid() = user_id);
drop policy if exists "teoria_progresso owner update" on public.teoria_progresso;
create policy "teoria_progresso owner update"
  on public.teoria_progresso for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
drop policy if exists "teoria_progresso owner delete" on public.teoria_progresso;
create policy "teoria_progresso owner delete"
  on public.teoria_progresso for delete
  using (auth.uid() = user_id);
drop policy if exists "teoria_progresso staff select" on public.teoria_progresso;
create policy "teoria_progresso staff select"
  on public.teoria_progresso for select
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role in ('teacher', 'admin')
  ));

-- teoria_liberacoes: aluno le as proprias; so professor e admin escrevem
drop policy if exists "teoria_liberacoes owner select" on public.teoria_liberacoes;
create policy "teoria_liberacoes owner select"
  on public.teoria_liberacoes for select
  using (auth.uid() = student_id);
drop policy if exists "teoria_liberacoes staff select" on public.teoria_liberacoes;
create policy "teoria_liberacoes staff select"
  on public.teoria_liberacoes for select
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role in ('teacher', 'admin')
  ));
drop policy if exists "teoria_liberacoes staff insert" on public.teoria_liberacoes;
create policy "teoria_liberacoes staff insert"
  on public.teoria_liberacoes for insert
  with check (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role in ('teacher', 'admin')
  ));
drop policy if exists "teoria_liberacoes staff update" on public.teoria_liberacoes;
create policy "teoria_liberacoes staff update"
  on public.teoria_liberacoes for update
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role in ('teacher', 'admin')
  ))
  with check (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role in ('teacher', 'admin')
  ));
drop policy if exists "teoria_liberacoes staff delete" on public.teoria_liberacoes;
create policy "teoria_liberacoes staff delete"
  on public.teoria_liberacoes for delete
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role in ('teacher', 'admin')
  ));
