// Audio do Assistente de Harmonia com amostras reais.
// Piano: Salamander Grand Piano (Yamaha C5), licenca CC BY 3.0,
// servido pelo CDN estavel do projeto Tone.js.
// Violao de nylon (acordes e frases): tonejs-instruments, CC BY 3.0.
// Violao de aco do strumming: Meta Steel Guitar, CC0, amostrado corda
// a corda com tres camadas de intensidade. Onde o navegador nao decodifica
// Ogg Vorbis (iPhone), cai para o violao de aco FluidR3 GM, CC BY 3.0,
// em MP3 nota a nota, sem deslocar altura.
// Se a rede falhar ou a amostra nao existir, cai para um som
// sintetizado simples via WebAudio, sem lancar erro para a tela.

import type { InstrumentoOuvir } from './teoria';

const BASE_PIANO = 'https://tonejs.github.io/audio/salamander/';
const BASE_VIOLAO = 'https://nbrosowsky.github.io/tonejs-instruments/samples/guitar-nylon/';
const BASE_VIOLAO_ACO = 'https://raw.githubusercontent.com/facebookincubator/Meta-open-sound/main/systems/instruments/meta-steel-guitar/ogg/';
const BASE_VIOLAO_ACO_MP3 = 'https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/acoustic_guitar_steel-mp3/';

let contexto: AudioContext | null = null;
let master: GainNode | null = null;
let reverb: ConvolverNode | null = null;
const fontesAtivas = new Set<AudioScheduledSourceNode>();
const fontesBatida = new Set<{ fonte: AudioScheduledSourceNode; ganho: GainNode }>();
const temporizadores = new Set<ReturnType<typeof setTimeout>>();
let sessaoAtual = 0;

function agendar(fn: () => void, atrasoSeg: number, sessao: number): void {
  const id = setTimeout(() => {
    temporizadores.delete(id);
    if (sessao === sessaoAtual) fn();
  }, Math.max(0, atrasoSeg * 1000));
  temporizadores.add(id);
}

async function aguardar(segundos: number, sessao: number): Promise<void> {
  const fim = Date.now() + segundos * 1000;
  while (sessao === sessaoAtual && Date.now() < fim) {
    await new Promise((r) => setTimeout(r, Math.min(80, fim - Date.now())));
  }
}
const cacheAmostras = new Map<string, Promise<AudioBuffer | null>>();

function obterContexto(): AudioContext | null {
  try {
    if (!contexto) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      contexto = new AC();
      master = contexto.createGain();
      master.gain.value = 0.9;
      master.connect(contexto.destination);

      // Reverberacao leve de sala, impulso gerado na hora.
      reverb = contexto.createConvolver();
      const duracao = Math.floor(contexto.sampleRate * 1.8);
      const impulso = contexto.createBuffer(2, duracao, contexto.sampleRate);
      for (let canal = 0; canal < 2; canal++) {
        const dados = impulso.getChannelData(canal);
        for (let i = 0; i < duracao; i++) {
          dados[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / duracao, 2.6);
        }
      }
      reverb.buffer = impulso;
      const wet = contexto.createGain();
      wet.gain.value = 0.16;
      reverb.connect(wet);
      wet.connect(master);
    }
    if (contexto.state === 'suspended') {
      void contexto.resume().catch(() => undefined);
    }
    return contexto;
  } catch {
    return null;
  }
}

function conectarSaida(no: AudioNode, ganho: number): GainNode | null {
  if (!contexto || !master) return null;
  const g = contexto.createGain();
  g.gain.value = ganho;
  no.connect(g);
  g.connect(master);
  if (reverb) g.connect(reverb);
  return g;
}

const NOMES_AMOSTRA = ['C', 'Cs', 'D', 'Ds', 'E', 'F', 'Fs', 'G', 'Gs', 'A', 'As', 'B'];

function nomeNota(midi: number): string {
  const oitava = Math.floor(midi / 12) - 1;
  return `${NOMES_AMOSTRA[((midi % 12) + 12) % 12]}${oitava}`;
}

function nomeArquivo(midi: number): string {
  return `${nomeNota(midi)}.mp3`;
}

const NOMES_FLUID = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

