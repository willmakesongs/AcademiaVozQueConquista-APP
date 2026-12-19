// Banco de frases curtas de vocabulario classico de improvisacao.
// Cada frase e definida por deslocamentos em semitons a partir da
// fundamental do contexto, validados contra a escala do contexto.
// Nenhuma frase e copia literal de lick famoso nem trecho de apostila:
// sao desenhos melodicos classicos, arpejo, escala e nota alvo,
// prontos para o Wilson aprovar, trocar e acrescentar as dele.

import { AFINACAO_VIOLAO_MIDI, nomeNota } from './teoria';

export type ContextoFrase = 'maior' | 'menor' | 'dorico' | '251-maior' | '251-menor' | 'blues';

export interface NotaFrase {
  midi: number;
  nome: string;
  duracaoTempos: number;
  corda: number;
  casa: number;
}

export interface FraseBanco {
  id: string;
  nome: string;
  contexto: ContextoFrase;
  rotuloContexto: string;
  acorde: string;
  escala: string;
  nivel: 'iniciante' | 'intermediario' | 'avancado';
  /** Fundamental de referencia, em classe de altura. */
  raizPc: number;
  /** [semitons a partir da fundamental, duracao em tempos] */
  desenho: [number, number][];
  /** Classes de altura permitidas, relativas a fundamental. */
  permitidas: number[];
  dica: string;
}

const MAIOR = [0, 2, 4, 5, 7, 9, 11];
const MENOR = [0, 2, 3, 5, 7, 8, 10];
const DORICO = [0, 2, 3, 5, 7, 9, 10];
const MENOR_HARMONICA = [0, 2, 3, 5, 7, 8, 11];
const BLUES = [0, 3, 5, 6, 7, 10];

function frase(
  id: string, nome: string, contexto: ContextoFrase, rotuloContexto: string,
  acorde: string, escala: string, nivel: FraseBanco['nivel'], raizPc: number,
  permitidas: number[], desenho: [number, number][], dica: string,
): FraseBanco {
  return { id, nome, contexto, rotuloContexto, acorde, escala, nivel, raizPc, permitidas, desenho, dica };
}

