import { supabase } from '../../lib/supabaseClient';

// Biblioteca calibrada compartilhada do Tocar junto.
//
// O professor calibra uma musica uma vez e publica aqui. Todos os alunos
// ativos abrem a mesma musica com video, grade e calibracao prontos, sem
// cada um calibrar no proprio aparelho. As musicas pessoais continuam no
// aparelho, separadas, em components/harmonia/TocarJunto.tsx.
//
// Persistencia: tabela public.tocar_junto_musicas, migration
// supabase/migrations/20261219020000_tocar_junto_biblioteca.sql.
// Enquanto a migration nao for aplicada no banco, com aprovacao nova e
// especifica de Wilson, este servico funciona em modo local: a biblioteca
// mostra o exemplo de demonstracao e avisa, sem fingir que salvou
// compartilhado. Nenhum audio do YouTube e baixado, so link e id do video.

export type ModoRepeticaoBiblioteca = 'ciclo' | 'completa';

export interface MusicaBiblioteca {
  /** Id na tabela compartilhada, ou id local no modo demonstracao. */
  id: string;
  titulo: string;
  artista?: string;
  videoId?: string;
  videoUrl?: string;
  modoRepeticao: ModoRepeticaoBiblioteca;
  bpm: number;
  formula: number;
  capo: number;
  transposicao: number;
  /** Calibracao: segundo do video em que cai o tempo 1 do inicio da grade. */
  offsetSeg: number;
  batida: string[];
  /** Grade por partes com repeticoes, no mesmo formato do editor. */
  partes: unknown;
  tom?: string;
  fonte?: string;
  calibradoPorNome?: string;
  atualizadoEm?: string;
  origem: 'compartilhada' | 'local';
}

export interface PapelBiblioteca {
  userId: string | null;
  nome: string;
  role: 'student' | 'teacher' | 'admin' | null;
  status: string | null;
  /** Professor ou admin publica e atualiza. Aluno so abre e toca. */
  podePublicar: boolean;
}

export interface ResultadoBiblioteca {
  musicas: MusicaBiblioteca[];
  /** true quando veio da tabela compartilhada. false no modo local. */
  compartilhada: boolean;
  papel: PapelBiblioteca;
}

const TABELA = 'tocar_junto_musicas';

function isMissingTableError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code ?? '');
  const message = String(error.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    message.includes(TABELA) ||
    message.includes('schema cache')
  );
}

async function papelAtual(): Promise<PapelBiblioteca> {
  const vazio: PapelBiblioteca = {
    userId: null, nome: '', role: null, status: null, podePublicar: false,
  };
  try {
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user?.id ?? null;
    if (!userId) return vazio;
    const { data: perfil } = await supabase
      .from('profiles')
      .select('name, role, status')
      .eq('id', userId)
      .maybeSingle();
    const role = (perfil?.role as PapelBiblioteca['role']) ?? null;
    return {
      userId,
      nome: perfil?.name ?? '',
      role,
      status: perfil?.status ?? null,
      podePublicar: role === 'teacher' || role === 'admin',
    };
  } catch {
    return vazio;
  }
}

function daLinha(row: any): MusicaBiblioteca {
  return {
    id: row.id,
    titulo: row.titulo,
    artista: row.artista ?? undefined,
    videoId: row.video_id ?? undefined,
    videoUrl: row.video_url ?? undefined,
    modoRepeticao: row.modo_repeticao === 'completa' ? 'completa' : 'ciclo',
    bpm: row.bpm,
    formula: row.formula,
    capo: row.capotraste ?? 0,
    transposicao: row.transposicao_padrao ?? 0,
    offsetSeg: Number(row.offset_seg ?? 0),
    batida: Array.isArray(row.padrao_batida) ? row.padrao_batida : [],
    partes: row.partes,
    tom: row.tom ?? undefined,
    fonte: row.fonte ?? undefined,
    calibradoPorNome: row.calibrado_por_nome ?? undefined,
    atualizadoEm: row.atualizado_em ?? undefined,
    origem: 'compartilhada',
  };
}