/** Cordas do violao de aco amostrado, do grave para o agudo. */
const CORDAS_ACO = [
  { nome: 'StringLowE', aberta: 40 },
  { nome: 'StringA', aberta: 45 },
  { nome: 'StringD', aberta: 50 },
  { nome: 'StringG', aberta: 55 },
  { nome: 'StringB', aberta: 59 },
  { nome: 'StringHighE', aberta: 64 },
];

let suporteOgg: boolean | null = null;
function navegadorDecodificaOgg(): boolean {
  if (suporteOgg === null) {
    try {
      suporteOgg = document.createElement('audio').canPlayType('audio/ogg; codecs="vorbis"') !== '';
    } catch {
      suporteOgg = false;
    }
  }
  return suporteOgg;
}

/**
 * URL da amostra de aco na corda certa e na camada de intensidade da
 * batida: descida acentuada forte, descida normal media, subida e
 * fantasma suaves. A camada muda o timbre da palhetada, nao so o volume.
 */
function urlAmostraAco(midi: number, cordaPreferida: number, intensidade: number): string {
  const camada = intensidade >= 0.98 ? 'Vel03' : intensidade >= 0.72 ? 'Vel02' : 'Vel01';
  const candidatas = CORDAS_ACO
    .map((corda, idx) => ({ corda, idx, casa: midi - corda.aberta }))
    .filter(({ corda, casa }) => casa >= 0 && casa <= 20 && !(corda.nome === 'StringLowE' && midi === 47))
    .sort((a, b) => Math.abs(a.idx - cordaPreferida) - Math.abs(b.idx - cordaPreferida) || a.casa - b.casa);
  const escolhida = candidatas[0]?.corda ?? CORDAS_ACO[2];
  return `${BASE_VIOLAO_ACO}INSGuitarSteel_${escolhida.nome}_${camada}_${nomeNota(midi)}_01.ogg`;
}

async function carregarAmostraAco(
  midi: number,
  cordaPreferida: number,
  intensidade: number,
): Promise<AudioBuffer | null> {
  if (navegadorDecodificaOgg()) {
    const buffer = await carregarAmostra(urlAmostraAco(midi, cordaPreferida, intensidade));
    if (buffer) return buffer;
  }
  const oitava = Math.floor(midi / 12) - 1;
  const nome = `${NOMES_FLUID[((midi % 12) + 12) % 12]}${oitava}.mp3`;
  return carregarAmostra(`${BASE_VIOLAO_ACO_MP3}${nome}`);
}

/** Amostras de piano disponiveis: A, C, D sustenido e F sustenido por oitava. */
const AMOSTRAS_PIANO: number[] = [];
for (let oitava = 1; oitava <= 7; oitava++) {
  for (const pc of [9, 0, 3, 6]) {
    const midi = (oitava + 1) * 12 + pc + (pc === 9 ? -12 : 0);
    if (midi >= 33 && midi <= 96) AMOSTRAS_PIANO.push(midi);
  }
}
AMOSTRAS_PIANO.sort((a, b) => a - b);

/**
 * Amostras de violao de nylon existentes no tonejs-instruments:
 * A2, A3, A4, A5, As5, B1, B2, B3, B4, Cs3, Cs4, Cs5, D2, D3, D5,
 * Ds4, E2, E3, E4, E5, Fs2, Fs3, Fs4, Fs5, G3, G5, Gs2, Gs4, Gs5.
 */
const AMOSTRAS_VIOLAO: number[] = [
  35, 38, 40, 42, 44, 45, 47, 49, 50, 52, 54, 55, 57, 59, 61,
  63, 64, 66, 68, 69, 71, 73, 74, 76, 78, 79, 80, 81, 82,
];

function amostraMaisProxima(midi: number, lista: number[]): number {
  let melhor = lista[0];
  for (const candidata of lista) {
    if (Math.abs(candidata - midi) < Math.abs(melhor - midi)) melhor = candidata;
  }
  return melhor;
}

async function carregarAmostra(url: string): Promise<AudioBuffer | null> {
  const ctx = obterContexto();
  if (!ctx) return null;
  let promessa = cacheAmostras.get(url);
  if (!promessa) {
    promessa = (async () => {
      try {
        const resposta = await fetch(url, { mode: 'cors' });
        if (!resposta.ok) return null;
        const bytes = await resposta.arrayBuffer();
        return await ctx.decodeAudioData(bytes);
      } catch {
        return null;
      }
    })();
    cacheAmostras.set(url, promessa);
  }
  return promessa;
}

