import React from 'react';
import type { NotaFrase } from '../../services/harmonia/frases';

interface Props {
  notas: NotaFrase[];
  /** Indice da nota soando agora, -1 quando parado. */
  notaAtual?: number;
}

// Posicao diatonica aproximada para desenhar no pentagrama (clave de sol).
// Semitons a partir de Do: letra e deslocamento em passos de linha/espaco.
const PASSO_POR_SEMITOM = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];

function passoDiatonico(midi: number): number {
  const pc = ((midi % 12) + 12) % 12;
  const oitava = Math.floor(midi / 12) - 1;
  return oitava * 7 + PASSO_POR_SEMITOM[pc];
}

/**
 * Tablatura e partitura simples da frase, legiveis no celular, com a
 * nota que esta soando acesa nas cores da logo nos dois desenhos.
 */
export default function FraseVisual({ notas, notaAtual = -1 }: Props) {
  if (notas.length === 0) return null;
  const totalTempos = notas.reduce((soma, n) => soma + n.duracaoTempos, 0);
  let acumulado = 0;
  const inicios = notas.map((n) => {
    const inicio = acumulado;
    acumulado += n.duracaoTempos;
    return inicio;
  });
  const xDe = (idx: number) => 6 + (inicios[idx] / Math.max(totalTempos, 1)) * 88;

  // Pentagrama: referencia Mi4, linha de baixo da clave de sol.
  const referencia = passoDiatonico(64);
  const yDe = (midi: number) => 78 - (passoDiatonico(midi) - referencia) * 5;

  return (
    <div className="space-y-3">
      <div>
        <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-white/60">Tablatura</div>
        <div className="relative h-36 overflow-hidden rounded-xl bg-[#241a12]">
          {[1, 2, 3, 4, 5, 6].map((corda) => (
            <div key={corda} className="absolute left-0 right-0 border-t border-white/30"
              style={{ top: `${8 + (corda - 1) * 17}%` }}>
              <span className="absolute -top-2 left-1 text-[9px] font-semibold text-white/50">{corda}ª</span>
            </div>
          ))}
          {notas.map((nota, idx) => (
            <span
              key={idx}
              className={`absolute flex h-6 min-w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full px-1 text-xs font-bold ${
                idx === notaAtual
                  ? 'bg-brand-gradient text-white ring-2 ring-white'
                  : 'bg-brand-card text-white'
              }`}
              style={{ left: `${xDe(idx)}%`, top: `${8 + (nota.corda - 1) * 17}%` }}
              title={`${nota.nome}, corda ${nota.corda}, casa ${nota.casa}`}
            >
              {nota.casa}
            </span>
          ))}
        </div>
        <div className="mt-1 flex flex-wrap gap-x-2 text-[11px] text-white/60">
          {notas.map((nota, idx) => (
            <span key={idx} className={idx === notaAtual ? 'font-bold text-brand-pink' : ''}>
              {nota.nome} ({nota.corda}ª corda, casa {nota.casa})
            </span>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-white/60">Partitura simples</div>
        <svg viewBox="0 0 100 96" className="w-full rounded-xl bg-white" role="img"
          aria-label={`Partitura da frase: ${notas.map((n) => n.nome).join(', ')}`}>
          {[0, 1, 2, 3, 4].map((linha) => (
            <line key={linha} x1="2" x2="98" y1={78 - linha * 10} y2={78 - linha * 10}
              stroke="#999" strokeWidth="0.5" />
          ))}
          <text x="3" y="76" fontSize="17" fill="#333">𝄞</text>
          {notas.map((nota, idx) => {
            const x = xDe(idx);
            const y = yDe(nota.midi);
            const ativa = idx === notaAtual;
            const cor = ativa ? '#FF00BC' : '#222';
            const aberta = nota.duracaoTempos >= 2;
            return (
              <g key={idx}>
                {y < 38 && <line x1={x - 3} x2={x + 3} y1={28} y2={28} stroke="#999" strokeWidth="0.5" />}
                {y > 78 && <line x1={x - 3} x2={x + 3} y1={88} y2={88} stroke="#999" strokeWidth="0.5" />}
                <line x1={x + 2.4} x2={x + 2.4} y1={y} y2={y - 16} stroke={cor} strokeWidth="0.9" />
                {nota.duracaoTempos < 1 && (
                  <path d={`M ${x + 2.4} ${y - 16} q 4 2 3 7`} fill="none" stroke={cor} strokeWidth="0.9" />
                )}
                <ellipse cx={x} cy={y} rx="2.7" ry="2" fill={aberta ? 'white' : cor}
                  stroke={cor} strokeWidth="0.9" transform={`rotate(-18 ${x} ${y})`} />
                {ativa && <circle cx={x} cy={y} r="4.6" fill="none" stroke="#FF00BC" strokeWidth="0.8" />}
                <text x={x} y={94} fontSize="4.4" textAnchor="middle" fill={ativa ? '#FF00BC' : '#555'}>
                  {nota.nome}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
