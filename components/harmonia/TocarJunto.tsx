import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AcordeInfo, InstrumentoOuvir } from '../../services/harmonia/teoria';
import { formasCAGED, midisDoAcorde, montarAcorde, nomeNota, parseAcorde } from '../../services/harmonia/teoria';
import { pararTudo, prepararAmostrasBatida, tocarBatida, tocarClique } from '../../services/harmonia/audio';
import { analisarAudioMusica, askHarmonia, buscarMusicasYoutube } from '../../services/harmonia/api';
import type { ResultadoBuscaYoutube } from '../../services/harmonia/api';
import { carregarBiblioteca, publicarNaBiblioteca } from '../../services/harmonia/biblioteca';
import type { MusicaBiblioteca, PapelBiblioteca } from '../../services/harmonia/biblioteca';
import TecladoPiano from './TecladoPiano';
import { detectarBatidas, temposPorBatidas } from '../../services/harmonia/beatDetector';
import type { MapaBatidas } from '../../services/harmonia/beatDetector';

// Tocar junto: editor de progressao com acompanhamento do app e modo
// video original do YouTube sincronizado com a grade de compassos.
// A sincronizacao inicial e estimada, o professor calibra uma vez e a
// calibracao fica salva junto da musica no aparelho.

type Modo = 'app' | 'video' | 'audio';
type Batida = 'baixo' | 'cima' | 'fantasma' | 'pausa';

interface Compasso {
  id: string;
  acorde: string;
  tempos: number;
  ajusteSeg?: number;
}
interface Parte {
  id: string;
  nome: string;
  compassos: Compasso[];
  repeticoes?: number;
}
// ciclo: a progressao repete ate o fim, para musicas ciclicas.
// completa: a grade tem todos os compassos do comeco ao fim, com o
// acorde real de cada momento, e para no ultimo compasso.
type ModoRepeticao = 'ciclo' | 'completa';
interface Musica {
  id: string;
  titulo: string;
  artista?: string;
  /** Id na biblioteca compartilhada, quando veio de la ou foi publicada. */
  bibliotecaId?: string;
  calibradoPorNome?: string;
  bpm: number;
  formula: number;
  partes: Parte[];
  videoId?: string;
  videoUrl?: string;
  tom?: string;
  fonte?: string;
  capo: number;
  transposicao: number;
  offsetSeg: number;
  batida: Batida[];
  modoRepeticao?: ModoRepeticao;
}

const novoId = () => Math.random().toString(36).slice(2, 9);
const comp = (acorde: string, tempos = 4): Compasso => ({ id: novoId(), acorde, tempos });

function batidaPadrao(formula: number): Batida[] {
  const base: Batida[] = ['baixo', 'pausa', 'baixo', 'cima', 'pausa', 'cima', 'baixo', 'cima'];
  return Array.from({ length: formula * 2 }, (_, i) => base[i % base.length]);
}

function batidaComFantasmas(formula: number): Batida[] {
  const base: Batida[] = ['baixo', 'fantasma', 'baixo', 'cima', 'fantasma', 'cima', 'baixo', 'cima'];
  return Array.from({ length: formula * 2 }, (_, i) => base[i % base.length]);
}

function batidaBalada(formula: number): Batida[] {
  const base: Batida[] = ['baixo', 'pausa', 'pausa', 'cima', 'pausa', 'cima', 'baixo', 'cima'];
  return Array.from({ length: formula * 2 }, (_, i) => base[i % base.length]);
}

const ROTULO_BATIDA: Record<Batida, string> = {
  baixo: 'mão descendo',
  cima: 'mão subindo',
  fantasma: 'fantasma abafada',
  pausa: 'pausa, mão passa sem encostar',
};

function proximaBatida(atual: Batida): Batida {
  return atual === 'baixo' ? 'cima'
    : atual === 'cima' ? 'fantasma'
    : atual === 'fantasma' ? 'pausa' : 'baixo';
}

const MUSICA_EXEMPLO: Musica = {
  id: 'wicked-game-exemplo',
  titulo: 'Wicked Game',
  artista: 'Chris Isaak',
  calibradoPorNome: 'Will (Wilson Claudiano)',
  bpm: 113,
  formula: 4,
  partes: [
    { id: 'wg-intro', nome: 'Intro e verso', compassos: [comp('Bm'), comp('A'), comp('E'), comp('E'), comp('Bm'), comp('A'), comp('E'), comp('E')] },
    { id: 'wg-refrao', nome: 'Refrão', compassos: [comp('Bm'), comp('A'), comp('E'), comp('E'), comp('Bm'), comp('A'), comp('E'), comp('E')] },
  ],
  videoId: 'jd-qI62gNJM',
  videoUrl: 'https://youtu.be/jd-qI62gNJM',
  tom: 'Si menor, forma de Lá menor com capotraste na casa 2',
  capo: 2,
  transposicao: 0,
  offsetSeg: 0,
  batida: batidaPadrao(4),
  modoRepeticao: 'ciclo',
};

const CHAVE_SALVAS = 'harmonia-tocar-junto-musicas';

function transporCifra(cifra: string, semitons: number): string {
  if (!semitons) return cifra;
  const info = parseAcorde(cifra);
  if (!info) return cifra;
  const prefereBemol = cifra.includes('♭') || cifra.includes('b');
  const pc = info.fundamentalPc + semitons;
  const cifraFundamental = nomeNota(pc, prefereBemol);
  const baixoPc = info.baixoPc !== undefined ? info.baixoPc + semitons : undefined;
  return montarAcorde(pc, info.sufixo, {
    cifraFundamental,
    letra: cifraFundamental.charAt(0),
    baixoPc,
    cifraBaixo: baixoPc !== undefined ? nomeNota(baixoPc, prefereBemol) : undefined,
  }).cifra;
}

function extrairVideoId(url: string): string | null {
  const m = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{6,})/);
  return m ? m[1] : null;
}

function formatarTempo(seg: number): string {
  const s = Math.max(0, Math.floor(seg));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Diagrama pequeno de violao, forma mais simples do acorde.
 * Com capotraste, o acorde recebido ja e a forma montada, e o desenho
 * e relativo ao capo: o capo faz o papel da pestana da casa zero e as
 * casas sao contadas a partir dele.
 */
function MiniDiagrama({ acorde, capo = 0 }: { acorde: AcordeInfo; capo?: number }) {
  const forma = useMemo(() => {
    const formas = formasCAGED(acorde);
    const abertas = (f: typeof formas[number]) => f.cordas.filter((c) => c.casa === 0).length;
    const tocadas = (f: typeof formas[number]) => f.cordas.filter((c) => c.casa >= 0).length;
    const soma = (f: typeof formas[number]) => f.cordas.reduce((s, c) => s + Math.max(0, c.casa), 0);
    const ordemClassica = ['A', 'E', 'D', 'G', 'C'];
    return [...formas].sort((a, b) =>
      abertas(b) - abertas(a) ||
      a.casaInicial - b.casaInicial ||
      tocadas(b) - tocadas(a) ||
      ordemClassica.indexOf(a.nome) - ordemClassica.indexOf(b.nome) ||
      soma(a) - soma(b))[0];
  }, [acorde]);
  if (!forma) return null;
  const pressionadas = forma.cordas.map((c) => c.casa).filter((c) => c > 0);
  const maiorCasa = pressionadas.length ? Math.max(...pressionadas) : 1;
  const topo = maiorCasa <= 4 ? 1 : Math.min(...pressionadas);
  const linhas = [0, 1, 2, 3].map((i) => topo + i);
  return (
    <div className="mx-auto w-[104px]">
      <div className="grid grid-cols-6 text-center text-[11px] font-bold">
        {forma.cordas.map((c) => (
          <span key={c.corda} className={c.casa < 0 ? 'text-brand-pink' : 'text-white/70'}>
            {c.casa < 0 ? '×' : c.casa === 0 ? '○' : '·'}
          </span>
        ))}
      </div>
      <div className="relative border-l border-r border-white/40" style={{ height: 88 }}>
        {topo === 1 && capo > 0 && (
          <div className="absolute -left-1 -right-1 top-0 z-10 flex h-2 items-center justify-center rounded-full bg-brand-gradient">
            <span className="absolute -right-9 text-[9px] font-bold text-white/70">capo {capo}</span>
          </div>
        )}
        {topo === 1 && capo === 0 && <div className="absolute left-0 right-0 top-0 h-1 bg-white/80" />}
        {linhas.map((casa, i) => (
          <div key={casa} className="absolute left-0 right-0 border-t border-white/25" style={{ top: (i + 1) * 22 }}>
            <span className="absolute -left-5 -top-2 text-[9px] text-white/50">{casa}ª</span>
          </div>
        ))}
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="absolute top-0 h-full w-px bg-white/35" style={{ left: `${(i / 5) * 100}%` }} />
        ))}
        {forma.cordas.map((c, i) => c.casa > 0 ? (
          <span
            key={c.corda}
            className="absolute z-10 flex h-4 w-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-brand-gradient text-[9px] font-bold text-white ring-1 ring-white/70"
            style={{ left: `${(i / 5) * 100}%`, top: (c.casa - topo + 0.5) * 22 }}
          >
            {c.dedo}
          </span>
        ) : null)}
      </div>
    </div>
  );
}

