-- Assistente de Harmonia: tabelas novas, aditivas. Nenhuma tabela existente e alterada.
-- NAO APLICAR em producao sem aprovacao de Wilson e backup antes.
-- Padrao de papeis conferido no codigo do app (contexts/AuthContext.tsx,
-- supabase/functions/lorena-ai-brain/index.ts, types.ts):
--   public.profiles.role   in ('student', 'teacher', 'admin')
--   public.profiles.status in ('active', 'overdue', 'blocked', 'trial', 'inactive')
-- A leitura de admin abaixo usa profiles.role = 'admin'. A subconsulta le o
-- proprio perfil do usuario logado, compativel com a politica de select de
-- profiles por dono (auth.uid() = id) registrada em atualizar_banco_de_dados.sql.

-- Preferencias do aluno no assistente
create table if not exists public.harmonia_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nivel text not null default 'iniciante'
    check (nivel in ('iniciante', 'intermediario', 'avancado')),
  instrumento text not null default 'violao'
    check (instrumento in ('violao', 'guitarra', 'piano', 'canto', 'baixo',
                           'acordeon', 'bateria', 'viola', 'ukulele',
                           'cavaquinho', 'outro')),
  ouvir_em text not null default 'piano' check (ouvir_em in ('piano', 'violao')),
  updated_at timestamptz not null default now()
);

-- Conversas
create table if not exists public.harmonia_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  titulo text not null default 'Nova conversa'
    check (char_length(titulo) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Mensagens (atalho inclui 'youtube', adendo 2 da especificacao)
create table if not exists public.harmonia_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null
    references public.harmonia_conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  papel text not null check (papel in ('aluno', 'assistente')),
  conteudo text not null check (char_length(conteudo) between 1 and 12000),
  atalho text check (atalho in ('analisar', 'rearmonizar', 'exercicio',
                                'conceito', 'youtube')),
  created_at timestamptz not null default now()
);

-- Consumo diario para o limite de mensagens (dia no fuso da academia)
create table if not exists public.harmonia_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  dia date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  mensagens int not null default 0 check (mensagens >= 0),
  primary key (user_id, dia)
);

comment on table public.harmonia_preferences is 'Assistente de Harmonia: nivel, instrumento e instrumento de escuta por aluno';
comment on table public.harmonia_conversations is 'Assistente de Harmonia: conversas privadas por aluno';
comment on table public.harmonia_messages is 'Assistente de Harmonia: mensagens das conversas';
comment on table public.harmonia_usage is 'Assistente de Harmonia: consumo diario para o limite de mensagens';

-- Indices
create index if not exists harmonia_conversations_user_updated_idx
  on public.harmonia_conversations (user_id, updated_at desc);
create index if not exists harmonia_messages_conversation_created_idx
  on public.harmonia_messages (conversation_id, created_at);
create index if not exists harmonia_messages_user_created_idx
  on public.harmonia_messages (user_id, created_at desc);

-- updated_at automatico
create or replace function public.harmonia_set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists harmonia_preferences_set_updated_at
  on public.harmonia_preferences;
create trigger harmonia_preferences_set_updated_at
  before update on public.harmonia_preferences
  for each row execute function public.harmonia_set_updated_at();

drop trigger if exists harmonia_conversations_set_updated_at
  on public.harmonia_conversations;
create trigger harmonia_conversations_set_updated_at
  before update on public.harmonia_conversations
  for each row execute function public.harmonia_set_updated_at();

-- Registro atomico de consumo, chamado somente pela Edge Function
-- harmonia-ai-brain com service role. Retorna o total do dia apos o
-- incremento, ou null quando o limite ja foi atingido (sem incrementar).
create or replace function public.harmonia_register_usage(
  p_user_id uuid,
  p_limit int
)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total int;
begin
  insert into public.harmonia_usage (user_id, dia, mensagens)
  values (p_user_id, (now() at time zone 'America/Sao_Paulo')::date, 1)
  on conflict (user_id, dia) do update
    set mensagens = public.harmonia_usage.mensagens + 1
    where public.harmonia_usage.mensagens < p_limit
  returning mensagens into v_total;

  return v_total;
end;
$$;

revoke all on function public.harmonia_register_usage(uuid, int)
  from public, anon, authenticated;
grant execute on function public.harmonia_register_usage(uuid, int)
  to service_role;

