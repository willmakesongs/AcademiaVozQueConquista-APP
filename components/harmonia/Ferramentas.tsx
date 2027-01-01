import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { AcordeInfo, FormaMenor, InstrumentoOuvir } from '../../services/harmonia/teoria';
import {
  TONS_MAIORES,
  TONS_MENORES,
  campoHarmonico,
  doisCincoUm,
  escalasImproviso,
  escalasNoMesmoAcorde,
  midisDoAcorde,
  modos,
  finalizacaoEstendida,
  retornoCromaticoIV,
  substituicoes,
} from '../../services/harmonia/teoria';
import { CREDITOS_AUDIO, pararTudo, tocarAcorde, tocarEscala, tocarFrase, tocarNota, tocarProgressao } from '../../services/harmonia/audio';
import { CONTEXTOS_FRASE, FRASES_BANCO, materializarFrase, posicaoNoBraco } from '../../services/harmonia/frases';
import type { ContextoFrase, NotaFrase } from '../../services/harmonia/frases';
import { askHarmonia, loadPreferences } from '../../services/harmonia/api';
import FraseVisual from './FraseVisual';
import TecladoPiano from './TecladoPiano';
import BracoViolao from './BracoViolao';
import MontarAcorde from './MontarAcorde';

export type FerramentaId = 'campo' | 'modos' | 'dois-cinco-um' | 'substituir' | 'montar' | 'escalas' | 'mesmo-acorde' | 'plano-12' | 'frases';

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
  { id: 'mesmo-acorde', nome: 'Várias escalas, um acorde', icone: 'hub', resumo: 'Arpejos intercambiáveis no mesmo baixo' },
  { id: 'plano-12', nome: 'Plano de 12 semanas', icone: 'calendar_month', resumo: 'Trilha guiada: entender o braço' },
  { id: 'frases', nome: 'Frases', icone: 'music_note', resumo: 'Banco de frases para improvisar' },
];

const CHAVE_INSTRUMENTO = 'harmonia-ouvir-em';

function BotaoOuvir({
  rotulo, onClick, ativo = false, texto = 'Ouvir',
}: { rotulo: string; onClick: () => void; ativo?: boolean; texto?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ativo ? `Parar: ${rotulo}` : rotulo}
      aria-pressed={ativo}
      className={`rounded-full px-3 py-1.5 text-xs font-bold text-white transition ${
        ativo ? 'bg-brand-gradient ring-2 ring-white scale-105' : 'bg-white/15'
      }`}
    >
      {ativo ? 'Parar' : texto}
    </button>
  );
}

