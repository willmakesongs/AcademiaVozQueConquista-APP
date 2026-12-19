import React, { useMemo, useRef, useState } from 'react';
import { nomeNota } from '../../services/harmonia/teoria';

export interface NotaTeclado {
  midi: number;
  /** Rotulo mostrado na tecla, padrao e o nome da nota. */
  rotulo?: string;
  /** Numero do dedo, 1 a 5. */
  dedo?: number;
  mao?: 'esquerda' | 'direita';
  /** Destaque extra, ex.: nota caracteristica do modo. */
  destaque?: boolean;
}

interface Props {
  notasTocadas?: NotaTeclado[];
  /** Primeira nota MIDI do teclado, padrao Do central menos uma oitava. */
  midiInicial?: number;
  /** Quantidade de oitavas, padrao 2. */
  oitavas?: number;
  onTocarNota?: (midi: number) => void;
  /** Mostra botoes de zoom e tela cheia. */
  comZoom?: boolean;
  altura?: number;
}

const EH_PRETA = [false, true, false, true, false, false, true, false, true, false, true, false];

/**
 * Teclado de piano com teclas brancas e pretas. As teclas tocadas ficam
 * coloridas no degrade da marca, com nome da nota e numero do dedo.
 * Zoom por botoes e tela cheia para enxergar bem no celular.
 */
export default function TecladoPiano({
  notasTocadas = [],
  midiInicial,
  oitavas = 2,
  onTocarNota,
  comZoom = true,
  altura = 170,
}: Props) {
  const [zoom, setZoom] = useState(1);
  const [telaCheia, setTelaCheia] = useState(false);
  const caixaRef = useRef<HTMLDivElement>(null);

  const inicio = useMemo(() => {
    if (midiInicial !== undefined) return midiInicial - (((midiInicial % 12) + 12) % 12);
    if (notasTocadas.length) {
      const menor = Math.min(...notasTocadas.map((n) => n.midi));
      return menor - (((menor % 12) + 12) % 12);
    }
    return 48;
  }, [midiInicial, notasTocadas]);

  const maiorTocada = notasTocadas.length ? Math.max(...notasTocadas.map((n) => n.midi)) : inicio;
  const oitavasReais = Math.max(oitavas, Math.ceil((maiorTocada - inicio + 1) / 12));
  const totalNotas = oitavasReais * 12 + 1;
  const brancas: number[] = [];
  for (let i = 0; i < totalNotas; i++) {
    const midi = inicio + i;
    if (!EH_PRETA[((midi % 12) + 12) % 12]) brancas.push(midi);
  }
  const larguraBranca = 100 / brancas.length;
  const mapaTocadas = new Map(notasTocadas.map((n) => [n.midi, n]));

  const alternarTelaCheia = async () => {
    try {
      if (!telaCheia && caixaRef.current?.requestFullscreen) {
        await caixaRef.current.requestFullscreen();
        setTelaCheia(true);
        return;
      }
      if (document.fullscreenElement) await document.exitFullscreen();
    } catch {
      // Sem tela cheia nativa, usa a camada fixa abaixo.
    }
    setTelaCheia((v) => !v);
  };

  const conteudo = (
    <div className="w-full">
      {comZoom && (
        <div className="mb-2 flex items-center justify-end gap-2">
          <button
            type="button"
            aria-label="Diminuir zoom do teclado"
            onClick={() => setZoom((z) => Math.max(0.7, +(z - 0.2).toFixed(2)))}
            className="rounded-full bg-white/10 px-3 py-1 text-sm text-white"
          >
            −
          </button>
          <span className="text-xs text-white/60">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            aria-label="Aumentar zoom do teclado"
            onClick={() => setZoom((z) => Math.min(2.4, +(z + 0.2).toFixed(2)))}
            className="rounded-full bg-white/10 px-3 py-1 text-sm text-white"
          >
            +
          </button>
          <button
            type="button"
            onClick={alternarTelaCheia}
            className="rounded-full bg-brand-gradient px-3 py-1 text-xs font-semibold text-white"
          >
            {telaCheia ? 'Sair da tela cheia' : 'Tela cheia'}
          </button>
        </div>
      )}
      <div className="overflow-x-auto pb-1">
        <div
          className="relative mx-auto select-none"
          style={{ height: altura * zoom, width: `${100 * zoom}%`, minWidth: 280 }}
          role="group"
          aria-label="Teclado de piano"
        >
          {brancas.map((midi, idx) => {
            const tocada = mapaTocadas.get(midi);
            return (
              <button
                key={midi}
                type="button"
                aria-label={`Nota ${nomeNota(midi)}${tocada?.dedo ? `, dedo ${tocada.dedo}` : ''}`}
                onClick={() => onTocarNota?.(midi)}
                className={`absolute top-0 flex flex-col items-center justify-end rounded-b-md border border-black/30 pb-1 ${
                  tocada
                    ? tocada.destaque
                      ? 'bg-gradient-to-b from-brand-pink to-brand-energy text-white ring-2 ring-brand-pink'
                      : 'bg-gradient-to-b from-brand-blue to-brand-vibe text-white'
                    : 'bg-white text-neutral-500'
                }`}
                style={{ left: `${idx * larguraBranca}%`, width: `${larguraBranca}%`, height: '100%' }}
              >
                {tocada && (
                  <>
                    <span className="text-[11px] font-bold leading-tight">{tocada.rotulo ?? nomeNota(midi)}</span>
                    {tocada.dedo && <span className="text-[10px] leading-tight opacity-90">dedo {tocada.dedo}</span>}
                  </>
                )}
                {!tocada && midi % 12 === 0 && <span className="text-[10px]">C</span>}
              </button>
            );
          })}
          {brancas.map((midi, idx) => {
            const preta = midi + 1;
            if (preta >= inicio + totalNotas || !EH_PRETA[((preta % 12) + 12) % 12]) return null;
            const tocada = mapaTocadas.get(preta);
            return (
              <button
                key={preta}
                type="button"
                aria-label={`Nota ${nomeNota(preta)}${tocada?.dedo ? `, dedo ${tocada.dedo}` : ''}`}
                onClick={() => onTocarNota?.(preta)}
                className={`absolute top-0 z-10 flex flex-col items-center justify-end rounded-b-md pb-1 ${
                  tocada
                    ? tocada.destaque
                      ? 'bg-gradient-to-b from-brand-pink to-brand-energy text-white ring-2 ring-brand-pink'
                      : 'bg-gradient-to-b from-brand-vibe to-brand-pink text-white'
                    : 'bg-neutral-900 text-white/50'
                }`}
                style={{
                  left: `calc(${(idx + 1) * larguraBranca}% - ${larguraBranca * 0.31}%)`,
                  width: `${larguraBranca * 0.62}%`,
                  height: '62%',
                }}
              >
                {tocada && (
                  <>
                    <span className="text-[10px] font-bold leading-tight">{tocada.rotulo ?? nomeNota(preta)}</span>
                    {tocada.dedo && <span className="text-[9px] leading-tight opacity-90">{tocada.dedo}</span>}
                  </>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  if (telaCheia) {
    return (
      <div ref={caixaRef} className="fixed inset-0 z-50 flex items-center bg-brand-dark p-4">
        <div className="w-full">{conteudo}</div>
      </div>
    );
  }
  return <div ref={caixaRef}>{conteudo}</div>;
}