/** Som sintetizado de reserva, nunca lanca erro. */
function tocarSintetizado(midi: number, instrumento: InstrumentoOuvir, quando: number, duracao: number, volume: number, sessao: number = sessaoAtual) {
  if (sessao !== sessaoAtual) return;
  const ctx = obterContexto();
  if (!ctx || !master) return;
  try {
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const filtro = ctx.createBiquadFilter();
    filtro.type = 'lowpass';
    filtro.frequency.value = instrumento === 'piano' ? 3200 : 1800;
    const saida = conectarSaida(filtro, 1);
    if (!saida) return;

    const parciais = instrumento === 'piano'
      ? [{ mult: 1, amp: 1 }, { mult: 2, amp: 0.45 }, { mult: 3, amp: 0.18 }]
      : [{ mult: 1, amp: 1 }, { mult: 2, amp: 0.3 }, { mult: 3, amp: 0.08 }];
    for (const parcial of parciais) {
      const osc = ctx.createOscillator();
      osc.type = parcial.mult === 1 ? 'triangle' : 'sine';
      osc.frequency.value = freq * parcial.mult;
      const g = ctx.createGain();
      const pico = volume * parcial.amp;
      g.gain.setValueAtTime(0, quando);
      g.gain.linearRampToValueAtTime(pico, quando + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, quando + duracao);
      osc.connect(g);
      g.connect(filtro);
      fontesAtivas.add(osc);
      osc.onended = () => fontesAtivas.delete(osc);
      osc.start(quando);
      osc.stop(quando + duracao + 0.05);
    }
  } catch {
    // Audio e apoio ao estudo, falha silenciosa e melhor que erro na tela.
  }
}

async function tocarNotaInterna(
  midi: number,
  instrumento: InstrumentoOuvir,
  quando: number,
  duracao: number,
  volume: number,
  sessao: number = sessaoAtual,
): Promise<void> {
  if (sessao !== sessaoAtual) return;
  const ctx = obterContexto();
  if (!ctx) return;
  const lista = instrumento === 'piano' ? AMOSTRAS_PIANO : AMOSTRAS_VIOLAO;
  const base = instrumento === 'piano' ? BASE_PIANO : BASE_VIOLAO;
  const amostraMidi = amostraMaisProxima(midi, lista);
  const buffer = await carregarAmostra(`${base}${nomeArquivo(amostraMidi)}`);
  if (sessao !== sessaoAtual) return;
  if (!buffer || !master) {
    tocarSintetizado(midi, instrumento, quando, duracao, volume, sessao);
    return;
  }
  try {
    const fonte = ctx.createBufferSource();
    fonte.buffer = buffer;
    fonte.playbackRate.value = Math.pow(2, (midi - amostraMidi) / 12);
    const saida = conectarSaida(fonte, volume);
    if (!saida) return;
    const inicio = Math.max(quando, ctx.currentTime);
    // Envelope curto de saida para nao cortar seco.
    const fim = inicio + duracao;
    saida.gain.setValueAtTime(volume, inicio);
    saida.gain.setValueAtTime(volume, Math.max(inicio, fim - 0.25));
    saida.gain.linearRampToValueAtTime(0.0001, fim);
    fontesAtivas.add(fonte);
    fonte.onended = () => fontesAtivas.delete(fonte);
    fonte.start(inicio);
    fonte.stop(fim + 0.05);
  } catch {
    tocarSintetizado(midi, instrumento, quando, duracao, volume, sessao);
  }
}

/** Para tudo que estiver soando e cancela sequencias agendadas. */
export function pararTudo(): void {
  sessaoAtual += 1;
  for (const id of temporizadores) clearTimeout(id);
  temporizadores.clear();
  for (const fonte of fontesAtivas) {
    try { fonte.stop(); } catch { /* ja parou */ }
  }
  fontesAtivas.clear();
  fontesBatida.clear();
}

/** Nova sessao de reproducao: interrompe qualquer audio anterior. */
function novaSessao(): number {
  pararTudo();
  return sessaoAtual;
}

