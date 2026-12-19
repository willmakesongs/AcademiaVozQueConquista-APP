import React, { useMemo, useRef, useState } from 'react';
import type { AcordeInfo, FormaCAGED, InstrumentoOuvir } from '../../services/harmonia/teoria';
import {
  NOMES_DEDOS,
  TIPOS_ACORDE_COMUNS,
  TONS_MAIORES,
  formasCAGED,
  montarAcorde,
  montagemPiano,
  parseAcorde,
  rotuloTipoAcorde,
} from '../../services/harmonia/teoria';
import { tocarAcorde, tocarNota } from '../../services/harmonia/audio';
import TecladoPiano from './TecladoPiano';

interface Props {
  key?: unknown;
  /** Cifra inicial, ex.: "Dm7". */
  acordeInicial?: string;
  instrumento?: InstrumentoOuvir;
  onPerguntar?: (pergunta: string) => void;
}

const NOMES_CORDAS = ['Mi grave', 'Lá', 'Ré', 'Sol', 'Si', 'Mi aguda'];

/** Diagrama de acorde do violao, com dedo em cada corda e casa. */
function DiagramaViolao({ forma, escala }: { forma: FormaCAGED; escala: number }) {
  const casasPressionadas = forma.cordas.map((c) => c.casa).filter((c) => c > 0);
  const casaTopo = casasPressionadas.length ? Math.min(...casasPressionadas) : 1;
  const casaBase = Math.max(...casasPressionadas, casaTopo + 3);
  const linhas: number[] = [];
  for (let casa = casaTopo; casa <= Math.max(casaBase, casaTopo + 3); casa++) linhas.push(casa);
  const largura = 240 * escala;
  const alturaLinha = 52 * escala;

  return (
    <div className="mx-auto" style={{ width: largura }}>
      <div className="grid grid-cols-6 text-center">
        {forma.cordas.map((corda) => (
          <div key={corda.corda} className="text-sm font-bold text-white">
            {corda.casa < 0 ? <span className="text-brand-pink">×</span> : corda.casa === 0 ? '○' : ' '}
          </div>
        ))}
      </div>
      <div
        className="relative border-l-2 border-r-2 border-white/40"
        style={{ height: alturaLinha * linhas.length }}
      >
        {casaTopo === 1 && <div className="absolute left-0 right-0 top-0 h-1.5 bg-white/80" />}
        {linhas.map((casa, idx) => (
          <div
            key={casa}
            className="absolute left-0 right-0 border-t border-white/25"
            style={{ top: (idx + 1) * alturaLinha }}
          >
            <span className="absolute -left-8 -top-3 text-xs text-white/60">{casa}ª</span>
          </div>
        ))}
        {[0, 1, 2, 3, 4, 5].map((idx) => (
          <div
            key={idx}
            className="absolute top-0 h-full w-px bg-white/40"
            style={{ left: `${(idx / 5) * 100}%` }}
          />
        ))}
        {forma.pestana !== undefined && (
          <div
            className="absolute rounded-full bg-brand-vibe/80"
            style={{
              left: '2%',
              width: '96%',
              height: 16 * escala,
              top: (forma.pestana - casaTopo + 0.5) * alturaLinha - 8 * escala,
            }}
            aria-label={`Pestana na casa ${forma.pestana}`}
          />
        )}
        {forma.cordas.map((corda, idx) =>
          corda.casa > 0 ? (
            <div
              key={corda.corda}
              className="absolute z-10 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-brand-gradient font-bold text-white ring-2 ring-white/70"
              style={{
                left: `${(idx / 5) * 100}%`,
                top: (corda.casa - casaTopo + 0.5) * alturaLinha,
                width: 34 * escala,
                height: 34 * escala,
                fontSize: 16 * escala,
              }}
              title={`Corda ${corda.corda}, casa ${corda.casa}, dedo ${corda.dedo}, nota ${corda.nota ?? ''}`}
            >
              {corda.dedo}
            </div>
          ) : null,
        )}
      </div>
      <div className="mt-2 grid grid-cols-6 text-center text-[10px] text-white/50">
        {forma.cordas.map((corda, idx) => (
          <div key={corda.corda}>
            {corda.corda}ª<br />{NOMES_CORDAS[idx]}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Montar acorde: cinco formas CAGED no violao e na guitarra, piano de
 * duas maos com inversoes e nomes dos dedos em portugues, diagrama
 * grande em tela cheia com zoom e botao para ouvir a montagem exata.
 */
export default function MontarAcorde({ acordeInicial = 'C', instrumento = 'violao', onPerguntar }: Props) {
  const inicial = useMemo(() => parseAcorde(acordeInicial) ?? montarAcorde(0, ''), [acordeInicial]);
  const [fundamentalPc, setFundamentalPc] = useState(inicial.fundamentalPc);
  const [sufixo, setSufixo] = useState<string>(inicial.sufixo);
  const tiposDisponiveis: string[] = (TIPOS_ACORDE_COMUNS as readonly string[]).includes(sufixo)
    ? [...TIPOS_ACORDE_COMUNS]
    : [sufixo, ...TIPOS_ACORDE_COMUNS];
  const [modo, setModo] = useState<InstrumentoOuvir>(instrumento);
  const [formaNome, setFormaNome] = useState<FormaCAGED['nome']>('E');
  const [inversao, setInversao] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [telaCheia, setTelaCheia] = useState(false);
  const caixaRef = useRef<HTMLDivElement>(null);
  const pinchRef = useRef<number | null>(null);

  const acorde: AcordeInfo = useMemo(() => {
    const tomInfo = TONS_MAIORES[fundamentalPc];
    return montarAcorde(fundamentalPc, sufixo, { letra: tomInfo.letra, cifraFundamental: tomInfo.cifra });
  }, [fundamentalPc, sufixo]);

  const formas = useMemo(() => formasCAGED(acorde), [acorde]);
  const forma = formas.find((f) => f.nome === formaNome) ?? formas[0];
  const piano = useMemo(() => montagemPiano(acorde, inversao), [acorde, inversao]);

  const ouvir = () => {
    if (modo === 'violao') {
      const midis = forma.cordas.map((c) => c.midi).filter((m): m is number => m !== undefined);
      void tocarAcorde(midis, 'violao');
    } else {
      void tocarAcorde(piano.map((n) => n.midi), 'piano');
    }
  };

  const alternarTelaCheia = async () => {
    try {
      if (!telaCheia && caixaRef.current?.requestFullscreen) {
        await caixaRef.current.requestFullscreen();
        setTelaCheia(true);
        return;
      }
      if (document.fullscreenElement) await document.exitFullscreen();
    } catch {
      // Camada fixa como reserva.
    }
    setTelaCheia((v) => !v);
  };

  const aoPinch = (e: React.TouchEvent) => {
    if (e.touches.length !== 2) return;
    const dx = e.touches[0].clientX - e.touches[1].clientX;
    const dy = e.touches[0].clientY - e.touches[1].clientY;
    const distancia = Math.hypot(dx, dy);
    if (pinchRef.current !== null) {
      const fator = distancia / pinchRef.current;
      setZoom((z) => Math.min(2.6, Math.max(0.6, +(z * fator).toFixed(3))));
    }
    pinchRef.current = distancia;
  };

  const diagrama = modo === 'violao' ? (
    <DiagramaViolao forma={forma} escala={zoom} />
  ) : (
    <TecladoPiano
      comZoom={false}
      altura={190 * zoom}
      notasTocadas={piano.map((n) => ({ midi: n.midi, rotulo: n.nota, dedo: n.dedo, mao: n.mao }))}
      onTocarNota={(midi) => void tocarNota(midi, 'piano')}
    />
  );

  const conteudo = (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs text-white/60">
          Fundamental
          <select
            value={fundamentalPc}
            onChange={(e) => setFundamentalPc(Number(e.target.value))}
            className="mt-1 w-full rounded-xl bg-brand-card px-3 py-2 text-base text-white"
          >
            {TONS_MAIORES.map((t) => (
              <option key={t.pc} value={t.pc}>{t.cifra}, {t.nome}</option>
            ))}
          </select>
        </label>
        <label className="text-xs text-white/60">
          Tipo de acorde
          <select
            value={sufixo}
            onChange={(e) => setSufixo(e.target.value)}
            className="mt-1 w-full rounded-xl bg-brand-card px-3 py-2 text-base text-white"
          >
            {tiposDisponiveis.map((tipo) => (
              <option key={tipo || 'maior'} value={tipo}>
                {tipo || 'maior'}, {rotuloTipoAcorde(tipo).toLowerCase()}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="Instrumento da montagem">
        {(['violao', 'piano'] as InstrumentoOuvir[]).map((inst) => (
          <button
            key={inst}
            type="button"
            role="tab"
            aria-selected={modo === inst}
            onClick={() => setModo(inst)}
            className={`rounded-xl px-3 py-2 font-semibold text-white ${modo === inst ? 'bg-brand-gradient' : 'bg-white/10'}`}
          >
            {inst === 'violao' ? 'Violão e guitarra' : 'Piano'}
          </button>
        ))}
      </div>

      <div className="rounded-2xl bg-brand-card p-4">
        <div className="mb-1 text-center text-3xl font-bold text-white">{acorde.cifra}</div>
        <div className="mb-3 text-center text-sm text-white/60">
          {acorde.qualidade}, notas {acorde.notas.join(', ')}
        </div>

        {modo === 'violao' ? (
          <>
            <div className="mb-3 grid grid-cols-5 gap-1" role="tablist" aria-label="Formas CAGED">
              {formas.map((f) => (
                <button
                  key={f.nome}
                  type="button"
                  role="tab"
                  aria-selected={formaNome === f.nome}
                  onClick={() => setFormaNome(f.nome)}
                  className={`rounded-lg py-2 font-bold text-white ${formaNome === f.nome ? 'bg-brand-gradient' : 'bg-white/10'}`}
                >
                  {f.nome}
                </button>
              ))}
            </div>
            <p className="mb-3 text-center text-xs text-white/60">{forma.descricao}</p>
          </>
        ) : (
          <div className="mb-3 flex flex-wrap justify-center gap-1" role="tablist" aria-label="Inversões do piano">
            {acorde.notas.map((nota, idx) => (
              <button
                key={idx}
                type="button"
                role="tab"
                aria-selected={inversao === idx}
                onClick={() => setInversao(idx)}
                className={`rounded-lg px-3 py-2 text-sm font-semibold text-white ${inversao === idx ? 'bg-brand-gradient' : 'bg-white/10'}`}
              >
                {idx === 0 ? 'Fundamental' : `${idx}ª inversão`}, baixo {nota}
              </button>
            ))}
          </div>
        )}

        <div
          onTouchMove={aoPinch}
          onTouchEnd={() => { pinchRef.current = null; }}
          className="overflow-auto py-2"
        >
          {diagrama}
        </div>

        <div className="mt-2 flex items-center justify-center gap-2">
          <button type="button" aria-label="Diminuir zoom"
            onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.2).toFixed(2)))}
            className="rounded-full bg-white/10 px-3 py-1 text-white">−</button>
          <span className="text-xs text-white/60">{Math.round(zoom * 100)}%</span>
          <button type="button" aria-label="Aumentar zoom"
            onClick={() => setZoom((z) => Math.min(2.6, +(z + 0.2).toFixed(2)))}
            className="rounded-full bg-white/10 px-3 py-1 text-white">+</button>
          <button type="button" onClick={alternarTelaCheia}
            className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white">
            {telaCheia ? 'Sair da tela cheia' : 'Tela cheia'}
          </button>
        </div>
      </div>

      {modo === 'violao' ? (
        <ul className="space-y-1 text-sm text-white/80">
          {forma.cordas.map((corda, idx) => (
            <li key={corda.corda} className="flex justify-between rounded-lg bg-white/5 px-3 py-1.5">
              <span>{corda.corda}ª corda, {NOMES_CORDAS[idx]}</span>
              <span className="font-semibold text-white">
                {corda.casa < 0
                  ? 'abafada, não tocar'
                  : corda.casa === 0
                    ? `solta, nota ${corda.nota}`
                    : `casa ${corda.casa}, dedo ${corda.dedo} (${NOMES_DEDOS[corda.dedo]}), nota ${corda.nota}`}
              </span>
            </li>
          ))}
          {forma.pestana !== undefined && (
            <li className="px-3 text-xs text-white/60">
              Pestana com o dedo 1 na casa {forma.pestana}, cobrindo as cordas marcadas.
            </li>
          )}
        </ul>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {(['esquerda', 'direita'] as const).map((mao) => (
            <div key={mao} className="rounded-2xl bg-white/5 p-3">
              <div className="mb-2 font-semibold capitalize text-white">Mão {mao}</div>
              <ul className="space-y-1 text-sm text-white/80">
                {piano.filter((n) => n.mao === mao).map((n) => (
                  <li key={`${mao}-${n.midi}`} className="flex justify-between">
                    <span>{n.nota}, {n.papel}</span>
                    <span className="font-semibold text-white">dedo {n.dedo}, {n.nomeDedo}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={ouvir}
          className="flex-1 rounded-xl bg-brand-gradient px-4 py-3 font-bold text-white">
          Ouvir a montagem
        </button>
        {onPerguntar && (
          <button
            type="button"
            onClick={() => onPerguntar(`Como monto o acorde ${acorde.cifra} no ${modo === 'violao' ? 'violão' : 'piano'} e em quais progressões ele aparece?`)}
            className="rounded-xl bg-white/10 px-4 py-3 font-semibold text-white"
          >
            Perguntar ao assistente
          </button>
        )}
      </div>
    </div>
  );

  if (telaCheia) {
    return (
      <div ref={caixaRef} className="fixed inset-0 z-50 overflow-auto bg-brand-dark p-4">
        {conteudo}
      </div>
    );
  }
  return <div ref={caixaRef}>{conteudo}</div>;
}