/**
 * Tenta a biblioteca compartilhada. Se a tabela ainda nao existir, ou nao
 * houver sessao, devolve compartilhada=false e a lista vazia: quem chama
 * mostra o exemplo local de demonstracao com aviso honesto.
 */
export async function carregarBiblioteca(): Promise<ResultadoBiblioteca> {
  const papel = await papelAtual();
  if (!papel.userId) return { musicas: [], compartilhada: false, papel };
  try {
    const { data, error } = await supabase
      .from(TABELA)
      .select('*')
      .order('titulo', { ascending: true })
      .limit(200);
    if (error) {
      if (isMissingTableError(error)) return { musicas: [], compartilhada: false, papel };
      return { musicas: [], compartilhada: false, papel };
    }
    return { musicas: (data ?? []).map(daLinha), compartilhada: true, papel };
  } catch {
    return { musicas: [], compartilhada: false, papel };
  }
}

export interface ResultadoPublicar {
  ok: boolean;
  /** true so quando salvou de verdade na tabela compartilhada. */
  compartilhada: boolean;
  id?: string;
  mensagem: string;
}

/**
 * Publica ou atualiza a musica calibrada na biblioteca compartilhada.
 * So professor e admin, garantido tambem pela RLS da tabela. Se a tabela
 * ainda nao existir, nao finge sucesso: devolve compartilhada=false.
 */
export async function publicarNaBiblioteca(
  musica: Omit<MusicaBiblioteca, 'origem' | 'atualizadoEm'>,
): Promise<ResultadoPublicar> {
  const papel = await papelAtual();
  if (!papel.userId) {
    return { ok: false, compartilhada: false, mensagem: 'Entre com sua conta para publicar na biblioteca.' };
  }
  if (!papel.podePublicar) {
    return { ok: false, compartilhada: false, mensagem: 'Só professor ou admin publica na biblioteca da academia. Você pode abrir e tocar as músicas dela.' };
  }
  const linha = {
    titulo: musica.titulo,
    artista: musica.artista ?? null,
    video_id: musica.videoId ?? null,
    video_url: musica.videoUrl ?? null,
    modo_repeticao: musica.modoRepeticao,
    bpm: musica.bpm,
    formula: musica.formula,
    capotraste: musica.capo,
    transposicao_padrao: musica.transposicao,
    offset_seg: musica.offsetSeg,
    padrao_batida: musica.batida,
    partes: musica.partes,
    tom: musica.tom ?? null,
    fonte: musica.fonte ?? null,
    calibrado_por: papel.userId,
    calibrado_por_nome: papel.nome || musica.calibradoPorNome || null,
    atualizado_em: new Date().toISOString(),
  };
  try {
    // Atualiza a ja publicada quando o id e um uuid da tabela.
    const ehUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(musica.id);
    const query = ehUuid
      ? supabase.from(TABELA).update(linha).eq('id', musica.id).select('id').maybeSingle()
      : supabase.from(TABELA).insert(linha).select('id').maybeSingle();
    const { data, error } = await query;
    if (error) {
      if (isMissingTableError(error)) {
        return {
          ok: false,
          compartilhada: false,
          mensagem: 'A biblioteca compartilhada ainda não foi ativada no banco. A música ficou salva só neste aparelho por enquanto.',
        };
      }
      return { ok: false, compartilhada: false, mensagem: 'Não consegui publicar na biblioteca agora. Tente de novo em instantes.' };
    }
    return {
      ok: true,
      compartilhada: true,
      id: data?.id ?? musica.id,
      mensagem: ehUuid
        ? 'Biblioteca atualizada. Todos os alunos já abrem esta versão calibrada.'
        : 'Publicada na biblioteca da academia. Todos os alunos já abrem esta música calibrada.',
    };
  } catch {
    return { ok: false, compartilhada: false, mensagem: 'Não consegui publicar na biblioteca agora. Tente de novo em instantes.' };
  }
}