/** Toca uma nota MIDI no instrumento escolhido. */
export async function tocarNota(
  midi: number,
  instrumento: InstrumentoOuvir,
  opcoes: { atrasoSeg?: number; duracaoSeg?: number; volume?: number } = {},
): Promise<void> {
  const ctx = obterContexto();
  if (!ctx) return;
  const sessao = novaSessao();
  const quando = ctx.currentTime + (opcoes.atrasoSeg ?? 0);
  await tocarNotaInterna(midi, instrumento, quando, opcoes.duracaoSeg ?? 2.2, opcoes.volume ?? 0.8, sessao);
}

async function tocarAcordeInterno(
  midis: number[],
  instrumento: InstrumentoOuvir,
  atrasoSeg: number,
  duracaoSeg: number,
  sessao: number,
): Promise<void> {
  const ctx = obterContexto();
  if (!ctx || midis.length === 0) return;
  const ordenadas = [...midis].sort((a, b) => a - b);
  const inicio = ctx.currentTime + atrasoSeg;
  const passo = instrumento === 'violao' ? 0.09 : 0.012;
  await Promise.all(ordenadas.map((midi, idx) =>
    tocarNotaInterna(midi, instrumento, inicio + idx * passo, duracaoSeg, idx === 0 ? 0.9 : 0.72, sessao)));
}

/**
 * Toca um acorde. Piano: baixo e acorde juntos.
 * Violao: dedilhado de baixo para cima.
 */
export async function tocarAcorde(
  midis: number[],
  instrumento: InstrumentoOuvir,
  opcoes: { atrasoSeg?: number; duracaoSeg?: number } = {},
): Promise<void> {
  const sessao = novaSessao();
  await tocarAcordeInterno(midis, instrumento, opcoes.atrasoSeg ?? 0, opcoes.duracaoSeg ?? 2.6, sessao);
  await aguardar((opcoes.atrasoSeg ?? 0) + 1.6, sessao);
}

/**
 * Toca uma progressao de acordes, um por vez, avisando o indice de cada
 * acorde no momento em que ele comeca, para o destaque sincronizado.
 */
export async function tocarProgressao(
  acordes: number[][],
  instrumento: InstrumentoOuvir,
  intervaloSeg = 1.5,
  onPasso?: (indice: number) => void,
): Promise<void> {
  const ctx = obterContexto();
  if (!ctx) return;
  const sessao = novaSessao();
  acordes.forEach((_, idx) => agendar(() => onPasso?.(idx), idx * intervaloSeg, sessao));
  await Promise.all(acordes.map((midis, idx) =>
    tocarAcordeInterno(midis, instrumento, idx * intervaloSeg, intervaloSeg + 0.9, sessao)));
  await aguardar(acordes.length * intervaloSeg, sessao);
}

/** Toca uma escala nota a nota, subindo e descendo se pedido. */
export async function tocarEscala(
  midis: number[],
  instrumento: InstrumentoOuvir,
  opcoes: { passoSeg?: number; descer?: boolean; onPasso?: (indice: number) => void } = {},
): Promise<void> {
  const ctx = obterContexto();
  if (!ctx) return;
  const sessao = novaSessao();
  const sequencia = opcoes.descer ? [...midis, ...[...midis].reverse().slice(1)] : midis;
  const passo = opcoes.passoSeg ?? 0.34;
  sequencia.forEach((_, idx) => {
    const indiceOriginal = idx < midis.length ? idx : midis.length * 2 - 2 - idx;
    agendar(() => opcoes.onPasso?.(indiceOriginal), idx * passo, sessao);
  });
  await Promise.all(sequencia.map((midi, idx) =>
    tocarNotaInterna(midi, instrumento, ctx.currentTime + idx * passo, 1.4, 0.8, sessao)));
  await aguardar(sequencia.length * passo + 0.3, sessao);
}

export interface NotaFraseAudio {
  midi: number;
  /** Duracao em tempos, 1 = seminima. */
  duracaoTempos: number;
}