-- Row Level Security
alter table public.harmonia_preferences enable row level security;
alter table public.harmonia_conversations enable row level security;
alter table public.harmonia_messages enable row level security;
alter table public.harmonia_usage enable row level security;

-- Privilegios: aluno autenticado gerencia o que e dele (RLS restringe as
-- linhas). Em harmonia_usage o aluno so le o proprio consumo; quem escreve
-- e a Edge Function com service role, via harmonia_register_usage.
grant select, insert, update, delete on public.harmonia_preferences to authenticated;
grant select, insert, update, delete on public.harmonia_conversations to authenticated;
grant select, insert, update, delete on public.harmonia_messages to authenticated;
grant select on public.harmonia_usage to authenticated;

-- harmonia_preferences: dono com CRUD, admin le para suporte
drop policy if exists "harmonia_preferences owner select" on public.harmonia_preferences;
create policy "harmonia_preferences owner select"
  on public.harmonia_preferences for select
  using (auth.uid() = user_id);

drop policy if exists "harmonia_preferences owner insert" on public.harmonia_preferences;
create policy "harmonia_preferences owner insert"
  on public.harmonia_preferences for insert
  with check (auth.uid() = user_id);

drop policy if exists "harmonia_preferences owner update" on public.harmonia_preferences;
create policy "harmonia_preferences owner update"
  on public.harmonia_preferences for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "harmonia_preferences owner delete" on public.harmonia_preferences;
create policy "harmonia_preferences owner delete"
  on public.harmonia_preferences for delete
  using (auth.uid() = user_id);

drop policy if exists "harmonia_preferences admin select" on public.harmonia_preferences;
create policy "harmonia_preferences admin select"
  on public.harmonia_preferences for select
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'
  ));

-- harmonia_conversations: dono com CRUD, admin le para suporte
drop policy if exists "harmonia_conversations owner select" on public.harmonia_conversations;
create policy "harmonia_conversations owner select"
  on public.harmonia_conversations for select
  using (auth.uid() = user_id);

drop policy if exists "harmonia_conversations owner insert" on public.harmonia_conversations;
create policy "harmonia_conversations owner insert"
  on public.harmonia_conversations for insert
  with check (auth.uid() = user_id);

drop policy if exists "harmonia_conversations owner update" on public.harmonia_conversations;
create policy "harmonia_conversations owner update"
  on public.harmonia_conversations for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "harmonia_conversations owner delete" on public.harmonia_conversations;
create policy "harmonia_conversations owner delete"
  on public.harmonia_conversations for delete
  using (auth.uid() = user_id);

drop policy if exists "harmonia_conversations admin select" on public.harmonia_conversations;
create policy "harmonia_conversations admin select"
  on public.harmonia_conversations for select
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'
  ));

-- harmonia_messages: dono com CRUD, admin le para suporte e qualidade.
-- O insert tambem exige que a conversa seja do proprio aluno, para ninguem
-- gravar mensagem na conversa de outro.
drop policy if exists "harmonia_messages owner select" on public.harmonia_messages;
create policy "harmonia_messages owner select"
  on public.harmonia_messages for select
  using (auth.uid() = user_id);

drop policy if exists "harmonia_messages owner insert" on public.harmonia_messages;
create policy "harmonia_messages owner insert"
  on public.harmonia_messages for insert
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.harmonia_conversations c
      where c.id = conversation_id and c.user_id = auth.uid()
    )
  );

drop policy if exists "harmonia_messages owner update" on public.harmonia_messages;
create policy "harmonia_messages owner update"
  on public.harmonia_messages for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "harmonia_messages owner delete" on public.harmonia_messages;
create policy "harmonia_messages owner delete"
  on public.harmonia_messages for delete
  using (auth.uid() = user_id);

drop policy if exists "harmonia_messages admin select" on public.harmonia_messages;
create policy "harmonia_messages admin select"
  on public.harmonia_messages for select
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'
  ));

-- harmonia_usage: dono le o proprio consumo, admin le para acompanhar custo.
-- Sem politica de insert, update ou delete para authenticated: a escrita e
-- exclusiva da Edge Function com service role.
drop policy if exists "harmonia_usage owner select" on public.harmonia_usage;
create policy "harmonia_usage owner select"
  on public.harmonia_usage for select
  using (auth.uid() = user_id);

drop policy if exists "harmonia_usage admin select" on public.harmonia_usage;
create policy "harmonia_usage admin select"
  on public.harmonia_usage for select
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'
  ));
