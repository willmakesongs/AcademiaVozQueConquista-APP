import React, { useEffect, useMemo, useState } from 'react';
import type { AcordeInfo, FormaMenor, InstrumentoOuvir } from '../../services/harmonia/teoria';
import {
  TONS_MAIORES,
  TONS_MENORES,
  campoHarmonico,
  doisCincoUm,
  escalasImproviso,
  midisDoAcorde,
  modos,
  substituicoes,
} from '../../services/harmonia/teoria';
import { CREDITOS_AUDIO, tocarAcorde, tocarEscala, tocarNota, tocarProgressao } from '../../services/harmonia/audio';
import TecladoPiano from './TecladoPiano';
import BracoViolao from './BracoViolao';
import MontarAcorde from './MontarAcorde';

export type FerramentaId = 'campo' | 'modos' | 'dois-cinco-um' | 'substituir' | 'montar' | 'escalas';

interface Props {
  /** Leva uma pergunta pronta para o chat do assistente. */
  onPerguntar?: (pergunta: string) => void;
  /** Ferramenta aberta ao montar, padrao campo harmonico. */
  initialTool?: FerramentaId | string;
}

const FERRAMENTAS: { id: FerramentaId; nome: string; icone: string; resumo: string }[] = [
  { id: 'campo', nome: 'Campo harmônico', icone: 'grid_view', resumo: 'Maior e menor nos 12 tons' },
  { id: 'modos', nome: 'Modos gregos', icone: 'waves', resumo: 'Nota característica de cada modo' },
  { id: 'dois-cinco-um', nome: 'II, V, I', icone: 'route', resumo: 'A cadência maior e menor' },
  { id: 'substituir', nome: 'Substituir acordes', icone: 'swap_horiz', resumo: 'SubV7, backdoor e mais' },
  { id: 'montar', nome: 'Montar acorde', icone: 'back_hand', resumo: 'CAGED e piano de duas mãos' },
  { id: 'escalas', nome: 'Escalas e improviso', icone: 'trending_up', resumo: 'Arpejos, dicas e backing tracks' },
];

const CHAVE_INSTRUMENTO = 'harmonia-ouvir-em';

function BotaoOuvir({ rotulo, onClick }: { rotulo: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={rotulo}
      className="rounded-full bg-brand-gradient px-3 py-1.5 text-xs font-bold text-white"
    >
      Ouvir
    </button>
  );
}

function SeletorTom({
  valor, onChange, menor = false, rotulo = 'Tom',
}: { valor: number; onChange: (pc: number) => void; menor?: boolean; rotulo?: string }) {
  const tons = menor ? TONS_MENORES : TONS_MAIORES;
  return (
    <label className="text-xs text-white/60">
      {rotulo}
      <select
        value={valor}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 w-full rounded-xl bg-brand-card px-3 py-2 text-base text-white"
      >
        {tons.map((t) => (
          <option key={t.pc} value={t.pc}>{t.cifra}{menor ? 'm' : ''}, {t.nome}{menor ? ' menor' : ' maior'}</option>
        ))}
      </select>
    </label>
  );
}

interface ContextoFerramenta {
  instrumento: InstrumentoOuvir;
  onPerguntar?: (pergunta: string) => void;
  montarAcorde: (cifra: string) => void;
}

function CartaoAcorde({
  acorde, titulo, ctx, destaque = false,
}: { acorde: AcordeInfo; titulo?: string; ctx: ContextoFerramenta; destaque?: boolean; key?: unknown }) {
  return (
    <div className={`rounded-2xl p-3 ${destaque ? 'bg-brand-gradient text-white' : 'bg-brand-card text-white'}`}>
      {titulo && <div className="text-xs font-semibold uppercase tracking-wide opacity-80">{titulo}</div>}
      <div className="text-2xl font-bold">{acorde.cifra}</div>
      <div className="mb-2 text-xs opacity-80">{acorde.qualidade}, {acorde.notas.join(', ')}</div>
      <div className="flex flex-wrap gap-1.5">
        <BotaoOuvir
          rotulo={`Ouvir o acorde ${acorde.cifra}`}
          onClick={() => void tocarAcorde(midisDoAcorde(acorde), ctx.instrumento)}
        />
        <button
          type="button"
          onClick={() => ctx.montarAcorde(acorde.cifra)}
          className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white"
        >
          Como montar
        </button>
      </div>
    </div>
  );
}