/** Toca uma frase nota a nota com amostras reais, avisando cada nota. */
export async function tocarFrase(
  notas: NotaFraseAudio[],
  instrumento: InstrumentoOuvir,
  opcoes: { bpm?: number; onPasso?: (indice: number) => void } = {},
): Promise<void> {
  const ctx = obterContexto();
  if (!ctx || notas.length === 0) return;
  const sessao = novaSessao();
  const segPorTempo = 60 / (opcoes.bpm ?? 92);
  let acumulado = 0;
  const inicios = notas.map((nota) => {
    const inicio = acumulado;
    acumulado += nota.duracaoTempos * segPorTempo;
    return inicio;
  });
  notas.forEach((_, idx) => agendar(() => opcoes.onPasso?.(idx), inicios[idx], sessao));
  await Promise.all(notas.map((nota, idx) =>
    tocarNotaInterna(nota.midi, instrumento, ctx.currentTime + inicios[idx],
      Math.max(0.5, nota.duracaoTempos * segPorTempo + 0.7), 0.85, sessao)));
  await aguardar(acumulado + 0.3, sessao);
}

/**
 * Acorde de acompanhamento sem reiniciar a sessao, para o Tocar junto
 * encadear compassos. pararTudo continua interrompendo tudo.
 */
export async function tocarAcordeContinuo(
  midis: number[],
  instrumento: InstrumentoOuvir,
  duracaoSeg = 2.6,
): Promise<void> {
  await tocarAcordeInterno(midis, instrumento, 0, duracaoSeg, sessaoAtual);
}

export type BatidaViolao = 'baixo' | 'cima' | 'fantasma' | 'pausa';

interface FonteBatida {
  fonte: AudioScheduledSourceNode;
  ganho: GainNode;
}

let bufferRuido: AudioBuffer | null = null;
const abafamentosAgendados: Array<{ quando: number; rapidezSeg: number }> = [];

function mod12Audio(n: number): number {
  return ((n % 12) + 12) % 12;
}

/**
 * Monta uma voicing de seis cordas a partir das notas do acorde.
 * O baixo fica na regiao da sexta ou da quinta corda e as notas do
 * acorde sobem corda a corda, como numa forma aberta ou com pestana.
 */
function voicingViolao(midis: number[]): number[] {
  if (!midis.length) return [];
  const ordenadas = [...midis].sort((a, b) => a - b);
  const baixoPc = mod12Audio(ordenadas[0]);
  const pcs = [...new Set(ordenadas.map(mod12Audio))];
  const inicio = pcs.indexOf(baixoPc);
  const giradas = [...pcs.slice(inicio), ...pcs.slice(0, inicio)];
  let atual = 40 + mod12Audio(baixoPc - 40);
  const cordas = [atual];
  for (let i = 1; i < 6; i++) {
    const pc = giradas[i % giradas.length];
    let passo = mod12Audio(pc - atual);
    if (passo === 0) passo = 12;
    atual += passo;
    if (atual > 71) break;
    cordas.push(atual);
  }
  return cordas;
}

/** Abafa as cordas da batida anterior, como a mao encostando nelas. */
function abafarBatidaAnterior(quando: number, rapidezSeg = 0.045): void {
  // Registra tambem para fontes que ainda vao ser criadas, caso de varias
  // batidas agendadas de uma vez na audicao do padrao.
  abafamentosAgendados.push({ quando, rapidezSeg });
  const ctx = obterContexto();
  if (ctx) {
    for (let i = abafamentosAgendados.length - 1; i >= 0; i--) {
      if (abafamentosAgendados[i].quando < ctx.currentTime - 1) abafamentosAgendados.splice(i, 1);
    }
  }
  for (const item of [...fontesBatida]) {
    fontesBatida.delete(item);
    try {
      item.ganho.gain.cancelScheduledValues(quando);
      item.ganho.gain.setTargetAtTime(0.0001, quando, Math.max(0.008, rapidezSeg / 3));
      item.fonte.stop(quando + rapidezSeg + 0.06);
    } catch {
      // Fonte ja encerrada, nada a abafar.
    }
  }
}

function obterBufferRuido(ctx: AudioContext): AudioBuffer {
  if (!bufferRuido || bufferRuido.sampleRate !== ctx.sampleRate) {
    bufferRuido = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.35), ctx.sampleRate);
    const dados = bufferRuido.getChannelData(0);
    let ultimo = 0;
    for (let i = 0; i < dados.length; i++) {
      // Ruido levemente rosado: menos chiado fino, mais corpo de palheta.
      const branco = Math.random() * 2 - 1;
      ultimo = ultimo * 0.72 + branco * 0.28;
      dados[i] = ultimo * 2.4;
    }
  }
  return bufferRuido;
}

