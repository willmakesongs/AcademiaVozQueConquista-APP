// Deteccao automatica de batidas 100% local, via Web Audio API.
// Envelope de transientes por fluxo de energia, estimativa de andamento
// por autocorrelacao e rastreamento dinamico de batidas (programacao
// dinamica no estilo Ellis), que acompanha variacoes de BPM da gravacao.

export interface MapaBatidas {
  batidasSeg: number[];
  bpmMedio: number;
  duracaoSeg: number;
}

const HOP = 512;
const JANELA = 1024;

function envelopeTransientes(buffer: AudioBuffer): { env: Float32Array; fps: number } {
  const sr = buffer.sampleRate;
  const canais = buffer.numberOfChannels;
  const dados: Float32Array[] = [];
  for (let c = 0; c < canais; c += 1) dados.push(buffer.getChannelData(c));
  const total = buffer.length;
  const frames = Math.max(1, Math.floor((total - JANELA) / HOP));
  const env = new Float32Array(frames);
  let energiaAnterior = 0;
  for (let f = 0; f < frames; f += 1) {
    const inicio = f * HOP;
    let soma = 0;
    for (let i = 0; i < JANELA; i += 4) {
      let amostra = 0;
      for (let c = 0; c < canais; c += 1) amostra += dados[c][inicio + i];
      amostra /= canais;
      soma += amostra * amostra;
    }
    const energia = Math.sqrt(soma / (JANELA / 4));
    env[f] = Math.max(0, energia - energiaAnterior);
    energiaAnterior = energia * 0.85 + energiaAnterior * 0.15;
  }
  // Normaliza e suaviza levemente.
  let maximo = 0;
  for (const v of env) if (v > maximo) maximo = v;
  if (maximo > 0) for (let i = 0; i < env.length; i += 1) env[i] /= maximo;
  const suave = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) {
    suave[i] = (env[Math.max(0, i - 1)] + env[i] * 2 + env[Math.min(frames - 1, i + 1)]) / 4;
  }
  return { env: suave, fps: sr / HOP };
}

function estimarPeriodo(env: Float32Array, fps: number): number {
  const minLag = Math.floor((fps * 60) / 180);
  const maxLag = Math.ceil((fps * 60) / 55);
  let melhorLag = Math.round((fps * 60) / 110);
  let melhorValor = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    let soma = 0;
    for (let i = lag; i < env.length; i += 1) soma += env[i] * env[i - lag];
    // Preferencia suave por andamento perto de 110 BPM.
    const bpm = (fps * 60) / lag;
    const peso = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 110), 2));
    const valor = soma * (0.7 + 0.3 * peso);
    if (valor > melhorValor) { melhorValor = valor; melhorLag = lag; }
  }
  return melhorLag;
}

function rastrearBatidas(env: Float32Array, fps: number, periodo: number): number[] {
  const n = env.length;
  const score = new Float64Array(n);
  const anterior = new Int32Array(n).fill(-1);
  const minSalto = Math.max(2, Math.floor(periodo * 0.55));
  const maxSalto = Math.ceil(periodo * 1.8);
  for (let i = 0; i < n; i += 1) {
    let melhor = env[i];
    let melhorAnterior = -1;
    for (let salto = minSalto; salto <= maxSalto && salto <= i; salto += 1) {
      const penalidade = 0.9 * Math.pow(Math.log(salto / periodo), 2);
      const candidato = score[i - salto] + env[i] - penalidade;
      if (candidato > melhor) { melhor = candidato; melhorAnterior = i - salto; }
    }
    score[i] = melhor;
    anterior[i] = melhorAnterior;
  }
  let fim = n - 1;
  let melhorScore = -Infinity;
  for (let i = Math.max(0, n - Math.ceil(periodo * 2)); i < n; i += 1) {
    if (score[i] > melhorScore) { melhorScore = score[i]; fim = i; }
  }
  const frames: number[] = [];
  for (let i = fim; i >= 0; i = anterior[i]) {
    frames.push(i);
    if (anterior[i] < 0) break;
  }
  frames.reverse();
  // Refina cada batida no pico local do envelope.
  return frames.map((f) => {
    let pico = f;
    for (let i = Math.max(0, f - 3); i <= Math.min(n - 1, f + 3); i += 1) {
      if (env[i] > env[pico]) pico = i;
    }
    return pico / fps;
  });
}

export async function detectarBatidas(arquivo: File): Promise<MapaBatidas> {
  const contexto = new AudioContext();
  try {
    const buffer = await contexto.decodeAudioData(await arquivo.arrayBuffer());
    const { env, fps } = envelopeTransientes(buffer);
    const periodo = estimarPeriodo(env, fps);
    const batidasSeg = rastrearBatidas(env, fps, periodo)
      .filter((t, i, arr) => i === 0 || t - arr[i - 1] > 0.25);
    const intervalos = batidasSeg.slice(1).map((t, i) => t - batidasSeg[i])
      .sort((a, b) => a - b);
    const mediana = intervalos.length ? intervalos[Math.floor(intervalos.length / 2)] : 60 / 110;
    return {
      batidasSeg,
      bpmMedio: Math.round(60 / mediana),
      duracaoSeg: buffer.duration,
    };
  } finally {
    void contexto.close();
  }
}

/** Posicao em tempos musicais a partir do mapa de batidas detectadas. */
export function temposPorBatidas(batidasSeg: number[], posSeg: number, deslocamentoSeg: number): number {
  if (!batidasSeg.length) return 0;
  const t = posSeg - deslocamentoSeg;
  if (t <= batidasSeg[0]) {
    const intervalo = batidasSeg.length > 1 ? batidasSeg[1] - batidasSeg[0] : 0.5;
    return (t - batidasSeg[0]) / intervalo;
  }
  let lo = 0;
  let hi = batidasSeg.length - 1;
  while (lo < hi) {
    const meio = Math.ceil((lo + hi) / 2);
    if (batidasSeg[meio] <= t) lo = meio;
    else hi = meio - 1;
  }
  const atual = batidasSeg[lo];
  const proxima = batidasSeg[lo + 1];
  if (!proxima) {
    const intervalo = lo > 0 ? atual - batidasSeg[lo - 1] : 0.5;
    return lo + (t - atual) / intervalo;
  }
  return lo + (t - atual) / (proxima - atual);
}