export const FRASES_BANCO: FraseBanco[] = [
  // Maior, sobre C7M
  frase('maior-1', 'Arpejo que pousa na terça', 'maior', 'Maior', 'C7M', 'Dó maior', 'iniciante', 0, MAIOR,
    [[0, 1], [4, 1], [7, 1], [11, 1], [12, 2], [11, 1], [7, 1]], 'Suba o arpejo e descanse na fundamental uma oitava acima.'),
  frase('maior-2', 'Escala com retorno', 'maior', 'Maior', 'C7M', 'Dó maior', 'iniciante', 0, MAIOR,
    [[12, 0.5], [11, 0.5], [9, 1], [7, 1], [9, 0.5], [11, 0.5], [12, 2]], 'Desça pela escala e volte, mirando a sétima maior antes de pousar.'),
  frase('maior-3', 'Terça e sexta cantando', 'maior', 'Maior', 'C7M', 'Dó maior', 'intermediario', 0, MAIOR,
    [[4, 1], [9, 1], [7, 0.5], [4, 0.5], [2, 1], [4, 2]], 'A terça e a sexta são as notas que mais cantam sobre o acorde maior.'),
  frase('maior-4', 'Pergunta e resposta', 'maior', 'Maior', 'C7M', 'Dó maior', 'intermediario', 0, MAIOR,
    [[7, 0.5], [9, 0.5], [11, 1], [9, 1], [7, 0.5], [4, 0.5], [0, 2]], 'Primeira metade pergunta, segunda metade responde pousando na tônica.'),
  frase('maior-5', 'Descida com nota alvo', 'maior', 'Maior', 'C7M', 'Dó maior', 'avancado', 0, MAIOR,
    [[16, 0.5], [14, 0.5], [12, 1], [11, 0.5], [9, 0.5], [7, 1], [4, 2]], 'Comece acima e desça mirando a terça como pouso final.'),

  // Menor natural, sobre Am7
  frase('menor-1', 'Arpejo menor simples', 'menor', 'Menor', 'Am7', 'Lá menor natural', 'iniciante', 9, MENOR,
    [[0, 1], [3, 1], [7, 1], [10, 1], [12, 2]], 'Arpejo do acorde menor, pouso na fundamental aguda.'),
  frase('menor-2', 'Quinta que resolve', 'menor', 'Menor', 'Am7', 'Lá menor natural', 'iniciante', 9, MENOR,
    [[7, 1], [5, 0.5], [3, 0.5], [2, 1], [0, 2]], 'Desça por graus conjuntos até a tônica.'),
  frase('menor-3', 'Sétima menor em destaque', 'menor', 'Menor', 'Am7', 'Lá menor natural', 'intermediario', 9, MENOR,
    [[10, 1], [12, 1], [10, 0.5], [7, 0.5], [3, 1], [0, 2]], 'A sétima menor dá a cor do acorde, destaque ela no começo.'),
  frase('menor-4', 'Ida e volta menor', 'menor', 'Menor', 'Am7', 'Lá menor natural', 'intermediario', 9, MENOR,
    [[0, 0.5], [2, 0.5], [3, 1], [7, 1], [5, 0.5], [3, 0.5], [0, 2]], 'Suba dois degraus, salte para a quinta e volte.'),
  frase('menor-5', 'Frase longa menor', 'menor', 'Menor', 'Am7', 'Lá menor natural', 'avancado', 9, MENOR,
    [[12, 0.5], [10, 0.5], [8, 1], [7, 0.5], [5, 0.5], [3, 1], [2, 0.5], [0, 1.5]], 'Descida completa da escala menor natural com ritmo variado.'),

  // Dorico, sobre Dm7
  frase('dorico-1', 'Sexta maior do dórico', 'dorico', 'Dórico', 'Dm7', 'Ré dórico', 'iniciante', 2, DORICO,
    [[0, 1], [3, 1], [7, 1], [9, 2], [7, 1], [3, 1]], 'A sexta maior é a nota característica, deixe ela soar.'),
  frase('dorico-2', 'Arpejo com sexta', 'dorico', 'Dórico', 'Dm7', 'Ré dórico', 'intermediario', 2, DORICO,
    [[12, 1], [9, 0.5], [10, 0.5], [9, 1], [7, 1], [3, 2]], 'Cerque a sexta maior com a sétima menor vizinha.'),
  frase('dorico-3', 'Subida dórica', 'dorico', 'Dórico', 'Dm7', 'Ré dórico', 'iniciante', 2, DORICO,
    [[0, 0.5], [2, 0.5], [3, 0.5], [5, 0.5], [7, 1], [9, 2]], 'Suba a escala até a sexta maior e pare nela.'),
  frase('dorico-4', 'Funk menor clássico', 'dorico', 'Dórico', 'Dm7', 'Ré dórico', 'intermediario', 2, DORICO,
    [[7, 0.5], [7, 0.5], [9, 1], [10, 0.5], [9, 0.5], [7, 1], [3, 1]], 'Repita a quinta, desenho clássico de groove menor.'),
  frase('dorico-5', 'Descida dórica completa', 'dorico', 'Dórico', 'Dm7', 'Ré dórico', 'avancado', 2, DORICO,
    [[15, 0.5], [14, 0.5], [12, 1], [10, 0.5], [9, 0.5], [7, 1], [5, 0.5], [3, 1.5]], 'Desça do agudo mirando a terça menor no pouso.'),

  // II V I maior, em Dó
  frase('251-maior-1', 'Terças ligando os acordes', '251-maior', 'II, V, I maior', 'Dm7, G7, C7M', 'Dó maior', 'intermediario', 0, MAIOR,
    [[5, 2], [4, 2], [4, 2], [0, 2]], 'Fá é terça do Dm7, desce para Mi, terça do C7M. Uma nota por acorde.'),
  frase('251-maior-2', 'Arpejos encadeados', '251-maior', 'II, V, I maior', 'Dm7, G7, C7M', 'Dó maior', 'intermediario', 0, MAIOR,
    [[2, 0.5], [5, 0.5], [9, 1], [11, 0.5], [7, 0.5], [4, 1], [0, 2]], 'Arpejo do ii, terça do V e pouso na tônica.'),
  frase('251-maior-3', 'Sétima que resolve', '251-maior', 'II, V, I maior', 'Dm7, G7, C7M', 'Dó maior', 'avancado', 0, MAIOR,
    [[9, 1], [5, 1], [5, 0.5], [4, 0.5], [2, 1], [0, 2]], 'Fá, sétima do G7, resolve descendo para Mi.'),
  frase('251-maior-4', 'Escala sobre a cadência', '251-maior', 'II, V, I maior', 'Dm7, G7, C7M', 'Dó maior', 'iniciante', 0, MAIOR,
    [[12, 0.5], [11, 0.5], [9, 1], [7, 1], [5, 0.5], [4, 0.5], [0, 2]], 'Uma escala só, a de Dó maior, atravessa os três acordes.'),
  frase('251-maior-5', 'Nota alvo em cada acorde', '251-maior', 'II, V, I maior', 'Dm7, G7, C7M', 'Dó maior', 'avancado', 0, MAIOR,
    [[5, 0.5], [9, 0.5], [11, 1], [14, 0.5], [12, 0.5], [11, 1], [12, 2]], 'Mire a terça de cada acorde ao trocar de harmonia.'),

  // II V I menor, em Lá menor
  frase('251-menor-1', 'Sensível resolvendo', '251-menor', 'II, V, I menor', 'Bm7(♭5), E7, Am7', 'Lá menor harmônica', 'intermediario', 9, MENOR_HARMONICA,
    [[2, 1], [5, 1], [11, 1], [12, 2]], 'Sol sustenido, terça do E7, resolve subindo para Lá.'),
  frase('251-menor-2', 'Arpejo do dominante', '251-menor', 'II, V, I menor', 'Bm7(♭5), E7, Am7', 'Lá menor harmônica', 'intermediario', 9, MENOR_HARMONICA,
    [[7, 0.5], [11, 0.5], [14, 1], [12, 1], [8, 0.5], [7, 0.5], [3, 1]], 'Suba o arpejo do E7 e desça pela escala menor.'),
  frase('251-menor-3', 'Quinta diminuta em foco', '251-menor', 'II, V, I menor', 'Bm7(♭5), E7, Am7', 'Lá menor harmônica', 'avancado', 9, MENOR_HARMONICA,
    [[8, 1], [7, 0.5], [5, 0.5], [11, 1], [12, 2]], 'Fá natural marca o acorde meio diminuto antes da resolução.'),
  frase('251-menor-4', 'Descida menor harmônica', '251-menor', 'II, V, I menor', 'Bm7(♭5), E7, Am7', 'Lá menor harmônica', 'iniciante', 9, MENOR_HARMONICA,
    [[12, 1], [11, 0.5], [8, 0.5], [7, 1], [3, 1], [0, 2]], 'O salto da sensível para a sexta menor é a cor da menor harmônica.'),
  frase('251-menor-5', 'Frase completa menor', '251-menor', 'II, V, I menor', 'Bm7(♭5), E7, Am7', 'Lá menor harmônica', 'avancado', 9, MENOR_HARMONICA,
    [[3, 0.5], [7, 0.5], [11, 1], [12, 0.5], [8, 0.5], [7, 1], [3, 0.5], [0, 1.5]], 'Atravesse a cadência mirando a tônica no fim.'),

  // Blues, sobre A7
  frase('blues-1', 'Pentatônica clássica', 'blues', 'Blues', 'A7', 'Lá blues', 'iniciante', 9, BLUES,
    [[12, 1], [10, 0.5], [7, 0.5], [5, 1], [3, 1], [0, 2]], 'Descida clássica da escala de blues até a tônica.'),
  frase('blues-2', 'Nota blue de passagem', 'blues', 'Blues', 'A7', 'Lá blues', 'intermediario', 9, BLUES,
    [[7, 0.5], [6, 0.5], [5, 1], [3, 0.5], [0, 1.5]], 'A quinta diminuta é nota de passagem, não pare nela.'),
  frase('blues-3', 'Chamada e resposta blues', 'blues', 'Blues', 'A7', 'Lá blues', 'iniciante', 9, BLUES,
    [[0, 0.5], [3, 0.5], [5, 1], [7, 1], [5, 0.5], [3, 0.5], [0, 2]], 'Suba chamando e desça respondendo.'),
  frase('blues-4', 'Sétima menor do blues', 'blues', 'Blues', 'A7', 'Lá blues', 'intermediario', 9, BLUES,
    [[10, 1], [12, 0.5], [10, 0.5], [7, 1], [5, 0.5], [3, 0.5], [0, 2]], 'A sétima menor conversa direto com o acorde dominante.'),
  frase('blues-5', 'Virada final de blues', 'blues', 'Blues', 'A7', 'Lá blues', 'avancado', 9, BLUES,
    [[15, 0.5], [12, 0.5], [10, 0.5], [7, 0.5], [6, 0.5], [5, 0.5], [3, 1], [0, 2]], 'Virada descendente completa para fechar o chorus.'),
];