/** Ruido curto da palheta ou da unha raspando nas cordas abafadas. */
function tocarRuidoBatida(
  quando: number,
  volume: number,
  duracaoSeg: number,
  frequenciaFiltro: number,
  sessao: number,
): void {
  if (sessao !== sessaoAtual) return;
  const ctx = obterContexto();
  if (!ctx || !master) return;
  try {
    const fonte = ctx.createBufferSource();
    fonte.buffer = obterBufferRuido(ctx);
    const filtro = ctx.createBiquadFilter();
    filtro.type = 'bandpass';
    filtro.frequency.value = frequenciaFiltro;
    filtro.Q.value = 0.75;
    const ganho = ctx.createGain();
    ganho.gain.setValueAtTime(0.0001, quando);
    ganho.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), quando + 0.006);
    ganho.gain.exponentialRampToValueAtTime(0.0001, quando + duracaoSeg);
    fonte.connect(filtro);
    filtro.connect(ganho);
    ganho.connect(master);
    if (reverb) ganho.connect(reverb);
    const registro: FonteBatida = { fonte, ganho };
    fontesAtivas.add(fonte);
    fontesBatida.add(registro);
    fonte.onended = () => {
      fontesAtivas.delete(fonte);
      fontesBatida.delete(registro);
    };
    fonte.start(quando, Math.random() * 0.12);
    fonte.stop(quando + duracaoSeg + 0.05);
  } catch {
    // Audio e apoio ao estudo, falha silenciosa e melhor que erro na tela.
  }
}

async function tocarCordaBatida(
  midi: number,
  instrumento: InstrumentoOuvir,
  quando: number,
  volume: number,
  duracaoSeg: number,
  frequenciaFiltro: number,
  sessao: number,
  cordaIdx = -1,
  intensidade = 0.85,
): Promise<void> {
  if (sessao !== sessaoAtual) return;
  const ctx = obterContexto();
  if (!ctx || !master) return;
  const amostraMidi = instrumento === 'piano' ? amostraMaisProxima(midi, AMOSTRAS_PIANO) : midi;
  const buffer = instrumento === 'piano'
    ? await carregarAmostra(`${BASE_PIANO}${nomeArquivo(amostraMidi)}`)
    : await carregarAmostraAco(midi, cordaIdx >= 0 ? cordaIdx : 2, intensidade);
  if (sessao !== sessaoAtual) return;
  try {
    const filtro = ctx.createBiquadFilter();
    filtro.type = 'lowpass';
    filtro.frequency.value = frequenciaFiltro;
    filtro.Q.value = 0.4;
    // Corpo da caixa e presenca das cordas de aco, sem deixar oco.
    const corpo = ctx.createBiquadFilter();
    corpo.type = 'peaking';
    corpo.frequency.value = 190;
    corpo.Q.value = 0.7;
    corpo.gain.value = instrumento === 'violao' && frequenciaFiltro > 1500 ? 2.6 : 0;
    const presenca = ctx.createBiquadFilter();
    presenca.type = 'peaking';
    presenca.frequency.value = 3400;
    presenca.Q.value = 0.8;
    presenca.gain.value = instrumento === 'violao' && frequenciaFiltro > 3000 ? 1.7 : 0;
    const ganho = ctx.createGain();
    const inicio = Math.max(quando, ctx.currentTime);
    const fim = inicio + Math.max(0.06, duracaoSeg);
    // Decaimento natural da corda: nada de murchar o som na mao, a
    // amostra sustenta e so fecha no fim ou quando a proxima batida abafa.
    ganho.gain.setValueAtTime(0.0001, inicio);
    ganho.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), inicio + 0.005);
    ganho.gain.setTargetAtTime(Math.max(0.0002, volume * 0.8), inicio + 0.04, Math.max(0.12, duracaoSeg / 2.2));
    const fechamento = Math.min(0.16, Math.max(0.03, duracaoSeg * 0.45));
    ganho.gain.setValueAtTime(Math.max(0.0002, volume * 0.62), Math.max(inicio + 0.05, fim - fechamento));
    ganho.gain.exponentialRampToValueAtTime(0.0001, fim);
    filtro.connect(corpo);
    corpo.connect(presenca);
    presenca.connect(ganho);
    // Cada corda levemente no seu lugar do estereo, como na frente do aluno.
    if (cordaIdx >= 0 && typeof ctx.createStereoPanner === 'function') {
      const pan = ctx.createStereoPanner();
      pan.pan.value = -0.16 + cordaIdx * 0.064;
      ganho.connect(pan);
      pan.connect(master);
    } else {
      ganho.connect(master);
    }
    if (reverb) {
      const envio = ctx.createGain();
      envio.gain.value = instrumento === 'violao' ? (frequenciaFiltro > 1500 ? 1.7 : 0.7) : 1;
      ganho.connect(envio);
      envio.connect(reverb);
    }

    const registrar = (fonte: AudioScheduledSourceNode) => {
      const registro: FonteBatida = { fonte, ganho };
      fontesAtivas.add(fonte);
      fontesBatida.add(registro);
      fonte.onended = () => {
        fontesAtivas.delete(fonte);
        fontesBatida.delete(registro);
      };
      fonte.start(inicio);
      fonte.stop(fim + 0.05);
      for (const abafamento of abafamentosAgendados) {
        if (abafamento.quando > inicio + 0.02 && abafamento.quando < fim) {
          try {
            ganho.gain.cancelScheduledValues(abafamento.quando);
            ganho.gain.setTargetAtTime(0.0001, abafamento.quando, Math.max(0.008, abafamento.rapidezSeg / 3));
            fonte.stop(abafamento.quando + abafamento.rapidezSeg + 0.06);
          } catch {
            // Fonte ja encerrada, nada a abafar.
          }
          break;
        }
      }
    };

    if (buffer) {
      const fonte = ctx.createBufferSource();
      fonte.buffer = buffer;
      fonte.playbackRate.value = Math.pow(2, (midi - amostraMidi) / 12);
      fonte.connect(filtro);
      registrar(fonte);
    } else {
      const freq = 440 * Math.pow(2, (midi - 69) / 12);
      for (const parcial of [{ mult: 1, amp: 1 }, { mult: 2, amp: 0.28 }, { mult: 3, amp: 0.08 }]) {
        const osc = ctx.createOscillator();
        osc.type = parcial.mult === 1 ? 'triangle' : 'sine';
        osc.frequency.value = freq * parcial.mult;
        const ganhoParcial = ctx.createGain();
        ganhoParcial.gain.value = parcial.amp;
        osc.connect(ganhoParcial);
        ganhoParcial.connect(filtro);
        registrar(osc);
      }
    }
  } catch {
    // Audio e apoio ao estudo, falha silenciosa e melhor que erro na tela.
  }
}

