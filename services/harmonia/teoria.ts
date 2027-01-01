// Motor deterministico de teoria musical do Assistente de Harmonia.
// Funcoes puras, sem IA e sem dependencias. Notacao brasileira:
// 7M para setima maior, m7(♭5) para meio diminuto, ° para diminuto, ♯ e ♭.

export type InstrumentoOuvir = 'piano' | 'violao';
export type Nivel = 'iniciante' | 'intermediario' | 'avancado';
export type FuncaoHarmonica = 'Tônica' | 'Subdominante' | 'Dominante';
export type FormaMenor = 'natural' | 'harmonica' | 'melodica';

export interface TomInfo {
  /** Classe de altura, 0 = Do. */
  pc: number;
  /** Cifra da fundamental, ex.: "B♭". */
  cifra: string;
  /** Nome em portugues, ex.: "Si bemol". */
  nome: string;
  /** Letra da fundamental para soletrar a escala, ex.: "B". */
  letra: string;
  /** Preferencia de alteracao ao nomear notas soltas. */
  prefereBemol: boolean;
}

export interface AcordeInfo {
  /** Cifra completa em notacao brasileira, ex.: "Dm7", "B♭7M", "G7(♭9)". */
  cifra: string;
  /** Cifra da fundamental, ex.: "D", "B♭". */
  fundamental: string;
  /** Classe de altura da fundamental. */
  fundamentalPc: number;
  /** Sufixo de qualidade, ex.: "m7", "7M", "7(♭9)". */
  sufixo: string;
  /** Rotulo da qualidade em portugues. */
  qualidade: string;
  /** Intervalos em semitons a partir da fundamental. */
  intervalos: number[];
  /** Classes de altura das notas do acorde. */
  notasPc: number[];
  /** Nomes soletrados das notas, ex.: ["D", "F", "A", "C"]. */
  notas: string[];
  /** Baixo invertido, quando houver, ex.: "C" em "G7/C". */
  baixo?: string;
  baixoPc?: number;
}

export interface GrauCampo {
  grau: number;
  romano: string;
  funcao: FuncaoHarmonica;
  acorde: AcordeInfo;
  /** Nota da escala neste grau, soletrada. */
  notaEscala: string;
}

export interface CampoHarmonico {
  tom: TomInfo;
  modo: 'maior' | FormaMenor;
  rotulo: string;
  escala: string[];
  escalaPc: number[];
  graus: GrauCampo[];
  observacao: string;
}

export interface ModoInfo {
  nome: string;
  grau: number;
  romano: string;
  formula: string[];
  intervalos: number[];
  notas: string[];
  notasPc: number[];
  /** Nota caracteristica soletrada e seu grau na formula. */
  notaCaracteristica: string;
  grauCaracteristico: string;
  descricao: string;
  acordeTipico: AcordeInfo;
  tomPai: string;
}

export interface Progressao251 {
  tom: TomInfo;
  menor: boolean;
  acordes: AcordeInfo[];
  graus: string[];
  funcoes: FuncaoHarmonica[];
  explicacao: string;
}

export interface Substituicao {
  id: string;
  nome: string;
  alvo: 'ii' | 'V' | 'I';
  nivel: Nivel;
  /** Progressao completa ja com a troca aplicada. */
  progressao: AcordeInfo[];
  /** Acorde novo que entra no lugar do alvo. */
  acordeNovo: AcordeInfo;
  explicacao: string;
  efeito: string;
  dica: string;
}

export interface EscalaImprovisoItem {
  acorde: AcordeInfo;
  grau: string;
  escalaPrincipal: { nome: string; notas: string[]; notasPc: number[]; formula: string[] };
  alternativas: { nome: string; notas: string[]; notasPc: number[] }[];
  arpejo: { notas: string[]; notasPc: number[] };
  notasAlvo: string[];
  dicas: string[];
}

const mod12 = (n: number) => ((n % 12) + 12) % 12;

export const LETRAS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const PC_LETRA: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NOME_LETRA: Record<string, string> = {
  C: 'Dó', D: 'Ré', E: 'Mi', F: 'Fá', G: 'Sol', A: 'Lá', B: 'Si',
};

const NOMES_SUSTENIDO = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const NOMES_BEMOL = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];

/** Nome da nota a partir da classe de altura. */
export function nomeNota(pc: number, prefereBemol = false): string {
  return (prefereBemol ? NOMES_BEMOL : NOMES_SUSTENIDO)[mod12(pc)];
}

/** Nome em portugues, ex.: pc 10 com bemol vira "Si bemol". */
export function nomeNotaPt(cifraNota: string): string {
  const letra = cifraNota.charAt(0);
  const resto = cifraNota.slice(1);
  const alt = resto.includes('♯') ? ' sustenido' : resto.includes('♭') ? ' bemol' : '';
  return `${NOME_LETRA[letra] ?? letra}${alt}`;
}

/**
 * Soletra uma nota: avanca `passosLetra` letras a partir da letra da
 * fundamental e ajusta com ♯ ou ♭ para atingir o intervalo pedido.
 */
export function soletrarNota(letraFundamental: string, passosLetra: number, semitons: number, pcFundamental: number): string {
  const idx = LETRAS.indexOf(letraFundamental);
  const letra = LETRAS[mod12(idx + passosLetra) % 7];
  const pcAlvo = mod12(pcFundamental + semitons);
  let diff = mod12(pcAlvo - PC_LETRA[letra]);
  if (diff > 6) diff -= 12;
  if (diff === 0) return letra;
  if (diff === 1) return `${letra}♯`;
  if (diff === 2) return `${letra}♯♯`;
  if (diff === -1) return `${letra}♭`;
  if (diff === -2) return `${letra}♭♭`;
  return nomeNota(pcAlvo);
}

function tom(pc: number, cifra: string, letra: string, prefereBemol: boolean): TomInfo {
  return { pc, cifra, nome: nomeNotaPt(cifra), letra, prefereBemol };
}

/** Os 12 tons maiores, com a grafia mais comum no Brasil. */
export const TONS_MAIORES: TomInfo[] = [
  tom(0, 'C', 'C', false), tom(1, 'D♭', 'D', true), tom(2, 'D', 'D', false),
  tom(3, 'E♭', 'E', true), tom(4, 'E', 'E', false), tom(5, 'F', 'F', true),
  tom(6, 'F♯', 'F', false), tom(7, 'G', 'G', false), tom(8, 'A♭', 'A', true),
  tom(9, 'A', 'A', false), tom(10, 'B♭', 'B', true), tom(11, 'B', 'B', false),
];

/** Os 12 tons menores, com a grafia mais comum no Brasil. */
export const TONS_MENORES: TomInfo[] = [
  tom(0, 'C', 'C', true), tom(1, 'C♯', 'C', false), tom(2, 'D', 'D', true),
  tom(3, 'E♭', 'E', true), tom(4, 'E', 'E', false), tom(5, 'F', 'F', true),
  tom(6, 'F♯', 'F', false), tom(7, 'G', 'G', true), tom(8, 'G♯', 'G', false),
  tom(9, 'A', 'A', false), tom(10, 'B♭', 'B', true), tom(11, 'B', 'B', false),
];

export function tomMaior(pc: number): TomInfo {
  return TONS_MAIORES[mod12(pc)];
}
export function tomMenor(pc: number): TomInfo {
  return TONS_MENORES[mod12(pc)];
}

interface QualidadeDef {
  intervalos: number[];
  /** Passos de letra de cada nota, para soletrar (terca = 2, quinta = 4...). */
  passos: number[];
  rotulo: string;
}

/** Qualidades de acorde conhecidas, chave = sufixo brasileiro. */
export const QUALIDADES: Record<string, QualidadeDef> = {
  '': { intervalos: [0, 4, 7], passos: [0, 2, 4], rotulo: 'maior' },
  m: { intervalos: [0, 3, 7], passos: [0, 2, 4], rotulo: 'menor' },
  '5': { intervalos: [0, 7], passos: [0, 4], rotulo: 'power chord' },
  '6': { intervalos: [0, 4, 7, 9], passos: [0, 2, 4, 5], rotulo: 'maior com sexta' },
  m6: { intervalos: [0, 3, 7, 9], passos: [0, 2, 4, 5], rotulo: 'menor com sexta' },
  '7': { intervalos: [0, 4, 7, 10], passos: [0, 2, 4, 6], rotulo: 'dominante' },
  '7M': { intervalos: [0, 4, 7, 11], passos: [0, 2, 4, 6], rotulo: 'maior com sétima maior' },
  m7: { intervalos: [0, 3, 7, 10], passos: [0, 2, 4, 6], rotulo: 'menor com sétima' },
  'm(7M)': { intervalos: [0, 3, 7, 11], passos: [0, 2, 4, 6], rotulo: 'menor com sétima maior' },
  'm7(♭5)': { intervalos: [0, 3, 6, 10], passos: [0, 2, 4, 6], rotulo: 'meio diminuto' },
  '°7': { intervalos: [0, 3, 6, 9], passos: [0, 2, 4, 6], rotulo: 'diminuto' },
  '°': { intervalos: [0, 3, 6], passos: [0, 2, 4], rotulo: 'diminuto' },
  '+': { intervalos: [0, 4, 8], passos: [0, 2, 4], rotulo: 'aumentado' },
  '7(♯5)': { intervalos: [0, 4, 8, 10], passos: [0, 2, 4, 6], rotulo: 'dominante com quinta aumentada' },
  '7M(♯5)': { intervalos: [0, 4, 8, 11], passos: [0, 2, 4, 6], rotulo: 'maior com sétima maior e quinta aumentada' },
  sus4: { intervalos: [0, 5, 7], passos: [0, 3, 4], rotulo: 'suspenso de quarta' },
  '7sus4': { intervalos: [0, 5, 7, 10], passos: [0, 3, 4, 6], rotulo: 'dominante suspenso' },
  '9sus4': { intervalos: [0, 5, 7, 10, 14], passos: [0, 3, 4, 6, 1], rotulo: 'dominante suspenso com nona' },
  add9: { intervalos: [0, 4, 7, 14], passos: [0, 2, 4, 1], rotulo: 'maior com nona adicionada' },
  '6/9': { intervalos: [0, 4, 7, 9, 14], passos: [0, 2, 4, 5, 1], rotulo: 'maior com sexta e nona' },
  '9': { intervalos: [0, 4, 7, 10, 14], passos: [0, 2, 4, 6, 1], rotulo: 'dominante com nona' },
  m9: { intervalos: [0, 3, 7, 10, 14], passos: [0, 2, 4, 6, 1], rotulo: 'menor com nona' },
  '7M(9)': { intervalos: [0, 4, 7, 11, 14], passos: [0, 2, 4, 6, 1], rotulo: 'maior com sétima maior e nona' },
  '7(♭9)': { intervalos: [0, 4, 7, 10, 13], passos: [0, 2, 4, 6, 1], rotulo: 'dominante com nona bemol' },
  '7(♯9)': { intervalos: [0, 4, 7, 10, 15], passos: [0, 2, 4, 6, 1], rotulo: 'dominante com nona sustenido' },
  '7(♯11)': { intervalos: [0, 4, 7, 10, 18], passos: [0, 2, 4, 6, 3], rotulo: 'dominante com décima primeira sustenido' },
  '7M(♯11)': { intervalos: [0, 4, 7, 11, 18], passos: [0, 2, 4, 6, 3], rotulo: 'maior lídio, com décima primeira sustenido' },
  '7alt': { intervalos: [0, 4, 10, 13, 15, 20], passos: [0, 2, 6, 1, 1, 5], rotulo: 'dominante alterado' },
  '7M(6)': { intervalos: [0, 4, 7, 9, 11], passos: [0, 2, 4, 5, 6], rotulo: 'maior com sexta e sétima maior' },
  '7(♭13)': { intervalos: [0, 4, 7, 10, 20], passos: [0, 2, 4, 6, 5], rotulo: 'dominante com décima terceira bemol' },
};

