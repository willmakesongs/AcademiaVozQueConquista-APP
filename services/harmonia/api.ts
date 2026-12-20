// Cliente do Assistente de Harmonia: chamada a Edge Function harmonia-ai-brain
// e CRUD de preferencias, conversas e mensagens.
//
// Enquanto a migration 20261219000000_harmonia.sql nao for aplicada no
// Supabase, preferencias e conversas caem para localStorage no aparelho do
// aluno, para a tela funcionar na previa sem perder nada. Quando as tabelas
// existirem, o mesmo codigo passa a gravar no banco, sem mudanca de tela.
// A resposta da IA sempre vem da Edge Function: nenhuma chave no navegador.

import { supabase } from '../../lib/supabaseClient';

export type HarmoniaNivel = 'iniciante' | 'intermediario' | 'avancado';

export type HarmoniaInstrumento =
  | 'violao'
  | 'guitarra'
  | 'piano'
  | 'canto'
  | 'baixo'
  | 'acordeon'
  | 'bateria'
  | 'viola'
  | 'ukulele'
  | 'cavaquinho'
  | 'outro';

export type HarmoniaAtalho =
  | 'analisar'
  | 'rearmonizar'
  | 'exercicio'
  | 'conceito'
  | 'youtube';

export const HARMONIA_NIVEIS: { value: HarmoniaNivel; label: string }[] = [
  { value: 'iniciante', label: 'Iniciante' },
  { value: 'intermediario', label: 'Intermediário' },
  { value: 'avancado', label: 'Avançado' },
];

export const HARMONIA_INSTRUMENTOS: { value: HarmoniaInstrumento; label: string }[] = [
  { value: 'violao', label: 'Violão' },
  { value: 'guitarra', label: 'Guitarra' },
  { value: 'piano', label: 'Piano/teclado' },
  { value: 'canto', label: 'Canto' },
  { value: 'baixo', label: 'Baixo' },
  { value: 'acordeon', label: 'Acordeon' },
  { value: 'bateria', label: 'Bateria' },
  { value: 'viola', label: 'Viola caipira' },
  { value: 'ukulele', label: 'Ukulele' },
  { value: 'cavaquinho', label: 'Cavaquinho' },
  { value: 'outro', label: 'Outro' },
];

export interface HarmoniaPreferences {
  nivel: HarmoniaNivel;
  instrumento: HarmoniaInstrumento;
  ouvirEm: 'piano' | 'violao';
}

export const DEFAULT_PREFERENCES: HarmoniaPreferences = {
  nivel: 'iniciante',
  instrumento: 'violao',
  ouvirEm: 'violao',
};

export interface HarmoniaConversation {
  id: string;
  titulo: string;
  createdAt: string;
  updatedAt: string;
}

export interface HarmoniaMessage {
  id: string;
  conversationId: string;
  papel: 'aluno' | 'assistente';
  conteudo: string;
  atalho?: HarmoniaAtalho | null;
  createdAt: string;
}

export class HarmoniaApiError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.name = 'HarmoniaApiError';
    this.status = status;
  }
}

// ---------------------------------------------------------------------------
// Fallback local (tabelas ainda nao aplicadas)
// ---------------------------------------------------------------------------

interface LocalStore {
  preferences: HarmoniaPreferences | null;
  conversations: HarmoniaConversation[];
  messages: Record<string, HarmoniaMessage[]>;
}

let localFallbackActive = false;

/** true quando preferencias e conversas estao no aparelho, nao no banco. */
export function isHarmoniaLocalFallback(): boolean {
  return localFallbackActive;
}

function localKey(userId: string | null): string {
  return `harmonia:v1:${userId ?? 'anon'}`;
}

function readLocal(userId: string | null): LocalStore {
  try {
    const raw = localStorage.getItem(localKey(userId));
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        preferences: parsed.preferences ?? null,
        conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
        messages: parsed.messages ?? {},
      };
    }
  } catch {
    // localStorage indisponivel ou corrompido: segue com loja vazia.
  }
  return { preferences: null, conversations: [], messages: {} };
}

function writeLocal(userId: string | null, store: LocalStore): void {
  try {
    localStorage.setItem(localKey(userId), JSON.stringify(store));
  } catch {
    // Sem espaco ou sem permissao: a conversa segue em memoria na tela.
  }
}