/** Precarrega as amostras dos acordes para a primeira batida nao atrasar. */
export async function prepararAmostrasBatida(
  acordes: number[][],
  instrumento: InstrumentoOuvir,
): Promise<void> {
  if (instrumento === 'piano') {
    const notas = new Set<number>();
    for (const midis of acordes) {
      for (const midi of midis) notas.add(amostraMaisProxima(midi, AMOSTRAS_PIANO));
    }
    await Promise.all([...notas].map((midi) => carregarAmostra(`${BASE_PIANO}${nomeArquivo(midi)}`)));
    return;
  }
  // Descida na camada media e subida na suave, corda a corda.
  const pedidos = new Map<string, { midi: number; cordaIdx: number; intensidade: number }>();
  for (const midis of acordes) {
    const cordas = voicingViolao(midis);
    cordas.forEach((midi, cordaIdx) => {
      pedidos.set(`${midi}-${cordaIdx}-media`, { midi, cordaIdx, intensidade: 0.85 });
      if (cordaIdx >= cordas.length - 4) {
        pedidos.set(`${midi}-${cordaIdx}-suave`, { midi, cordaIdx, intensidade: 0.6 });
      }
    });
  }
  await Promise.all([...pedidos.values()].map(({ midi, cordaIdx, intensidade }) =>
    carregarAmostraAco(midi, cordaIdx, intensidade)));
}

/**
 * Uma batida de strumming no tempo certo.
 * Baixo: mao descendo, do grave para o agudo, acorde cheio.
 * Cima: mao subindo, do agudo para o grave, menos cordas e mais leve.
 * Fantasma: cordas abafadas, som percussivo sem harmonia sustentada.
 * A batida nova abafa a anterior, como acontece na mao do aluno.
 */
