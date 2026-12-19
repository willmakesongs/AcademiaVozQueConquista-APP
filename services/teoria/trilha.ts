// Trilha de aprendizagem da Teoria Musical: níveis progressivos,
// marcação "Entendi este assunto" por aluno e liberação de nivel pelo
// professor. Pedido de Wilson em 19/12/2026: metodo profissional, etapas
// claras, nada aleatorio.
//
// Persistencia hoje: localStorage por aluno, no mesmo espírito do
// checklist_progress já usado no app, mas separado por usuário.
// Sincronizacao preparada: as funções tentarSincronizar* gravam nas tabelas
// teoria_progresso e teoria_liberacoes quando a migration
// 20261219010000_teoria_trilha.sql for aplicada no Supabase com aprovação
// de Wilson. Ate la, a chamada falha em silêncio e vale o aparelho.

import { supabase } from '../../lib/supabaseClient';

export interface NivelTeoria {
  id: number;
  nome: string;
  modulos: string[]; // numeros dos modulos, '01'..'12'
  objetivo: string;
  preRequisito: string;
  conquista: string;
  cor: string;
}

export const NIVEIS_TEORIA: NivelTeoria[] = [
  {
    id: 1,
    nome: 'Fundamentos',
    modulos: ['01', '02', '03'],
    objetivo: 'Entender o som, ler e escrever música e dominar o pulso. É a língua antes da conversa.',
    preRequisito: 'Nenhum. Todo aluno começa aqui.',
    conquista: 'Você lê partitura e cifra básicas e conta o tempo sem se perder.',
    cor: '#0081FF',
  },
  {
    id: 2,
    nome: 'Essencial',
    modulos: ['04', '05', '06', '07'],
    objetivo: 'Escalas maior e menores, intervalos e a formação dos acordes, fechando com o quiz de fixação.',
    preRequisito: 'Fundamentos concluídos e liberação do professor.',
    conquista: 'Você monta qualquer tríade e tétrade e sabe de onde cada acorde nasce.',
    cor: '#6F4CE7',
  },
  {
    id: 3,
    nome: 'Intermediário',
    modulos: ['08', '09', '10'],
    objetivo: 'Harmonia funcional: campo harmônico maior, funções e cadências, com o clássico II-V-I.',
    preRequisito: 'Essencial concluído, quiz feito e liberação do professor.',
    conquista: 'Você analisa uma progressão e entende por que cada acorde está ali.',
    cor: '#B04CE7',
  },
  {
    id: 4,
    nome: 'Avançado',
    modulos: ['11', '12'],
    objetivo: 'Dominantes secundários, SubV7, empréstimo modal e o universo menor.',
    preRequisito: 'Intermediário concluído e liberação do professor.',
    conquista: 'Você rearmoniza com critério e conversa de igual com qualquer harmonia.',
    cor: '#FF00BC',
  },
];

export function nivelDoModulo(numero: string): NivelTeoria {
  const n = (numero || '').replace(/\D/g, '').padStart(2, '0').slice(-2);
  return NIVEIS_TEORIA.find(nv => nv.modulos.includes(n)) || NIVEIS_TEORIA[0];
}

export interface RegistroEntendi { entendi: boolean; em: string; xp?: boolean }
export type MapaEntendi = Record<string, RegistroEntendi>;

export interface RegistroLiberacao { liberado: boolean; por: string; em: string }
export type MapaLiberacoes = Record<string, RegistroLiberacao>; // chave: id do nivel

const chaveEntendi = (userId: string) => `teoria_entendi_v1:${userId}`;
const CHAVE_LIBERACOES = 'teoria_liberacoes_v1'; // { [studentId]: MapaLiberacoes }

function lerJson<T>(chave: string, padrao: T): T {
  try {
    const raw = localStorage.getItem(chave);
    return raw ? (JSON.parse(raw) as T) : padrao;
  } catch { return padrao; }
}

export function carregarEntendi(userId: string, legadoChecklist: Record<string, boolean>, topicosTeoria: string[]): MapaEntendi {
  const salvo = lerJson<MapaEntendi>(chaveEntendi(userId), {});
  if (Object.keys(salvo).length > 0) return salvo;
  // Primeira vez: aproveita o checklist antigo do app para não zerar quem já estudava.
  const semeado: MapaEntendi = {};
  topicosTeoria.forEach(id => {
    if (legadoChecklist[id]) semeado[id] = { entendi: true, em: new Date().toISOString(), xp: true };
  });
  if (Object.keys(semeado).length > 0) salvarEntendi(userId, semeado);
  return semeado;
}

export function salvarEntendi(userId: string, mapa: MapaEntendi) {
  try { localStorage.setItem(chaveEntendi(userId), JSON.stringify(mapa)); } catch { /* aparelho sem espaço */ }
}

export function carregarLiberacoes(studentId: string): MapaLiberacoes {
  const tudo = lerJson<Record<string, MapaLiberacoes>>(CHAVE_LIBERACOES, {});
  return tudo[studentId] || {};
}

export function salvarLiberacao(studentId: string, nivelId: number, registro: RegistroLiberacao): MapaLiberacoes {
  const tudo = lerJson<Record<string, MapaLiberacoes>>(CHAVE_LIBERACOES, {});
  const doAluno = { ...(tudo[studentId] || {}), [String(nivelId)]: registro };
  tudo[studentId] = doAluno;
  try { localStorage.setItem(CHAVE_LIBERACOES, JSON.stringify(tudo)); } catch { /* idem */ }
  return doAluno;
}

// --- Sincronizacao preparada para o Supabase (migration ainda não aplicada) ---

export async function tentarBuscarProgressoRemoto(userId: string): Promise<MapaEntendi | null> {
  try {
    const { data, error } = await supabase.from('teoria_progresso').select('topico_id, entendi, atualizado_em').eq('user_id', userId);
    if (error || !data) return null;
    const mapa: MapaEntendi = {};
    data.forEach((r: any) => { mapa[r.topico_id] = { entendi: !!r.entendi, em: r.atualizado_em, xp: true }; });
    return mapa;
  } catch { return null; }
}

export async function tentarSincronizarEntendi(userId: string, topicoId: string, registro: RegistroEntendi) {
  try {
    await supabase.from('teoria_progresso').upsert(
      { user_id: userId, topico_id: topicoId, entendi: registro.entendi, atualizado_em: registro.em },
      { onConflict: 'user_id,topico_id' }
    );
  } catch { /* tabela ainda não existe: vale o aparelho */ }
}

export async function tentarBuscarLiberacoesRemotas(studentId: string): Promise<MapaLiberacoes | null> {
  try {
    const { data, error } = await supabase.from('teoria_liberacoes').select('nivel, liberado, liberado_por_nome, atualizado_em').eq('student_id', studentId);
    if (error || !data) return null;
    const mapa: MapaLiberacoes = {};
    data.forEach((r: any) => { mapa[String(r.nivel)] = { liberado: !!r.liberado, por: r.liberado_por_nome || 'Professor', em: r.atualizado_em }; });
    return mapa;
  } catch { return null; }
}

export async function tentarSincronizarLiberacao(studentId: string, nivelId: number, registro: RegistroLiberacao, professorId: string) {
  try {
    await supabase.from('teoria_liberacoes').upsert(
      { student_id: studentId, nivel: nivelId, liberado: registro.liberado, liberado_por: professorId, liberado_por_nome: registro.por, atualizado_em: registro.em },
      { onConflict: 'student_id,nivel' }
    );
  } catch { /* tabela ainda não existe: vale o aparelho */ }
}