/** Posicao no braco para um midi, perto da regiao preferida. */
export function posicaoNoBraco(midi: number, casaPreferida = 5): { corda: number; casa: number } {
  let melhor = { corda: 1, casa: 0 };
  let melhorCusto = Infinity;
  AFINACAO_VIOLAO_MIDI.forEach((solta, idx) => {
    const casa = midi - solta;
    if (casa < 0 || casa > 15) return;
    const custo = Math.abs(casa - casaPreferida) + (casa === 0 ? 1.5 : 0);
    if (custo < melhorCusto) {
      melhorCusto = custo;
      melhor = { corda: 6 - idx, casa };
    }
  });
  return melhor;
}

/** Valida as notas contra as classes permitidas do contexto. */
export function fraseValida(fraseBanco: FraseBanco): boolean {
  return fraseBanco.desenho.every(([semi]) =>
    fraseBanco.permitidas.includes(((semi % 12) + 12) % 12));
}

/**
 * Materializa a frase transposta para a fundamental pedida, com nome,
 * corda e casa de cada nota, em regiao confortavel do braco.
 */
export function materializarFrase(fraseBanco: FraseBanco, raizPcDestino: number): NotaFrase[] {
  const deslocamento = ((raizPcDestino - fraseBanco.raizPc) % 12 + 12) % 12;
  const transposicao = deslocamento > 6 ? deslocamento - 12 : deslocamento;
  const baseMidi = 57 + fraseBanco.raizPc + transposicao;
  let casaAnterior = 5;
  return fraseBanco.desenho.map(([semi, duracaoTempos]) => {
    const midi = baseMidi + semi;
    const pos = posicaoNoBraco(midi, casaAnterior);
    casaAnterior = pos.casa;
    return {
      midi,
      nome: nomeNota(midi),
      duracaoTempos,
      corda: pos.corda,
      casa: pos.casa,
    };
  });
}

export const CONTEXTOS_FRASE: { id: ContextoFrase; nome: string }[] = [
  { id: 'maior', nome: 'Maior' },
  { id: 'menor', nome: 'Menor' },
  { id: 'dorico', nome: 'Dórico' },
  { id: '251-maior', nome: 'II, V, I maior' },
  { id: '251-menor', nome: 'II, V, I menor' },
  { id: 'blues', nome: 'Blues' },
];