function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// Erro de tabela ausente no PostgREST: 42P01 (relation does not exist),
// PGRST205 (table not in schema cache) ou mensagem citando a tabela.
function isMissingTableError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code ?? '');
  const message = String(error.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    message.includes('harmonia_') ||
    message.includes('schema cache')
  );
}

async function currentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user?.id ?? null;
}

// ---------------------------------------------------------------------------
// Preferencias
// ---------------------------------------------------------------------------

export async function loadPreferences(): Promise<HarmoniaPreferences> {
  const userId = await currentUserId();
  if (userId && !localFallbackActive) {
    const { data, error } = await supabase
      .from('harmonia_preferences')
      .select('nivel, instrumento, ouvir_em')
      .eq('user_id', userId)
      .maybeSingle();
    if (!error && data) {
      return {
        nivel: data.nivel,
        instrumento: data.instrumento,
        ouvirEm: data.ouvir_em,
      };
    }
    if (error && isMissingTableError(error)) localFallbackActive = true;
  }
  return readLocal(userId).preferences ?? { ...DEFAULT_PREFERENCES };
}

export async function savePreferences(prefs: HarmoniaPreferences): Promise<void> {
  const userId = await currentUserId();
  // Espelho local sempre: se o banco falhar, a escolha nao se perde.
  const store = readLocal(userId);
  store.preferences = prefs;
  writeLocal(userId, store);

  if (!userId || localFallbackActive) return;
  const { error } = await supabase.from('harmonia_preferences').upsert(
    {
      user_id: userId,
      nivel: prefs.nivel,
      instrumento: prefs.instrumento,
      ouvir_em: prefs.ouvirEm,
    },
    { onConflict: 'user_id' },
  );
  if (error && isMissingTableError(error)) localFallbackActive = true;
}

// ---------------------------------------------------------------------------
// Conversas e mensagens
// ---------------------------------------------------------------------------

export async function listConversations(): Promise<HarmoniaConversation[]> {
  const userId = await currentUserId();
  if (userId && !localFallbackActive) {
    const { data, error } = await supabase
      .from('harmonia_conversations')
      .select('id, titulo, created_at, updated_at')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(50);
    if (!error && data) {
      return data.map((row: any) => ({
        id: row.id,
        titulo: row.titulo,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }));
    }
    if (error && isMissingTableError(error)) localFallbackActive = true;
  }
  return [...readLocal(userId).conversations].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
}

export async function createConversation(
  titulo: string,
): Promise<HarmoniaConversation> {
  const userId = await currentUserId();
  const cleanTitle = titulo.trim().slice(0, 120) || 'Nova conversa';
  const now = new Date().toISOString();

  if (userId && !localFallbackActive) {
    const { data, error } = await supabase
      .from('harmonia_conversations')
      .insert({ user_id: userId, titulo: cleanTitle })
      .select('id, titulo, created_at, updated_at')
      .single();
    if (!error && data) {
      return {
        id: data.id,
        titulo: data.titulo,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
      };
    }
    if (error && isMissingTableError(error)) localFallbackActive = true;
  }

  const conversation: HarmoniaConversation = {
    id: newId(),
    titulo: cleanTitle,
    createdAt: now,
    updatedAt: now,
  };
  const store = readLocal(userId);
  store.conversations.unshift(conversation);
  store.messages[conversation.id] = [];
  writeLocal(userId, store);
  return conversation;
}

export async function deleteConversation(conversationId: string): Promise<void> {
  const userId = await currentUserId();
  if (userId && !localFallbackActive) {
    const { error } = await supabase
      .from('harmonia_conversations')
      .delete()
      .eq('id', conversationId)
      .eq('user_id', userId);
    if (!error) return;
    if (isMissingTableError(error)) localFallbackActive = true;
  }
  const store = readLocal(userId);
  store.conversations = store.conversations.filter((c) => c.id !== conversationId);
  delete store.messages[conversationId];
  writeLocal(userId, store);
}

export async function listMessages(
  conversationId: string,
): Promise<HarmoniaMessage[]> {
  const userId = await currentUserId();
  if (userId && !localFallbackActive) {
    const { data, error } = await supabase
      .from('harmonia_messages')
      .select('id, conversation_id, papel, conteudo, atalho, created_at')
      .eq('conversation_id', conversationId)
      .eq('user_id', userId)
      .order('created_at', { ascending: true })
      .limit(200);
    if (!error && data) {
      return data.map((row: any) => ({
        id: row.id,
        conversationId: row.conversation_id,
        papel: row.papel,
        conteudo: row.conteudo,
        atalho: row.atalho,
        createdAt: row.created_at,
      }));
    }
    if (error && isMissingTableError(error)) localFallbackActive = true;
  }
  return readLocal(userId).messages[conversationId] ?? [];
}

