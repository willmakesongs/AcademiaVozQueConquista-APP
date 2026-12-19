-- Biblioteca calibrada compartilhada do Tocar junto.
-- O professor calibra uma musica uma vez e publica aqui. Todos os alunos
-- ativos abrem a mesma musica com video, grade e calibracao prontos, sem
-- cada um calibrar no proprio aparelho.
-- Tabela nova, aditiva. NAO APLICAR sem sim novo e especifico de Wilson.
-- Enquanto nao aplicada, o cliente funciona em modo local com aviso
-- honesto (services/harmonia/biblioteca.ts) e nada finge salvamento
-- compartilhado. Nenhum audio do YouTube e guardado, so link e id.
-- Papeis: public.profiles.role in ('student', 'teacher', 'admin'),
-- public.profiles.status = 'active' para aluno ativo.

create table if not exists public.tocar_junto_musicas (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (char_length(titulo) between 1 and 160),
  artista text check (char_length(artista) <= 160),
  video_id text check (char_length(video_id) <= 32),
  video_url text check (char_length(video_url) <= 500),
  modo_repeticao text not null default 'ciclo'
    check (modo_repeticao in ('ciclo', 'completa')),
  bpm int not null check (bpm between 30 and 300),
  formula int not null default 4 check (formula in (2, 3, 4, 6)),
  capotraste int not null default 0 check (capotraste between 0 and 12),
  transposicao_padrao int not null default 0
    check (transposicao_padrao between -12 and 12),
  -- Calibracao completa: segundo do video em que cai o tempo 1 do inicio
  -- da grade. Ajustes finos por compasso vao dentro de partes, em
  -- ajusteSeg de cada compasso.
  offset_seg numeric not null default 0,
  padrao_batida jsonb not null default '[]'::jsonb,
  -- Grade por partes com repeticoes, no formato do editor do Tocar junto:
  -- [{ id, nome, repeticoes, compassos: [{ id, acorde, tempos, ajusteSeg }] }]
  partes jsonb not null default '[]'::jsonb,
  tom text check (char_length(tom) <= 200),
  fonte text check (char_length(fonte) <= 500),
  calibrado_por uuid references auth.users(id) on delete set null,
  calibrado_por_nome text check (char_length(calibrado_por_nome) <= 120),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

comment on table public.tocar_junto_musicas is
  'Tocar junto: biblioteca calibrada compartilhada da academia, publicada pelo professor para todos os alunos ativos';

create index if not exists tocar_junto_musicas_titulo_idx
  on public.tocar_junto_musicas (titulo);
create index if not exists tocar_junto_musicas_video_idx
  on public.tocar_junto_musicas (video_id);

alter table public.tocar_junto_musicas enable row level security;

grant select, insert, update, delete on public.tocar_junto_musicas to authenticated;

-- Leitura: aluno ativo, professor e admin.
drop policy if exists "tocar_junto_musicas leitura" on public.tocar_junto_musicas;
create policy "tocar_junto_musicas leitura"
  on public.tocar_junto_musicas for select
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and (p.role in ('teacher', 'admin')
        or (p.role = 'student' and p.status = 'active'))
  ));

-- Escrita: so professor e admin publicam, atualizam e removem.
drop policy if exists "tocar_junto_musicas staff insert" on public.tocar_junto_musicas;
create policy "tocar_junto_musicas staff insert"
  on public.tocar_junto_musicas for insert
  with check (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role in ('teacher', 'admin')
  ));
drop policy if exists "tocar_junto_musicas staff update" on public.tocar_junto_musicas;
create policy "tocar_junto_musicas staff update"
  on public.tocar_junto_musicas for update
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role in ('teacher', 'admin')
  ))
  with check (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role in ('teacher', 'admin')
  ));
drop policy if exists "tocar_junto_musicas staff delete" on public.tocar_junto_musicas;
create policy "tocar_junto_musicas staff delete"
  on public.tocar_junto_musicas for delete
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role in ('teacher', 'admin')
  ));