function FerramentaCampo({ ctx }: { ctx: ContextoFerramenta }) {
  const [tonPc, setTonPc] = useState(10);
  const [modo, setModo] = useState<'maior' | FormaMenor>('maior');
  const campo = useMemo(() => campoHarmonico(tonPc, modo), [tonPc, modo]);
  const menor = modo !== 'maior';

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <SeletorTom valor={tonPc} onChange={setTonPc} menor={menor} />
        <label className="text-xs text-white/60">
          Campo
          <select
            value={modo}
            onChange={(e) => setModo(e.target.value as 'maior' | FormaMenor)}
            className="mt-1 w-full rounded-xl bg-brand-card px-3 py-2 text-base text-white"
          >
            <option value="maior">Maior</option>
            <option value="natural">Menor natural</option>
            <option value="harmonica">Menor harmônica</option>
            <option value="melodica">Menor melódica</option>
          </select>
        </label>
      </div>
      <div className="rounded-2xl bg-brand-card p-3 text-sm text-white/80">
        <span className="font-bold text-white">{campo.rotulo}:</span> escala {campo.escala.join(', ')}. {campo.observacao}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {campo.graus.map((grau) => (
          <CartaoAcorde
            key={grau.grau}
            acorde={grau.acorde}
            titulo={`${grau.romano}, ${grau.funcao}`}
            ctx={ctx}
            destaque={grau.grau === 1}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void tocarProgressao(campo.graus.map((g) => midisDoAcorde(g.acorde)), ctx.instrumento, 1.1)}
          className="flex-1 rounded-xl bg-brand-gradient px-4 py-3 font-bold text-white"
        >
          Ouvir o campo inteiro
        </button>
        {ctx.onPerguntar && (
          <button
            type="button"
            onClick={() => ctx.onPerguntar(`Me explique o campo harmônico de ${campo.rotulo} com um exercício prático no meu instrumento.`)}
            className="rounded-xl bg-white/10 px-4 py-3 font-semibold text-white"
          >
            Perguntar ao assistente
          </button>
        )}
      </div>
    </div>
  );
}

function FerramentaModos({ ctx }: { ctx: ContextoFerramenta }) {
  const [raizPc, setRaizPc] = useState(2);
  const [modoNome, setModoNome] = useState('Dórico');
  const lista = useMemo(() => modos(raizPc), [raizPc]);
  const modo = lista.find((m) => m.nome === modoNome) ?? lista[0];
  const caracteristicaPc = modo.notasPc[modo.formula.indexOf(modo.grauCaracteristico)];
  const raizMidi = 60 + raizPc - (raizPc > 7 ? 12 : 0);
  const midisEscala = modo.intervalos.map((st) => raizMidi + st);

  return (
    <div className="space-y-4">
      <SeletorTom valor={raizPc} onChange={setRaizPc} rotulo="Fundamental do modo" />
      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
        {lista.map((m) => (
          <button
            key={m.nome}
            type="button"
            onClick={() => setModoNome(m.nome)}
            className={`rounded-xl px-2 py-2 text-sm font-semibold text-white ${m.nome === modoNome ? 'bg-brand-gradient' : 'bg-white/10'}`}
          >
            {m.nome}
          </button>
        ))}
      </div>
      <div className="rounded-2xl bg-brand-card p-4 text-white">
        <div className="text-xl font-bold">
          {modo.notas[0]} {modo.nome.toLowerCase()}
          <span className="ml-2 text-sm font-normal text-white/60">vem de {modo.tomPai}, grau {modo.romano}</span>
        </div>
        <div className="mt-1 text-sm text-white/80">
          Fórmula {modo.formula.join(', ')}. Notas {modo.notas.join(', ')}.
        </div>
        <div className="mt-1 text-sm text-white/80">
          Nota característica: <span className="font-bold text-brand-pink">{modo.notaCaracteristica}</span>,
          o grau {modo.grauCaracteristico}. {modo.descricao}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <BotaoOuvir
            rotulo={`Ouvir a escala ${modo.notas[0]} ${modo.nome}`}
            onClick={() => void tocarEscala([...midisEscala, midisEscala[0] + 12], ctx.instrumento, { descer: true })}
          />
          <button
            type="button"
            onClick={() => ctx.montarAcorde(modo.acordeTipico.cifra)}
            className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white"
          >
            Como montar {modo.acordeTipico.cifra}
          </button>
          {ctx.onPerguntar && (
            <button
              type="button"
              onClick={() => ctx.onPerguntar(`Como uso o modo ${modo.notas[0]} ${modo.nome.toLowerCase()} sobre o acorde ${modo.acordeTipico.cifra}? Me dê uma frase de exemplo.`)}
              className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white"
            >
              Perguntar ao assistente
            </button>
          )}
        </div>
      </div>
      {ctx.instrumento === 'piano' ? (
        <TecladoPiano
          notasTocadas={midisEscala.map((midi, idx) => ({
            midi,
            rotulo: modo.notas[idx],
            destaque: modo.notasPc[idx] === caracteristicaPc,
          }))}
          onTocarNota={(midi) => void tocarNota(midi, 'piano')}
        />
      ) : (
        <BracoViolao
          notas={modo.notasPc.map((pc, idx) => ({
            pc,
            rotulo: modo.notas[idx],
            destaque: idx === 0 ? 'fundamental' : pc === caracteristicaPc ? 'caracteristica' : 'nota',
          }))}
          onTocarNota={(midi) => void tocarNota(midi, 'violao')}
        />
      )}
    </div>
  );
}

function FerramentaDoisCincoUm({ ctx }: { ctx: ContextoFerramenta }) {
  const [tonPc, setTonPc] = useState(0);
  const [menor, setMenor] = useState(false);
  const prog = useMemo(() => doisCincoUm(tonPc, menor), [tonPc, menor]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <SeletorTom valor={tonPc} onChange={setTonPc} menor={menor} rotulo="Tom de chegada" />
        <div className="grid grid-cols-2 gap-1.5 self-end">
          <button type="button" onClick={() => setMenor(false)}
            className={`rounded-xl px-2 py-2 font-semibold text-white ${!menor ? 'bg-brand-gradient' : 'bg-white/10'}`}>
            Maior
          </button>
          <button type="button" onClick={() => setMenor(true)}
            className={`rounded-xl px-2 py-2 font-semibold text-white ${menor ? 'bg-brand-gradient' : 'bg-white/10'}`}>
            Menor
          </button>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {prog.acordes.map((acorde, idx) => (
          <CartaoAcorde
            key={acorde.cifra + idx}
            acorde={acorde}
            titulo={`${prog.graus[idx]}, ${prog.funcoes[idx]}`}
            ctx={ctx}
            destaque={idx === 2}
          />
        ))}
      </div>
      <p className="rounded-2xl bg-brand-card p-3 text-sm text-white/80">{prog.explicacao}</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void tocarProgressao(prog.acordes.map((a) => midisDoAcorde(a)), ctx.instrumento)}
          className="flex-1 rounded-xl bg-brand-gradient px-4 py-3 font-bold text-white"
        >
          Ouvir o II, V, I
        </button>
        {ctx.onPerguntar && (
          <button
            type="button"
            onClick={() => ctx.onPerguntar(`Analise o II, V, I ${prog.acordes.map((a) => a.cifra).join(' ')} e me passe um exercício para dominar essa cadência.`)}
            className="rounded-xl bg-white/10 px-4 py-3 font-semibold text-white"
          >
            Perguntar ao assistente
          </button>
        )}
      </div>
    </div>
  );
}