export async function saveMessage(
  conversationId: string,
  papel: 'aluno' | 'assistente',
  conteudo: string,
  atalho?: HarmoniaAtalho | null,
): Promise<HarmoniaMessage> {
  const userId = await currentUserId();
  const now = new Date().toISOString();
  const clean = conteudo.slice(0, 12000);

  if (userId && !localFallbackActive) {
    const { data, error } = await supabase
      .from('harmonia_messages')
      .insert({
        conversation_id: conversationId,
        user_id: userId,
        papel,
        conteudo: clean,
        atalho: atalho ?? null,
      })
      .select('id, conversation_id, papel, conteudo, atalho, created_at')
      .single();
    if (!error && data) {
      // Mantem a conversa no topo da lista.
      await supabase
        .from('harmonia_conversations')
        .update({ updated_at: now })
        .eq('id', conversationId)
        .eq('user_id', userId);
      return {
        id: data.id,
        conversationId: data.conversation_id,
        papel: data.papel,
        conteudo: data.conteudo,
        atalho: data.atalho,
        createdAt: data.created_at,
      };
    }
    if (error && isMissingTableError(error)) localFallbackActive = true;
  }

  const message: HarmoniaMessage = {
    id: newId(),
    conversationId,
    papel,
    conteudo: clean,
    atalho: atalho ?? null,
    createdAt: now,
  };
  const store = readLocal(userId);
  if (!store.messages[conversationId]) store.messages[conversationId] = [];
  store.messages[conversationId].push(message);
  const conversation = store.conversations.find((c) => c.id === conversationId);
  if (conversation) conversation.updatedAt = now;
  writeLocal(userId, store);
  return message;
}

// ---------------------------------------------------------------------------
// Pergunta ao assistente (Edge Function harmonia-ai-brain, streaming)
// ---------------------------------------------------------------------------

export interface AskHarmoniaParams {
  message: string;
  history: { papel: 'aluno' | 'assistente'; conteudo: string }[];
  nivel: HarmoniaNivel;
  instrumento: HarmoniaInstrumento;
  atalho?: HarmoniaAtalho | null;
  /** Chamado a cada pedaco da resposta, com o texto acumulado ate aqui. */
  onChunk?: (textoAcumulado: string) => void;
  signal?: AbortSignal;
}

export interface AskHarmoniaResult {
  texto: string;
  /** Perguntas usadas hoje, quando a funcao informa nos headers. */
  usoHoje: number | null;
  limiteDiario: number | null;
}

export async function askHarmonia(
  params: AskHarmoniaParams,
): Promise<AskHarmoniaResult> {
  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    throw new HarmoniaApiError(
      'Entre com sua conta de aluno para usar o Assistente de Harmonia.',
      401,
    );
  }

  const supabaseUrl =
    (supabase as any).supabaseUrl ?? 'https://sedjnyryixudxmmkeoam.supabase.co';
  const anonKey = (supabase as any).supabaseKey ?? '';

  let response: Response;
  try {
    response = await fetch(`${supabaseUrl}/functions/v1/harmonia-ai-brain`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
        apikey: anonKey,
      },
      body: JSON.stringify({
        message: params.message,
        history: params.history.slice(-10),
        nivel: params.nivel,
        instrumento: params.instrumento,
        atalho: params.atalho ?? null,
      }),
      signal: params.signal,
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
    throw new HarmoniaApiError(
      'Não consegui falar com o assistente agora. Confira sua conexão e toque em tentar de novo.',
      0,
    );
  }

  if (!response.ok) {
    let friendly =
      'O assistente tropeçou agora e não conseguiu responder. Sua pergunta não se perdeu, toque em tentar de novo.';
    try {
      const data = await response.json();
      if (data?.error && typeof data.error === 'string') friendly = data.error;
    } catch {
      // Corpo nao era JSON: mantem a mensagem amigavel padrao.
    }
    throw new HarmoniaApiError(friendly, response.status);
  }

  const usoHoje = Number(response.headers.get('x-harmonia-usage')) || null;
  const limiteDiario = Number(response.headers.get('x-harmonia-limit')) || null;

  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    const data = await response.json().catch(() => null);
    const texto = String(data?.resposta ?? data?.texto ?? data?.text ?? '');
    if (!texto) {
      throw new HarmoniaApiError(
        'O assistente respondeu vazio dessa vez. Toque em tentar de novo.',
        502,
      );
    }
    params.onChunk?.(texto);
    return { texto, usoHoje, limiteDiario };
  }

  const reader = response.body?.getReader();
  if (!reader) {
    const texto = await response.text();
    params.onChunk?.(texto);
    return { texto, usoHoje, limiteDiario };
  }

  const decoder = new TextDecoder();
  let texto = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    texto += decoder.decode(value, { stream: true });
    params.onChunk?.(texto);
  }
  texto += decoder.decode();

  if (!texto.trim()) {
    throw new HarmoniaApiError(
      'O assistente respondeu vazio dessa vez. Toque em tentar de novo.',
      502,
    );
  }
  return { texto, usoHoje, limiteDiario };
}