export async function tocarBatida(
  midis: number[],
  instrumento: InstrumentoOuvir,
  tipo: BatidaViolao,
  opcoes: {
    atrasoSeg?: number;
    duracaoSeg?: number;
    intensidade?: number;
    direcaoFantasma?: 'baixo' | 'cima';
  } = {},
): Promise<void> {
  if (tipo === 'pausa' || !midis.length) return;
  const ctx = obterContexto();
  if (!ctx) return;
  const sessao = sessaoAtual;
  const quando = ctx.currentTime + Math.max(0, opcoes.atrasoSeg ?? 0);
  const intensidade = Math.min(1.15, Math.max(0.25, opcoes.intensidade ?? 0.85));
  const duracao = Math.max(0.12, opcoes.duracaoSeg ?? 0.75);
  abafarBatidaAnterior(quando, tipo === 'fantasma' ? 0.028 : 0.05);

  if (instrumento === 'piano') {
    const ordenadas = [...midis].sort((a, b) => a - b);
    const notas = tipo === 'cima' ? [...ordenadas].reverse().slice(0, 3)
      : tipo === 'fantasma' ? ordenadas.slice(0, 3) : ordenadas;
    await Promise.all(notas.map((midi, idx) => tocarCordaBatida(
      midi, instrumento, quando + idx * 0.009,
      intensidade * (tipo === 'fantasma' ? 0.14 : tipo === 'cima' ? 0.34 : 0.5),
      tipo === 'fantasma' ? 0.09 : duracao,
      tipo === 'fantasma' ? 900 : 3400,
      sessao,
    )));
    return;
  }

  const cordas = voicingViolao(midis);
  const descendo = tipo === 'baixo' || (tipo === 'fantasma' && (opcoes.direcaoFantasma ?? 'baixo') === 'baixo');
  if (tipo === 'fantasma') {
    tocarRuidoBatida(quando, intensidade * 0.42, 0.11, descendo ? 1500 : 1900, sessao);
    const comCorda = descendo
      ? cordas.map((midi, cordaIdx) => ({ midi, cordaIdx }))
      : cordas.map((midi, cordaIdx) => ({ midi, cordaIdx })).reverse().slice(0, 4);
    await Promise.all(comCorda.map(({ midi, cordaIdx }, idx) => tocarCordaBatida(
      midi, instrumento, quando + idx * 0.01,
      intensidade * 0.11, 0.09, 760, sessao, cordaIdx, 0.55,
    )));
    return;
  }

  if (descendo) {
    tocarRuidoBatida(quando, intensidade * 0.05, 0.045, 2900, sessao);
    await Promise.all(cordas.map((midi, idx) => tocarCordaBatida(
      midi, instrumento, quando + idx * 0.014,
      intensidade * Math.max(0.3, 0.56 - idx * 0.045),
      duracao, 8200, sessao, idx, intensidade,
    )));
  } else {
    const notas = cordas.map((midi, cordaIdx) => ({ midi, cordaIdx })).reverse().slice(0, 4);
    tocarRuidoBatida(quando, intensidade * 0.035, 0.04, 3400, sessao);
    await Promise.all(notas.map(({ midi, cordaIdx }, idx) => tocarCordaBatida(
      midi, instrumento, quando + idx * 0.011,
      intensidade * Math.max(0.18, 0.36 - idx * 0.04),
      duracao * 0.85, 9200, sessao, cordaIdx, intensidade * 0.72,
    )));
  }
}

/** Clique curto de metronomo, acento no tempo 1. Nao reinicia a sessao. */
export function tocarClique(acento = false): void {
  const ctx = obterContexto();
  if (!ctx || !master) return;
  try {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = acento ? 1560 : 1040;
    const g = ctx.createGain();
    const agora = ctx.currentTime;
    g.gain.setValueAtTime(acento ? 0.32 : 0.2, agora);
    g.gain.exponentialRampToValueAtTime(0.0001, agora + 0.07);
    osc.connect(g);
    g.connect(master);
    fontesAtivas.add(osc);
    osc.onended = () => fontesAtivas.delete(osc);
    osc.start(agora);
    osc.stop(agora + 0.09);
  } catch {
    // Metronomo e apoio, falha silenciosa.
  }
}

/** Creditos das amostras, para o rodape das Ferramentas. */
export const CREDITOS_AUDIO =
  'Piano Salamander Grand Piano (Yamaha C5), licença CC BY 3.0. Violão de nylon tonejs-instruments, licença CC BY 3.0.';