function FerramentaSubstituir({ ctx }: { ctx: ContextoFerramenta }) {
  const [tonPc, setTonPc] = useState(0);
  const [menor, setMenor] = useState(false);
  const [alvo, setAlvo] = useState<'ii' | 'V' | 'I'>('V');
  const [aberta, setAberta] = useState<string | null>(null);
  const original = useMemo(() => doisCincoUm(tonPc, menor), [tonPc, menor]);
  const lista = useMemo(() => substituicoes(tonPc, menor, alvo), [tonPc, menor, alvo]);
  const rotuloNivel = { iniciante: 'Iniciante', intermediario: 'Intermediário', avancado: 'Avançado' } as const;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <SeletorTom valor={tonPc} onChange={setTonPc} menor={menor} rotulo="Tom de chegada" />
        <div className="grid grid-cols-2 gap-1.5 self-end">
          <button type="button" onClick={() => setMenor(false)}
            className={`rounded-xl px-2 py-2 font-semibold text-white ${!menor ? 'bg-brand-gradient' : 'bg-white/10'}`}>
            Maior
          </button>
          <button type="button" onClick={() => setMenor(true)}
            className={`rounded-xl px-2 py-2 font-semibold text-white ${menor ? 'bg-brand-gradient' : 'bg-white/10'}`}>
            Menor
          </button>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-1.5" role="tablist" aria-label="Acorde para substituir">
        {(['ii', 'V', 'I'] as const).map((item, idx) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={alvo === item}
            onClick={() => { setAlvo(item); setAberta(null); }}
            className={`rounded-xl px-2 py-2 font-semibold text-white ${alvo === item ? 'bg-brand-gradient' : 'bg-white/10'}`}
          >
            Trocar o {item}<br />
            <span className="text-xs opacity-80">{original.acordes[idx].cifra}</span>
          </button>
        ))}
      </div>
      <div className="rounded-2xl bg-brand-card p-3 text-sm text-white/80">
        Original: <span className="font-bold text-white">{original.acordes.map((a) => a.cifra).join(', ')}</span>
        <span className="ml-2">
          <BotaoOuvir
            rotulo="Ouvir a progressão original"
            onClick={() => void tocarProgressao(original.acordes.map((a) => midisDoAcorde(a)), ctx.instrumento)}
          />
        </span>
      </div>
      <div className="space-y-2">
        {lista.map((sub) => {
          const expandida = aberta === sub.id;
          return (
            <div key={sub.id} className="rounded-2xl bg-brand-card p-3 text-white">
              <button
                type="button"
                onClick={() => setAberta(expandida ? null : sub.id)}
                aria-expanded={expandida}
                className="flex w-full items-center justify-between gap-2 text-left"
              >
                <span>
                  <span className="font-bold">{sub.nome}</span>
                  <span className="ml-2 text-sm text-white/60">{sub.progressao.map((a) => a.cifra).join(', ')}</span>
                </span>
                <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold">
                  {rotuloNivel[sub.nivel]}
                </span>
              </button>
              {expandida && (
                <div className="mt-2 space-y-2 text-sm text-white/80">
                  <p><span className="font-semibold text-white">Por quê:</span> {sub.explicacao}</p>
                  <p><span className="font-semibold text-white">Efeito:</span> {sub.efeito}</p>
                  <p><span className="font-semibold text-white">Dica prática:</span> {sub.dica}</p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <BotaoOuvir
                      rotulo={`Ouvir a versão com ${sub.nome}`}
                      onClick={() => void tocarProgressao(sub.progressao.map((a) => midisDoAcorde(a)), ctx.instrumento)}
                    />
                    <button
                      type="button"
                      onClick={() => ctx.montarAcorde(sub.acordeNovo.cifra)}
                      className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Como montar {sub.acordeNovo.cifra}
                    </button>
                    {ctx.onPerguntar && (
                      <button
                        type="button"
                        onClick={() => ctx.onPerguntar(`Me aprofunde a substituição ${sub.nome} na progressão ${sub.progressao.map((a) => a.cifra).join(' ')}, com exemplo de música conhecida.`)}
                        className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Aprofundar com o assistente
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function FerramentaEscalas({ ctx }: { ctx: ContextoFerramenta }) {
  const [tonPc, setTonPc] = useState(0);
  const [menor, setMenor] = useState(false);
  const [acordeIdx, setAcordeIdx] = useState(0);
  const itens = useMemo(() => escalasImproviso(tonPc, menor), [tonPc, menor]);
  const item = itens[Math.min(acordeIdx, itens.length - 1)];
  const tomInfo = menor ? TONS_MENORES[tonPc] : TONS_MAIORES[tonPc];
  const raizMidi = 60 + item.acorde.fundamentalPc - (item.acorde.fundamentalPc > 7 ? 12 : 0);
  const midisEscala = item.escalaPrincipal.notasPc.map((pc) =>
    raizMidi + ((pc - item.acorde.fundamentalPc + 12) % 12));
  const buscaBacking = (texto: string) =>
    `https://www.youtube.com/results?search_query=${encodeURIComponent(texto)}`;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <SeletorTom valor={tonPc} onChange={setTonPc} menor={menor} rotulo="Tom do II, V, I" />
        <div className="grid grid-cols-2 gap-1.5 self-end">
          <button type="button" onClick={() => setMenor(false)}
            className={`rounded-xl px-2 py-2 font-semibold text-white ${!menor ? 'bg-brand-gradient' : 'bg-white/10'}`}>
            Maior
          </button>
          <button type="button" onClick={() => setMenor(true)}
            className={`rounded-xl px-2 py-2 font-semibold text-white ${menor ? 'bg-brand-gradient' : 'bg-white/10'}`}>
            Menor
          </button>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-1.5" role="tablist" aria-label="Acorde do improviso">
        {itens.map((it, idx) => (
          <button
            key={it.grau}
            type="button"
            role="tab"
            aria-selected={acordeIdx === idx}
            onClick={() => setAcordeIdx(idx)}
            className={`rounded-xl px-2 py-2 font-semibold text-white ${acordeIdx === idx ? 'bg-brand-gradient' : 'bg-white/10'}`}
          >
            {it.grau}<br />
            <span className="text-xs opacity-80">{it.acorde.cifra}</span>
          </button>
        ))}
      </div>

      <div className="rounded-2xl bg-brand-card p-4 text-white">
        <div className="text-lg font-bold">Sobre {item.acorde.cifra}: {item.escalaPrincipal.nome}</div>
        <div className="mt-1 text-sm text-white/80">
          Notas {item.escalaPrincipal.notas.join(', ')}. Fórmula {item.escalaPrincipal.formula.join(', ')}.
        </div>
        <div className="mt-1 text-sm text-white/80">
          Arpejo: {item.arpejo.notas.join(', ')}. Notas alvo: {item.notasAlvo.join(', ')}.
        </div>
        {item.alternativas.length > 0 && (
          <div className="mt-1 text-sm text-white/80">
            Alternativas: {item.alternativas.map((a) => `${a.nome} (${a.notas.join(', ')})`).join('; ')}.
          </div>
        )}
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-white/80">
          {item.dicas.map((dica) => <li key={dica}>{dica}</li>)}
        </ul>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <BotaoOuvir
            rotulo={`Ouvir a escala ${item.escalaPrincipal.nome}`}
            onClick={() => void tocarEscala([...midisEscala, raizMidi + 12], ctx.instrumento, { descer: true })}
          />
          <button
            type="button"
            onClick={() => void tocarEscala(
              item.arpejo.notasPc.map((pc) => raizMidi + ((pc - item.acorde.fundamentalPc + 12) % 12)),
              ctx.instrumento,
            )}
            className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white"
          >
            Ouvir o arpejo
          </button>
          <button
            type="button"
            onClick={() => ctx.montarAcorde(item.acorde.cifra)}
            className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white"
          >
            Como montar {item.acorde.cifra}
          </button>
          {ctx.onPerguntar && (
            <button
              type="button"
              onClick={() => ctx.onPerguntar(`Me passe uma frase de improviso sobre ${item.acorde.cifra} usando ${item.escalaPrincipal.nome}, no meu nível.`)}
              className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white"
            >
              Pedir frase ao assistente
            </button>
          )}
        </div>
      </div>

      {ctx.instrumento === 'piano' ? (
        <TecladoPiano
          notasTocadas={midisEscala.map((midi, idx) => ({
            midi,
            rotulo: item.escalaPrincipal.notas[idx],
            destaque: idx === 0,
          }))}
          onTocarNota={(midi) => void tocarNota(midi, 'piano')}
        />
      ) : (
        <BracoViolao
          notas={item.escalaPrincipal.notasPc.map((pc, idx) => ({
            pc,
            rotulo: item.escalaPrincipal.notas[idx],
            destaque: idx === 0 ? 'fundamental' : 'nota',
          }))}
          onTocarNota={(midi) => void tocarNota(midi, 'violao')}
        />
      )}

      <div className="rounded-2xl bg-brand-card p-4 text-white">
        <div className="font-bold">Praticar com backing track</div>
        <p className="mb-2 text-sm text-white/70">
          Links externos de busca no YouTube, abrem em outra aba. Escolha um vídeo e improvise por cima.
        </p>
        <div className="flex flex-wrap gap-1.5">
          <a
            href={buscaBacking(`backing track II V I ${tomInfo.cifra} ${menor ? 'menor' : 'maior'} jazz`)}
            target="_blank" rel="noopener noreferrer"
            className="rounded-full bg-brand-gradient px-3 py-1.5 text-xs font-bold text-white"
          >
            Backing track II, V, I em {tomInfo.cifra}{menor ? 'm' : ''} (externo)
          </a>
          <a
            href={buscaBacking(`backing track ${item.escalaPrincipal.nome} improviso`)}
            target="_blank" rel="noopener noreferrer"
            className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white"
          >
            Backing track {item.escalaPrincipal.nome} (externo)
          </a>
          <a
            href={buscaBacking(`backing track bossa nova II V I ${tomInfo.cifra}`)}
            target="_blank" rel="noopener noreferrer"
            className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white"
          >
            Bossa nova em {tomInfo.cifra} (externo)
          </a>
        </div>
      </div>
    </div>
  );
}

/**
 * Ferramentas calculadas do Assistente de Harmonia: grade uniforme de
 * seis ferramentas, seletor Piano e Violao salvo no aparelho, botoes
 * Como montar levando ao Montar acorde e perguntas para o assistente.
 */
export function Ferramentas({ onPerguntar, initialTool: initialToolRaw = 'campo' }: Props) {
  const [ferramenta, setFerramenta] = useState<FerramentaId>((initialToolRaw === '251' ? 'dois-cinco-um' : (initialToolRaw as FerramentaId)) || 'campo');
  const [instrumento, setInstrumento] = useState<InstrumentoOuvir>(() => {
    try {
      return window.localStorage.getItem(CHAVE_INSTRUMENTO) === 'violao' ? 'violao' : 'piano';
    } catch {
      return 'piano';
    }
  });
  const [acordeParaMontar, setAcordeParaMontar] = useState('C');
  const [montarVersao, setMontarVersao] = useState(0);

  useEffect(() => {
    try {
      window.localStorage.setItem(CHAVE_INSTRUMENTO, instrumento);
    } catch {
      // Preferencia e conforto, nao pode quebrar a tela.
    }
  }, [instrumento]);

  const ctx: ContextoFerramenta = {
    instrumento,
    onPerguntar,
    montarAcorde: (cifra) => {
      setAcordeParaMontar(cifra);
      setMontarVersao((v) => v + 1);
      setFerramenta('montar');
    },
  };

  return (
    <div className="space-y-4 text-white">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-lg font-bold">Ferramentas de harmonia</div>
          <div className="text-xs text-white/60">Entenda. Toque. Conquiste.</div>
        </div>
        <div className="flex items-center gap-1.5" role="group" aria-label="Ouvir em">
          <span className="text-xs text-white/60">Ouvir em:</span>
          {(['piano', 'violao'] as InstrumentoOuvir[]).map((inst) => (
            <button
              key={inst}
              type="button"
              aria-pressed={instrumento === inst}
              onClick={() => setInstrumento(inst)}
              className={`rounded-full px-3 py-1.5 text-sm font-semibold text-white ${instrumento === inst ? 'bg-brand-gradient' : 'bg-white/10'}`}
            >
              {inst === 'piano' ? 'Piano' : 'Violão'}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2" role="tablist" aria-label="Ferramentas">
        {FERRAMENTAS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={ferramenta === f.id}
            onClick={() => setFerramenta(f.id)}
            className={`rounded-2xl p-3 text-left text-white ${ferramenta === f.id ? 'bg-brand-gradient' : 'bg-brand-card'}`}
          >
            <span className="material-symbols-rounded block text-2xl" aria-hidden="true">{f.icone}</span>
            <span className="mt-1 block text-sm font-bold leading-tight">{f.nome}</span>
            <span className="block text-[11px] leading-tight opacity-75">{f.resumo}</span>
          </button>
        ))}
      </div>

      <div>
        {ferramenta === 'campo' && <FerramentaCampo ctx={ctx} />}
        {ferramenta === 'modos' && <FerramentaModos ctx={ctx} />}
        {ferramenta === 'dois-cinco-um' && <FerramentaDoisCincoUm ctx={ctx} />}
        {ferramenta === 'substituir' && <FerramentaSubstituir ctx={ctx} />}
        {ferramenta === 'montar' && (
          <MontarAcorde
            key={`${acordeParaMontar}-${montarVersao}`}
            acordeInicial={acordeParaMontar}
            instrumento={instrumento}
            onPerguntar={onPerguntar}
          />
        )}
        {ferramenta === 'escalas' && <FerramentaEscalas ctx={ctx} />}
      </div>

      <footer className="border-t border-white/10 pt-3 text-center text-[11px] text-white/50">
        <div>{CREDITOS_AUDIO}</div>
        <div>Desenvolvido por Will (Wilson Claudiano)</div>
      </footer>
    </div>
  );
}