// ---------------------------------------------------------------------------
// Busca de musicas direto no YouTube, pela mesma Edge Function.
// A chave da YouTube Data API fica nos Secrets do Supabase, nunca no
// navegador. Sem a chave configurada, a funcao responde com mensagem
// amigavel e o campo de colar link continua funcionando.
// ---------------------------------------------------------------------------

export interface ResultadoBuscaYoutube {
  videoId: string;
  titulo: string;
  canal: string;
  miniatura: string;
}

export async function buscarMusicasYoutube(
  termo: string,
): Promise<ResultadoBuscaYoutube[]> {
  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    throw new HarmoniaApiError(
      'Entre com sua conta de aluno para buscar músicas no YouTube.',
      401,
    );
  }
  const supabaseUrl =
    (supabase as any).supabaseUrl ?? 'https://sedjnyryixudxmmkeoam.supabase.co';
  const anonKey = (supabase as any).supabaseKey ?? '';

  let response: Response;
  try {
    response = await fetch(`${supabaseUrl}/functions/v1/harmonia-ai-brain`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
        apikey: anonKey,
      },
      body: JSON.stringify({ acao: 'buscar-youtube', termo }),
    });
  } catch {
    throw new HarmoniaApiError(
      'Não consegui buscar agora. Confira sua conexão e tente de novo.',
      0,
    );
  }

  const data = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(data?.resultados)) {
    const erroServidor = typeof data?.error === 'string' ? data.error : '';
    // Funcao antiga, ainda sem a acao de busca, responde pedindo a
    // pergunta do chat. Para o aluno, o recado certo e o da ativacao.
    const aguardandoAtivacao =
      !erroServidor || erroServidor.includes('Escreva sua pergunta');
    throw new HarmoniaApiError(
      aguardandoAtivacao
        ? 'A busca direta no YouTube está pronta no app, falta só ativar a chave gratuita no servidor. Por enquanto, cole o link da música aqui embaixo, que gera a cifra do mesmo jeito.'
        : erroServidor,
      response.status || 502,
    );
  }
  return data.resultados.filter(
    (r: any) => r && typeof r.videoId === 'string' && typeof r.titulo === 'string',
  );
}

// Analise real do audio enviado pelo aluno: a Edge Function ouve o
// arquivo com o Gemini e devolve o JSON da cifra. O YouTube nao entrega
// o audio do video ao app, por isso a analise de verdade e por arquivo.
export async function analisarAudioMusica(
  audioBase64: string,
  mimeType: string,
  titulo: string,
): Promise<string> {
  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    throw new HarmoniaApiError('Entre com sua conta de aluno para analisar o áudio.', 401);
  }
  const supabaseUrl =
    (supabase as any).supabaseUrl ?? 'https://sedjnyryixudxmmkeoam.supabase.co';
  const anonKey = (supabase as any).supabaseKey ?? '';
  let response: Response;
  try {
    response = await fetch(`${supabaseUrl}/functions/v1/harmonia-ai-brain`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
        apikey: anonKey,
      },
      body: JSON.stringify({ acao: 'analisar-audio', audioBase64, mimeType, titulo }),
    });
  } catch {
    throw new HarmoniaApiError('Não consegui enviar o áudio agora. Confira sua conexão e tente de novo.', 0);
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || typeof data?.texto !== 'string' || !data.texto.trim()) {
    throw new HarmoniaApiError(
      typeof data?.error === 'string'
        ? data.error
        : 'Não consegui analisar esse áudio agora. Tente um trecho mais curto e limpo da música.',
      response.status || 502,
    );
  }
  return data.texto;
}
