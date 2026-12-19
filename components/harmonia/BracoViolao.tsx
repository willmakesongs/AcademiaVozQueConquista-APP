import React, { useMemo, useRef, useState } from 'react';
import { AFINACAO_VIOLAO_MIDI, nomeNota } from '../../services/harmonia/teoria';

export interface NotaBraco {
  /** Classe de altura da nota, para desenhar em todas as posicoes. */
  pc?: number;
  /** Posicao exata, quando informada tem prioridade sobre pc. */
  corda?: number;
  casa?: number;
  rotulo?: string;
  destaque?: 'fundamental' | 'caracteristica' | 'nota' | 'tocando';
}

interface Props {
  notas: NotaBraco[];
  /** Intervalo de casas desenhado, padrao 0 a 12. */
  casas?: [number, number];
  onTocarNota?: (midi: number) => void;
  comZoom?: boolean;
}

const MARCADORES = [3, 5, 7, 9, 15, 17];
const NOMES_CORDAS = ['Mi', 'Lá', 'Ré', 'Sol', 'Si', 'Mi'];

/**
 * Braco do violao e da guitarra. Fundamental no degrade da marca,
 * nota caracteristica com contorno magenta e demais notas em azul.
 * Zoom por botoes e tela cheia.
 */
export default function BracoViolao({ notas, casas = [0, 12], onTocarNota, comZoom = true }: Props) {
  const [zoom, setZoom] = useState(1);
  const [telaCheia, setTelaCheia] = useState(false);
  const caixaRef = useRef<HTMLDivElement>(null);
  const [casaMin, casaMax] = casas;
  const listaCasas = useMemo(
    () => Array.from({ length: casaMax - casaMin + 1 }, (_, i) => casaMin + i),
    [casaMin, casaMax],
  );

  const acharNota = (cordaIdx: number, casa: number): NotaBraco | undefined => {
    const corda = 6 - cordaIdx;
    const midi = AFINACAO_VIOLAO_MIDI[cordaIdx] + casa;
    return notas.find((n) =>
      n.corda !== undefined && n.casa !== undefined
        ? n.corda === corda && n.casa === casa
        : n.pc !== undefined && ((midi % 12) + 12) % 12 === ((n.pc % 12) + 12) % 12,
    );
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

  const conteudo = (
    <div className="w-full">
      {comZoom && (
        <div className="mb-2 flex items-center justify-end gap-2">
          <button type="button" aria-label="Diminuir zoom do braço"
            onClick={() => setZoom((z) => Math.max(0.7, +(z - 0.2).toFixed(2)))}
            className="rounded-full bg-white/10 px-3 py-1 text-sm text-white">−</button>
          <span className="text-xs text-white/60">{Math.round(zoom * 100)}%</span>
          <button type="button" aria-label="Aumentar zoom do braço"
            onClick={() => setZoom((z) => Math.min(2.4, +(z + 0.2).toFixed(2)))}
            className="rounded-full bg-white/10 px-3 py-1 text-sm text-white">+</button>
          <button type="button" onClick={alternarTelaCheia}
            className="rounded-full bg-brand-gradient px-3 py-1 text-xs font-semibold text-white">
            {telaCheia ? 'Sair da tela cheia' : 'Tela cheia'}
          </button>
        </div>
      )}
      <div className="overflow-x-auto pb-1">
        <div style={{ width: `${100 * zoom}%`, minWidth: 340 * zoom }}>
          <div className="grid" style={{ gridTemplateColumns: `34px repeat(${listaCasas.length}, 1fr)` }}>
            <div />
            {listaCasas.map((casa) => (
              <div key={casa} className="pb-1 text-center text-[10px] text-white/50">
                {casa === 0 ? 'solta' : casa}
              </div>
            ))}
            {AFINACAO_VIOLAO_MIDI.map((midiSolta, cordaIdx) => (
              <React.Fragment key={cordaIdx}>
                <div className="flex items-center justify-center text-[10px] font-semibold text-white/60">
                  {6 - cordaIdx}ª {NOMES_CORDAS[cordaIdx]}
                </div>
                {listaCasas.map((casa) => {
                  const nota = acharNota(cordaIdx, casa);
                  const midi = midiSolta + casa;
                  return (
                    <button
                      key={casa}
                      type="button"
                      aria-label={`Corda ${6 - cordaIdx}, casa ${casa}, nota ${nomeNota(midi)}`}
                      onClick={() => onTocarNota?.(midi)}
                      className={`relative flex h-9 items-center justify-center border-r border-white/15 ${
                        casa === 0 ? 'border-r-4 border-r-white/50 bg-white/5' : 'bg-[#241a12]'
                      }`}
                    >
                      <span className="absolute left-0 right-0 top-1/2 h-px bg-white/35" />
                      {MARCADORES.includes(casa) && cordaIdx === 2 && !nota && (
                        <span className="absolute h-2 w-2 rounded-full bg-white/25" />
                      )}
                      {casa === 12 && (cordaIdx === 1 || cordaIdx === 4) && !nota && (
                        <span className="absolute h-2 w-2 rounded-full bg-white/25" />
                      )}
                      {nota && (
                        <span
                          className={`relative z-10 flex h-7 min-w-7 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white ${
                            nota.destaque === 'tocando'
                              ? 'bg-brand-gradient ring-4 ring-white scale-125'
                              : nota.destaque === 'fundamental'
                              ? 'bg-brand-gradient ring-2 ring-white'
                              : nota.destaque === 'caracteristica'
                                ? 'bg-brand-pink ring-2 ring-brand-pink ring-offset-2 ring-offset-brand-dark'
                                : 'bg-brand-blue/90'
                          }`}
                        >
                          {nota.rotulo ?? nomeNota(midi)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </React.Fragment>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-white/60">
            <span className="flex items-center gap-1">
              <span className="inline-block h-3 w-3 rounded-full bg-brand-gradient ring-1 ring-white" /> fundamental
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block h-3 w-3 rounded-full bg-brand-pink ring-1 ring-brand-pink" /> nota característica
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block h-3 w-3 rounded-full bg-brand-blue" /> nota da escala
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  if (telaCheia) {
    return (
      <div ref={caixaRef} className="fixed inset-0 z-50 flex items-center overflow-auto bg-brand-dark p-4">
        <div className="w-full">{conteudo}</div>
      </div>
    );
  }
  return <div ref={caixaRef}>{conteudo}</div>;
}