/** Botao de acao que acende nas cores da logo quando ativo ou tocado. */
function BotaoAcao({
  rotulo, onClick, ativo = false,
}: { rotulo: string; onClick: () => void; ativo?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={ativo}
      className={`rounded-full px-3 py-1.5 text-xs font-semibold text-white transition ${
        ativo ? 'bg-brand-gradient ring-2 ring-white scale-105' : 'bg-white/15'
      }`}
    >
      {rotulo}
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
  /** Id da sequencia tocando agora, null quando parado. */
  tocandoId: string | null;
  /** Indice do passo soando agora dentro da sequencia. */
  passo: number;
  /** Liga e desliga: tocar de novo no mesmo id para, outro id interrompe. */
  alternar: (id: string, executar: (onPasso: (indice: number) => void) => Promise<void>) => void;
  parar: () => void;
}

function CartaoAcorde({
  acorde, titulo, ctx, destaque = false, tocando = false, idOuvir,
}: { acorde: AcordeInfo; titulo?: string; ctx: ContextoFerramenta; destaque?: boolean; tocando?: boolean; idOuvir?: string; key?: unknown }) {
  const id = idOuvir ?? `acorde-${acorde.cifra}`;
  return (
    <div className={`rounded-2xl p-3 transition ${
      tocando
        ? 'bg-brand-gradient text-white ring-4 ring-white scale-[1.03]'
        : destaque ? 'bg-brand-gradient text-white' : 'bg-brand-card text-white'
    }`}>
      {titulo && <div className="text-xs font-semibold uppercase tracking-wide opacity-80">{titulo}</div>}
      <div className="text-2xl font-bold">{acorde.cifra}</div>
      <div className="mb-2 text-xs opacity-80">{acorde.qualidade}, {acorde.notas.join(', ')}</div>
      <div className="flex flex-wrap gap-1.5">
        <BotaoOuvir
          rotulo={`Ouvir o acorde ${acorde.cifra}`}
          ativo={ctx.tocandoId === id}
          onClick={() => ctx.alternar(id, async () => {
            await tocarAcorde(midisDoAcorde(acorde), ctx.instrumento);
          })}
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
  const [tonPc, setTonPc] = useState(0);
  const [modo, setModo] = useState<'maior' | FormaMenor>('maior');
  const campo = useMemo(() => campoHarmonico(tonPc, modo), [tonPc, modo]);
  const menor = modo !== 'maior';

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <SeletorTom valor={tonPc} onChange={(pc) => { ctx.parar(); setTonPc(pc); }} menor={menor} />
        <label className="text-xs text-white/60">
          Campo
          <select
            value={modo}
            onChange={(e) => { ctx.parar(); setModo(e.target.value as 'maior' | FormaMenor); }}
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
        {campo.graus.map((grau, idx) => (
          <CartaoAcorde
            key={grau.grau}
            acorde={grau.acorde}
            titulo={`${grau.romano}, ${grau.funcao}`}
            ctx={ctx}
            destaque={grau.grau === 1}
            tocando={ctx.tocandoId === 'campo-inteiro' && ctx.passo === idx}
            idOuvir={`campo-grau-${grau.grau}-${grau.acorde.cifra}`}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={ctx.tocandoId === 'campo-inteiro'}
          onClick={() => ctx.alternar('campo-inteiro', async (onPasso) => {
            await tocarProgressao(campo.graus.map((g) => midisDoAcorde(g.acorde)), ctx.instrumento, 1.1, onPasso);
          })}
          className={`flex-1 rounded-xl px-4 py-3 font-bold text-white transition ${
            ctx.tocandoId === 'campo-inteiro' ? 'bg-brand-gradient ring-4 ring-white' : 'bg-brand-gradient'
          }`}
        >
          {ctx.tocandoId === 'campo-inteiro' ? 'Parar' : 'Ouvir o campo inteiro'}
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
  const [raizPc, setRaizPc] = useState(0);
  const [modoNome, setModoNome] = useState('Jônio');
  const lista = useMemo(() => modos(raizPc), [raizPc]);
  const modo = lista.find((m) => m.nome === modoNome) ?? lista[0];
  const caracteristicaPc = modo.notasPc[modo.formula.indexOf(modo.grauCaracteristico)];
  const raizMidi = 60 + raizPc - (raizPc > 7 ? 12 : 0);
  const midisEscala = modo.intervalos.map((st) => raizMidi + st);

  return (
    <div className="space-y-4">
      <SeletorTom valor={raizPc} onChange={(pc) => { ctx.parar(); setRaizPc(pc); }} rotulo="Fundamental do modo" />
      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
        {lista.map((m) => (
          <button
            key={m.nome}
            type="button"
            onClick={() => { ctx.parar(); setModoNome(m.nome); }}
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
            ativo={ctx.tocandoId === 'modo-escala'}
            onClick={() => ctx.alternar('modo-escala', async (onPasso) => {
              await tocarEscala([...midisEscala, midisEscala[0] + 12], ctx.instrumento, { descer: true, onPasso });
            })}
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
            destaque: (ctx.tocandoId === 'modo-escala' && ctx.passo === idx)
              || modo.notasPc[idx] === caracteristicaPc,
          }))}
          onTocarNota={(midi) => void tocarNota(midi, 'piano')}
        />
      ) : (
        <BracoViolao
          notas={modo.notasPc.map((pc, idx) => ({
            pc,
            rotulo: modo.notas[idx],
            destaque: (ctx.tocandoId === 'modo-escala' && ctx.passo === idx)
              ? 'tocando'
              : idx === 0 ? 'fundamental' : pc === caracteristicaPc ? 'caracteristica' : 'nota',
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
            tocando={ctx.tocandoId === 'dois-cinco-um' && ctx.passo === idx}
            idOuvir={`251-acorde-${idx}-${acorde.cifra}`}
          />
        ))}
      </div>
      <p className="rounded-2xl bg-brand-card p-3 text-sm text-white/80">{prog.explicacao}</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={ctx.tocandoId === 'dois-cinco-um'}
          onClick={() => ctx.alternar('dois-cinco-um', async (onPasso) => {
            await tocarProgressao(prog.acordes.map((a) => midisDoAcorde(a)), ctx.instrumento, 1.5, onPasso);
          })}
          className={`flex-1 rounded-xl px-4 py-3 font-bold text-white transition ${
            ctx.tocandoId === 'dois-cinco-um' ? 'bg-brand-gradient ring-4 ring-white' : 'bg-brand-gradient'
          }`}
        >
          {ctx.tocandoId === 'dois-cinco-um' ? 'Parar' : 'Ouvir o II, V, I'}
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
        Original:{' '}
        {original.acordes.map((a, idx) => (
          <span key={idx} className={`mr-1 inline-block rounded-lg px-2 py-0.5 font-bold transition ${
            ctx.tocandoId === 'sub-original' && ctx.passo === idx
              ? 'bg-brand-gradient text-white ring-2 ring-white scale-110'
              : 'bg-white/10 text-white'
          }`}>{a.cifra}</span>
        ))}
        <span className="ml-2">
          <BotaoOuvir
            rotulo="Ouvir a progressão original"
            ativo={ctx.tocandoId === 'sub-original'}
            onClick={() => ctx.alternar('sub-original', async (onPasso) => {
              await tocarProgressao(original.acordes.map((a) => midisDoAcorde(a)), ctx.instrumento, 1.5, onPasso);
            })}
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
                  <div className="flex flex-wrap gap-1">
                    {sub.progressao.map((a, idx) => (
                      <span key={idx} className={`inline-block rounded-lg px-2 py-0.5 font-bold transition ${
                        ctx.tocandoId === `sub-${sub.id}` && ctx.passo === idx
                          ? 'bg-brand-gradient text-white ring-2 ring-white scale-110'
                          : 'bg-white/10 text-white'
                      }`}>{a.cifra}</span>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <BotaoOuvir
                      rotulo={`Ouvir a versão com ${sub.nome}`}
                      ativo={ctx.tocandoId === `sub-${sub.id}`}
                      onClick={() => ctx.alternar(`sub-${sub.id}`, async (onPasso) => {
                        await tocarProgressao(sub.progressao.map((a) => midisDoAcorde(a)), ctx.instrumento, 1.5, onPasso);
                      })}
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

      {!menor && (() => {
        const retorno = retornoCromaticoIV(tonPc);
        const linha = (titulo: string, acordes: typeof retorno.simples, id: string) => (
          <div className="mt-2">
            <div className="text-sm font-semibold">{titulo}</div>
            <div className="mt-1 flex flex-wrap items-center gap-1">
              {acordes.map((a, idx) => (
                <span key={idx} className={`inline-block rounded-lg px-2 py-0.5 font-bold transition ${
                  ctx.tocandoId === id && ctx.passo === idx
                    ? 'bg-brand-gradient text-white ring-2 ring-white scale-110'
                    : 'bg-white/10 text-white'
                }`}>{a.cifra}</span>
              ))}
              <BotaoOuvir
                rotulo={`Ouvir: ${titulo}`}
                ativo={ctx.tocandoId === id}
                onClick={() => ctx.alternar(id, async (onPasso) => {
                  await tocarProgressao(acordes.map((a) => midisDoAcorde(a)), ctx.instrumento, 1.5, onPasso);
                })}
              />
            </div>
          </div>
        );
        return (
          <div className="rounded-2xl bg-brand-card p-4 text-white">
            <div className="font-bold">Voltar do IV para o I, jeito cromático</div>
            <p className="mt-1 text-sm text-white/80">{retorno.explicacao}</p>
            {linha('Caminho simples, I, IV, III, II, I', retorno.simples, 'retorno-simples')}
            {linha('Movimento cromático do IV ao I', retorno.cromatico, 'retorno-cromatico')}
          </div>
        );
      })()}

      {!menor && (() => {
        const fim = finalizacaoEstendida(tonPc);
        const linha = (titulo: string, acordes: typeof fim.normal, id: string) => (
          <div className="mt-2">
            <div className="text-sm font-semibold">{titulo}</div>
            <div className="mt-1 flex flex-wrap items-center gap-1">
              {acordes.map((a, idx) => (
                <span key={idx} className={`inline-block rounded-lg px-2 py-0.5 font-bold transition ${
                  ctx.tocandoId === id && ctx.passo === idx
                    ? 'bg-brand-gradient text-white ring-2 ring-white scale-110'
                    : 'bg-white/10 text-white'
                }`}>{a.cifra}</span>
              ))}
              <BotaoOuvir
                rotulo={`Ouvir: ${titulo}`}
                ativo={ctx.tocandoId === id}
                onClick={() => ctx.alternar(id, async (onPasso) => {
                  await tocarProgressao(acordes.map((a) => midisDoAcorde(a)), ctx.instrumento, 1.5, onPasso);
                })}
              />
            </div>
          </div>
        );
        return (
          <div className="rounded-2xl bg-brand-card p-4 text-white">
            <div className="font-bold">Finalizar a música estendendo a expectativa</div>
            <p className="mt-1 text-sm text-white/80">{fim.explicacao}</p>
            {linha('Final normal, II, V, I', fim.normal, 'fim-normal')}
            {linha('Resolve um instante no emprestado maior', fim.emprestado, 'fim-emprestado')}
            {linha('Resolve um instante no IV menor emprestado', fim.emprestadoMenor, 'fim-emprestado-menor')}
          </div>
        );
      })()}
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
  const [botaoAtivo, setBotaoAtivo] = useState<string | null>(null);
  const [fraseNotas, setFraseNotas] = useState<NotaFrase[] | null>(null);
  const [fraseTexto, setFraseTexto] = useState('');
  const [fraseAviso, setFraseAviso] = useState('');
  const [pedindoFrase, setPedindoFrase] = useState(false);

  const pedirFrase = async () => {
    setBotaoAtivo('frase');
    setPedindoFrase(true);
    setFraseAviso('');
    setFraseNotas(null);
    setFraseTexto('');
    ctx.parar();
    try {
      const prefs = await loadPreferences().catch(() => null);
      const notasEscala = item.escalaPrincipal.notas.join(', ');
      const mensagem = [
        `Crie uma frase curta de improvisação sobre o acorde ${item.acorde.cifra}, usando a escala ${item.escalaPrincipal.nome} (notas: ${notasEscala}).`,
        'A frase deve ser vocabulário clássico de improvisação, melódica e tocável, mirando notas alvo do acorde nos tempos fortes. Não copie lick famoso nem trecho de apostila. Se for inspirada em linguagem de estilo ou guitarrista, escreva inspirada em, nunca atribua a ele.',
        'Responda com uma explicação curta de até 3 linhas e, no fim, um bloco JSON exatamente neste formato, sem texto depois dele:',
        '{"frase":[{"nota":"F","oitava":4,"duracao":1},{"nota":"A","oitava":4,"duracao":0.5}]}',
        'Use de 6 a 10 notas. O campo nota usa cifra internacional com sustenido ou bemol quando preciso, por exemplo F#, Bb. O campo duracao é em tempos, 1 vale uma semínima, 0.5 uma colcheia, 2 uma mínima. Use apenas notas da escala informada, em região confortável do braço do violão.',
      ].join('\n');
      const resultado = await askHarmonia({
        message: mensagem,
        history: [],
        nivel: prefs?.nivel ?? 'iniciante',
        instrumento: prefs?.instrumento ?? 'violao',
      });
      const texto = resultado.texto;
      const bloco = texto.match(/\{[\s\S]*"frase"[\s\S]*\}/);
      const explicacao = bloco ? texto.replace(bloco[0], '').trim() : texto.trim();
      setFraseTexto(explicacao);
      if (!bloco) {
        setFraseAviso('O assistente respondeu sem as notas estruturadas dessa vez, então não vou inventar áudio. Leia a explicação acima e peça de novo se quiser ouvir.');
        return;
      }
      const dados = JSON.parse(bloco[0]) as { frase?: { nota?: string; oitava?: number; duracao?: number }[] };
      const permitidas = new Set([
        ...item.escalaPrincipal.notasPc.map((pc) => ((pc % 12) + 12) % 12),
        ...item.acorde.notasPc.map((pc) => ((pc % 12) + 12) % 12),
      ]);
      const basePc: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
      const notas: NotaFrase[] = [];
      let casaAnterior = 5;
      for (const entrada of dados.frase ?? []) {
        const nome = String(entrada.nota ?? '').trim();
        const letra = nome.charAt(0).toUpperCase();
        if (!(letra in basePc)) continue;
        let pc = basePc[letra];
        if (nome.includes('#') || nome.includes('♯')) pc += 1;
        if (nome.includes('b') || nome.includes('♭')) pc -= 1;
        pc = ((pc % 12) + 12) % 12;
        if (!permitidas.has(pc)) continue;
        const oitava = Math.min(6, Math.max(2, Number(entrada.oitava) || 4));
        const midi = (oitava + 1) * 12 + pc;
        const duracaoTempos = Math.min(4, Math.max(0.25, Number(entrada.duracao) || 1));
        const pos = posicaoNoBraco(midi, casaAnterior);
        casaAnterior = pos.casa;
        notas.push({ midi, nome, duracaoTempos, corda: pos.corda, casa: pos.casa });
      }
      if (notas.length < 3) {
        setFraseAviso('As notas que voltaram não passaram na conferência da escala e do acorde, então não vou tocar áudio inventado. Peça a frase de novo.');
        return;
      }
      setFraseNotas(notas.slice(0, 16));
    } catch (erro) {
      setFraseAviso(erro instanceof Error ? erro.message : 'Não consegui pedir a frase agora. Tente de novo.');
    } finally {
      setPedindoFrase(false);
    }
  };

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
            ativo={ctx.tocandoId === 'escala-ouvir'}
            onClick={() => {
              setBotaoAtivo('escala');
              ctx.alternar('escala-ouvir', async (onPasso) => {
                await tocarEscala([...midisEscala, raizMidi + 12], ctx.instrumento, { descer: true, onPasso });
              });
            }}
          />
          <BotaoOuvir
            rotulo="Ouvir o arpejo"
            texto="Ouvir o arpejo"
            ativo={ctx.tocandoId === 'escala-arpejo'}
            onClick={() => {
              setBotaoAtivo('arpejo');
              ctx.alternar('escala-arpejo', async (onPasso) => {
                await tocarEscala(
                  item.arpejo.notasPc.map((pc) => raizMidi + ((pc - item.acorde.fundamentalPc + 12) % 12)),
                  ctx.instrumento,
                  { onPasso },
                );
              });
            }}
          />
          <BotaoAcao
            rotulo={`Como montar ${item.acorde.cifra}`}
            ativo={botaoAtivo === 'montar'}
            onClick={() => { setBotaoAtivo('montar'); ctx.montarAcorde(item.acorde.cifra); }}
          />
          <BotaoAcao
            rotulo={pedindoFrase ? 'Pedindo frase...' : 'Pedir frase ao assistente'}
            ativo={botaoAtivo === 'frase'}
            onClick={() => { if (!pedindoFrase) void pedirFrase(); }}
          />
        </div>
        {(fraseTexto || fraseAviso || fraseNotas) && (
          <div className="mt-3 space-y-2 rounded-xl bg-white/5 p-3">
            <div className="font-bold">Frase do assistente sobre {item.acorde.cifra}</div>
            {fraseTexto && <p className="text-sm text-white/80">{fraseTexto}</p>}
            {fraseAviso && <p className="text-sm text-brand-pink">{fraseAviso}</p>}
            {fraseNotas && (
              <>
                <BotaoOuvir
                  rotulo="Ouvir a frase"
                  texto="Ouvir a frase"
                  ativo={ctx.tocandoId === 'frase-assistente'}
                  onClick={() => ctx.alternar('frase-assistente', async (onPasso) => {
                    await tocarFrase(fraseNotas, 'violao', { onPasso });
                  })}
                />
                <FraseVisual
                  notas={fraseNotas}
                  notaAtual={ctx.tocandoId === 'frase-assistente' ? ctx.passo : -1}
                />
              </>
            )}
          </div>
        )}
      </div>

      {ctx.instrumento === 'piano' ? (
        <TecladoPiano
          notasTocadas={midisEscala.map((midi, idx) => ({
            midi,
            rotulo: item.escalaPrincipal.notas[idx],
            destaque: idx === 0
              || (ctx.tocandoId === 'escala-ouvir' && ctx.passo === idx),
          }))}
          onTocarNota={(midi) => void tocarNota(midi, 'piano')}
        />
      ) : (
        <BracoViolao
          notas={item.escalaPrincipal.notasPc.map((pc, idx) => ({
            pc,
            rotulo: item.escalaPrincipal.notas[idx],
            destaque: (ctx.tocandoId === 'escala-ouvir' && ctx.passo === idx)
              ? 'tocando'
              : idx === 0 ? 'fundamental' : 'nota',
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



function FerramentaMesmoAcorde({ ctx }: { ctx: ContextoFerramenta }) {
  const [fundamentalPc, setFundamentalPc] = useState(7);
  const [sufixo, setSufixo] = useState('7');
  const resultado = useMemo(
    () => escalasNoMesmoAcorde(fundamentalPc, sufixo),
    [fundamentalPc, sufixo],
  );
  const tipos = [
    { sufixo: '7', rotulo: 'Dominante 7' },
    { sufixo: '7M', rotulo: 'Maior 7M' },
    { sufixo: 'm7', rotulo: 'Menor m7' },
    { sufixo: 'm7(♭5)', rotulo: 'Meio diminuto' },
  ];
  const raizMidi = 60 + ((fundamentalPc - 0 + 12) % 12);
  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-brand-card p-4">
        <div className="text-lg font-bold">Várias escalas no mesmo acorde</div>
        <p className="mt-1 text-sm text-white/80">
          Todo acorde pode ser todo acorde, se você manjar os paranauê. Sobre o mesmo baixo,
          arpejos e escalas do mesmo universo harmônico são intercambiáveis e cada um vira
          uma sonoridade. Escolha o acorde e ouça cada caminho sobre ele.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <SeletorTom valor={fundamentalPc} onChange={setFundamentalPc} rotulo="Fundamental" />
          <label className="text-xs text-white/60">
            Tipo de acorde
            <select value={sufixo} onChange={(e) => setSufixo(e.target.value)}
              className="mt-1 w-full rounded-xl bg-brand-card px-3 py-2 text-base text-white">
              {tipos.map((t) => <option key={t.sufixo} value={t.sufixo}>{t.rotulo}</option>)}
            </select>
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-3xl font-black">{resultado.acorde.cifra}</span>
          <BotaoOuvir
            rotulo={`Ouvir o acorde ${resultado.acorde.cifra}`}
            texto="Ouvir o acorde"
            ativo={ctx.tocandoId === 'mesmo-acorde-base'}
            onClick={() => ctx.alternar('mesmo-acorde-base', async () => {
              await tocarAcorde(midisDoAcorde(resultado.acorde), ctx.instrumento);
            })}
          />
        </div>
      </div>
      {resultado.opcoes.map((opcao, indice) => {
        const id = `mesmo-acorde-${indice}`;
        const midis = opcao.notasPc.map((pc) => {
          let midi = raizMidi + ((pc - fundamentalPc + 12) % 12);
          if (midi < raizMidi) midi += 12;
          return midi;
        }).sort((a, b) => a - b);
        return (
          <div key={opcao.titulo} className="rounded-2xl bg-brand-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold">{opcao.titulo}</div>
              <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide">
                {opcao.tipo === 'arpejo' ? 'Arpejo' : 'Escala'}
              </span>
            </div>
            <div className="mt-1 text-sm text-white/80">
              Notas {opcao.notas.join(', ')}
              {opcao.formula ? `. Fórmula ${opcao.formula.join(', ')}` : ''}
            </div>
            <div className="mt-1 text-sm">
              Sobre {resultado.acorde.cifra}, vira <strong>{opcao.vira}</strong>.
            </div>
            <p className="mt-1 text-sm text-white/80">{opcao.explicacao}</p>
            <div className="mt-3">
              <BotaoOuvir
                rotulo={`Ouvir ${opcao.titulo} sobre ${resultado.acorde.cifra}`}
                texto={`Ouvir sobre ${resultado.acorde.cifra}`}
                ativo={ctx.tocandoId === id}
                onClick={() => ctx.alternar(id, async (onPasso) => {
                  await tocarAcorde(midisDoAcorde(resultado.acorde), ctx.instrumento, { duracaoSeg: 4 });
                  await tocarEscala([...midis, midis[0] + 12], ctx.instrumento, { descer: true, onPasso });
                })}
              />
            </div>
          </div>
        );
      })}
      <p className="text-sm text-white/70">
        Treino: toque o acorde em loop, fraseie um caminho por compasso e pouse nas notas
        do arpejo próprio. Quando o ouvido acostumar, misture dois caminhos na mesma frase.
      </p>
    </div>
  );
}


interface SemanaPlano {
  semana: number;
  nivel: 'Base' | 'Fluxo' | 'Controle';
  titulo: string;
  objetivo: string;
  pratica: string;
  ferramenta?: FerramentaId;
  ferramentaNome?: string;
}

const PLANO_12: SemanaPlano[] = [
  { semana: 1, nivel: 'Base', titulo: 'Intervalos no braço', objetivo: 'Enxergar distâncias entre notas em vez de decorar desenhos: 2ª, 3ª, 4ª, 5ª, 6ª, 7ª e 8ª a partir de qualquer casa.', pratica: '15 a 25 minutos por dia: escolha uma nota, ache cada intervalo cantando antes de tocar.', ferramenta: 'montar', ferramentaNome: 'Montar acorde' },
  { semana: 2, nivel: 'Base', titulo: 'Escala maior e enarmonia', objetivo: 'A escala maior como mapa mãe, bemol, sustenido e notas com dois nomes.', pratica: 'Toque a escala maior em dois tons por dia nomeando os graus em voz alta.', ferramenta: 'campo', ferramentaNome: 'Campo harmônico' },
  { semana: 3, nivel: 'Base', titulo: 'Tríades, CAGED e inversões', objetivo: 'Montar tríades maiores e menores em todas as regiões do braço, com inversões.', pratica: 'Uma tríade por dia em três regiões, ouvindo cada inversão no app.', ferramenta: 'montar', ferramentaNome: 'Montar acorde' },
  { semana: 4, nivel: 'Fluxo', titulo: 'Tétrades e inversões', objetivo: 'Acordes de quatro notas: 7M, m7 e dominante, com inversões ligadas por voz comum.', pratica: 'Ligue C7M a F7M e Cm7 a Eb7M movendo o mínimo possível os dedos.', ferramenta: 'montar', ferramentaNome: 'Montar acorde' },
  { semana: 5, nivel: 'Fluxo', titulo: 'Campo harmônico em graus', objetivo: 'Parar de decorar cifra e pensar em graus: o mesmo desenho serve para todos os tons.', pratica: 'Toque I, IV, V e ii, V, I em três tons diferentes sem olhar cifra.', ferramenta: 'campo', ferramentaNome: 'Campo harmônico' },
  { semana: 6, nivel: 'Fluxo', titulo: 'II, V, I e substituições', objetivo: 'A cadência principal maior e menor, com SubV7, backdoor e retorno cromático do IV.', pratica: 'Um II, V, I por dia com uma substituição diferente, ouvindo o baixo.', ferramenta: 'substituir', ferramentaNome: 'Substituir acordes' },
  { semana: 7, nivel: 'Controle', titulo: 'Pentatônica com intenção', objetivo: 'Mapear o braço com a pentatônica sabendo onde estão fundamental, terça e sétima.', pratica: 'Fraseie sobre backing track pousando nas notas alvo, sem subir e descer a escala.', ferramenta: 'escalas', ferramentaNome: 'Escalas e improviso' },
  { semana: 8, nivel: 'Controle', titulo: 'Pergunta, resposta e motivos', objetivo: 'Frasear como conversa: motivo curto, repetição com variação, dinâmica e expressão.', pratica: 'Grave 1 minuto de solo por dia e ouça onde a frase respira.', ferramenta: 'frases', ferramentaNome: 'Frases' },
  { semana: 9, nivel: 'Controle', titulo: 'Modos gregos de verdade', objetivo: 'Modo não é digitação: é sonoridade com nota característica, jônio, lídio, mixolídio, dórico e eólio.', pratica: 'Um modo por dia sobre um acorde só, destacando a nota característica.', ferramenta: 'modos', ferramentaNome: 'Modos gregos' },
  { semana: 10, nivel: 'Controle', titulo: 'Várias escalas, um acorde', objetivo: 'Arpejos intercambiáveis sobre o mesmo baixo: menor seis dórico, menor turbinado e caminhos do dominante.', pratica: 'Loop num acorde só, um caminho por compasso, pousando no arpejo próprio.', ferramenta: 'mesmo-acorde', ferramentaNome: 'Várias escalas, um acorde' },
  { semana: 11, nivel: 'Controle', titulo: 'Ouvido: progressões e baixo', objetivo: 'Reconhecer progressões clichês pelo ouvido e pelo caminho do baixo, ouvido vertical.', pratica: 'Ouça uma música por dia e escreva os graus antes de conferir a cifra.', ferramenta: 'dois-cinco-um', ferramentaNome: 'II, V, I' },
  { semana: 12, nivel: 'Controle', titulo: 'Repertório harmônico e finalização', objetivo: 'Juntar tudo numa música: substituições, empréstimo modal e final estendendo a expectativa.', pratica: 'Escolha uma música do repertório, rearmonize um trecho e toque para o professor.', ferramenta: 'substituir', ferramentaNome: 'Substituir acordes' },
];

function FerramentaPlano12({ abrirFerramenta }: { abrirFerramenta: (id: FerramentaId) => void }) {
  const [feitas, setFeitas] = useState<number[]>(() => {
    try {
      const bruto = window.localStorage.getItem('harmonia-plano-12');
      return bruto ? (JSON.parse(bruto) as number[]) : [];
    } catch { return []; }
  });
  const alternar = (semana: number) => {
    setFeitas((atual) => {
      const novas = atual.includes(semana)
        ? atual.filter((s) => s !== semana)
        : [...atual, semana].sort((a, b) => a - b);
      try { window.localStorage.setItem('harmonia-plano-12', JSON.stringify(novas)); } catch { /* sem persistencia */ }
      return novas;
    });
  };
  const pct = Math.round((feitas.length / PLANO_12.length) * 100);
  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-brand-card p-4">
        <div className="text-lg font-bold">Plano de 12 semanas</div>
        <p className="mt-1 text-sm text-white/80">
          Para quem já faz acordes e conhece alguma escala, mas se sente travado no desenho.
          O desenho mostra onde estão as notas, a harmonia mostra para onde ir. Uma semana de
          cada vez, 15 a 25 minutos por dia, com dias de revisão e de descanso. Marque a semana
          quando cumprir e traga o vídeo tocando para a aula.
        </p>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-white/10">
          <div className="h-full bg-brand-gradient transition-all" style={{ width: `${pct}%` }} />
        </div>
        <div className="mt-1 text-sm font-bold">{feitas.length} de 12 semanas · {pct}%</div>
      </div>
      {PLANO_12.map((item) => {
        const feita = feitas.includes(item.semana);
        return (
          <div key={item.semana} className={`rounded-2xl p-4 ${feita ? 'bg-brand-gradient text-white' : 'bg-brand-card text-white'}`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wide opacity-75">
                  Semana {item.semana} · {item.nivel}
                </div>
                <div className="font-bold">{item.titulo}</div>
              </div>
              <button type="button" onClick={() => alternar(item.semana)} aria-pressed={feita}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold ${feita ? 'bg-white text-black' : 'bg-white/15 text-white'}`}>
                {feita ? 'Feita' : 'Marcar feita'}
              </button>
            </div>
            <p className="mt-1 text-sm opacity-85">{item.objetivo}</p>
            <p className="mt-1 text-sm opacity-85"><strong>Prática:</strong> {item.pratica}</p>
            {item.ferramenta && (
              <button type="button" onClick={() => abrirFerramenta(item.ferramenta as FerramentaId)}
                className="mt-2 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white">
                Abrir {item.ferramentaNome}
              </button>
            )}
          </div>
        );
      })}
      <p className="text-sm text-white/70">
        Entenda. Toque. Conquiste. O plano é da Academia Voz que Conquista, para estudar com
        o professor acompanhando semana a semana.
      </p>
    </div>
  );
}

function FerramentaFrases({ ctx }: { ctx: ContextoFerramenta }) {
  const [contexto, setContexto] = useState<ContextoFrase>('maior');
  const [tonPc, setTonPc] = useState(0);
  const [aberta, setAberta] = useState<string | null>(null);
  const lista = FRASES_BANCO.filter((f) => f.contexto === contexto);
  const rotuloNivel = { iniciante: 'Iniciante', intermediario: 'Intermediário', avancado: 'Avançado' } as const;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-brand-card p-3 text-sm text-white/80">
        Banco de frases curtas de vocabulário clássico de improvisação, validadas contra a escala de cada contexto.
        Toque em ouvir, acompanhe a nota acesa na tablatura e na partitura, e transponha para o tom que quiser.
      </div>
      <div className="grid grid-cols-3 gap-1.5" role="tablist" aria-label="Contexto da frase">
        {CONTEXTOS_FRASE.map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={contexto === c.id}
            onClick={() => { ctx.parar(); setContexto(c.id); setAberta(null); }}
            className={`rounded-xl px-2 py-2 text-sm font-semibold text-white ${contexto === c.id ? 'bg-brand-gradient' : 'bg-white/10'}`}
          >
            {c.nome}
          </button>
        ))}
      </div>
      <SeletorTom
        valor={tonPc}
        onChange={(pc) => { ctx.parar(); setTonPc(pc); }}
        rotulo="Transpor para a fundamental"
      />
      <div className="space-y-2">
        {lista.map((fraseBanco) => {
          const notas = materializarFrase(fraseBanco, tonPc);
          const expandida = aberta === fraseBanco.id;
          const tocando = ctx.tocandoId === `frase-${fraseBanco.id}`;
          return (
            <div key={fraseBanco.id} className="rounded-2xl bg-brand-card p-3 text-white">
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setAberta(expandida ? null : fraseBanco.id)}
                  aria-expanded={expandida}
                  className="text-left"
                >
                  <span className="font-bold">{fraseBanco.nome}</span>
                  <span className="block text-sm text-white/60">
                    {fraseBanco.acorde}, {fraseBanco.escala}
                  </span>
                </button>
                <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold">
                  {rotuloNivel[fraseBanco.nivel]}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <BotaoOuvir
                  rotulo={`Ouvir a frase ${fraseBanco.nome}`}
                  texto="Ouvir a frase"
                  ativo={tocando}
                  onClick={() => {
                    setAberta(fraseBanco.id);
                    ctx.alternar(`frase-${fraseBanco.id}`, async (onPasso) => {
                      await tocarFrase(notas, 'violao', { onPasso });
                    });
                  }}
                />
                <span className="text-xs text-white/60">{notas.map((n) => n.nome).join(' ')}</span>
              </div>
              {expandida && (
                <div className="mt-3 space-y-2">
                  <p className="text-sm text-white/80">{fraseBanco.dica}</p>
                  <FraseVisual notas={notas} notaAtual={tocando ? ctx.passo : -1} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Ferramentas calculadas do Assistente de Harmonia: grade uniforme de
 * sete ferramentas, seletor Piano e Violao salvo no aparelho, botoes
 * Como montar levando ao Montar acorde e perguntas para o assistente.
 */
export function Ferramentas({ onPerguntar, initialTool: initialToolRaw = 'campo' }: Props) {
  const [ferramenta, setFerramenta] = useState<FerramentaId>((initialToolRaw === '251' ? 'dois-cinco-um' : (initialToolRaw as FerramentaId)) || 'campo');
  // Padrao de abertura: violao. Piano so quando a pessoa escolhe no
  // seletor, preferencia salva de teste anterior nao muda a abertura.
  const [instrumento, setInstrumento] = useState<InstrumentoOuvir>('violao');
  const [acordeParaMontar, setAcordeParaMontar] = useState('C');
  const [montarVersao, setMontarVersao] = useState(0);

  useEffect(() => {
    try {
      window.localStorage.setItem(CHAVE_INSTRUMENTO, instrumento);
    } catch {
      // Preferencia e conforto, nao pode quebrar a tela.
    }
  }, [instrumento]);

  const [tocandoId, setTocandoId] = useState<string | null>(null);
  const [passo, setPasso] = useState(-1);
  const tokenRef = useRef(0);

  const parar = () => {
    tokenRef.current += 1;
    pararTudo();
    setTocandoId(null);
    setPasso(-1);
  };

  const alternar = (id: string, executar: (onPasso: (indice: number) => void) => Promise<void>) => {
    if (tocandoId === id) {
      parar();
      return;
    }
    pararTudo();
    const token = tokenRef.current + 1;
    tokenRef.current = token;
    setTocandoId(id);
    setPasso(-1);
    void executar((indice) => {
      if (tokenRef.current === token) setPasso(indice);
    }).finally(() => {
      if (tokenRef.current === token) {
        setTocandoId(null);
        setPasso(-1);
      }
    });
  };

  useEffect(() => () => { pararTudo(); }, []);

  const ctx: ContextoFerramenta = {
    instrumento,
    onPerguntar,
    tocandoId,
    passo,
    alternar,
    parar,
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
              onClick={() => { parar(); setInstrumento(inst); }}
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
            onClick={() => { parar(); setFerramenta(f.id); }}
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
        {ferramenta === 'mesmo-acorde' && <FerramentaMesmoAcorde ctx={ctx} />}
        {ferramenta === 'plano-12' && <FerramentaPlano12 abrirFerramenta={(id) => { parar(); setFerramenta(id); }} />}
        {ferramenta === 'frases' && <FerramentaFrases ctx={ctx} />}
      </div>

      <footer className="border-t border-white/10 pt-3 text-center text-[11px] text-white/50">
        <div>{CREDITOS_AUDIO}</div>
        <div>Desenvolvido por Will · <a href="https://www.instagram.com/wilsonclaudiano" target="_blank" rel="noopener noreferrer" className="font-bold text-brand-pink underline">@wilsonclaudiano</a></div>
      </footer>
    </div>
  );
}
