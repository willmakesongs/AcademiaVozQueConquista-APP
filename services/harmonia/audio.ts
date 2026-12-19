// Audio do Assistente de Harmonia com amostras reais.
// Piano: Salamander Grand Piano (Yamaha C5), licenca CC BY 3.0,
// servido pelo CDN estavel do projeto Tone.js.
// Violao de nylon: amostras tonejs-instruments, licenca CC BY 3.0.
// Se a rede falhar ou a amostra nao existir, cai para um som
// sintetizado simples via WebAudio, sem lancar erro para a tela.

import type { InstrumentoOuvir } from './teoria';

const BASE_PIANO = 'https://tonejs.github.io/audio/salamander/';
const BASE_VIOLAO = 'https://nbrosowsky.github.io/tonejs-instruments/samples/guitar-nylon/';

let contexto: AudioContext | null = null;
let master: GainNode | null = null;
let reverb: ConvolverNode | null = null;
const fontesAtivas = new Set<AudioScheduledSourceNode>();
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

function nomeArquivo(midi: number): string {
  const oitava = Math.floor(midi / 12) - 1;
  return `${NOMES_AMOSTRA[((midi % 12) + 12) % 12]}${oitava}.mp3`;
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