export default function TocarJunto() {
  const [musica, setMusica] = useState<Musica>(MUSICA_EXEMPLO);
  const [modo, setModo] = useState<Modo>('video');
  const [instrumento, setInstrumento] = useState<InstrumentoOuvir>('violao');
  const [acompanhamento, setAcompanhamento] = useState(true);
  const [metronomo, setMetronomo] = useState(false);
  const [contagem, setContagem] = useState(true);
  const [loopParteId, setLoopParteId] = useState<string>('');
  const [salvas, setSalvas] = useState<Musica[]>(() => {
    try { return JSON.parse(localStorage.getItem(CHAVE_SALVAS) ?? '[]') as Musica[]; } catch { return []; }
  });
  const [aviso, setAviso] = useState('');
  const [linkYoutube, setLinkYoutube] = useState('');
  const [buscaYoutube, setBuscaYoutube] = useState('');
  const [buscandoYoutube, setBuscandoYoutube] = useState(false);
  const [resultadosYoutube, setResultadosYoutube] = useState<ResultadoBuscaYoutube[]>([]);
  const [erroBuscaYoutube, setErroBuscaYoutube] = useState('');
  const [gerando, setGerando] = useState(false);
  const [progressaoTexto, setProgressaoTexto] = useState('');
  const [parteAlvoId, setParteAlvoId] = useState(MUSICA_EXEMPLO.partes[0].id);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  // Biblioteca calibrada compartilhada: professor publica, aluno abre pronta.
  const [biblioteca, setBiblioteca] = useState<MusicaBiblioteca[]>([]);
  const [bibliotecaCompartilhada, setBibliotecaCompartilhada] = useState(false);
  const [papelBiblioteca, setPapelBiblioteca] = useState<PapelBiblioteca | null>(null);
  const [buscaBiblioteca, setBuscaBiblioteca] = useState('');
  const [publicando, setPublicando] = useState(false);
  const [marcadoEm, setMarcadoEm] = useState<number | null>(null);
  const [ouvindoPadrao, setOuvindoPadrao] = useState(false);
  // Interface limpa: so o play e os compassos abertos. O resto vive em
  // menus fechados, um de cada vez, para o aluno nao se perder rolando.
  const [secaoAberta, setSecaoAberta] = useState<'musicas' | 'batida' | 'acordes' | 'ajustes' | 'editar' | null>(null);
  const audicaoPadraoRef = useRef(0);
  const [edicaoTexto, setEdicaoTexto] = useState('');
  // Audio local: arquivo do aluno, batidas detectadas no aparelho.
  const [audioLocalUrl, setAudioLocalUrl] = useState('');
  const [audioLocalNome, setAudioLocalNome] = useState('');
  const [mapaBatidas, setMapaBatidas] = useState<MapaBatidas | null>(null);
  const [detectandoBatidas, setDetectandoBatidas] = useState(false);
  const [sincroniaAudio, setSincroniaAudio] = useState<'auto' | 'fixo'>('auto');
  const [posAudioSeg, setPosAudioSeg] = useState(0);
  const [duracaoAudioSeg, setDuracaoAudioSeg] = useState(0);
  const [tocandoAudio, setTocandoAudio] = useState(false);
  const [deslocamentoAudio, setDeslocamentoAudio] = useState(0);
  const audioLocalRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let vivo = true;
    void carregarBiblioteca().then((r) => {
      if (!vivo) return;
      setBiblioteca(r.musicas);
      setBibliotecaCompartilhada(r.compartilhada);
      setPapelBiblioteca(r.papel);
    });
    return () => { vivo = false; };
  }, []);

  const segPorTempo = 60 / Math.max(30, musica.bpm);
  const modoRepeticao: ModoRepeticao = musica.modoRepeticao ?? 'ciclo';
  const itens = useMemo(() => {
    let acumulado = 0;
    return musica.partes.flatMap((parte, parteIdx) => {
      const repeticoes = Math.min(16, Math.max(1, parte.repeticoes ?? 1));
      return Array.from({ length: repeticoes }, (_, repeticao) =>
        parte.compassos.map((c, compIdx) => {
          const item = { parte, parteIdx, compIdx, repeticao, compasso: c, inicioTempos: acumulado };
          acumulado += c.tempos;
          return item;
        })).flat();
    });
  }, [musica.partes]);
  const totalTempos = itens.length ? itens[itens.length - 1].inicioTempos + itens[itens.length - 1].compasso.tempos : 0;
  // A progressao repete em ciclo ate o fim da musica: a posicao absoluta
  // em tempos pode passar do fim da grade, e o compasso atual e calculado
  // dentro do ciclo correspondente. Sem isso, o marcador parava no ultimo
  // compasso quando a gravacao passava do fim da grade cadastrada.
  const cicloDe = useCallback((pos: number) => (
    modoRepeticao === 'ciclo' && totalTempos > 0 && pos > 0 ? Math.floor(pos / totalTempos) : 0
  ), [totalTempos, modoRepeticao]);
  const posNoCicloDe = useCallback((pos: number) => pos - cicloDe(pos) * totalTempos, [cicloDe, totalTempos]);
  const inicioSegItem = useCallback((idx: number, ciclo = 0) => {
    const item = itens[idx];
    if (!item) return musica.offsetSeg;
    return musica.offsetSeg + (ciclo * totalTempos + item.inicioTempos) * segPorTempo + (item.compasso.ajusteSeg ?? 0);
  }, [itens, musica.offsetSeg, segPorTempo, totalTempos]);

  // ---- Acompanhamento do app ----
  const [tocandoApp, setTocandoApp] = useState(false);
  const [posTempos, setPosTempos] = useState(0);
  const inicioAppRef = useRef<{ real: number; pos: number }>({ real: 0, pos: 0 });
  const ultimoCompassoRef = useRef(-1);
  const ultimoTempoRef = useRef(-999);
  const ultimaSubAgendadaRef = useRef(-999);

  const indicePorTempos = useCallback((pos: number) => {
    let idx = -1;
    itens.forEach((item, i) => { if (pos >= item.inicioTempos) idx = i; });
    return idx;
  }, [itens]);

  useEffect(() => {
    if (!tocandoApp) return;
    let raf = 0;
    const passo = () => {
      const pos = inicioAppRef.current.pos + (performance.now() - inicioAppRef.current.real) / 1000 / segPorTempo;
      if (loopParteId) {
        const daParte = itens.filter((i) => i.parte.id === loopParteId);
        if (daParte.length) {
          const fim = daParte[daParte.length - 1].inicioTempos + daParte[daParte.length - 1].compasso.tempos;
          if (pos >= fim) {
            inicioAppRef.current = { real: performance.now(), pos: daParte[0].inicioTempos };
            ultimoCompassoRef.current = -1;
            ultimaSubAgendadaRef.current = Math.floor(daParte[0].inicioTempos * 2) - 1;
            pararTudo();
            setPosTempos(daParte[0].inicioTempos);
            raf = requestAnimationFrame(passo);
            return;
          }
        }
      }
      if (modoRepeticao === 'completa' && pos >= totalTempos) {
        setTocandoApp(false);
        setPosTempos(totalTempos);
        pararTudo();
        return;
      }
      // No modo ciclo, a progressao repete sem parar.
      setPosTempos(pos);
      raf = requestAnimationFrame(passo);
    };
    raf = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(raf);
  }, [tocandoApp, segPorTempo, loopParteId, itens, modoRepeticao, totalTempos]);

  const posAppNoCiclo = posNoCicloDe(posTempos);
  const idxApp = tocandoApp || posTempos > 0 ? indicePorTempos(posAppNoCiclo) : -1;
  const absIdxApp = idxApp >= 0 ? cicloDe(posTempos) * itens.length + idxApp : -1;

  useEffect(() => {
    if (!tocandoApp) return;
    const tempoInteiro = Math.floor(posTempos);
    if (tempoInteiro !== ultimoTempoRef.current) {
      ultimoTempoRef.current = tempoInteiro;
      if (metronomo || posTempos < 0) {
        const dentro = ((tempoInteiro % musica.formula) + musica.formula) % musica.formula;
        tocarClique(dentro === 0);
      }
    }
    if (idxApp >= 0 && absIdxApp !== ultimoCompassoRef.current) {
      ultimoCompassoRef.current = absIdxApp;
    }
    // Strumming: cada setinha toca na sua subdivisao, agendada um pouco
    // antes com o relogio do audio para nao depender do quadro da tela.
    if (acompanhamento && musica.batida.length) {
      const subBase = Math.floor(posTempos * 2);
      for (const sub of [subBase, subBase + 1]) {
        if (sub < 0 || sub <= ultimaSubAgendadaRef.current) continue;
        const atrasoSeg = (sub / 2 - posTempos) * segPorTempo;
        if (atrasoSeg < -0.04 || atrasoSeg > 0.09) continue;
        const posSub = sub / 2;
        if (modoRepeticao === 'completa' && posSub >= totalTempos) continue;
        const posCiclo = posNoCicloDe(posSub);
        const idxSub = indicePorTempos(posCiclo);
        if (idxSub < 0) continue;
        ultimaSubAgendadaRef.current = sub;
        const itemSub = itens[idxSub];
        const subNoCompasso = Math.max(0, Math.floor((posCiclo - itemSub.inicioTempos) * 2 + 0.000001));
        const indicePadrao = subNoCompasso % musica.batida.length;
        const tipo = musica.batida[indicePadrao];
        if (tipo === 'pausa') continue;
        const cifra = transporCifra(itemSub.compasso.acorde, musica.transposicao);
        const info = parseAcorde(cifra);
        if (!info) continue;
        const intensidade = subNoCompasso === 0 ? 1
          : subNoCompasso === musica.formula ? 0.88
          : indicePadrao % 2 === 0 ? 0.78 : 0.66;
        void tocarBatida(midisDoAcorde(info), instrumento, tipo, {
          atrasoSeg: Math.max(0, atrasoSeg),
          duracaoSeg: (segPorTempo / 2) * 2.8,
          intensidade,
          direcaoFantasma: indicePadrao % 2 === 0 ? 'baixo' : 'cima',
        });
      }
    }
  }, [posTempos, tocandoApp, idxApp, absIdxApp, itens, acompanhamento, metronomo, instrumento, musica.batida, musica.formula, musica.transposicao, segPorTempo, modoRepeticao, totalTempos, posNoCicloDe, indicePorTempos]);

  useEffect(() => {
    if (!acompanhamento) return;
    const cifras: string[] = Array.from(new Set<string>(itens.map((i) => transporCifra(i.compasso.acorde, musica.transposicao))));
    const acordes = cifras
      .map((cifra) => parseAcorde(cifra))
      .filter((info): info is AcordeInfo => Boolean(info))
      .map((info) => midisDoAcorde(info));
    if (acordes.length) void prepararAmostrasBatida(acordes, instrumento);
  }, [itens, acompanhamento, instrumento, musica.transposicao]);

  const tocarApp = () => {
    if (tocandoApp) {
      setTocandoApp(false);
      pararTudo();
      return;
    }
    pararTudo();
    audicaoPadraoRef.current += 1;
    setOuvindoPadrao(false);
    ultimoCompassoRef.current = -1;
    ultimoTempoRef.current = -999;
    ultimaSubAgendadaRef.current = Math.floor(Math.max(0, posTempos) * 2) - 1;
    const inicio = posTempos > 0 ? posTempos : 0;
    const comContagem = contagem && inicio === 0;
    inicioAppRef.current = { real: performance.now(), pos: comContagem ? -musica.formula : inicio };
    setPosTempos(comContagem ? -musica.formula : inicio);
    setTocandoApp(true);
  };
  const pararApp = () => { setTocandoApp(false); setPosTempos(0); ultimaSubAgendadaRef.current = -999; pararTudo(); };

  // ---- Video original do YouTube ----
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [tocandoVideo, setTocandoVideo] = useState(false);
  const [volume, setVolume] = useState(80);
  const [mudo, setMudo] = useState(false);
  const [velocidade, setVelocidade] = useState(1);
  const [diagnostico, setDiagnostico] = useState('Vídeo pronto. Toque no play dentro do vídeo para ouvir com som.');
  const [somConfirmado, setSomConfirmado] = useState(false);
  const [playerRespondeu, setPlayerRespondeu] = useState(false);
  const [agora, setAgora] = useState(Date.now());
  const infoRef = useRef<{ tempo: number; em: number; estado: number }>({ tempo: 0, em: 0, estado: -1 });
  const relogioRef = useRef<{ real: number; video: number; tocando: boolean }>({ real: Date.now(), video: 0, tocando: false });
  const inicioEsperaRef = useRef(Date.now());

  const comando = useCallback((func: string, args: unknown[] = []) => {
    try {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func, args }), '*');
    } catch { /* player pode nao responder, o diagnostico mostra */ }
  }, []);

  const apertarMao = useCallback(() => {
    try {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
    } catch { /* idem */ }
  }, []);

  useEffect(() => {
    const ouvir = (e: MessageEvent) => {
      if (!String(e.origin).includes('youtube')) return;
      let dados: any = e.data;
      if (typeof dados === 'string') { try { dados = JSON.parse(dados); } catch { return; } }
      if (!dados || typeof dados !== 'object') return;
      setPlayerRespondeu(true);
      if (dados.event === 'infoDelivery' && dados.info) {
        const info = dados.info;
        if (typeof info.currentTime === 'number') {
          infoRef.current = { tempo: info.currentTime, em: Date.now(), estado: info.playerState ?? infoRef.current.estado };
        }
        if (typeof info.playerState === 'number') {
          const tocando = info.playerState === 1;
          setTocandoVideo(tocando);
          relogioRef.current = { real: Date.now(), video: info.currentTime ?? relogioRef.current.video, tocando };
          if (tocando) setDiagnostico(info.muted ? 'Tocando, mas o player diz que está mudo. Toque em Ativar o som.' : 'Tocando com som confirmado pelo player.');
          else if (info.playerState === 2) setDiagnostico('Pausado. Toque no play dentro do vídeo para continuar com som.');
        }
        if (info.muted === false) setSomConfirmado(true);
        if (info.muted === true) setSomConfirmado(false);
      }
      if (dados.event === 'onReady') setDiagnostico('Player pronto. Toque no play dentro do vídeo para ouvir com som.');
      if (dados.event === 'onError') setDiagnostico('O YouTube recusou este vídeo aqui dentro. Use Abrir no YouTube ou teste outro link.');
    };
    window.addEventListener('message', ouvir);
    return () => window.removeEventListener('message', ouvir);
  }, []);

  useEffect(() => {
    const id = setInterval(() => setAgora(Date.now()), 120);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    inicioEsperaRef.current = Date.now();
    setPlayerRespondeu(false);
    setSomConfirmado(false);
    setTocandoVideo(false);
    infoRef.current = { tempo: 0, em: 0, estado: -1 };
    relogioRef.current = { real: Date.now(), video: 0, tocando: false };
    setDiagnostico('Vídeo pronto. Toque no play dentro do vídeo para ouvir com som.');
    const tentativas = [400, 1200, 2500, 5000].map((ms) => setTimeout(apertarMao, ms));
    return () => tentativas.forEach(clearTimeout);
  }, [musica.videoId, apertarMao]);

  const posVideo = useMemo(() => {
    const info = infoRef.current;
    if (info.em && agora - info.em < 2500) {
      return info.tempo + (tocandoVideo ? ((agora - info.em) / 1000) * velocidade : 0);
    }
    const r = relogioRef.current;
    return r.video + (r.tocando ? ((agora - r.real) / 1000) * velocidade : 0);
  }, [agora, tocandoVideo, velocidade]);

  const posTemposVideo = (posVideo - musica.offsetSeg) / segPorTempo;
  const posTemposAudio = sincroniaAudio === 'auto' && mapaBatidas
    ? temposPorBatidas(mapaBatidas.batidasSeg, posAudioSeg, deslocamentoAudio)
    : (posAudioSeg - deslocamentoAudio) / segPorTempo;
  const idxAudio = indicePorTempos(posNoCicloDe(posTemposAudio));
  const absIdxAudio = idxAudio >= 0 ? cicloDe(posTemposAudio) * itens.length + idxAudio : -1;
  const idxVideo = indicePorTempos(posNoCicloDe(posTemposVideo));
  const absIdxVideo = idxVideo >= 0 ? cicloDe(posTemposVideo) * itens.length + idxVideo : -1;
  const idxAtual = modo === 'video' ? idxVideo : modo === 'audio' ? idxAudio : idxApp;
  const absIdxAtual = modo === 'video' ? absIdxVideo : modo === 'audio' ? absIdxAudio : absIdxApp;
  const cicloAtual = modo === 'video' ? cicloDe(posTemposVideo) : modo === 'audio' ? cicloDe(posTemposAudio) : cicloDe(posTempos);
  const itemAtual = idxAtual >= 0 ? itens[idxAtual] : undefined;
  const itemProximo = !itens.length || (modoRepeticao === 'completa' && idxAtual >= itens.length - 1)
    ? undefined
    : itens[(idxAtual + 1) % itens.length];

  const liberarSom = useCallback(() => {
    comando('unMute');
    comando('setVolume', [volume]);
    setMudo(false);
  }, [comando, volume]);

  const tocarVideo = () => {
    pararTudo();
    setTocandoApp(false);
    if (tocandoVideo) {
      comando('pauseVideo');
      setTocandoVideo(false);
      relogioRef.current = { real: Date.now(), video: posVideo, tocando: false };
      setDiagnostico('Pausado. Toque no play dentro do vídeo para continuar com som.');
      return;
    }
    comando('playVideo');
    liberarSom();
    [300, 900, 1800].forEach((ms) => setTimeout(liberarSom, ms));
    setTocandoVideo(true);
    relogioRef.current = { real: Date.now(), video: posVideo, tocando: true };
    setDiagnostico(playerRespondeu
      ? 'Tocando. Se estiver mudo, toque em Ativar o som ou no alto-falante dentro do vídeo.'
      : 'Tocando pelo relógio interno, aguardando o player responder. Se estiver mudo, toque no play e no alto-falante dentro do próprio vídeo.');
  };

  const buscarVideo = (seg: number) => {
    comando('seekTo', [Math.max(0, seg), true]);
    relogioRef.current = { real: Date.now(), video: Math.max(0, seg), tocando: tocandoVideo };
    infoRef.current = { tempo: Math.max(0, seg), em: Date.now(), estado: infoRef.current.estado };
  };

  useEffect(() => {
    if (modo !== 'video' || !tocandoVideo || !loopParteId) return;
    const daParte = itens.filter((i) => i.parte.id === loopParteId);
    if (!daParte.length) return;
    const fimIdx = itens.indexOf(daParte[daParte.length - 1]);
    const fimSeg = inicioSegItem(fimIdx) + daParte[daParte.length - 1].compasso.tempos * segPorTempo;
    if (posVideo >= fimSeg) buscarVideo(inicioSegItem(itens.indexOf(daParte[0])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [posVideo, modo, tocandoVideo, loopParteId]);

  const semResposta = modo === 'video' && !playerRespondeu && agora - inicioEsperaRef.current > 20000;

  // ---- Edicao da musica ----
  const atualizar = (fn: (m: Musica) => Musica) => setMusica((m) => fn({ ...m, partes: m.partes.map((p) => ({ ...p, compassos: [...p.compassos] })) }));
  const editarCompasso = (parteId: string, compId: string, mudanca: Partial<Compasso>) =>
    atualizar((m) => ({
      ...m,
      partes: m.partes.map((p) => p.id !== parteId ? p : {
        ...p, compassos: p.compassos.map((c) => c.id === compId ? { ...c, ...mudanca } : c),
      }),
    }));

  const salvarMusica = () => {
    const lista = [...salvas.filter((s) => s.id !== musica.id), musica];
    setSalvas(lista);
    try { localStorage.setItem(CHAVE_SALVAS, JSON.stringify(lista)); } catch { /* aparelho sem espaco */ }
    setAviso(`"${musica.titulo}" salva neste aparelho, com calibração e correções.`);
  };
  const abrirSalva = (id: string) => {
    const achada = salvas.find((s) => s.id === id);
    if (achada) { setMusica(achada); setParteAlvoId(achada.partes[0]?.id ?? ''); setAviso(''); setSecaoAberta(null); }
  };
  // ---- Biblioteca calibrada compartilhada ----
  const exemploBiblioteca: MusicaBiblioteca = {
    id: MUSICA_EXEMPLO.id,
    titulo: MUSICA_EXEMPLO.titulo,
    artista: MUSICA_EXEMPLO.artista,
    videoId: MUSICA_EXEMPLO.videoId,
    videoUrl: MUSICA_EXEMPLO.videoUrl,
    modoRepeticao: 'ciclo',
    bpm: MUSICA_EXEMPLO.bpm,
    formula: MUSICA_EXEMPLO.formula,
    capo: MUSICA_EXEMPLO.capo,
    transposicao: MUSICA_EXEMPLO.transposicao,
    offsetSeg: MUSICA_EXEMPLO.offsetSeg,
    batida: MUSICA_EXEMPLO.batida,
    partes: MUSICA_EXEMPLO.partes,
    tom: MUSICA_EXEMPLO.tom,
    calibradoPorNome: MUSICA_EXEMPLO.calibradoPorNome,
    origem: 'local',
  };
  const listaBiblioteca = bibliotecaCompartilhada && biblioteca.length
    ? biblioteca
    : [exemploBiblioteca, ...biblioteca.filter((b) => b.id !== exemploBiblioteca.id)];
  const bibliotecaFiltrada = listaBiblioteca.filter((b) => {
    const q = buscaBiblioteca.trim().toLowerCase();
    return !q || `${b.titulo} ${b.artista ?? ''}`.toLowerCase().includes(q);
  });

  const abrirDaBiblioteca = (b: MusicaBiblioteca) => {
    const partes = (Array.isArray(b.partes) ? b.partes : []) as Parte[];
    if (!partes.length) { setAviso('Esta música da biblioteca está sem grade. Avise o professor.'); return; }
    setMusica({
      id: b.id,
      bibliotecaId: b.origem === 'compartilhada' ? b.id : undefined,
      titulo: b.titulo,
      artista: b.artista,
      calibradoPorNome: b.calibradoPorNome,
      bpm: b.bpm,
      formula: b.formula,
      partes,
      videoId: b.videoId,
      videoUrl: b.videoUrl,
      tom: b.tom,
      fonte: b.fonte,
      capo: b.capo,
      transposicao: b.transposicao,
      offsetSeg: b.offsetSeg,
      batida: (b.batida?.length ? b.batida : batidaPadrao(b.formula)) as Batida[],
      modoRepeticao: b.modoRepeticao,
    });
    setParteAlvoId(partes[0]?.id ?? '');
    setModo(b.videoId ? 'video' : 'app');
    setAviso(`"${b.titulo}" aberta da biblioteca, já calibrada${b.calibradoPorNome ? ` por ${b.calibradoPorNome}` : ''}. É só apertar o play.`);
    setSecaoAberta(null);
  };

  const publicarBiblioteca = async () => {
    setPublicando(true);
    try {
      const r = await publicarNaBiblioteca({
        id: musica.bibliotecaId ?? musica.id,
        titulo: musica.titulo,
        artista: musica.artista,
        videoId: musica.videoId,
        videoUrl: musica.videoUrl,
        modoRepeticao,
        bpm: musica.bpm,
        formula: musica.formula,
        capo: musica.capo,
        transposicao: musica.transposicao,
        offsetSeg: musica.offsetSeg,
        batida: musica.batida,
        partes: musica.partes,
        tom: musica.tom,
        fonte: musica.fonte,
        calibradoPorNome: papelBiblioteca?.nome || musica.calibradoPorNome,
      });
      if (r.ok && r.compartilhada && r.id) {
        setMusica((m) => ({ ...m, bibliotecaId: r.id }));
        const recarregada = await carregarBiblioteca();
        setBiblioteca(recarregada.musicas);
        setBibliotecaCompartilhada(recarregada.compartilhada);
        setPapelBiblioteca(recarregada.papel);
      } else if (!r.compartilhada) {
        // Sem tabela ainda: guarda no aparelho, sem fingir compartilhado.
        salvarMusica();
      }
      setAviso(r.mensagem);
    } finally {
      setPublicando(false);
    }
  };

  const novaMusica = () => {
    const parte: Parte = { id: novoId(), nome: 'Parte 1', compassos: [comp('C'), comp('G'), comp('Am'), comp('F')] };
    setMusica({ id: novoId(), titulo: 'Nova música', bpm: 90, formula: 4, partes: [parte], capo: 0, transposicao: 0, offsetSeg: 0, batida: batidaPadrao(4), modoRepeticao: 'completa' });
    setParteAlvoId(parte.id);
    setModo('app');
    setSecaoAberta('editar');
  };

  const aplicarProgressao = () => {
    const cifras = progressaoTexto.split(/[\s|,;]+/).filter(Boolean);
    const validas = cifras.filter((c) => parseAcorde(c));
    if (!validas.length) { setAviso('Não reconheci acordes nessa progressão. Exemplo: Am C D F'); return; }
    atualizar((m) => ({
      ...m,
      partes: m.partes.map((p) => p.id === parteAlvoId
        ? { ...p, compassos: validas.map((c) => comp(parseAcorde(c)!.cifra, m.formula)) }
        : p),
    }));
    setAviso('Progressão aplicada na parte escolhida.');
  };

  const buscarNoYoutube = async () => {
    const termo = buscaYoutube.trim();
    if (termo.length < 2) { setErroBuscaYoutube('Digite o nome da música ou do artista.'); return; }
    // Se a pessoa colar o link direto na busca, ja gera a cifra.
    if (extrairVideoId(termo)) {
      setLinkYoutube(termo);
      setResultadosYoutube([]);
      setErroBuscaYoutube('');
      void gerarRascunho(termo);
      return;
    }
    setBuscandoYoutube(true);
    setErroBuscaYoutube('');
    try {
      const resultados = await buscarMusicasYoutube(termo);
      setResultadosYoutube(resultados);
      if (!resultados.length) setErroBuscaYoutube('Nenhum vídeo encontrado com essa busca. Tente o nome da música com o artista.');
    } catch (e: any) {
      setResultadosYoutube([]);
      setErroBuscaYoutube(e?.message ?? 'Não consegui buscar agora. Cole o link da música aqui embaixo.');
    } finally {
      setBuscandoYoutube(false);
    }
  };

  const usarResultadoYoutube = (r: ResultadoBuscaYoutube) => {
    const link = `https://youtu.be/${r.videoId}`;
    setLinkYoutube(link);
    setResultadosYoutube([]);
    setErroBuscaYoutube('');
    void gerarRascunho(link);
  };

  const gerarRascunho = async (linkDireto?: string) => {
    const link = (linkDireto ?? linkYoutube).trim();
    const videoId = extrairVideoId(link);
    if (!videoId) { setAviso('Cole um link válido do YouTube para gerar o rascunho.'); return; }
    setGerando(true);
    setAviso('');
    let tituloVideo = '';
    let canal = '';
    try {
      const r = await fetch(`https://www.youtube.com/oembed?url=https://youtu.be/${videoId}&format=json`);
      if (r.ok) { const j = await r.json(); tituloVideo = j.title ?? ''; canal = j.author_name ?? ''; }
    } catch { /* segue sem titulo */ }
    // Musica nova troca tudo de uma vez: titulo, video e grade. Nunca
    // mostrar os acordes da musica anterior sobre o video novo.
    const aguardando: Musica = {
      id: novoId(), titulo: tituloVideo || 'Nova música do YouTube',
      artista: canal || undefined, bpm: 90, formula: 4,
      partes: [{ id: novoId(), nome: 'Gerando a cifra…', repeticoes: 1,
        compassos: [comp('Am', 4), comp('Am', 4), comp('Am', 4), comp('Am', 4)] }],
      videoId, videoUrl: link, capo: 0, transposicao: 0, offsetSeg: 0,
      batida: batidaPadrao(4), modoRepeticao: 'ciclo',
    };
    setMusica(aguardando);
    setParteAlvoId(aguardando.partes[0].id);
    setModo('video');
    setSecaoAberta(null);
    setAviso('Analisando a nova música e gerando a progressão dela…');
    try {
      let dados: any = null;
      let ultimoErro: unknown = null;
      for (let tentativa = 0; tentativa < 2 && !dados; tentativa += 1) {
        try {
          const resposta = await askHarmonia({
        message: [
          `Gere um rascunho de cifra para tocar junto com este vídeo do YouTube: https://youtu.be/${videoId}`,
          tituloVideo ? `Título do vídeo: ${tituloVideo}. Canal: ${canal}.` : '',
          'Você não ouve o áudio. Use seu conhecimento da música e songbooks consagrados, como os do Almir Chediak e o Real Book, citando a fonte quando conhecida, sem inventar página nem edição.',
          'Se não conhecer a música com segurança, responda conhecida false e não invente acordes.',
          'Proponha a estrutura completa da música, do começo ao fim, com as partes na ordem e o número de repetições de cada parte, por exemplo introdução 1 vez, verso 2 vezes, refrão 2 vezes, ponte 1 vez, refrão final 2 vezes. Se a música for cíclica, com os mesmos poucos acordes repetindo a música inteira, use modoRepeticao ciclo com um ciclo só.',
          'Se conhecer a música mas não a estrutura completa com segurança, responda estruturaConhecida false e modoRepeticao ciclo com o ciclo principal, sem inventar compassos.',
          'Responda somente com JSON válido, sem texto fora dele, neste formato:',
          '{"conhecida":true,"estruturaConhecida":true,"modoRepeticao":"completa","titulo":"nome da música","tom":"tom estimado","bpm":100,"formula":4,"capo":0,"fonte":"songbook ou referência, quando houver","partes":[{"nome":"Verso","repeticoes":2,"compassos":[{"acorde":"Am","tempos":4}]}]}',
          'Use cifras brasileiras, 7M para sétima maior. Cada compasso com acorde e duração em tempos.',
        ].filter(Boolean).join('\n'),
        history: [],
        nivel: 'iniciante',
        instrumento: 'violao',
        atalho: 'youtube',
      });
          const trecho = resposta.texto.replace(/```json|```/g, '').match(/\{[\s\S]*\}/);
          if (!trecho) throw new Error('sem json');
          dados = JSON.parse(trecho[0]);
        } catch (e) { ultimoErro = e; }
      }
      if (!dados) throw ultimoErro ?? new Error('sem dados');
      if (!dados.conhecida || !Array.isArray(dados.partes) || !dados.partes.length) {
        setAviso('Não conheço essa música com segurança para gerar a cifra sem ouvir o áudio. Envie o áudio dela no botão Analisar áudio da música, monte a progressão no editor ou peça ao professor para conferir com você.');
        setMusica((m) => ({ ...m, partes: [{ id: novoId(), nome: 'Monte a progressão', repeticoes: 1, compassos: [comp('Am', 4), comp('F', 4), comp('C', 4), comp('G', 4)] }] }));
        setModo('video');
        return;
      }
      const formula = [2, 3, 4, 6].includes(dados.formula) ? dados.formula : 4;
      const partes: Parte[] = dados.partes.slice(0, 12).map((p: any) => ({
        id: novoId(),
        nome: String(p.nome ?? 'Parte'),
        repeticoes: Math.min(16, Math.max(1, Number(p.repeticoes) || 1)),
        compassos: (Array.isArray(p.compassos) ? p.compassos : [])
          .filter((c: any) => parseAcorde(String(c.acorde ?? '')))
          .slice(0, 64)
          .map((c: any) => comp(parseAcorde(String(c.acorde))!.cifra, Math.min(12, Math.max(1, Number(c.tempos) || formula)))),
      })).filter((p: Parte) => p.compassos.length);
      if (!partes.length) throw new Error('sem compassos');
      setMusica({
        id: novoId(),
        titulo: String(dados.titulo ?? tituloVideo ?? 'Música do YouTube'),
        bpm: Math.min(240, Math.max(40, Number(dados.bpm) || 90)),
        formula,
        partes,
        videoId,
        videoUrl: link,
        tom: dados.tom ? String(dados.tom) : undefined,
        fonte: dados.fonte ? String(dados.fonte) : undefined,
        capo: Math.min(7, Math.max(0, Number(dados.capo) || 0)),
        transposicao: 0,
        offsetSeg: 0,
        batida: batidaPadrao(formula),
        modoRepeticao: dados.modoRepeticao === 'ciclo' || dados.estruturaConhecida === false ? 'ciclo' : 'completa',
      });
      setParteAlvoId(partes[0].id);
      setModo('video');
      setSecaoAberta(null);
      setAviso(dados.estruturaConhecida === false
        ? 'Rascunho gerado só com o ciclo principal, porque a estrutura completa dessa música eu não conheço com segurança e não vou inventar compassos. Confira os acordes, complete as partes e repetições no editor se quiser a música inteira, e calibre o tempo 1 uma vez. Depois salve a música.'
        : 'Rascunho gerado com a estrutura completa proposta. Confira os acordes e as repetições ouvindo a gravação, corrija o que estiver errado e calibre o tempo 1 uma vez. Depois salve a música.');
    } catch {
      setAviso('Não consegui gerar a cifra dessa música agora, e apaguei a progressão anterior para não misturar as músicas. Toque em Gerar cifra de novo, envie o áudio dela para análise real, ou monte a progressão no editor.');
      setMusica((m) => ({ ...m, partes: [{ id: novoId(), nome: 'Monte a progressão', repeticoes: 1, compassos: [comp('Am', 4), comp('F', 4), comp('C', 4), comp('G', 4)] }] }));
      setModo('video');
      setSecaoAberta(null);
    } finally {
      setGerando(false);
    }
  };


  // Analise real: o aluno envia o audio da musica e o assistente ouve.
  const analisarArquivoAudio = async (arquivo: File) => {
    if (arquivo.size > 10 * 1024 * 1024) {
      setAviso('Esse áudio passou de 10 MB. Envie um trecho menor da música, um ou dois minutos já bastam.');
      return;
    }
    setGerando(true);
    setAviso('Ouvindo o áudio e gerando a progressão dele…');
    void carregarAudioLocal(arquivo);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const leitor = new FileReader();
        leitor.onload = () => resolve(String(leitor.result).split(',')[1] ?? '');
        leitor.onerror = () => reject(new Error('leitura'));
        leitor.readAsDataURL(arquivo);
      });
      const texto = await analisarAudioMusica(base64, arquivo.type || 'audio/mpeg', arquivo.name);
      const trecho = texto.replace(/```json|```/g, '').match(/\{[\s\S]*\}/);
      if (!trecho) throw new Error('sem json');
      const dados = JSON.parse(trecho[0]);
      const formula = [2, 3, 4, 6].includes(dados.formula) ? dados.formula : 4;
      const partes: Parte[] = (Array.isArray(dados.partes) ? dados.partes : []).slice(0, 12).map((pt: any) => ({
        id: novoId(), nome: String(pt.nome ?? 'Parte'),
        repeticoes: Math.min(16, Math.max(1, Number(pt.repeticoes) || 1)),
        compassos: (Array.isArray(pt.compassos) ? pt.compassos : [])
          .filter((c: any) => parseAcorde(String(c.acorde ?? '')))
          .slice(0, 64)
          .map((c: any) => comp(parseAcorde(String(c.acorde))!.cifra, Math.min(12, Math.max(1, Number(c.tempos) || formula)))),
      })).filter((pt: Parte) => pt.compassos.length);
      if (!partes.length) throw new Error('sem compassos');
      setMusica((m) => ({
        ...m, id: novoId(),
        titulo: String(dados.titulo ?? arquivo.name.replace(/\.[^.]+$/, '')),
        bpm: Math.min(240, Math.max(40, Number(dados.bpm) || m.bpm)),
        formula, partes,
        tom: dados.tom ? String(dados.tom) : undefined,
        fonte: 'Análise do áudio enviado',
        capo: Math.min(7, Math.max(0, Number(dados.capo) || 0)),
        transposicao: 0, offsetSeg: 0, batida: batidaPadrao(formula),
        modoRepeticao: dados.modoRepeticao === 'ciclo' || dados.estruturaConhecida === false ? 'ciclo' : 'completa',
      }));
      setParteAlvoId(partes[0].id);
      setSecaoAberta(null);
      setAviso('Progressão gerada ouvindo o áudio que você enviou. Confira tocando junto, corrija o que precisar e calibre o tempo 1. Depois salve a música.');
    } catch (e: any) {
      setAviso(e?.message ?? 'Não consegui analisar esse áudio agora. Tente um trecho mais curto e limpo.');
    } finally {
      setGerando(false);
    }
  };


  const carregarAudioLocal = async (arquivo: File) => {
    setDetectandoBatidas(true);
    setAviso('Detectando as batidas do áudio no seu aparelho…');
    try {
      const mapa = await detectarBatidas(arquivo);
      if (audioLocalUrl) URL.revokeObjectURL(audioLocalUrl);
      setAudioLocalUrl(URL.createObjectURL(arquivo));
      setAudioLocalNome(arquivo.name);
      setMapaBatidas(mapa);
      setDeslocamentoAudio(0);
      setPosAudioSeg(0);
      setModo('audio');
      setMusica((m) => ({ ...m, bpm: mapa.bpmMedio || m.bpm }));
      setAviso(`Batidas detectadas: ${mapa.batidasSeg.length} tempos, cerca de ${mapa.bpmMedio} BPM. Toque em Tocar com o áudio e marque o tempo 1 no primeiro acorde.`);
    } catch {
      setAviso('Não consegui detectar as batidas desse áudio. Tente outro arquivo, MP3 ou M4A.');
    } finally {
      setDetectandoBatidas(false);
    }
  };
  useEffect(() => {
    if (!tocandoAudio) return;
    let raf = 0;
    const passo = () => {
      if (audioLocalRef.current) setPosAudioSeg(audioLocalRef.current.currentTime);
      raf = requestAnimationFrame(passo);
    };
    raf = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(raf);
  }, [tocandoAudio]);
  const tocarAudioLocal = () => {
    const el = audioLocalRef.current;
    if (!el) return;
    if (tocandoAudio) { el.pause(); setTocandoAudio(false); }
    else { void el.play(); setTocandoAudio(true); }
  };
  const marcarTempo1Audio = () => {
    setDeslocamentoAudio(posAudioSeg - (mapaBatidas?.batidasSeg[0] ?? 0));
    setMarcadoEm(posAudioSeg);
    setAviso('Tempo 1 alinhado ao mapa de batidas. A grade acompanha a gravação, mesmo se o andamento variar.');
  };

  const cifraAtual = itemAtual ? transporCifra(itemAtual.compasso.acorde, musica.transposicao) : '';
  const cifraProxima = itemProximo ? transporCifra(itemProximo.compasso.acorde, musica.transposicao) : '';
  const infoAtual = cifraAtual ? parseAcorde(cifraAtual) : null;
  const infoProxima = cifraProxima ? parseAcorde(cifraProxima) : null;
  const formaAtual = cifraAtual ? transporCifra(cifraAtual, -musica.capo) : '';
  const formaProxima = cifraProxima ? transporCifra(cifraProxima, -musica.capo) : '';
  // Audicao curta do padrao no acorde atual, dois compassos, para o aluno
  // ouvir a levada antes de tocar junto. Nao mexe no video nem na grade.
  const ouvirPadrao = async () => {
    if (ouvindoPadrao) {
      audicaoPadraoRef.current += 1;
      setOuvindoPadrao(false);
      pararTudo();
      return;
    }
    if (!infoAtual || tocandoApp) return;
    const token = audicaoPadraoRef.current + 1;
    audicaoPadraoRef.current = token;
    pararTudo();
    setOuvindoPadrao(true);
    const midis = midisDoAcorde(infoAtual);
    await prepararAmostrasBatida([midis], instrumento);
    if (audicaoPadraoRef.current !== token) return;
    const subSeg = segPorTempo / 2;
    const totalSubs = musica.batida.length * 2;
    for (let sub = 0; sub < totalSubs; sub++) {
      const indicePadrao = sub % musica.batida.length;
      const tipo = musica.batida[indicePadrao];
      if (tipo === 'pausa') continue;
      const intensidade = indicePadrao === 0 ? 1
        : indicePadrao === musica.formula ? 0.88
        : indicePadrao % 2 === 0 ? 0.78 : 0.66;
      void tocarBatida(midis, instrumento, tipo, {
        atrasoSeg: 0.06 + sub * subSeg,
        duracaoSeg: subSeg * 2.8,
        intensidade,
        direcaoFantasma: indicePadrao % 2 === 0 ? 'baixo' : 'cima',
      });
    }
    window.setTimeout(() => {
      if (audicaoPadraoRef.current === token) setOuvindoPadrao(false);
    }, (0.06 + totalSubs * subSeg + 0.4) * 1000);
  };

  const posAtualTempos = modo === 'video' ? posTemposVideo : modo === 'audio' ? posTemposAudio : posTempos;
  const posAtualNoCiclo = posAtualTempos - cicloAtual * totalTempos;
  const subdivisaoAtual = ((Math.floor(posAtualTempos * 2) % musica.batida.length) + musica.batida.length) % musica.batida.length;
  const tocando = modo === 'video' ? tocandoVideo : modo === 'audio' ? tocandoAudio : tocandoApp;
  const encerrada = modoRepeticao === 'completa' && totalTempos > 0 && posAtualTempos >= totalTempos;

  // ---- Faixa de compassos que caminha junto ----
  // A faixa rola sozinha mantendo o marcador de posicao perto do centro.
  // Se o aluno rolar com o dedo, o acompanhamento pausa por alguns
  // segundos e depois retoma, sem lutar com o toque dele.
  const faixaRef = useRef<HTMLDivElement | null>(null);
  const compassoRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const pausaManualAteRef = useRef(0);
  const [seguindo, setSeguindo] = useState(true);

  const fracaoNoCompasso = itemAtual
    ? Math.min(1, Math.max(0, (posAtualNoCiclo - itemAtual.inicioTempos) / Math.max(1, itemAtual.compasso.tempos)))
    : 0;

  const centrarMarcador = useCallback((suave: boolean) => {
    const faixa = faixaRef.current;
    const el = compassoRefs.current[absIdxAtual];
    if (!faixa || !el || absIdxAtual < 0) return;
    const alvo = el.offsetLeft + el.offsetWidth * fracaoNoCompasso - faixa.clientWidth / 2;
    const maximo = faixa.scrollWidth - faixa.clientWidth;
    faixa.scrollTo({ left: Math.min(Math.max(0, alvo), Math.max(0, maximo)), behavior: suave ? 'smooth' : 'auto' });
  }, [absIdxAtual, fracaoNoCompasso]);

  // Caminhada continua: a cada avanco da posicao, a faixa acompanha.
  useEffect(() => {
    if (!tocando || absIdxAtual < 0) return;
    if (Date.now() < pausaManualAteRef.current) return;
    centrarMarcador(false);
  }, [posAtualTempos, tocando, absIdxAtual, centrarMarcador]);

  // Ao buscar clicando num compasso, pausar ou retomar, recentra suave.
  useEffect(() => {
    if (absIdxAtual < 0 || Date.now() < pausaManualAteRef.current) return;
    centrarMarcador(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [absIdxAtual, modo]);

  // Retoma o acompanhamento depois da pausa manual.
  useEffect(() => {
    if (seguindo) return;
    const id = setInterval(() => {
      if (Date.now() >= pausaManualAteRef.current) {
        setSeguindo(true);
        centrarMarcador(true);
      }
    }, 500);
    return () => clearInterval(id);
  }, [seguindo, centrarMarcador]);

  // A faixa mostra os ciclos repetidos de forma continua. Novos ciclos
  // sao acrescentados no fim conforme a musica avanca, sem salto visual
  // ao virar o ciclo, e o marcador continua perto do centro.
  const ciclosNaFaixa = modoRepeticao === 'ciclo' ? Math.max(4, cicloAtual + 3) : 1;
  const celulas = useMemo(() => {
    const lista: Array<{ absIdx: number; idx: number; ciclo: number; item: typeof itens[number] }> = [];
    for (let ciclo = 0; ciclo < ciclosNaFaixa; ciclo += 1) {
      itens.forEach((item, idx) => lista.push({ absIdx: ciclo * itens.length + idx, idx, ciclo, item }));
    }
    return lista;
  }, [itens, ciclosNaFaixa]);

  const pausarAcompanhamento = () => {
    pausaManualAteRef.current = Date.now() + 4000;
    setSeguindo(false);
  };
  const voltarAoCompassoAtual = () => {
    pausaManualAteRef.current = 0;
    setSeguindo(true);
    centrarMarcador(true);
  };

  // Marcar o tempo 1 sem pausar o video: registra o segundo exato do
  // video neste instante como tempo 1 do compasso atual, a grade se
  // reposiciona na hora e o som continua. Botao grande ao lado do play,
  // para alcancar com o polegar sem rolar a tela.
  const marcarTempo1 = () => {
    const base = itemAtual ? (cicloAtual * totalTempos + itemAtual.inicioTempos) * segPorTempo : 0;
    const novoOffset = Math.round((posVideo - base) * 100) / 100;
    setMusica((m) => ({ ...m, offsetSeg: novoOffset }));
    setMarcadoEm(posVideo);
    setAviso(`Tempo 1 marcado em ${formatarTempo(posVideo)} do vídeo, sem pausar. Salve a música ou publique na biblioteca para guardar a calibração.`);
    window.setTimeout(() => setMarcadoEm(null), 2500);
  };
  const ajustarOffset = (d: number) =>
    setMusica((m) => ({ ...m, offsetSeg: Math.round((m.offsetSeg + d) * 100) / 100 }));

  const botao = 'rounded-xl px-3 py-2 text-sm font-semibold transition';
  const campo = 'rounded-xl bg-white/5 border border-white/10 px-3 py-2 text-sm text-white outline-none focus:border-brand-vibe';

  const salvarEdicaoAtual = () => {
    if (!itemAtual || !editandoId) return;
    const info = parseAcorde(edicaoTexto);
    if (!info) { setAviso('Não reconheci esse acorde. Exemplo: Bm, A, E, G7, C7M.'); return; }
    editarCompasso(itemAtual.parte.id, editandoId, { acorde: transporCifra(info.cifra, -musica.transposicao) });
    setEditandoId(null);
    setAviso('Acorde corrigido e guardado na música. Toque em Salvar música para manter no aparelho.');
  };


  const cabecalhoSecao = (
    id: 'musicas' | 'batida' | 'acordes' | 'ajustes' | 'editar',
    titulo: string,
    descricao: string,
  ) => (
    <button
      onClick={() => setSecaoAberta((atual) => atual === id ? null : id)}
      aria-expanded={secaoAberta === id}
      className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 text-left transition ${secaoAberta === id ? 'border-brand-vibe/60 bg-brand-vibe/10' : 'border-white/10 bg-white/5'}`}
    >
      <span className="min-w-0">
        <span className="block text-base font-bold text-white">{titulo}</span>
        <span className="block truncate text-xs text-gray-400">{descricao}</span>
      </span>
      <span className="shrink-0 text-xl font-black text-white" aria-hidden="true">{secaoAberta === id ? '▾' : '▸'}</span>
    </button>
  );

  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-white">Tocar junto</h2>
          <p className="truncate text-sm text-gray-300">
            {musica.titulo}{musica.artista ? `, ${musica.artista}` : ''}
          </p>
        </div>
        <p className="shrink-0 text-xs text-gray-400">
          {musica.bpm} BPM{musica.capo > 0 ? ` · capo ${musica.capo}` : ''}
        </p>
      </div>

      <div className="space-y-2">
        {cabecalhoSecao('musicas', 'Repertório', 'Escolher ou adicionar uma música')}
        {secaoAberta === 'musicas' && (
          <div className="space-y-3">
      {/* Biblioteca calibrada compartilhada da academia */}
      <div className="rounded-2xl border border-white/10 bg-white/5 p-3 space-y-2">
        <p className="text-sm font-semibold text-white">Biblioteca da academia</p>
        <div className="space-y-1.5">
          {bibliotecaFiltrada.map((b) => (
            <button key={b.id} onClick={() => abrirDaBiblioteca(b)}
              className="flex w-full items-center justify-between gap-2 rounded-xl bg-white/5 px-3 py-2.5 text-left transition hover:bg-white/10">
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-white">
                  {b.titulo}{b.artista ? `, ${b.artista}` : ''}
                </span>
                <span className="block text-xs text-gray-400">
                  {b.modoRepeticao === 'ciclo' ? 'Repetir o ciclo' : 'Música completa'} · {b.bpm} BPM
                  {b.capo > 0 ? ` · capo casa ${b.capo}` : ''}
                  {b.calibradoPorNome ? ` · calibrada por ${b.calibradoPorNome}` : ''}
                </span>
              </span>
              <span className="shrink-0 rounded-full bg-brand-gradient px-3 py-1 text-xs font-bold text-white">Tocar</span>
            </button>
          ))}
          {bibliotecaFiltrada.length === 0 && (
            <p className="text-xs text-gray-400">Nenhuma música encontrada com essa busca.</p>
          )}
        </div>
        {papelBiblioteca?.podePublicar ? (
          <button onClick={publicarBiblioteca} disabled={publicando}
            className="w-full rounded-xl border border-brand-vibe/50 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
            {publicando ? 'Publicando…' : musica.bibliotecaId
              ? 'Atualizar esta música na biblioteca'
              : 'Publicar esta música calibrada na biblioteca'}
          </button>
        ) : null}
      </div>

      <div className="rounded-2xl border border-white/10 bg-white/5 p-3 space-y-2">
        <label className="text-sm font-semibold text-white" htmlFor="busca-youtube-tocar">Nova música</label>
        <div className="flex gap-2">
          <input id="busca-youtube-tocar" value={buscaYoutube} onChange={(e) => setBuscaYoutube(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void buscarNoYoutube(); }}
            placeholder="Buscar no YouTube ou colar o link" className={`${campo} min-w-0 flex-1`} aria-label="Buscar música no YouTube" />
          <button onClick={() => void buscarNoYoutube()} disabled={buscandoYoutube || gerando}
            className={`${botao} shrink-0 bg-brand-gradient text-white disabled:opacity-50`}>
            {buscandoYoutube || gerando ? '…' : 'Ir'}
          </button>
        </div>
        {erroBuscaYoutube && <p className="text-xs leading-relaxed text-amber-200/90">{erroBuscaYoutube}</p>}
        {resultadosYoutube.length > 0 && (
          <div className="space-y-1.5">
            {resultadosYoutube.map((r) => (
              <button key={r.videoId} onClick={() => usarResultadoYoutube(r)} disabled={gerando}
                className="flex w-full items-center gap-3 rounded-xl bg-white/5 px-2.5 py-2 text-left transition hover:bg-white/10 disabled:opacity-50">
                {r.miniatura
                  ? <img src={r.miniatura} alt="" className="h-12 w-20 shrink-0 rounded-lg object-cover" loading="lazy" />
                  : <span className="flex h-12 w-20 shrink-0 items-center justify-center rounded-lg bg-white/10 text-lg text-white">▶</span>}
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold leading-snug text-white">{r.titulo}</span>
                  <span className="block truncate text-xs text-gray-400">{r.canal}</span>
                </span>
                <span className="shrink-0 rounded-full bg-brand-gradient px-3 py-1 text-xs font-bold text-white">Usar</span>
              </button>
            ))}
          </div>
        )}
        <label className={`block cursor-pointer text-center text-xs font-semibold text-gray-300 underline ${gerando ? 'pointer-events-none opacity-50' : ''}`}>
          {gerando ? 'Analisando…' : 'Ou enviar o áudio: gera a cifra e toca aqui'}
          <input type="file" accept="audio/*" className="hidden" disabled={gerando}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void analisarArquivoAudio(f); }} />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input value={musica.titulo} onChange={(e) => setMusica((m) => ({ ...m, titulo: e.target.value }))}
          className={`${campo} min-w-[180px] flex-1 font-semibold`} aria-label="Nome da música" />
        <button onClick={salvarMusica} className={`${botao} bg-brand-gradient text-white`}>Salvar música</button>
        <button onClick={novaMusica} className={`${botao} bg-white/10 text-white`}>Nova</button>
        {salvas.length > 0 && (
          <select value="" onChange={(e) => abrirSalva(e.target.value)} className={campo} aria-label="Abrir música salva">
            <option value="">Abrir salva…</option>
            {salvas.map((s) => <option key={s.id} value={s.id}>{s.titulo}</option>)}
          </select>
        )}
      </div>
      {(musica.tom || musica.fonte) && (
        <p className="text-xs text-gray-400">
          {musica.tom ? `Tom estimado: ${musica.tom}. ` : ''}
          {musica.fonte ? `Fonte do rascunho: ${musica.fonte}.` : ''}
        </p>
      )}
          </div>
        )}

      </div>

      <div className="flex w-full gap-1 rounded-2xl border border-white/10 bg-[#1A202C] p-1" role="tablist" aria-label="Modo do Tocar junto">
        <button onClick={() => { setModo('app'); }} aria-pressed={modo === 'app'}
          className={`flex-1 rounded-xl py-2.5 text-sm font-semibold ${modo === 'app' ? 'bg-brand-gradient text-white shadow-lg' : 'text-gray-400'}`}>
          Com o app
        </button>
        <button onClick={() => { setModo('video'); pararApp(); }} aria-pressed={modo === 'video'}
          className={`flex-1 rounded-xl py-2.5 text-sm font-semibold ${modo === 'video' ? 'bg-brand-gradient text-white shadow-lg' : 'text-gray-400'}`}>
          Com o vídeo
        </button>
        <button onClick={() => { setModo('audio'); pararApp(); }} aria-pressed={modo === 'audio'}
          className={`flex-1 rounded-xl py-2.5 text-sm font-semibold ${modo === 'audio' ? 'bg-brand-gradient text-white shadow-lg' : 'text-gray-400'}`}>
          Áudio local
        </button>
      </div>

      {aviso && <p className="rounded-xl border border-brand-vibe/40 bg-brand-vibe/10 px-3 py-2 text-sm text-gray-100">{aviso}</p>}

      {modo === 'video' && musica.videoId && (
        <div className="space-y-2">
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-black">
            <iframe
              ref={iframeRef}
              key={musica.videoId}
              title={`Vídeo original: ${musica.titulo}`}
              src={`https://www.youtube-nocookie.com/embed/${musica.videoId}?enablejsapi=1&playsinline=1&rel=0`}
              className="aspect-video w-full"
              allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              onLoad={apertarMao}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={tocarVideo} className="flex-1 rounded-2xl bg-brand-gradient px-4 py-3.5 text-base font-bold text-white shadow-lg">
              {tocandoVideo ? 'Pausar vídeo e compassos' : 'Tocar com o vídeo'}
            </button>
            <button onClick={marcarTempo1} aria-live="polite"
              className={`rounded-2xl px-4 py-3.5 text-base font-bold text-white shadow-lg transition ${marcadoEm !== null ? 'bg-emerald-500' : 'bg-white/10 border border-brand-vibe/60'}`}>
              {marcadoEm !== null ? `Tempo 1 ✓ ${formatarTempo(marcadoEm)}` : 'Marcar tempo 1'}
            </button>
            {tocandoVideo && !somConfirmado && (
              <button onClick={() => { liberarSom(); [300, 900].forEach((ms) => setTimeout(liberarSom, ms)); setDiagnostico('Som liberado por aqui. Se ainda estiver mudo, toque no alto-falante dentro do vídeo.'); }}
                className="rounded-2xl bg-amber-400 px-4 py-3.5 text-base font-bold text-black">
                Ativar o som
              </button>
            )}
          </div>
        </div>
      )}
      {modo === 'video' && !musica.videoId && (
        <p className="rounded-xl bg-white/5 px-3 py-3 text-sm text-gray-300">Abra o menu Músicas aqui embaixo e cole o link do YouTube para carregar o vídeo.</p>
      )}


      {modo === 'audio' && (
        <div className="space-y-2 rounded-2xl border border-white/10 bg-white/5 p-3">
          <label className={`${botao} block cursor-pointer bg-white/10 text-center text-white ${detectandoBatidas ? 'pointer-events-none opacity-50' : ''}`}>
            {detectandoBatidas ? 'Detectando batidas…' : audioLocalNome ? `Trocar áudio: ${audioLocalNome}` : 'Escolher áudio da música (MP3, M4A…)'}
            <input type="file" accept="audio/*" className="hidden" disabled={detectandoBatidas}
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void carregarAudioLocal(f); }} />
          </label>
          {audioLocalUrl && (
            <>
              <audio ref={audioLocalRef} src={audioLocalUrl} preload="auto"
                onTimeUpdate={(e) => setPosAudioSeg(e.currentTarget.currentTime)}
                onLoadedMetadata={(e) => setDuracaoAudioSeg(e.currentTarget.duration || 0)}
                onPlay={() => setTocandoAudio(true)}
                onPause={() => setTocandoAudio(false)}
                onEnded={() => setTocandoAudio(false)} />

              <div className="flex items-center gap-2">
                <span className="w-10 text-right text-xs text-gray-400">{formatarTempo(posAudioSeg)}</span>
                <input type="range" min={0} max={Math.max(1, duracaoAudioSeg || mapaBatidas?.duracaoSeg || 1)} step={0.1}
                  value={Math.min(posAudioSeg, duracaoAudioSeg || mapaBatidas?.duracaoSeg || posAudioSeg)}
                  className="min-w-0 flex-1 accent-[#FF00BC]" aria-label="Avançar ou voltar a música"
                  onChange={(e) => {
                    const destino = Number(e.target.value);
                    if (audioLocalRef.current) audioLocalRef.current.currentTime = destino;
                    setPosAudioSeg(destino);
                  }} />
                <span className="w-10 text-xs text-gray-400">{formatarTempo(duracaoAudioSeg || mapaBatidas?.duracaoSeg || 0)}</span>
              </div>
              <div className="flex justify-center gap-2">
                {[-10, -5, 5, 10].map((d) => (
                  <button key={d} className={`${botao} bg-white/10 text-white`}
                    onClick={() => {
                      const destino = Math.max(0, Math.min(duracaoAudioSeg || posAudioSeg, posAudioSeg + d));
                      if (audioLocalRef.current) audioLocalRef.current.currentTime = destino;
                      setPosAudioSeg(destino);
                    }}>
                    {d > 0 ? `+${d}s` : `${d}s`}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button onClick={tocarAudioLocal} className="flex-1 rounded-2xl bg-brand-gradient px-4 py-3.5 text-base font-bold text-white shadow-lg">
                  {tocandoAudio ? 'Pausar áudio e compassos' : 'Tocar com o áudio'}
                </button>
                <button onClick={marcarTempo1Audio} aria-live="polite"
                  className={`rounded-2xl px-4 py-3.5 text-base font-bold text-white shadow-lg transition ${marcadoEm !== null ? 'bg-emerald-500' : 'bg-white/10 border border-brand-vibe/60'}`}>
                  Marcar tempo 1
                </button>
              </div>
              <div className="flex gap-1 rounded-2xl border border-white/10 bg-[#1A202C] p-1" role="tablist" aria-label="Sincronia do áudio local">
                <button onClick={() => setSincroniaAudio('auto')} aria-pressed={sincroniaAudio === 'auto'}
                  className={`flex-1 rounded-xl py-2 text-sm font-semibold ${sincroniaAudio === 'auto' ? 'bg-brand-gradient text-white' : 'text-gray-400'}`}>
                  Automática (batidas)
                </button>
                <button onClick={() => setSincroniaAudio('fixo')} aria-pressed={sincroniaAudio === 'fixo'}
                  className={`flex-1 rounded-xl py-2 text-sm font-semibold ${sincroniaAudio === 'fixo' ? 'bg-brand-gradient text-white' : 'text-gray-400'}`}>
                  BPM fixo
                </button>
              </div>
              {mapaBatidas && (
                <p className="text-center text-xs text-gray-400">
                  {mapaBatidas.batidasSeg.length} batidas detectadas · cerca de {mapaBatidas.bpmMedio} BPM · {formatarTempo(posAudioSeg)}
                </p>
              )}
            </>
          )}
        </div>
      )}

        {modo === 'app' && (
          <div className="space-y-2">
            <div className="flex gap-2">
              <button onClick={tocarApp} className="flex-1 rounded-2xl bg-brand-gradient px-4 py-3.5 text-base font-bold text-white shadow-lg">
                {tocandoApp ? 'Pausar' : posTempos < 0 ? 'Contando…' : 'Tocar junto'}
              </button>
              <button onClick={pararApp} className="rounded-2xl bg-white/10 px-4 py-3.5 font-bold text-white">Parar</button>
            </div>
            {posTempos < 0 && tocandoApp && (
              <p className="text-center text-3xl font-black text-white">{Math.ceil(-posTempos)}</p>
            )}
            <input type="range" min={0} max={Math.max(1, totalTempos)} step={0.1} value={Math.max(0, posAppNoCiclo)}
              className="w-full accent-[#FF00BC]" aria-label="Posição na música"
              onChange={(e) => { const v = cicloDe(posTempos) * totalTempos + Number(e.target.value); setPosTempos(v); inicioAppRef.current = { real: performance.now(), pos: v }; ultimoCompassoRef.current = -1; ultimaSubAgendadaRef.current = -999; pararTudo(); }} />          </div>
        )}

      {/* Faixa de compassos estilo play along */}
      <div className="space-y-2">
        <div className="flex items-end justify-between gap-2">
          <div>
            <p className="text-xs uppercase tracking-wide text-gray-400">{itemAtual ? itemAtual.parte.nome : 'Pronto para tocar'}</p>
            <button
              onClick={() => { if (itemAtual) { setEditandoId(itemAtual.compasso.id); setEdicaoTexto(cifraAtual); } }}
              className="text-4xl font-black text-white" title="Toque para corrigir o acorde atual sem parar a música">
              {cifraAtual || '—'}
            </button>
            {musica.capo > 0 && cifraAtual && (
              <p className="text-xs text-gray-400">Soa {cifraAtual}, forma de {formaAtual}, capotraste casa {musica.capo}</p>
            )}
          </div>
          <div className="text-right">
            <p className="text-xs uppercase tracking-wide text-gray-400">Próximo</p>
            <p className="text-2xl font-bold text-gray-300">{cifraProxima || '—'}</p>
          </div>
        </div>

        {editandoId && itemAtual && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-brand-vibe/40 bg-brand-vibe/10 p-2">
            <span className="text-sm text-gray-100">Corrigir acorde atual:</span>
            <input value={edicaoTexto} onChange={(e) => setEdicaoTexto(e.target.value)} className={`${campo} w-28`} autoFocus />
            <button onClick={salvarEdicaoAtual} className={`${botao} bg-brand-gradient text-white`}>Salvar correção</button>
            <button onClick={() => setEditandoId(null)} className={`${botao} bg-white/10 text-white`}>Cancelar</button>
            <span className="text-xs text-gray-400">A música continua tocando enquanto corrige.</span>
          </div>
        )}


        {/* Batida junto dos compassos: o aluno ve acorde e mao no mesmo lugar */}
        <div aria-label="Batida da música">
          <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${Math.max(1, musica.batida.length)}, minmax(0, 1fr))` }}>
            {musica.batida.map((b, i) => (
              <div key={i} className="min-w-0 text-center">
                <div className={`flex h-11 w-full items-center justify-center rounded-xl font-black transition ${b === 'fantasma' ? (musica.batida.length > 8 ? 'text-sm' : 'text-lg') : (musica.batida.length > 8 ? 'text-xl' : 'text-2xl')} ${tocando && i === subdivisaoAtual ? 'bg-brand-gradient text-white scale-110 shadow-lg' : b === 'fantasma' ? 'bg-white/10 text-amber-200' : 'bg-white/5 text-gray-200'}`}>
                  {b === 'baixo' ? '↓' : b === 'cima' ? '↑' : b === 'fantasma' ? (i % 2 === 0 ? 'x↓' : 'x↑') : '·'}
                </div>
                <p className={`mt-0.5 text-[10px] font-bold ${tocando && i === subdivisaoAtual ? 'text-white' : 'text-gray-500'}`}>
                  {i % 2 === 0 ? String(i / 2 + 1) : 'e'}
                </p>
              </div>
            ))}
          </div>
          <p className="text-center text-[11px] text-gray-500">Batida: ↓ desce · ↑ sobe · x fantasma · · pausa</p>
        </div>

        <div className="relative">
          <div
            ref={faixaRef}
            className="flex gap-1.5 overflow-x-auto pb-2"
            aria-label="Compassos da música"
            onTouchStart={pausarAcompanhamento}
            onWheel={pausarAcompanhamento}
            onPointerDown={(e) => { if (e.pointerType === 'mouse') pausarAcompanhamento(); }}
          >
            {celulas.map(({ absIdx, idx, ciclo, item }) => {
              const ativo = absIdx === absIdxAtual && tocando;
              const proximo = absIdx === absIdxAtual + 1 && tocando;
              const cifra = transporCifra(item.compasso.acorde, musica.transposicao);
              const fracao = absIdx === absIdxAtual ? fracaoNoCompasso : 0;
              return (
                <button
                  key={`${ciclo}-${item.compasso.id}`}
                  ref={(el) => { compassoRefs.current[absIdx] = el; }}
                  onClick={() => {
                    voltarAoCompassoAtual();
                    if (modo === 'video') buscarVideo(inicioSegItem(idx, ciclo));
                    else { const destino = ciclo * totalTempos + item.inicioTempos; setPosTempos(destino); inicioAppRef.current = { real: performance.now(), pos: destino }; ultimoCompassoRef.current = -1; ultimaSubAgendadaRef.current = -999; pararTudo(); }
                  }}
                  className={`relative min-w-[76px] shrink-0 overflow-hidden rounded-xl border px-2 py-2 text-left transition ${ativo ? 'border-white bg-brand-gradient text-white shadow-lg scale-[1.03]' : proximo ? 'border-brand-vibe/70 bg-white/10 text-gray-100' : 'border-white/10 bg-white/5 text-gray-200'}`}
                  title={modo === 'video' ? 'Toque para pular o vídeo para este compasso' : 'Toque para ir a este compasso'}
                >
                  {absIdx === absIdxAtual && (tocando || posAtualTempos > 0) && (
                    <>
                      <span className="pointer-events-none absolute inset-y-0 left-0 bg-white/25" style={{ width: `${fracao * 100}%` }} aria-hidden="true" />
                      <span className="pointer-events-none absolute inset-y-0 w-[3px] -translate-x-1/2 bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]" style={{ left: `${fracao * 100}%` }} aria-hidden="true" />
                    </>
                  )}
                  <span className="relative block text-[10px] uppercase tracking-wide opacity-70">{item.parte.nome}{item.repeticao > 0 ? ` ${item.repeticao + 1}ª vez` : ''} · {item.compIdx + 1}{ciclo > 0 ? ` · ${ciclo + 1}ª volta` : ''}</span>
                  <span className="relative block text-xl font-black leading-tight">{cifra}</span>
                  <span className="relative mt-1 flex gap-1">
                    {Array.from({ length: item.compasso.tempos }, (_, t) => (
                      <span key={t} className={`h-2.5 w-1 -skew-x-12 rounded-sm ${ativo && Math.floor(posAtualNoCiclo - item.inicioTempos) === t ? 'bg-white' : 'bg-white/30'}`} />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
          {tocando && !seguindo && (
            <button
              onClick={voltarAoCompassoAtual}
              className="absolute bottom-3 right-1 rounded-full bg-brand-gradient px-3 py-1.5 text-xs font-bold text-white shadow-lg"
            >
              Voltar ao compasso atual
            </button>
          )}
        </div>
        {encerrada && (
          <p className="rounded-xl border border-brand-vibe/40 bg-brand-vibe/10 px-3 py-2 text-sm font-semibold text-gray-100">
            Música encerrada: a grade chegou ao último compasso e parou aqui, sem repetir sozinha. Toque num compasso para voltar ou troque para Repetir o ciclo se a música for cíclica.
          </p>
        )}
      </div>

      <div className="space-y-2">
        <p className="text-base font-bold text-white">Acordes</p>
        <div className="grid grid-cols-2 gap-3">
          {[{ titulo: 'Acorde atual', cifra: cifraAtual, forma: formaAtual, info: infoAtual },
            { titulo: 'Próximo acorde', cifra: cifraProxima, forma: formaProxima, info: infoProxima }].map((d) => (
            <div key={d.titulo} className="rounded-2xl border border-white/10 bg-white/5 p-3 text-center">
              <p className="text-xs uppercase tracking-wide text-gray-400">{d.titulo}</p>
              <p className="text-2xl font-black text-white">{d.cifra || '—'}</p>
              {musica.capo > 0 && d.cifra && <p className="text-[11px] text-gray-400">forma de {d.forma}, capo {musica.capo}</p>}
              {d.info && instrumento === 'violao' && <MiniDiagrama acorde={parseAcorde(d.forma) ?? d.info} capo={musica.capo} />}
              {d.info && instrumento === 'piano' && (
                <TecladoPiano notasTocadas={midisDoAcorde(d.info).map((midi) => ({ midi }))} comZoom={false} altura={96} oitavas={2} />
              )}
            </div>
          ))}
        </div>

      </div>

      <div className="space-y-2">
        {cabecalhoSecao('batida', 'Batida (strumming)', 'Trocar o padrão e ouvir a levada')}
        {secaoAberta === 'batida' && (
        <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-white">Padrão de batida</p>
            <div className="flex flex-wrap gap-1.5">
              <button className={`${botao} bg-white/10 text-gray-200`} onClick={() => setMusica((m) => ({ ...m, batida: Array.from({ length: m.formula * 2 }, (_, i) => i % 2 === 0 ? 'baixo' : 'pausa') }))}>Só baixo</button>
              <button className={`${botao} bg-white/10 text-gray-200`} onClick={() => setMusica((m) => ({ ...m, batida: Array.from({ length: m.formula * 2 }, (_, i) => i % 2 === 0 ? 'baixo' : 'cima') }))}>Baixo e cima</button>
              <button className={`${botao} bg-white/10 text-gray-200`} onClick={() => setMusica((m) => ({ ...m, batida: batidaPadrao(m.formula) }))}>Padrão pop</button>
              <button className={`${botao} bg-white/10 text-gray-200`} onClick={() => setMusica((m) => ({ ...m, batida: batidaComFantasmas(m.formula) }))}>Com fantasmas</button>
              <button className={`${botao} bg-white/10 text-gray-200`} onClick={() => setMusica((m) => ({ ...m, batida: batidaBalada(m.formula) }))}>Balada</button>
              <button className={`${botao} ${ouvindoPadrao ? 'bg-brand-gradient text-white' : 'bg-white/10 text-gray-200'}`} onClick={() => void ouvirPadrao()} disabled={tocandoApp}>
                {ouvindoPadrao ? 'Parar' : 'Ouvir o padrão'}
              </button>
            </div>
          </div>
          <div className="mt-2 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${Math.max(1, musica.batida.length)}, minmax(0, 1fr))` }}>
            {musica.batida.map((b, i) => (
              <button
                key={i}
                aria-label={`Batida ${i + 1}: ${ROTULO_BATIDA[b]}. Toque para trocar.`}
                title={ROTULO_BATIDA[b]}
                onClick={() => setMusica((m) => ({ ...m, batida: m.batida.map((x, j) => j === i ? proximaBatida(x) : x) }))}
                className={`flex h-12 w-full min-w-0 items-center justify-center rounded-xl px-0 font-black transition ${b === 'fantasma' ? (musica.batida.length > 8 ? 'text-sm' : 'text-lg') : (musica.batida.length > 8 ? 'text-xl' : 'text-2xl')} ${tocando && i === subdivisaoAtual ? 'bg-brand-gradient text-white scale-110 shadow-lg' : b === 'fantasma' ? 'bg-white/10 text-amber-200' : 'bg-white/5 text-gray-300'}`}
              >
                {b === 'baixo' ? '↓' : b === 'cima' ? '↑' : b === 'fantasma' ? (i % 2 === 0 ? 'x↓' : 'x↑') : '·'}
              </button>
            ))}
          </div>
          <p className="mt-1 text-xs text-gray-400">
            Toque numa casa para trocar: ↓ mão desce, ↑ mão sobe, x fantasma abafada, · pausa.
            A mão continua alternando mesmo na pausa e na fantasma. No acompanhamento do app,
            cada casa toca no seu tempo, com a descida cheia, a subida mais leve e a fantasma percussiva.
          </p>
        </div>
        )}

        {cabecalhoSecao('editar', 'Editar a música', 'Partes, refrão e acordes de cada compasso')}
        {secaoAberta === 'editar' && (
      <div className="rounded-2xl border border-white/10 bg-white/5 p-3 space-y-3">
        <p className="text-sm font-semibold text-white">Editor da progressão</p>
        <div className="flex flex-wrap gap-2">
          <input value={progressaoTexto} onChange={(e) => setProgressaoTexto(e.target.value)}
            placeholder="Digite a progressão, ex.: Am C D F" className={`${campo} flex-1 min-w-[200px]`} />
          <select value={parteAlvoId} onChange={(e) => setParteAlvoId(e.target.value)} className={campo} aria-label="Parte que recebe a progressão">
            {musica.partes.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
          <button onClick={aplicarProgressao} className={`${botao} bg-brand-gradient text-white`}>Aplicar</button>
        </div>

        {musica.partes.map((parte, parteIdx) => (
          <div key={parte.id} className="rounded-xl border border-white/10 bg-black/20 p-2.5 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <input value={parte.nome} aria-label="Nome da parte" className={`${campo} w-36 font-semibold`}
                onChange={(e) => atualizar((m) => ({ ...m, partes: m.partes.map((p) => p.id === parte.id ? { ...p, nome: e.target.value } : p) }))} />
              <button className={`${botao} bg-white/10 text-gray-200`} disabled={parteIdx === 0}
                onClick={() => atualizar((m) => { const ps = [...m.partes]; [ps[parteIdx - 1], ps[parteIdx]] = [ps[parteIdx], ps[parteIdx - 1]]; return { ...m, partes: ps }; })}>↑ Parte</button>
              <button className={`${botao} bg-white/10 text-gray-200`} disabled={parteIdx === musica.partes.length - 1}
                onClick={() => atualizar((m) => { const ps = [...m.partes]; [ps[parteIdx + 1], ps[parteIdx]] = [ps[parteIdx], ps[parteIdx + 1]]; return { ...m, partes: ps }; })}>↓ Parte</button>
              <button className={`${botao} bg-white/10 text-gray-200`}
                onClick={() => atualizar((m) => ({ ...m, partes: [...m.partes.slice(0, parteIdx + 1), { id: novoId(), nome: `${parte.nome} (cópia)`, compassos: parte.compassos.map((c) => ({ ...c, id: novoId() })) }, ...m.partes.slice(parteIdx + 1)] }))}>Duplicar parte</button>
              <button className={`${botao} bg-white/10 text-brand-pink`} disabled={musica.partes.length === 1}
                onClick={() => atualizar((m) => ({ ...m, partes: m.partes.filter((p) => p.id !== parte.id) }))}>Excluir parte</button>
              <span className="flex items-center gap-1.5 text-sm text-gray-200">
                Repetições
                <button aria-label={`Diminuir repetições de ${parte.nome}`} className={`${botao} bg-white/10 px-2 text-white`}
                  onClick={() => atualizar((m) => ({ ...m, partes: m.partes.map((p) => p.id === parte.id ? { ...p, repeticoes: Math.max(1, (p.repeticoes ?? 1) - 1) } : p) }))}>−</button>
                <strong className="min-w-6 text-center text-white">{parte.repeticoes ?? 1}x</strong>
                <button aria-label={`Aumentar repetições de ${parte.nome}`} className={`${botao} bg-white/10 px-2 text-white`}
                  onClick={() => atualizar((m) => ({ ...m, partes: m.partes.map((p) => p.id === parte.id ? { ...p, repeticoes: Math.min(16, (p.repeticoes ?? 1) + 1) } : p) }))}>+</button>
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {parte.compassos.map((c, compIdx) => (
                <div key={c.id} className="rounded-xl border border-white/10 bg-white/5 p-2">
                  <input value={c.acorde} aria-label={`Acorde ${compIdx + 1} de ${parte.nome}`} className={`${campo} w-20 text-center font-bold`}
                    onChange={(e) => editarCompasso(parte.id, c.id, { acorde: e.target.value })} />
                  <div className="mt-1.5 flex items-center justify-center gap-1 text-[11px] text-gray-300">
                    <button aria-label="Diminuir duração" onClick={() => editarCompasso(parte.id, c.id, { tempos: Math.max(1, c.tempos - 1) })}>−</button>
                    <span>{c.tempos} tempos</span>
                    <button aria-label="Aumentar duração" onClick={() => editarCompasso(parte.id, c.id, { tempos: Math.min(12, c.tempos + 1) })}>+</button>
                  </div>
                  <div className="mt-1 flex justify-center gap-1 text-[11px]">
                    <button className="rounded bg-white/10 px-1.5 py-0.5 text-gray-200" disabled={compIdx === 0} aria-label="Mover acorde para trás"
                      onClick={() => atualizar((m) => ({ ...m, partes: m.partes.map((p) => { if (p.id !== parte.id) return p; const cs = [...p.compassos]; [cs[compIdx - 1], cs[compIdx]] = [cs[compIdx], cs[compIdx - 1]]; return { ...p, compassos: cs }; }) }))}>←</button>
                    <button className="rounded bg-white/10 px-1.5 py-0.5 text-gray-200" disabled={compIdx === parte.compassos.length - 1} aria-label="Mover acorde para frente"
                      onClick={() => atualizar((m) => ({ ...m, partes: m.partes.map((p) => { if (p.id !== parte.id) return p; const cs = [...p.compassos]; [cs[compIdx + 1], cs[compIdx]] = [cs[compIdx], cs[compIdx + 1]]; return { ...p, compassos: cs }; }) }))}>→</button>
                    <button className="rounded bg-white/10 px-1.5 py-0.5 text-gray-200" aria-label="Duplicar acorde"
                      onClick={() => atualizar((m) => ({ ...m, partes: m.partes.map((p) => p.id !== parte.id ? p : { ...p, compassos: [...p.compassos.slice(0, compIdx + 1), { ...c, id: novoId() }, ...p.compassos.slice(compIdx + 1)] }) }))}>⧉</button>
                    <button className="rounded bg-white/10 px-1.5 py-0.5 text-brand-pink" aria-label="Excluir acorde" disabled={parte.compassos.length === 1}
                      onClick={() => atualizar((m) => ({ ...m, partes: m.partes.map((p) => p.id !== parte.id ? p : { ...p, compassos: p.compassos.filter((x) => x.id !== c.id) }) }))}>×</button>
                  </div>
                </div>
              ))}
              <button className="rounded-xl border border-dashed border-white/25 px-3 py-2 text-sm font-semibold text-gray-200"
                onClick={() => atualizar((m) => ({ ...m, partes: m.partes.map((p) => p.id !== parte.id ? p : { ...p, compassos: [...p.compassos, comp(p.compassos[p.compassos.length - 1]?.acorde ?? 'C', m.formula)] }) }))}>
                + Acorde
              </button>
            </div>
          </div>
        ))}
        <button className={`${botao} bg-white/10 text-white`}
          onClick={() => atualizar((m) => ({ ...m, partes: [...m.partes, { id: novoId(), nome: `Parte ${m.partes.length + 1}`, compassos: [comp('C', m.formula)] }] }))}>
          + Nova parte
        </button>
      </div>        )}

        {cabecalhoSecao('ajustes', 'Ajustes', 'Velocidade, tom, volume e sincronização')}
        {secaoAberta === 'ajustes' && (
          <div className="space-y-3">
      <div className="rounded-2xl border border-white/10 bg-white/5 p-3 space-y-2">
        <p className="text-sm font-semibold text-white">Como a grade acompanha a música</p>
        <div className="flex w-full gap-1 rounded-2xl border border-white/10 bg-[#1A202C] p-1" role="tablist" aria-label="Modo de repetição da grade">
          <button onClick={() => setMusica((m) => ({ ...m, modoRepeticao: 'ciclo' }))} aria-pressed={modoRepeticao === 'ciclo'}
            className={`flex-1 rounded-xl py-2.5 text-sm font-semibold ${modoRepeticao === 'ciclo' ? 'bg-brand-gradient text-white shadow-lg' : 'text-gray-400'}`}>
            Repetir o ciclo até o fim
          </button>
          <button onClick={() => setMusica((m) => ({ ...m, modoRepeticao: 'completa' }))} aria-pressed={modoRepeticao === 'completa'}
            className={`flex-1 rounded-xl py-2.5 text-sm font-semibold ${modoRepeticao === 'completa' ? 'bg-brand-gradient text-white shadow-lg' : 'text-gray-400'}`}>
            Música completa
          </button>
        </div>
        <p className="text-xs text-gray-400">
          {modoRepeticao === 'ciclo'
            ? 'Para músicas cíclicas, com os mesmos poucos acordes repetindo: a grade repete o ciclo até o fim da gravação.'
            : 'Para músicas com começo, meio e fim: monte todas as partes com repetições no editor e a grade mostra o acorde real de cada momento até o último compasso.'}
        </p>
        <p className="text-xs font-semibold text-gray-200">
          Grade com {itens.length} {itens.length === 1 ? 'compasso' : 'compassos'}
          {modoRepeticao === 'ciclo' ? ' por ciclo' : ' no total'}, duração estimada de {formatarTempo(totalTempos * segPorTempo)} a {musica.bpm} BPM
          {modoRepeticao === 'ciclo' ? ' por volta do ciclo' : ''}.
        </p>
      </div>

            <div className="rounded-2xl border border-white/10 bg-white/5 p-3 space-y-3">
            <div className="flex flex-wrap gap-4 text-sm text-gray-200">
              <label className="flex items-center gap-2"><input type="checkbox" checked={acompanhamento} onChange={(e) => setAcompanhamento(e.target.checked)} className="accent-[#FF00BC]" /> Acompanhamento</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={metronomo} onChange={(e) => setMetronomo(e.target.checked)} className="accent-[#FF00BC]" /> Metrônomo</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={contagem} onChange={(e) => setContagem(e.target.checked)} className="accent-[#FF00BC]" /> Contagem de entrada</label>
            </div>
        <div className="flex flex-wrap items-center gap-3 text-sm text-gray-200">
          <label className="flex items-center gap-2">BPM
            <input type="number" min={40} max={240} value={musica.bpm} className={`${campo} w-20`}
              onChange={(e) => setMusica((m) => ({ ...m, bpm: Math.min(240, Math.max(40, Number(e.target.value) || 90)) }))} />
          </label>
          <input type="range" min={50} max={180} value={musica.bpm} className="w-32 accent-[#FF00BC]" aria-label="BPM"
            onChange={(e) => setMusica((m) => ({ ...m, bpm: Number(e.target.value) }))} />
          <label className="flex items-center gap-2">Compasso
            <select value={musica.formula} className={campo}
              onChange={(e) => { const f = Number(e.target.value); setMusica((m) => ({ ...m, formula: f, batida: batidaPadrao(f) })); }}>
              <option value={4}>4/4</option><option value={3}>3/4</option><option value={6}>6/8</option><option value={2}>2/4</option>
            </select>
          </label>
          <label className="flex items-center gap-2">Loop
            <select value={loopParteId} onChange={(e) => setLoopParteId(e.target.value)} className={campo}>
              <option value="">Sem loop</option>
              {musica.partes.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-sm text-gray-200">
          <span>Ouvir em:</span>
          {(['violao', 'piano'] as InstrumentoOuvir[]).map((inst) => (
            <button key={inst} onClick={() => setInstrumento(inst)}
              className={`${botao} ${instrumento === inst ? 'bg-brand-gradient text-white' : 'bg-white/10 text-gray-300'}`}>
              {inst === 'violao' ? 'Violão' : 'Piano'}
            </button>
          ))}
          <span className="ml-2">Transpor:</span>
          <button className={`${botao} bg-white/10 text-white`} onClick={() => setMusica((m) => ({ ...m, transposicao: m.transposicao - 1 }))}>− meio tom</button>
          <strong className="text-white">{musica.transposicao > 0 ? `+${musica.transposicao}` : musica.transposicao}</strong>
          <button className={`${botao} bg-white/10 text-white`} onClick={() => setMusica((m) => ({ ...m, transposicao: m.transposicao + 1 }))}>+ meio tom</button>
          <label className="flex items-center gap-2">Capotraste
            <select value={musica.capo} className={campo} onChange={(e) => setMusica((m) => ({ ...m, capo: Number(e.target.value) }))}>
              {[0, 1, 2, 3, 4, 5, 6, 7].map((c) => <option key={c} value={c}>{c === 0 ? 'sem capo' : `casa ${c}`}</option>)}
            </select>
          </label>
        </div>
        {musica.transposicao !== 0 && modo === 'video' && (
          <p className="text-xs text-amber-200/90">A transposição muda a cifra e os diagramas, mas não muda o tom do áudio original do YouTube. No acompanhamento do app, ela muda o som também.</p>
        )}
            </div>
            {modo === 'video' && musica.videoId && (
              <div className="rounded-2xl border border-white/10 bg-white/5 p-3 space-y-2">
                <p className="text-sm font-semibold text-white">Vídeo e sincronização</p>
          {/* Calibrar sem sair da area do play, alcancavel com o polegar */}
          <button onClick={marcarTempo1} aria-live="polite"
            className={`w-full rounded-2xl px-4 py-3.5 text-base font-bold text-white shadow-lg transition ${marcadoEm !== null ? 'bg-emerald-500' : 'bg-brand-gradient'}`}>
            {marcadoEm !== null
              ? `Tempo 1 marcado em ${formatarTempo(marcadoEm)} ✓`
              : 'Marcar o tempo 1 agora'}
          </button>
          <div className="flex items-center gap-1.5" aria-label="Ajuste fino da sincronização">
            <span className="text-xs text-gray-400">Ajuste fino:</span>
            {[-0.5, -0.1, 0.1, 0.5].map((d) => (
              <button key={d} className={`${botao} flex-1 bg-white/10 text-white`} onClick={() => ajustarOffset(d)}>
                {d > 0 ? `+${String(d).replace('.', ',')}s` : `${String(d).replace('.', ',')}s`}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm text-gray-200">
            <label className="flex items-center gap-2">
              Volume
              <input type="range" min={0} max={100} value={volume} className="w-28 accent-[#FF00BC]"
                onChange={(e) => { const v = Number(e.target.value); setVolume(v); comando('setVolume', [v]); if (v > 0) comando('unMute'); }} />
              {volume}%
            </label>
            <button onClick={() => { const novo = !mudo; setMudo(novo); comando(novo ? 'mute' : 'unMute'); if (!novo) comando('setVolume', [volume]); }}
              className={`${botao} bg-white/10 text-white`}>{mudo ? 'Desmutar' : 'Mudo'}</button>
            {[0.75, 1, 1.25].map((v) => (
              <button key={v} onClick={() => { setVelocidade(v); comando('setPlaybackRate', [v]); }}
                className={`${botao} ${velocidade === v ? 'bg-brand-gradient text-white' : 'bg-white/10 text-gray-300'}`}>
                {String(v).replace('.', ',')}x
              </button>
            ))}
            <span className="text-gray-400">Vídeo em {formatarTempo(posVideo)}</span>
          </div>
          <p className="rounded-xl bg-white/5 px-3 py-2 text-xs text-gray-300">
            Diagnóstico do player: {diagnostico}
            {playerRespondeu ? ' Player respondendo.' : ' Player ainda sem responder, grade pelo relógio interno.'}
          </p>
          {semResposta && (
            <p className="rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-sm text-amber-100">
              O vídeo está demorando para responder aqui dentro, mas continua visível e tocável acima. Toque no play dentro dele.{' '}
              <a className="font-semibold underline" href={musica.videoUrl ?? `https://youtu.be/${musica.videoId}`} target="_blank" rel="noreferrer">Abrir no YouTube</a>
            </p>
          )}
              </div>
            )}
      {/* Calibracao do video */}
      {modo === 'video' && (
        <div className="rounded-2xl border border-white/10 bg-white/5 p-3 space-y-2">
          <p className="text-sm font-semibold text-white">Calibração da sincronização</p>
          <p className="text-xs text-gray-400">
            A sincronização inicial é estimada. O professor calibra uma vez, salva a música, e para o aluno fica exata.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button className={`${botao} bg-brand-gradient text-white`} onClick={marcarTempo1}>
              Marcar o tempo 1 agora
            </button>
            {[-0.5, -0.1, 0.1, 0.5].map((d) => (
              <button key={d} className={`${botao} bg-white/10 text-white`}
                onClick={() => ajustarOffset(d)}>
                {d > 0 ? `+${String(d).replace('.', ',')}s` : `${String(d).replace('.', ',')}s`}
              </button>
            ))}
            <label className="flex items-center gap-2 text-sm text-gray-200">Início em
              <input type="number" step={0.1} value={musica.offsetSeg} className={`${campo} w-24`}
                onChange={(e) => setMusica((m) => ({ ...m, offsetSeg: Number(e.target.value) || 0 }))} /> s
            </label>
          </div>
          {itemAtual && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-gray-200">
              <span>Ajuste fino do compasso atual ({cifraAtual}):</span>
              {[-0.1, 0.1].map((d) => (
                <button key={d} className={`${botao} bg-white/10 text-white`}
                  onClick={() => editarCompasso(itemAtual.parte.id, itemAtual.compasso.id, {
                    ajusteSeg: Math.round(((itemAtual.compasso.ajusteSeg ?? 0) + d) * 100) / 100,
                  })}>
                  {d > 0 ? '+0,1s' : '−0,1s'}
                </button>
              ))}
              <span className="text-gray-400">{(itemAtual.compasso.ajusteSeg ?? 0).toFixed(1).replace('.', ',')}s</span>
            </div>
          )}
        </div>
      )}
          </div>
        )}

      </div>
    </section>

  );
}