/** Tipos de acorde oferecidos na ferramenta Montar acorde. */
export const TIPOS_ACORDE_COMUNS = [
  '', 'm', '7', '7M', 'm7', 'm7(♭5)', '°7', '6', 'm6', '9', 'm9',
  '7sus4', 'sus4', 'add9', '6/9', '7(♭9)', '7(♯11)',
] as const;

export function rotuloTipoAcorde(sufixo: string): string {
  if (sufixo === '') return 'Maior';
  const def = QUALIDADES[sufixo];
  return def ? def.rotulo.charAt(0).toUpperCase() + def.rotulo.slice(1) : sufixo;
}

/** Monta um AcordeInfo a partir da fundamental e do sufixo. */
export function montarAcorde(
  fundamentalPc: number,
  sufixo: string,
  opcoes: { letra?: string; cifraFundamental?: string; baixoPc?: number; cifraBaixo?: string; letraBaixo?: string } = {},
): AcordeInfo {
  const def = QUALIDADES[sufixo] ?? QUALIDADES[''];
  const prefereBemol = [1, 3, 5, 8, 10].includes(mod12(fundamentalPc));
  const cifraFundamental = opcoes.cifraFundamental ?? nomeNota(fundamentalPc, prefereBemol);
  const letra = opcoes.letra ?? cifraFundamental.charAt(0);
  const notas = def.intervalos.map((st, i) => soletrarNota(letra, def.passos[i], st, fundamentalPc));
  const cifraBaixo = opcoes.baixoPc !== undefined
    ? (opcoes.cifraBaixo ?? nomeNota(opcoes.baixoPc, prefereBemol))
    : undefined;
  return {
    cifra: `${cifraFundamental}${sufixo}${cifraBaixo ? `/${cifraBaixo}` : ''}`,
    fundamental: cifraFundamental,
    fundamentalPc: mod12(fundamentalPc),
    sufixo,
    qualidade: def.rotulo,
    intervalos: [...def.intervalos],
    notasPc: def.intervalos.map((st) => mod12(fundamentalPc + st)),
    notas,
    baixo: cifraBaixo,
    baixoPc: opcoes.baixoPc !== undefined ? mod12(opcoes.baixoPc) : undefined,
  };
}

/** Notas MIDI de um acorde para ouvir: baixo grave mais o acorde. */
export function midisDoAcorde(acorde: AcordeInfo, baseMidi = 60): number[] {
  const baixoPc = acorde.baixoPc ?? acorde.fundamentalPc;
  let baixo = baseMidi - 12 + mod12(baixoPc - baseMidi);
  if (baixo > baseMidi - 5) baixo -= 12;
  const notas = acorde.intervalos.map((st) => {
    let m = baseMidi + mod12(acorde.fundamentalPc + st - baseMidi);
    if (m < baseMidi - 4) m += 12;
    return m;
  });
  return [baixo, ...notas.filter((m) => m !== baixo)];
}

const ALIASES_SUFIXO: Record<string, string> = {
  maj7: '7M', M7: '7M', 'Δ7': '7M', '△7': '7M', ma7: '7M',
  '-7': 'm7', min7: 'm7', '-': 'm', min: 'm',
  'ø7': 'm7(♭5)', 'ø': 'm7(♭5)', m7b5: 'm7(♭5)', 'm7(b5)': 'm7(♭5)', 'm7(♭5)': 'm7(♭5)',
  dim7: '°7', dim: '°', o7: '°7', aug: '+',
  '7(b9)': '7(♭9)', '7b9': '7(♭9)', '7(#11)': '7(♯11)', '7#11': '7(♯11)',
  '7(#9)': '7(♯9)', '7#9': '7(♯9)', alt: '7alt', '7alt.': '7alt',
  maj9: '7M(9)', M9: '7M(9)', '7M9': '7M(9)',
  sus: 'sus4', '7sus': '7sus4', '9sus': '9sus4',
  'mMaj7': 'm(7M)', 'mmaj7': 'm(7M)', 'm7M': 'm(7M)',
};

/**
 * Le uma cifra escrita pelo aluno, ex.: "Dm7", "Bbmaj7", "G7(b9)", "F#m7b5",
 * "C/E". Devolve null se nao reconhecer.
 */
export function parseAcorde(texto: string): AcordeInfo | null {
  if (!texto) return null;
  const limpo = texto.trim().replace(/\s+/g, '');
  const m = limpo.match(/^([A-Ga-g])([#b♯♭])?(.*?)(?:\/([A-Ga-g])([#b♯♭])?)?$/);
  if (!m) return null;
  const letra = m[1].toUpperCase();
  const alt = m[2] === '#' || m[2] === '♯' ? 1 : m[2] === 'b' || m[2] === '♭' ? -1 : 0;
  const pc = mod12(PC_LETRA[letra] + alt);
  const cifraFundamental = `${letra}${alt === 1 ? '♯' : alt === -1 ? '♭' : ''}`;
  let sufixoBruto = (m[3] ?? '').replace(/♯/g, '♯');
  sufixoBruto = sufixoBruto.replace(/b(?=5|9|13)/g, '♭').replace(/#(?=5|9|11)/g, '♯');
  const sufixo = ALIASES_SUFIXO[sufixoBruto] ?? ALIASES_SUFIXO[(m[3] ?? '')] ?? sufixoBruto;
  if (!(sufixo in QUALIDADES)) return null;
  let baixoPc: number | undefined;
  let cifraBaixo: string | undefined;
  if (m[4]) {
    const letraBaixo = m[4].toUpperCase();
    const altBaixo = m[5] === '#' || m[5] === '♯' ? 1 : m[5] === 'b' || m[5] === '♭' ? -1 : 0;
    baixoPc = mod12(PC_LETRA[letraBaixo] + altBaixo);
    cifraBaixo = `${letraBaixo}${altBaixo === 1 ? '♯' : altBaixo === -1 ? '♭' : ''}`;
  }
  return montarAcorde(pc, sufixo, { letra, cifraFundamental, baixoPc, cifraBaixo });
}

/** Le uma progressao escrita, ex.: "Dm7 G7 Cmaj7" ou "Dm7 | G7 | C7M". */
export function parseProgressao(texto: string): AcordeInfo[] {
  return texto
    .split(/[\s|,;]+/)
    .map((t) => parseAcorde(t))
    .filter((a): a is AcordeInfo => a !== null);
}

const FORMULAS_ESCALA: Record<string, number[]> = {
  maior: [0, 2, 4, 5, 7, 9, 11],
  natural: [0, 2, 3, 5, 7, 8, 10],
  harmonica: [0, 2, 3, 5, 7, 8, 11],
  melodica: [0, 2, 3, 5, 7, 9, 11],
};

const ROMANOS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

/** Sufixo da tetrade a partir dos intervalos 3a, 5a e 7a. */
function sufixoTetrade(terca: number, quinta: number, setima: number): string {
  const chave = `${terca}-${quinta}-${setima}`;
  const mapa: Record<string, string> = {
    '4-7-11': '7M', '4-7-10': '7', '3-7-10': 'm7', '3-7-11': 'm(7M)',
    '3-6-10': 'm7(♭5)', '3-6-9': '°7', '4-8-11': '7M(♯5)', '4-8-10': '7(♯5)',
    '3-8-10': 'm7', '3-8-11': 'm(7M)',
  };
  return mapa[chave] ?? '7';
}

function romanoDoGrau(grau: number, sufixo: string): string {
  const base = ROMANOS[grau - 1];
  const menor = sufixo.startsWith('m') || sufixo.startsWith('°');
  return menor ? base.toLowerCase() : base;
}

/**
 * Campo harmonico em tetrades. Maior, ou menor nas tres formas
 * (natural, harmonica e melodica), nos 12 tons.
 */
export function campoHarmonico(tonPc: number, modo: 'maior' | FormaMenor): CampoHarmonico {
  const tomInfo = modo === 'maior' ? tomMaior(tonPc) : tomMenor(tonPc);
  const formula = FORMULAS_ESCALA[modo];
  const escalaPc = formula.map((st) => mod12(tomInfo.pc + st));
  const escala = formula.map((st, i) => soletrarNota(tomInfo.letra, i, st, tomInfo.pc));

  const funcoesMaior: FuncaoHarmonica[] = ['Tônica', 'Subdominante', 'Tônica', 'Subdominante', 'Dominante', 'Tônica', 'Dominante'];
  const funcoesMenor: FuncaoHarmonica[] = ['Tônica', 'Subdominante', 'Tônica', 'Subdominante', 'Dominante', 'Subdominante', 'Dominante'];

  const graus: GrauCampo[] = formula.map((st, i) => {
    const indices = [i, i + 2, i + 4, i + 6].map((j) => j % 7);
    const oitavas = [0, 0, 0, 0].map((_, k) => (i + k * 2 >= 7 ? 12 : 0));
    const notasGrau = indices.map((j, k) => formula[j] + oitavas[k]);
    const intervalos = notasGrau.map((n) => n - st);
    const sufixo = sufixoTetrade(intervalos[1], intervalos[2], intervalos[3]);
    const raizPc = escalaPc[i];
    const acorde = montarAcorde(raizPc, sufixo, {
      letra: escala[i].charAt(0),
      cifraFundamental: escala[i],
    });
    return {
      grau: i + 1,
      romano: romanoDoGrau(i + 1, sufixo),
      funcao: (modo === 'maior' ? funcoesMaior : funcoesMenor)[i],
      acorde,
      notaEscala: escala[i],
    };
  });

  const rotulos: Record<string, string> = {
    maior: `${tomInfo.nome} maior`,
    natural: `${tomInfo.nome} menor natural`,
    harmonica: `${tomInfo.nome} menor harmônica`,
    melodica: `${tomInfo.nome} menor melódica`,
  };
  const observacoes: Record<string, string> = {
    maior: 'I, IV e V são maiores, ii, iii e vi são menores e o vii é meio diminuto. O V7 e o vii puxam de volta para o I.',
    natural: 'Sem sensível: o v é menor e o VII é maior. Som de balada e de rock, resolução mais suave.',
    harmonica: 'A sétima maior cria a sensível: o V vira dominante de verdade e o vii vira diminuto, tensão forte pedindo o i.',
    melodica: 'Sexta e sétima maiores sobre a base menor: ii e IV ganham cor maior, som de jazz e de fusion.',
  };

  return {
    tom: tomInfo,
    modo,
    rotulo: rotulos[modo],
    escala,
    escalaPc,
    graus,
    observacao: observacoes[modo],
  };
}

interface ModoDef {
  nome: string;
  formula: string[];
  intervalos: number[];
  caracteristica: { grau: string; indice: number };
  descricao: string;
  sufixoAcorde: string;
}

const MODOS_DEF: ModoDef[] = [
  { nome: 'Jônio', formula: ['1', '2', '3', '4', '5', '6', '7M'], intervalos: [0, 2, 4, 5, 7, 9, 11], caracteristica: { grau: '7M', indice: 6 }, descricao: 'A própria escala maior. Som de casa, repouso total sobre o I7M.', sufixoAcorde: '7M' },
  { nome: 'Dórico', formula: ['1', '2', '♭3', '4', '5', '6', '♭7'], intervalos: [0, 2, 3, 5, 7, 9, 10], caracteristica: { grau: '6', indice: 5 }, descricao: 'Menor com sexta maior: o som do ii7, funk, soul e bossa. A sexta maior é a nota que acende o modo.', sufixoAcorde: 'm7' },
  { nome: 'Frígio', formula: ['1', '♭2', '♭3', '4', '5', '♭6', '♭7'], intervalos: [0, 1, 3, 5, 7, 8, 10], caracteristica: { grau: '♭2', indice: 1 }, descricao: 'Menor escuro com segunda bemol colada na fundamental. Som espanhol, flamenco e metal.', sufixoAcorde: 'm7' },
  { nome: 'Lídio', formula: ['1', '2', '3', '♯4', '5', '6', '7M'], intervalos: [0, 2, 4, 6, 7, 9, 11], caracteristica: { grau: '♯4', indice: 3 }, descricao: 'Maior com quarta sustenido: flutua, sonha, não pesa. Perfeito sobre o IV7M e o I7M moderno.', sufixoAcorde: '7M' },
  { nome: 'Mixolídio', formula: ['1', '2', '3', '4', '5', '6', '♭7'], intervalos: [0, 2, 4, 5, 7, 9, 10], caracteristica: { grau: '♭7', indice: 6 }, descricao: 'Maior com sétima menor: o som do V7, blues, rock e forró. Empurra para resolver.', sufixoAcorde: '7' },
  { nome: 'Eólio', formula: ['1', '2', '♭3', '4', '5', '♭6', '♭7'], intervalos: [0, 2, 3, 5, 7, 8, 10], caracteristica: { grau: '♭6', indice: 5 }, descricao: 'A menor natural, o vi da escala maior. Tristeza clássica da balada menor.', sufixoAcorde: 'm7' },
  { nome: 'Lócrio', formula: ['1', '♭2', '♭3', '4', '♭5', '♭6', '♭7'], intervalos: [0, 1, 3, 5, 6, 8, 10], caracteristica: { grau: '♭5', indice: 4 }, descricao: 'O modo do vii meio diminuto: instável, de passagem, quase nunca é casa.', sufixoAcorde: 'm7(♭5)' },
];

/**
 * Os sete modos gregos com a fundamental escolhida.
 * Ex.: modos(2) devolve D jônio, D dórico, D frígio e assim por diante,
 * cada um com o tom maior pai e a nota característica destacada.
 */
export function modos(raizPc: number): ModoInfo[] {
  const raiz = tomMaior(raizPc);
  return MODOS_DEF.map((def, i) => {
    const notas = def.intervalos.map((st, j) => soletrarNota(raiz.letra, j, st, raiz.pc));
    const paiPc = mod12(raiz.pc - FORMULAS_ESCALA.maior[i]);
    return {
      nome: def.nome,
      grau: i + 1,
      romano: romanoDoGrau(i + 1, def.sufixoAcorde),
      formula: def.formula,
      intervalos: def.intervalos,
      notas,
      notasPc: def.intervalos.map((st) => mod12(raiz.pc + st)),
      notaCaracteristica: notas[def.caracteristica.indice],
      grauCaracteristico: def.caracteristica.grau,
      descricao: def.descricao,
      acordeTipico: montarAcorde(raiz.pc, def.sufixoAcorde, { letra: raiz.letra, cifraFundamental: raiz.cifra }),
      tomPai: `${tomMaior(paiPc).cifra} maior`,
    };
  });
}

/** II, V, I maior ou menor no tom de chegada escolhido. */
export function doisCincoUm(tonPc: number, menor: boolean): Progressao251 {
  if (!menor) {
    const campo = campoHarmonico(tonPc, 'maior');
    const acordes = [campo.graus[1].acorde, campo.graus[4].acorde, campo.graus[0].acorde];
    return {
      tom: campo.tom,
      menor: false,
      acordes,
      graus: ['ii7', 'V7', 'I7M'],
      funcoes: ['Subdominante', 'Dominante', 'Tônica'],
      explicacao: `Em ${campo.tom.nome} maior, o ${acordes[0].cifra} prepara, o ${acordes[1].cifra} tensiona com o trítono entre a terça e a sétima, e o ${acordes[2].cifra} resolve. É a cadência mais usada do jazz e da bossa.`,
    };
  }
  const natural = campoHarmonico(tonPc, 'natural');
  const harmonica = campoHarmonico(tonPc, 'harmonica');
  const tomInfo = natural.tom;
  const ii = natural.graus[1].acorde;
  const v = harmonica.graus[4].acorde;
  const i = montarAcorde(tomInfo.pc, 'm7', { letra: tomInfo.letra, cifraFundamental: tomInfo.cifra });
  return {
    tom: tomInfo,
    menor: true,
    acordes: [ii, v, i],
    graus: ['ii7(♭5)', 'V7', 'i7'],
    funcoes: ['Subdominante', 'Dominante', 'Tônica'],
    explicacao: `Em ${tomInfo.nome} menor, o ${ii.cifra} já nasce tenso com a quinta bemol, o ${v.cifra} traz a sensível da menor harmônica e resolve no ${i.cifra}. A quinta bemol do ii desce para a fundamental do V, ouça esse caminho.`,
  };
}

/**
 * Substituicoes para o ii, o V ou o I de um II, V, I maior ou menor.
 * Cada opcao traz a progressao completa, o porque, o efeito e uma dica.
 */
export function substituicoes(tonPc: number, menor: boolean, alvo: 'ii' | 'V' | 'I'): Substituicao[] {
  const base = doisCincoUm(tonPc, menor);
  const [ii, v, i] = base.acordes;
  const tonicaPc = mod12(tonPc);
  const tomInfo = menor ? tomMenor(tonPc) : tomMaior(tonPc);
  const prefereBemol = tomInfo.prefereBemol;

  const acordeEm = (deslocamento: number, sufixo: string, letraDesloc = 0): AcordeInfo => {
    const pc = mod12(tonicaPc + deslocamento);
    const letra = LETRAS[(LETRAS.indexOf(tomInfo.letra) + letraDesloc + 7) % 7];
    const cifra = soletrarNota(tomInfo.letra, letraDesloc, deslocamento, tonicaPc);
    return montarAcorde(pc, sufixo, { letra, cifraFundamental: cifra });
  };
  const comTroca = (novo: AcordeInfo): AcordeInfo[] =>
    alvo === 'ii' ? [novo, v, i] : alvo === 'V' ? [ii, novo, i] : [ii, v, novo];

  const lista: Substituicao[] = [];
  const add = (
    id: string, nome: string, nivel: Nivel, novo: AcordeInfo,
    explicacao: string, efeito: string, dica: string,
    progressao?: AcordeInfo[],
  ) => lista.push({
    id, nome, alvo, nivel, acordeNovo: novo,
    progressao: progressao ?? comTroca(novo),
    explicacao, efeito, dica,
  });

  if (alvo === 'V') {
    const subV = acordeEm(1, '7', 1);
    add('subv7', 'SubV7, substituição por trítono', 'intermediario', subV,
      `O ${subV.cifra} fica meio tom acima da tônica e guarda o mesmo trítono do ${v.cifra}, só que invertido. Por isso ele resolve no ${i.cifra} com o baixo descendo de meio tom, o caminho mais suave que existe.`,
      'Baixo cromático descendo, som de jazz e bossa, tensão elegante.',
      'Toque o original e depois a troca, prestando atenção só no baixo. Depois tente a sétima do SubV7 virando a terça do I.');

    const vii = acordeEm(11, '°7', 6);
    add('viidim7', 'vii°7, diminuto da sensível', 'intermediario', vii,
      `O ${vii.cifra} é o ${v.cifra} sem a fundamental: sobram terça, quinta, sétima e a nona bemol do dominante. Mesma função, desenho diferente nos dedos.`,
      'Tensão concentrada, subida dramática, muito usado em samba e choro.',
      'Monte o vii°7 e deslize a mesma forma de três em três casas, o diminuto se repete.');

    const sus = acordeEm(7, '9sus4', 4);
    add('v7sus4', 'V7sus4, dominante suspenso', 'iniciante', sus,
      `No ${sus.cifra} a quarta substitui a terça e some o trítono. A tensão vira espera: o acorde flutua e pede resolução sem gritar.`,
      'Som aberto, gospel, soul e pop anos 80, resolução suave.',
      'Segure o sus e depois baixe a quarta para a terça antes de resolver, o efeito de suspensão aparece na hora.');

    const v9 = acordeEm(7, '9', 4);
    add('v9', 'V9, dominante com nona', 'iniciante', v9,
      `O ${v9.cifra} soma a nona ao dominante. A nona é a quinta do ii, então a ligação ii, V fica ainda mais colada.`,
      'Dominante mais cheio e colorido, sem perder a direção.',
      'No piano, mão esquerda na fundamental e mão direita com terça, sétima e nona. No violão, procure a forma sem a quinta.');

    const backdoor = acordeEm(10, '7', 6);
    add('backdoor', 'Backdoor, o ♭VII7', 'avancado', backdoor,
      `O ${backdoor.cifra} entra pela porta dos fundos: é o dominante do IV menor emprestado, e resolve no ${i.cifra} com o baixo subindo um tom inteiro.`,
      'Resolução surpresa, som de soul e de Stevie Wonder, chegada por baixo.',
      'Ouça o baixo subindo de tom inteiro para a tônica e compare com a queda de quinta do V normal.');

    const ivBack = acordeEm(5, 'm7', 3);
    add('backdoor-completo', 'Backdoor completo, iv7 e ♭VII7', 'avancado', backdoor,
      `Troca o ii e o V juntos: ${ivBack.cifra} e ${backdoor.cifra} formam um II, V, I do tom vizinho menor e pousam no ${i.cifra}. É o caminho clássico das baladas soul.`,
      'Frase inteira com cheiro de empréstimo modal, chegada inesperada e macia.',
      'Pratique a progressão inteira em loop lento, cantando a fundamental de cada acorde.',
      [ivBack, backdoor, i]);

    const vb9 = acordeEm(7, '7(♭9)', 4);
    add('v7b9', 'V7(♭9), dominante com nona bemol', 'intermediario', vb9,
      `A nona bemol do ${vb9.cifra} é a nota que mais pede para descer meio tom até a quinta da tônica. É a tensão típica do II, V, I menor, emprestada aqui.`,
      'Tensão escura e dramática, tango, flamenco e jazz menor.',
      'Toque só a nona bemol e resolva na quinta do I, depois monte o acorde inteiro.');

    const pedal = montarAcorde(v.fundamentalPc, '7', {
      letra: v.fundamental.charAt(0), cifraFundamental: v.fundamental,
      baixoPc: tonicaPc, cifraBaixo: tomInfo.cifra,
    });
    add('pedal', 'Baixo pedal da tônica', 'intermediario', pedal,
      `O ${pedal.cifra} mantém o baixo parado na tônica enquanto o dominante soa por cima. O ouvido já está em casa, mas a harmonia ainda tensiona.`,
      'Suspensão longa, clima de introdução e de final de música, tensão sobre repouso.',
      'Segure o baixo com a mão esquerda ou a corda solta e troque só os acordes de cima.');

    const iv6 = acordeEm(5, 'm6', 3);
    add('iv6', 'iv6, o quarto menor com sexta', 'avancado', iv6,
      `O ${iv6.cifra} é empréstimo do tom menor: a sexta dele é a terça do V, então ele tensiona e resolve com melancolia, sem trítono.`,
      'Cor menor dentro do tom maior, saudade imediata, bossa e balada.',
      'Compare o IV maior do campo com o iv6, a terça bemol muda o humor inteiro da frase.');

    const valt = acordeEm(7, '7alt', 4);
    add('v7alt', 'V7alt, dominante alterado', 'avancado', valt,
      `No ${valt.cifra} quinta e nona são alteradas, bemol e sustenido ao mesmo tempo. É o dominante da escala alterada, tensão máxima antes de resolver.`,
      'Som moderno de jazz, resolução que parece explodir para dentro do I.',
      'Use com parcimônia, uma vez por frase. Resolva cada alteração descendo meio tom.');

    const vSharp11 = acordeEm(7, '7(♯11)', 4);
    add('v7sharp11', 'V7(♯11), dominante lídio', 'avancado', vSharp11,
      `A décima primeira sustenido do ${vSharp11.cifra} é a mesma nota do SubV7 disfarçada: brilho lídio sobre o dominante, sem pesar.`,
      'Dominante luminoso, fusion e bossa moderna, tensão com brilho.',
      'Toque a ♯11 como nota de melodia sobre o V e resolva na quinta do I.');
  }

  if (alvo === 'ii') {
    const iv6 = acordeEm(5, 'm6', 3);
    add('ii-iv6', 'iv6 no lugar do ii', 'intermediario', iv6,
      `O ${iv6.cifra} é o IV menor emprestado do tom vizinho. Ele prepara o V com cor menor e a sexta dele já aponta para a terça do dominante.`,
      'Preparação melancólica, bossa e balada, o famoso som de empréstimo modal.',
      'Toque ii, V, I e depois iv6, V, I cantando a terça do primeiro acorde, ela desce meio tom.');

    const ivm7 = acordeEm(5, 'm7', 3);
    add('ii-ivm7', 'iv7, empréstimo modal', 'intermediario', ivm7,
      `O ${ivm7.cifra} troca o ii pelo iv menor. A terça bemol emprestada escurece a preparação sem mudar a função subdominante.`,
      'Preparação suave e triste, muito usada em MPB.',
      'Mantenha a mesma forma do ii e abaixe só a terça, ouça a cor mudar.');

    const ii7dom = acordeEm(2, '7', 1);
    add('ii-dominante-secundario', 'II7, dominante secundário V/V', 'intermediario', ii7dom,
      `O ${ii7dom.cifra} é o dominante do próprio V: a terça maior dele cria um trítono novo que empurra com força para o ${v.cifra}.`,
      'Empurrão extra, cadência com cara de samba e de country.',
      'Repare na terça maior do II7 resolvendo meio tom acima, na fundamental do V.');

    const iiSus = acordeEm(2, '7sus4', 1);
    add('ii-sus', 'ii7sus4, preparação suspensa', 'iniciante', iiSus,
      `O ${iiSus.cifra} suspende a terça do ii e abre o som da preparação. Funciona bem quando a melodia segura a quarta.`,
      'Preparação aberta e moderna, menos definição, mais respiro.',
      'Segure a quarta e resolva na terça antes de ir ao V, ou deixe suspenso até o V chegar.');

    const iiMeioDim = acordeEm(2, 'm7(♭5)', 1);
    add('ii-meio-diminuto', 'ii7(♭5), empréstimo do menor', 'intermediario', iiMeioDim,
      `O ${iiMeioDim.cifra} empresta a quinta bemol do tom menor. A preparação fica tensa e combina com o V7(♭9) em seguida.`,
      'Preparação escura, clima de II, V, I menor dentro do maior.',
      'Combine com o V7(♭9) e ouça a frase inteira ganhar sotaque menor.');

    const viRel = acordeEm(9, 'm7', 5);
    add('ii-vi', 'vi7, relativa menor', 'iniciante', viRel,
      `O ${viRel.cifra} divide quase todas as notas com a tônica e funciona como preparação suave, o começo clássico do vi, ii, V, I.`,
      'Volta longa e cantável, o ciclo das baladas.',
      'Toque vi, ii, V, I em loop e sinta o baixo andando de quarta em quarta.');
  }

  if (alvo === 'I') {
    const vi7 = acordeEm(9, 'm7', 5);
    add('i-vi7', 'vi7, resolução enganosa', 'iniciante', vi7,
      `Em vez de pousar no ${i.cifra}, o V resolve no ${vi7.cifra}, a relativa menor. O ouvido espera casa e recebe uma porta nova, a música continua.`,
      'Surpresa suave, a frase não fecha e pede continuação.',
      'Use no fim da primeira frase e resolva de verdade na segunda, o contraste ensina a forma.');

    const iii7 = acordeEm(4, 'm7', 2);
    add('i-iii7', 'iii7, tônica substituta', 'intermediario', iii7,
      `O ${iii7.cifra} guarda a terça e a quinta da tônica. Resolve com cor menor e empurra para o vi, seguindo o ciclo.`,
      'Pouso com movimento, bom para encadear iii, vi, ii, V, I.',
      'Depois do iii7, continue para o vi7 e feche o ciclo completo.');

    const i69 = acordeEm(0, menor ? 'm6' : '6/9', 0);
    add('i-69', menor ? 'i6, tônica menor com sexta' : 'I6/9, tônica com sexta e nona', 'intermediario', i69,
      `O ${i69.cifra} troca a sétima pela sexta e pela nona: é o acorde final clássico do jazz, repouso com cor, sem a tensão da sétima maior.`,
      'Final elegante e definitivo, som de última nota de standard.',
      'Termine frases com ele e compare com o 7M, o 6/9 descansa mais.');

    const iLidio = acordeEm(0, menor ? 'm(7M)' : '7M(♯11)', 0);
    add('i-lidio', menor ? 'i(7M), menor melódico' : 'I7M(♯11), tônica lídia', 'avancado', iLidio,
      menor
        ? `O ${iLidio.cifra} é a tônica da menor melódica: base menor com sétima maior, repouso tenso e moderno.`
        : `O ${iLidio.cifra} soma a quarta sustenido à tônica: repouso que flutua, o som lídio das baladas modernas.`,
      'Casa com brilho, repouso que ainda sonha.',
      'Arpegie o acorde devagar e pare na nota alterada, ela é a cor do acorde.');

    const bvi = acordeEm(8, '7M', 5);
    add('i-bvi', '♭VI7M, empréstimo modal', 'avancado', bvi,
      `O ${bvi.cifra} vem do tom menor vizinho e pousa como uma tônica emprestada, grande e cinematográfica.`,
      'Chegada ampla e emocional, trilha de filme e balada pop.',
      'Resolva do V para o ♭VI7M e depois desça meio tom de volta ao I, ouça o deslize.');

    const iMenor = acordeEm(0, menor ? '7M' : 'm(7M)', 0);
    add('i-troca-modo', menor ? 'I7M, picardia maior' : 'i(7M), tônica menor emprestada', 'avancado', iMenor,
      menor
        ? `Terminar no ${iMenor.cifra} maior depois de uma frase menor é a terça de picardia dos clássicos: a luz no fim do túnel.`
        : `O ${iMenor.cifra} escurece a chegada trocando o modo da tônica, recurso de rearmonização moderna.`,
      'Virada de humor na chegada, efeito dramático imediato.',
      'Use só uma vez na música, o efeito perde força se repetir.');
  }

  void prefereBemol;
  return lista;
}

interface EscalaDef {
  nome: string;
  intervalos: number[];
  formula: string[];
}

const ESCALAS: Record<string, EscalaDef> = {
  jonio: { nome: 'Jônio', intervalos: [0, 2, 4, 5, 7, 9, 11], formula: ['1', '2', '3', '4', '5', '6', '7M'] },
  dorico: { nome: 'Dórico', intervalos: [0, 2, 3, 5, 7, 9, 10], formula: ['1', '2', '♭3', '4', '5', '6', '♭7'] },
  mixolidio: { nome: 'Mixolídio', intervalos: [0, 2, 4, 5, 7, 9, 10], formula: ['1', '2', '3', '4', '5', '6', '♭7'] },
  lidio: { nome: 'Lídio', intervalos: [0, 2, 4, 6, 7, 9, 11], formula: ['1', '2', '3', '♯4', '5', '6', '7M'] },
  lidioDominante: { nome: 'Lídio dominante', intervalos: [0, 2, 4, 6, 7, 9, 10], formula: ['1', '2', '3', '♯4', '5', '6', '♭7'] },
  locrio: { nome: 'Lócrio', intervalos: [0, 1, 3, 5, 6, 8, 10], formula: ['1', '♭2', '♭3', '4', '♭5', '♭6', '♭7'] },
  locrio2: { nome: 'Lócrio ♮2', intervalos: [0, 2, 3, 5, 6, 8, 10], formula: ['1', '2', '♭3', '4', '♭5', '♭6', '♭7'] },
  menorMelodica: { nome: 'Menor melódica', intervalos: [0, 2, 3, 5, 7, 9, 11], formula: ['1', '2', '♭3', '4', '5', '6', '7M'] },
  menorHarmonica: { nome: 'Menor harmônica', intervalos: [0, 2, 3, 5, 7, 8, 11], formula: ['1', '2', '♭3', '4', '5', '♭6', '7M'] },
  mixoB9B13: { nome: 'Mixolídio ♭9 ♭13', intervalos: [0, 1, 4, 5, 7, 8, 10], formula: ['1', '♭9', '3', '4', '5', '♭13', '♭7'] },
  alterada: { nome: 'Alterada', intervalos: [0, 1, 3, 4, 6, 8, 10], formula: ['1', '♭9', '♯9', '3', '♯11', '♭13', '♭7'] },
  pentaMaior: { nome: 'Pentatônica maior', intervalos: [0, 2, 4, 7, 9], formula: ['1', '2', '3', '5', '6'] },
  pentaMenor: { nome: 'Pentatônica menor', intervalos: [0, 3, 5, 7, 10], formula: ['1', '♭3', '4', '5', '♭7'] },
};

function escalaSobre(acorde: AcordeInfo, chave: string) {
  const def = ESCALAS[chave];
  const letra = acorde.fundamental.charAt(0);
  // Pentatonicas e alterada nao seguem uma letra por nota, soletrar pelo grau.
  const passosPorGrau: Record<string, number> = {
    '1': 0, '2': 1, '♭2': 1, '♭9': 1, '♯9': 1, '♭3': 2, '3': 2, '4': 3, '♯4': 3,
    '♯11': 3, '♭5': 4, '5': 4, '♭6': 5, '6': 5, '♭13': 5, '♭7': 6, '7M': 6,
  };
  const notas = def.intervalos.map((st, idx) =>
    soletrarNota(letra, passosPorGrau[def.formula[idx]] ?? idx, st, acorde.fundamentalPc));
  return {
    nome: `${acorde.fundamental} ${def.nome.toLowerCase()}`,
    notas,
    notasPc: def.intervalos.map((st) => mod12(acorde.fundamentalPc + st)),
    formula: def.formula,
  };
}

/**
 * Escalas, arpejos, notas alvo e dicas para improvisar sobre o
 * II, V, I maior ou menor, acorde por acorde.
 */
export function escalasImproviso(tonPc: number, menor: boolean): EscalaImprovisoItem[] {
  const prog = doisCincoUm(tonPc, menor);
  const [ii, v, i] = prog.acordes;

  const arpejoDe = (acorde: AcordeInfo) => {
    const notas = [...acorde.notas];
    const pcs = [...acorde.notasPc];
    if (!acorde.sufixo.includes('9')) {
      notas.push(soletrarNota(acorde.fundamental.charAt(0), 1, 14, acorde.fundamentalPc));
      pcs.push(mod12(acorde.fundamentalPc + 2));
    }
    return { notas, notasPc: pcs };
  };

  if (!menor) {
    return [
      {
        acorde: ii, grau: 'ii7',
        escalaPrincipal: escalaSobre(ii, 'dorico'),
        alternativas: [escalaSobre(ii, 'pentaMenor')],
        arpejo: arpejoDe(ii),
        notasAlvo: [ii.notas[1], ii.notas[3]],
        dicas: [
          `Pouse na terça (${ii.notas[1]}) e na sétima (${ii.notas[3]}), são as notas que definem o acorde.`,
          `A sexta maior do dórico é a nota característica, destaque ela na frase.`,
          `Ligue para o V descendo meio tom da sétima do ii para a terça do ${v.cifra}.`,
        ],
      },
      {
        acorde: v, grau: 'V7',
        escalaPrincipal: escalaSobre(v, 'mixolidio'),
        alternativas: [escalaSobre(v, 'lidioDominante'), escalaSobre(v, 'alterada')],
        arpejo: arpejoDe(v),
        notasAlvo: [v.notas[1], v.notas[3]],
        dicas: [
          `A terça (${v.notas[1]}) é a sensível do tom, ela quer subir meio tom para a fundamental do I.`,
          `A sétima (${v.notas[3]}) desce meio tom para a terça do ${i.cifra}. Mire nessas duas resoluções.`,
          'Para ousar, tente a escala alterada no último tempo do compasso e resolva de meio tom.',
        ],
      },
      {
        acorde: i, grau: 'I7M',
        escalaPrincipal: escalaSobre(i, 'jonio'),
        alternativas: [escalaSobre(i, 'lidio'), escalaSobre(i, 'pentaMaior')],
        arpejo: arpejoDe(i),
        notasAlvo: [i.notas[0], i.notas[1], i.notas[3]],
        dicas: [
          `Chegue pousando na fundamental, na terça (${i.notas[1]}) ou na sétima maior (${i.notas[3]}).`,
          'Evite segurar a quarta justa sobre o I7M, ela briga com a terça. Passe por ela ou use o lídio.',
          'Frase de descanso: arpejo subindo e nona descendo para a fundamental.',
        ],
      },
    ];
  }

  return [
    {
      acorde: ii, grau: 'ii7(♭5)',
      escalaPrincipal: escalaSobre(ii, 'locrio2'),
      alternativas: [escalaSobre(ii, 'locrio')],
      arpejo: arpejoDe(ii),
      notasAlvo: [ii.notas[1], ii.notas[2]],
      dicas: [
        `A quinta bemol (${ii.notas[2]}) é a cor do acorde, destaque e resolva descendo para a fundamental do ${v.cifra}.`,
        'O lócrio com segunda natural soa menos áspero e é o padrão do jazz moderno.',
        'Frases curtas aqui, o acorde é de passagem e pede o V logo em seguida.',
      ],
    },
    {
      acorde: v, grau: 'V7',
      escalaPrincipal: escalaSobre(v, 'mixoB9B13'),
      alternativas: [escalaSobre(v, 'alterada'), escalaSobre(i, 'menorHarmonica')],
      arpejo: arpejoDe(v),
      notasAlvo: [v.notas[1], v.notas[3]],
      dicas: [
        `A terça (${v.notas[1]}) é a sensível e sobe meio tom para a fundamental do ${i.cifra}.`,
        'A nona bemol desce meio tom para a quinta da tônica, é a resolução mais dramática do menor.',
        'A escala menor harmônica da tônica também funciona sobre o V inteiro, um desenho só para os três acordes.',
      ],
    },
    {
      acorde: i, grau: 'i7',
      escalaPrincipal: escalaSobre(i, 'dorico'),
      alternativas: [escalaSobre(i, 'menorMelodica'), escalaSobre(i, 'pentaMenor')],
      arpejo: arpejoDe(i),
      notasAlvo: [i.notas[0], i.notas[1]],
      dicas: [
        `Pouse na fundamental e na terça menor (${i.notas[1]}), o repouso do tom menor.`,
        'O dórico sobre o i dá brilho com a sexta maior, som de jazz e de fusion.',
        'Para fechar a frase, desça a pentatônica menor e pare na fundamental.',
      ],
    },
  ];
}

export interface CordaMontagem {
  /** 6 = Mi grave, 1 = Mi aguda. */
  corda: number;
  /** Casa, 0 = solta, -1 = abafada. */
  casa: number;
  /** Dedo, 0 = solta ou abafada, 1 a 4. */
  dedo: number;
  nota?: string;
  midi?: number;
}

export interface FormaCAGED {
  nome: 'C' | 'A' | 'G' | 'E' | 'D';
  /** Cordas da 6 para a 1. */
  cordas: CordaMontagem[];
  /** Casa da pestana, se houver. */
  pestana?: number;
  /** Menor casa pressionada, para desenhar o diagrama. */
  casaInicial: number;
  descricao: string;
}

export const AFINACAO_VIOLAO_MIDI = [40, 45, 50, 55, 59, 64]; // E A D G B E, da 6a para a 1a

interface TemplateForma {
  /** Casas relativas a casa da fundamental na corda raiz, -99 = abafada.
   *  Valores negativos maiores que -99 sao casas abaixo da fundamental. */
  casas: number[];
  dedos: number[];
  cordaRaiz: number; // indice 0..5 da corda da fundamental
}

/**
 * Desenhos CAGED classicos por qualidade. A casa da fundamental muda
 * com o tom e o desenho inteiro desliza pelo braco.
 */
const TEMPLATES_CAGED: Record<string, Record<string, TemplateForma>> = {
  C: {
    '': { casas: [-99, 0, -1, -3, -2, -3], dedos: [0, 3, 2, 0, 1, 0], cordaRaiz: 1 },
    m: { casas: [-99, 0, 2, 2, 1, 0], dedos: [0, 1, 3, 4, 2, 1], cordaRaiz: 1 },
    '7': { casas: [-99, 0, -1, 0, -2, -3], dedos: [0, 3, 2, 4, 1, 0], cordaRaiz: 1 },
    '7M': { casas: [-99, 0, -1, -3, -3, -3], dedos: [0, 3, 2, 0, 0, 0], cordaRaiz: 1 },
    m7: { casas: [-99, 0, 2, 0, 1, 0], dedos: [0, 2, 4, 1, 3, 1], cordaRaiz: 1 },
  },
  A: {
    '': { casas: [-99, 0, 2, 2, 2, 0], dedos: [0, 1, 2, 3, 4, 1], cordaRaiz: 1 },
    m: { casas: [-99, 0, 2, 2, 1, 0], dedos: [0, 1, 3, 4, 2, 1], cordaRaiz: 1 },
    '7': { casas: [-99, 0, 2, 0, 2, 0], dedos: [0, 1, 3, 1, 4, 1], cordaRaiz: 1 },
    '7M': { casas: [-99, 0, 2, 1, 2, 0], dedos: [0, 1, 3, 2, 4, 1], cordaRaiz: 1 },
    m7: { casas: [-99, 0, 2, 0, 1, 0], dedos: [0, 1, 3, 1, 2, 1], cordaRaiz: 1 },
  },
  G: {
    '': { casas: [0, -1, -3, -3, -3, 0], dedos: [3, 2, 1, 1, 1, 4], cordaRaiz: 0 },
    m: { casas: [0, -2, -3, -3, 0, 0], dedos: [3, 2, 1, 1, 4, 4], cordaRaiz: 0 },
    '7': { casas: [0, -1, -3, -3, -3, -2], dedos: [3, 2, 1, 1, 1, 4], cordaRaiz: 0 },
    '7M': { casas: [0, -1, -3, -4, -3, -1], dedos: [3, 2, 1, 1, 1, 4], cordaRaiz: 0 },
    m7: { casas: [0, -2, -3, -3, 0, -2], dedos: [3, 2, 1, 1, 4, 4], cordaRaiz: 0 },
  },
  E: {
    '': { casas: [0, 2, 2, 1, 0, 0], dedos: [1, 3, 4, 2, 1, 1], cordaRaiz: 0 },
    m: { casas: [0, 2, 2, 0, 0, 0], dedos: [1, 3, 4, 1, 1, 1], cordaRaiz: 0 },
    '7': { casas: [0, 2, 0, 1, 0, 0], dedos: [1, 3, 1, 2, 1, 1], cordaRaiz: 0 },
    '7M': { casas: [0, 2, 1, 1, 0, 0], dedos: [1, 3, 2, 2, 1, 1], cordaRaiz: 0 },
    m7: { casas: [0, 2, 0, 0, 0, 0], dedos: [1, 3, 1, 1, 1, 1], cordaRaiz: 0 },
  },
  D: {
    '': { casas: [-99, -99, 0, 2, 3, 2], dedos: [0, 0, 1, 2, 4, 3], cordaRaiz: 2 },
    m: { casas: [-99, -99, 0, 2, 3, 1], dedos: [0, 0, 1, 2, 4, 3], cordaRaiz: 2 },
    '7': { casas: [-99, -99, 0, 2, 1, 2], dedos: [0, 0, 1, 3, 2, 4], cordaRaiz: 2 },
    '7M': { casas: [-99, -99, 0, 2, 2, 2], dedos: [0, 0, 1, 2, 3, 4], cordaRaiz: 2 },
    m7: { casas: [-99, -99, 0, 2, 1, 1], dedos: [0, 0, 1, 3, 2, 2], cordaRaiz: 2 },
  },
};

/** Formas abertas classicas conferidas, chave = cifra, valor = forma e casas/dedos. */
const FORMAS_ABERTAS: Record<string, { forma: FormaCAGED['nome']; casas: number[]; dedos: number[] }> = {
  C: { forma: 'C', casas: [-1, 3, 2, 0, 1, 0], dedos: [0, 3, 2, 0, 1, 0] },
  G: { forma: 'G', casas: [3, 2, 0, 0, 0, 3], dedos: [2, 1, 0, 0, 0, 3] },
  D: { forma: 'D', casas: [-1, -1, 0, 2, 3, 2], dedos: [0, 0, 0, 1, 3, 2] },
  A: { forma: 'A', casas: [-1, 0, 2, 2, 2, 0], dedos: [0, 0, 1, 2, 3, 0] },
  E: { forma: 'E', casas: [0, 2, 2, 1, 0, 0], dedos: [0, 2, 3, 1, 0, 0] },
  Am: { forma: 'A', casas: [-1, 0, 2, 2, 1, 0], dedos: [0, 0, 2, 3, 1, 0] },
  Dm: { forma: 'D', casas: [-1, -1, 0, 2, 3, 1], dedos: [0, 0, 0, 2, 3, 1] },
  F: { forma: 'E', casas: [1, 3, 3, 2, 1, 1], dedos: [1, 3, 4, 2, 1, 1] },
  Dm7: { forma: 'D', casas: [-1, -1, 0, 2, 1, 1], dedos: [0, 0, 0, 2, 1, 1] },
  G7: { forma: 'G', casas: [3, 2, 0, 0, 0, 1], dedos: [3, 2, 0, 0, 0, 1] },
  C7M: { forma: 'C', casas: [-1, 3, 2, 0, 0, 0], dedos: [0, 3, 2, 0, 0, 0] },
};

const DESCRICAO_FORMA: Record<string, string> = {
  C: 'Forma de C, fundamental na quinta corda, desenho aberto que desliza com pestana parcial.',
  A: 'Forma de A, fundamental na quinta corda, a pestana mais usada do braço.',
  G: 'Forma de G, fundamental nas cordas Mi, desenho largo, ótimo para arpejos.',
  E: 'Forma de E, fundamental na sexta corda, a pestana clássica dos acordes maiores e menores.',
  D: 'Forma de D, fundamental na quarta corda, som agudo e brilhante nas cordas de cima.',
};

function montarForma(nome: FormaCAGED['nome'], casas: number[], dedos: number[]): FormaCAGED {
  const cordas: CordaMontagem[] = casas.map((casa, idx) => ({
    corda: 6 - idx,
    casa,
    dedo: casa > 0 ? dedos[idx] : 0,
    nota: casa >= 0 ? nomeNota(AFINACAO_VIOLAO_MIDI[idx] + casa) : undefined,
    midi: casa >= 0 ? AFINACAO_VIOLAO_MIDI[idx] + casa : undefined,
  }));
  const pressionadas = casas.filter((c) => c > 0);
  const casaInicial = pressionadas.length ? Math.min(...pressionadas) : 0;
  const naCasaInicial = casas.filter((c) => c === casaInicial).length;
  const pestana = casaInicial > 0 && naCasaInicial >= 2 ? casaInicial : undefined;
  return { nome, cordas, pestana, casaInicial, descricao: DESCRICAO_FORMA[nome] };
}

/**
 * As cinco formas CAGED de um acorde no violao e na guitarra.
 * Qualidades sem desenho classico, como meio diminuto e diminuto,
 * usam a janela da forma escolhendo so notas do acorde.
 */
export function formasCAGED(acorde: AcordeInfo): FormaCAGED[] {
  const nomes: FormaCAGED['nome'][] = ['C', 'A', 'G', 'E', 'D'];
  const aberta = FORMAS_ABERTAS[acorde.cifra];
  return nomes.map((nome) => {
    if (aberta && aberta.forma === nome) {
      return montarForma(nome, aberta.casas, aberta.dedos);
    }
    const qualidadeBase = TEMPLATES_CAGED[nome][acorde.sufixo]
      ? acorde.sufixo
      : acorde.sufixo.startsWith('m') ? 'm7' : acorde.sufixo.includes('7') ? '7' : '';
    const template = TEMPLATES_CAGED[nome][qualidadeBase];
    const cordaRaizMidi = AFINACAO_VIOLAO_MIDI[template.cordaRaiz];
    let casaRaiz = mod12(acorde.fundamentalPc - cordaRaizMidi);
    const menorOffset = Math.min(...template.casas.filter((c) => c > -90));
    if (casaRaiz + menorOffset < 0) casaRaiz += 12;
    if (casaRaiz === 0 && menorOffset < 0) casaRaiz = 12;

    if (TEMPLATES_CAGED[nome][acorde.sufixo]) {
      const casas = template.casas.map((c) => (c < -90 ? -1 : casaRaiz + c));
      const dedos = template.dedos.map((d, idx) => (casas[idx] === 0 ? 0 : d));
      return montarForma(nome, casas, dedos);
    }

    // Qualidade sem desenho classico: janela de 4 casas a partir da
    // posicao da forma, escolhendo em cada corda uma nota do acorde.
    const inicioJanela = Math.max(0, casaRaiz + menorOffset);
    const casas: number[] = [];
    const dedos: number[] = [];
    for (let idx = 0; idx < 6; idx++) {
      let escolhida = -1;
      for (let casa = inicioJanela; casa <= inicioJanela + 3; casa++) {
        const pc = mod12(AFINACAO_VIOLAO_MIDI[idx] + casa);
        if (acorde.notasPc.includes(pc)) { escolhida = casa; break; }
      }
      casas.push(escolhida);
      dedos.push(escolhida > 0 ? Math.min(4, escolhida - inicioJanela + 1) : 0);
    }
    return montarForma(nome, casas, dedos);
  });
}

export interface NotaPianoMontagem {
  midi: number;
  nota: string;
  dedo: number;
  nomeDedo: string;
  mao: 'esquerda' | 'direita';
  papel: string;
}

export const NOMES_DEDOS = ['', 'polegar', 'indicador', 'médio', 'anelar', 'mínimo'];

/**
 * Montagem no piano com duas maos: esquerda no baixo, direita no acorde.
 * Inversao 0 = fundamental no baixo, 1 = terca, 2 = quinta, 3 = setima.
 */
export function montagemPiano(acorde: AcordeInfo, inversao = 0): NotaPianoMontagem[] {
  const notas = acorde.notas;
  const pcs = acorde.notasPc;
  const inv = Math.min(Math.max(inversao, 0), notas.length - 1);
  const baixoPc = pcs[inv];
  let baixoMidi = 48 + mod12(baixoPc - 48);
  if (baixoMidi < 43) baixoMidi += 12;
  const quintaMidi = baixoMidi + 7;

  const esquerda: NotaPianoMontagem[] = [
    {
      midi: baixoMidi, nota: notas[inv], dedo: 5, nomeDedo: NOMES_DEDOS[5],
      mao: 'esquerda', papel: inv === 0 ? 'fundamental' : 'baixo da inversão',
    },
    {
      midi: quintaMidi, nota: nomeNota(quintaMidi, [1, 3, 8, 10].includes(mod12(quintaMidi))),
      dedo: 1, nomeDedo: NOMES_DEDOS[1], mao: 'esquerda', papel: 'quinta do baixo',
    },
  ];

  const ordem = notas.map((_, idx) => (inv + idx) % notas.length);
  const dedosDireita = notas.length <= 3 ? [1, 3, 5] : notas.length === 4 ? [1, 2, 3, 5] : [1, 2, 3, 4, 5];
  let cursor = 60 + mod12(pcs[ordem[0]] - 60);
  if (cursor < 57) cursor += 12;
  const direita: NotaPianoMontagem[] = ordem.map((idxNota, pos) => {
    if (pos > 0) {
      let proxima = cursor + 1;
      while (mod12(proxima) !== pcs[idxNota]) proxima += 1;
      cursor = proxima;
    }
    const dedo = dedosDireita[pos] ?? 5;
    return {
      midi: cursor,
      nota: notas[idxNota],
      dedo,
      nomeDedo: NOMES_DEDOS[dedo],
      mao: 'direita',
      papel: ['fundamental', 'terça', 'quinta', 'sétima', 'extensão'][idxNota] ?? 'extensão',
    };
  });

  return [...esquerda, ...direita];
}

export interface IntervaloAcorde {
  /** Simbolo curto para o desenho, ex.: "1", "3", "♭7", "9". */
  curto: string;
  /** Nome completo para a lista, ex.: "fundamental", "terça maior". */
  completo: string;
  ehFundamental: boolean;
}

const INTERVALOS_POR_SEMITONS: Record<number, [string, string]> = {
  0: ['1', 'fundamental, grau 1'],
  1: ['♭9', 'nona menor'],
  2: ['9', 'nona maior'],
  3: ['♭3', 'terça menor'],
  4: ['3', 'terça maior'],
  5: ['4', 'quarta justa'],
  6: ['♭5', 'quinta diminuta'],
  7: ['5', 'quinta justa'],
  8: ['♯5', 'quinta aumentada'],
  9: ['6', 'sexta maior'],
  10: ['♭7', 'sétima menor'],
  11: ['7M', 'sétima maior'],
  13: ['♭9', 'nona menor'],
  14: ['9', 'nona maior'],
  15: ['♯9', 'nona sustenido'],
  18: ['♯11', 'décima primeira sustenido'],
  20: ['♭13', 'décima terceira menor'],
};

/**
 * Funcao de uma nota dentro do acorde, a partir da fundamental.
 * Usa os intervalos reais da qualidade, entao a nona aparece como 9 e
 * nao como segunda, e a setima do diminuto como setima diminuta.
 * Nota fora do acorde, como a quinta do baixo numa inversao de piano,
 * recebe o intervalo generico em relacao a fundamental.
 */
export function intervaloNoAcorde(acorde: AcordeInfo, pc: number): IntervaloAcorde {
  const alvo = mod12(pc);
  const idx = acorde.notasPc.findIndex((p) => mod12(p) === alvo);
  if (idx >= 0) {
    const semitons = acorde.intervalos[idx];
    if (acorde.sufixo === '°7' && semitons === 9) {
      return { curto: '♭♭7', completo: 'sétima diminuta', ehFundamental: false };
    }
    const [curto, completo] = INTERVALOS_POR_SEMITONS[semitons] ?? [`${semitons}`, 'extensão'];
    return { curto, completo, ehFundamental: semitons === 0 };
  }
  const diff = mod12(alvo - acorde.fundamentalPc);
  const genericos: Record<number, [string, string]> = {
    1: ['♭2', 'segunda menor'], 2: ['2', 'segunda maior'], 3: ['♭3', 'terça menor'],
    4: ['3', 'terça maior'], 5: ['4', 'quarta justa'], 6: ['♭5', 'quinta diminuta'],
    7: ['5', 'quinta justa'], 8: ['♭6', 'sexta menor'], 9: ['6', 'sexta maior'],
    10: ['♭7', 'sétima menor'], 11: ['7M', 'sétima maior'],
  };
  const [curto, completo] = genericos[diff] ?? ['?', 'nota fora do acorde'];
  return { curto, completo, ehFundamental: diff === 0 };
}

/** Nome soletrado da nota como ela entra no acorde, ex.: E♭ num Cm7. */
export function notaSoletradaNoAcorde(acorde: AcordeInfo, pc: number, midi?: number): string {
  const idx = acorde.notasPc.findIndex((p) => mod12(p) === mod12(pc));
  if (idx >= 0) return acorde.notas[idx];
  return nomeNota(midi ?? pc);
}

// ---------------------------------------------------------------------------
// Varias escalas e arpejos no mesmo acorde: o mesmo universo harmonico
// rende sonoridades diferentes sobre o mesmo baixo. Sobre um dominante,
// por exemplo, o arpejo do meio diminuto da terca, o menor da quinta e
// o maior com setima da quarta sao intercambiaveis com o arpejo proprio.
// ---------------------------------------------------------------------------

export interface OpcaoMesmoAcorde {
  titulo: string;
  tipo: 'arpejo' | 'escala';
  notas: string[];
  notasPc: number[];
  formula?: string[];
  /** O que a sonoridade vira sobre o baixo do acorde. */
  vira: string;
  explicacao: string;
}

export interface MesmoAcorde {
  acorde: AcordeInfo;
  opcoes: OpcaoMesmoAcorde[];
}

const ESCALAS_EXTRA: Record<string, EscalaDef> = {
  diminuta: { nome: 'Diminuta (tom, semitom)', intervalos: [0, 2, 3, 5, 6, 8, 9, 11], formula: ['1', '9', '♯9', '3', '♯11', '5', '13', '♭7'] },
  tonsInteiros: { nome: 'Tons inteiros', intervalos: [0, 2, 4, 6, 8, 10], formula: ['1', '9', '3', '♯11', '♯5', '♭7'] },
};

function escalaExtraSobre(acorde: AcordeInfo, chave: string) {
  const def = ESCALAS_EXTRA[chave];
  const notas = def.intervalos.map((st) => nomeNota(mod12(acorde.fundamentalPc + st),
    [1, 3, 5, 8, 10].includes(acorde.fundamentalPc)));
  return {
    nome: `${acorde.fundamental} ${def.nome.toLowerCase()}`,
    notas,
    notasPc: def.intervalos.map((st) => mod12(acorde.fundamentalPc + st)),
    formula: def.formula,
  };
}

function arpejoOpcao(
  acordeBase: AcordeInfo,
  deslocamento: number,
  sufixo: string,
  vira: string,
  explicacao: string,
): OpcaoMesmoAcorde {
  const outro = montarAcorde(mod12(acordeBase.fundamentalPc + deslocamento), sufixo);
  return {
    titulo: `Arpejo de ${outro.cifra}`,
    tipo: 'arpejo',
    notas: outro.notas,
    notasPc: outro.notasPc,
    vira,
    explicacao,
  };
}

function escalaOpcao(
  acordeBase: AcordeInfo,
  chave: string,
  vira: string,
  explicacao: string,
): OpcaoMesmoAcorde {
  const esc = ESCALAS[chave] ? escalaSobre(acordeBase, chave) : escalaExtraSobre(acordeBase, chave);
  return {
    titulo: `Escala ${esc.nome}`,
    tipo: 'escala',
    notas: esc.notas,
    notasPc: esc.notasPc,
    formula: esc.formula,
    vira,
    explicacao,
  };
}

export function escalasNoMesmoAcorde(fundamentalPc: number, sufixo: string): MesmoAcorde {
  const acorde = montarAcorde(fundamentalPc, sufixo);
  const proprio: OpcaoMesmoAcorde = {
    titulo: `Arpejo de ${acorde.cifra}`,
    tipo: 'arpejo',
    notas: acorde.notas,
    notasPc: acorde.notasPc,
    vira: acorde.cifra,
    explicacao: 'O caminho de casa: as notas do próprio acorde. Comece por aqui e pouse nelas.',
  };
  if (['7', '9', '7(♭9)', '7(♯9)', '7(♯11)', '7alt', '7(♭13)', '7(♯5)'].includes(sufixo)) {
    return {
      acorde,
      opcoes: [
        proprio,
        arpejoOpcao(acorde, 4, 'm7(♭5)', 'dominante com nona, 7(9)',
          'O meio diminuto da terça traz a nona e a décima terceira. Com o baixo do dominante, vira um 7(9) cheio, presente em trocentas músicas.'),
        arpejoOpcao(acorde, 7, 'm7', 'clima SUS, 9sus4',
          'O menor da quinta suspende a terça e deixa a sonoridade aberta, perto do SUS. Ótimo para respirar antes de resolver.'),
        arpejoOpcao(acorde, 5, '7M', 'dominante SUS com décima primeira',
          'O maior com sétima da quarta coloca a quarta e a sexta sobre o dominante. Também cai no universo SUS, com brilho.'),
        escalaOpcao(acorde, 'mixolidio', 'dominante natural',
          'A escala mãe do dominante: todas as notas do campo maior de origem. Segura e musical.'),
        escalaOpcao(acorde, 'lidioDominante', 'dominante com ♯11',
          'Troca a quarta pela ♯11 e o dominante ganha cor moderna, sem brigar com a terça.'),
        escalaOpcao(acorde, 'diminuta', 'dominante com ♭9 e 13',
          'Oito notas alternando tom e semitom: tensão elegante que resolve de meio tom.'),
        escalaOpcao(acorde, 'alterada', 'dominante alterado',
          'Todas as tensões alteradas de uma vez. Use no fim do compasso e resolva de meio tom.'),
        escalaOpcao(acorde, 'tonsInteiros', 'dominante com ♯5',
          'Só tons inteiros: sonoridade flutuante, de sonho, clássica do jazz e da bossa.'),
      ],
    };
  }
  if (['m7', 'm9', 'm', 'm6'].includes(sufixo)) {
    return {
      acorde,
      opcoes: [
        proprio,
        arpejoOpcao(acorde, 3, '7M', 'menor com nona e sexta',
          'O maior com sétima da terça menor traz a nona e a sexta. O menor ganha luz sem perder a identidade.'),
        arpejoOpcao(acorde, 7, 'm7', 'menor com décima primeira',
          'O menor da quinta coloca a quarta no arpejo, clima suspenso e aberto sobre o menor.'),
        escalaOpcao(acorde, 'dorico', 'menor com sexta maior',
          'O menor do jazz e do fusion: a sexta maior é a nota característica, destaque ela.'),
        arpejoOpcao(acorde, 0, 'm(7M)', 'menor turbinado, com sétima maior',
          'Coloque a sétima maior dentro do acorde menor: sobre o Lá menor, o arpejo com o Sol sustenido. Compare sem e com ela, aparece uma tensão bonita que turbina o solo sem sair do acorde.'),
        escalaOpcao(acorde, 'menorMelodica', 'menor com sétima maior',
          'Sexta e sétima maiores sobre o menor: som sofisticado, de cinema.'),
        arpejoOpcao(acorde, 0, 'm6', 'menor dórico, o som do menor seis',
          'Troque a quinta pela sexta maior e o menor vira dórico: é o famoso acorde menor seis, uma das sonoridades mais bonitas do violão. Detalhe de paranauê: esse mesmo desenho é o meio diminuto da sexta, as notas são as mesmas, muda só o baixo. Como função, o menor seis trabalha como II grau do tom maior uma segunda acima, tipo Dm6 em Dó maior, e também aparece por empréstimo modal.'),
        escalaOpcao(acorde, 'pentaMenor', 'menor direto',
          'Cinco notas sem erro para frasear com segurança e sentimento.'),
      ],
    };
  }
  if (sufixo === 'm7(♭5)') {
    return {
      acorde,
      opcoes: [
        proprio,
        arpejoOpcao(acorde, 3, 'm7', 'meio diminuto com nona',
          'O menor da terça menor traz a nona natural e suaviza o meio diminuto.'),
        arpejoOpcao(acorde, 3, 'm6', 'menor seis da terça menor',
          'O meio diminuto e o menor seis da terça menor têm exatamente as mesmas notas. Com o baixo no menor, vira o som dórico; com o baixo aqui, pede o dominante. Mesmo desenho, duas funções.'),
        escalaOpcao(acorde, 'locrio2', 'meio diminuto moderno',
          'Lócrio com segunda natural: o padrão do jazz moderno para o ii meio diminuto.'),
        escalaOpcao(acorde, 'locrio', 'meio diminuto áspero',
          'O lócrio puro, com ♭2: tensão máxima pedindo o dominante.'),
      ],
    };
  }
  return {
    acorde,
    opcoes: [
      proprio,
      arpejoOpcao(acorde, 4, 'm7', 'maior com nona e sexta',
        'O menor da terça traz a nona e a sexta: o maior vira 6/9 sem esforço.'),
      arpejoOpcao(acorde, 7, '7M', 'maior com ♯11',
        'O maior com sétima da quinta coloca a ♯11, o brilho lídio sobre o acorde maior.'),
      escalaOpcao(acorde, 'jonio', 'maior natural',
        'A escala maior completa, o repouso do tom. Evite segurar a quarta sobre a terça.'),
      escalaOpcao(acorde, 'lidio', 'maior lídio',
        'A ♯4 tira o atrito da quarta e deixa o maior flutuando, som de trilha.'),
      escalaOpcao(acorde, 'pentaMaior', 'maior direto',
        'Cinco notas doces para melodias claras sobre o maior.'),
    ],
  };
}

export interface RetornoCromaticoIV {
  simples: AcordeInfo[];
  cromatico: AcordeInfo[];
  explicacao: string;
}

/** Jeito diferente de voltar do IV para o I: descida cromatica de acordes maiores. */
export function retornoCromaticoIV(tonPc: number): RetornoCromaticoIV {
  const tom = tomMaior(tonPc);
  const em = (desloc: number, sufixo: string, letraDesloc: number, baixoDesloc?: number, baixoLetra?: number) => {
    const cifra = soletrarNota(tom.letra, letraDesloc, desloc, tonPc);
    const letra = LETRAS[(LETRAS.indexOf(tom.letra) + letraDesloc + 7) % 7];
    return montarAcorde(mod12(tonPc + desloc), sufixo, {
      letra, cifraFundamental: cifra,
      ...(baixoDesloc !== undefined ? {
        baixoPc: mod12(tonPc + baixoDesloc),
        cifraBaixo: soletrarNota(tom.letra, baixoLetra ?? 0, baixoDesloc, tonPc),
      } : {}),
    });
  };
  const i = em(0, '7M', 0);
  const iv = em(5, '7M', 3);
  const simples = [i, iv, em(4, 'm7', 2), em(2, 'm7', 1), em(0, '', 0)];
  const cromatico = [
    iv,
    em(0, '', 0, 4, 2),
    em(3, '7M(6)', 2),
    em(10, '', 6, 4, 2),
    em(1, '7M(6)', 1),
    em(0, '', 0),
  ];
  return {
    simples,
    cromatico,
    explicacao: `O caminho simples volta do IV descendo pelos graus III e II até o I. O cromático troca a descida por acordes maiores deslizando de meio em meio tom, com o baixo caminhando, até pousar no I. Parece muito acorde, mas é um padrão só: ouça a sequência e repare no caminho até o primeiro grau.`,
  };
}

export interface FinalizacaoEstendida {
  normal: AcordeInfo[];
  emprestado: AcordeInfo[];
  emprestadoMenor: AcordeInfo[];
  explicacao: string;
}

/** Finalizar estendendo a expectativa: resolve por um instante num acorde emprestado. */
export function finalizacaoEstendida(tonPc: number): FinalizacaoEstendida {
  const tom = tomMaior(tonPc);
  const em = (desloc: number, sufixo: string, letraDesloc: number) => {
    const cifra = soletrarNota(tom.letra, letraDesloc, desloc, tonPc);
    const letra = LETRAS[(LETRAS.indexOf(tom.letra) + letraDesloc + 7) % 7];
    return montarAcorde(mod12(tonPc + desloc), sufixo, { letra, cifraFundamental: cifra });
  };
  const ii = em(2, 'm7', 1);
  const v = em(7, '7', 4);
  const i = em(0, '', 0);
  const bvi = em(8, '7M', 5);
  const ivm = em(5, 'm7', 3);
  return {
    normal: [ii, v, i],
    emprestado: [ii, v, bvi, i],
    emprestadoMenor: [ii, v, ivm, i],
    explicacao: `Em vez de resolver direto no primeiro grau, resolva por um instante num acorde emprestado, que não tem nada a ver com o tom, como o ${bvi.cifra} ou o ${ivm.cifra}. Isso estende a expectativa da finalização e, quando o ${i.cifra} chega de fato, o efeito fica muito mais bonito.`,
  };
}
