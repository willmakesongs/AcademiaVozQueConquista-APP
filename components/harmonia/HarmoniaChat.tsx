import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import {
  HARMONIA_INSTRUMENTOS,
  HARMONIA_NIVEIS,
  HarmoniaAtalho,
  HarmoniaConversation,
  HarmoniaInstrumento,
  HarmoniaMessage,
  HarmoniaNivel,
  HarmoniaPreferences,
  DEFAULT_PREFERENCES,
  askHarmonia,
  createConversation,
  deleteConversation,
  isHarmoniaLocalFallback,
  listConversations,
  listMessages,
  loadPreferences,
  saveMessage,
  savePreferences,
} from '../../services/harmonia/api';

export interface HarmoniaChatProps {
  /** Pergunta vinda de um modulo de teoria ou de uma ferramenta.
   *  Preenche o campo para o aluno revisar e enviar, nunca envia sozinha. */
  initialQuestion?: string;
  /** Mude este numero para preencher o campo de novo com a mesma pergunta. */
  initialQuestionNonce?: number;
}

interface ChatError {
  message: string;
  text: string;
  atalho: HarmoniaAtalho | null;
}

const ATALHOS: { value: HarmoniaAtalho; label: string; icon: string }[] = [
  { value: 'analisar', label: 'Analisar progressão', icon: 'music_note' },
  { value: 'rearmonizar', label: 'Rearmonizar', icon: 'shuffle' },
  { value: 'exercicio', label: 'Criar exercício', icon: 'school' },
  { value: 'conceito', label: 'Entender conceito', icon: 'lightbulb' },
  { value: 'youtube', label: 'Música do YouTube', icon: 'smart_display' },
];

const TEMAS_EXERCICIO = [
  'campo harmônico maior',
  'campo harmônico menor',
  'II-V-I maior',
  'II-V-I menor',
  'modos gregos',
  'dominantes secundários',
  'empréstimo modal',
  'SubV7 e substituição por trítono',
  'cadências',
  'inversões de acordes',
];

function instrumentoLabel(value: HarmoniaInstrumento): string {
  return HARMONIA_INSTRUMENTOS.find((i) => i.value === value)?.label ?? value;
}

function nivelLabel(value: HarmoniaNivel): string {
  return HARMONIA_NIVEIS.find((n) => n.value === value)?.label ?? value;
}

export const HarmoniaChat: React.FC<HarmoniaChatProps> = ({
  initialQuestion,
  initialQuestionNonce,
}) => {
  const { user } = useAuth();
  const blocked =
    !user ||
    user.id === 'guest' ||
    (user.role === 'student' && user.status !== 'active');

  const [prefs, setPrefs] = useState<HarmoniaPreferences>(DEFAULT_PREFERENCES);
  const [conversations, setConversations] = useState<HarmoniaConversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<HarmoniaMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [error, setError] = useState<ChatError | null>(null);
  const [showConversations, setShowConversations] = useState(false);
  const [openShortcut, setOpenShortcut] = useState<HarmoniaAtalho | null>(null);
  const [form, setForm] = useState<Record<string, string>>({ tema: TEMAS_EXERCICIO[0] });
  const [usoHoje, setUsoHoje] = useState<number | null>(null);
  const [limiteDiario, setLimiteDiario] = useState<number | null>(null);
  const [localFallback, setLocalFallback] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const messagesRef = useRef<HarmoniaMessage[]>([]);
  messagesRef.current = messages;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [loadedPrefs, loadedConversations] = await Promise.all([
        loadPreferences(),
        listConversations(),
      ]);
      if (cancelled) return;
      setPrefs(loadedPrefs);
      setConversations(loadedConversations);
      setLocalFallback(isHarmoniaLocalFallback());
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (initialQuestion && initialQuestion.trim()) {
      setInput(initialQuestion.trim().slice(0, 2000));
      inputRef.current?.focus();
    }
    // initialQuestionNonce entra para repetir a mesma pergunta se pedido.
  }, [initialQuestion, initialQuestionNonce]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages, streamingText, sending]);

  const updatePrefs = (next: HarmoniaPreferences) => {
    setPrefs(next);
    void savePreferences(next).then(() => setLocalFallback(isHarmoniaLocalFallback()));
  };

  const startNewConversation = () => {
    setActiveConversationId(null);
    setMessages([]);
    setInput('');
    setError(null);
    setOpenShortcut(null);
    setShowConversations(false);
    inputRef.current?.focus();
  };

  const openConversation = async (conversation: HarmoniaConversation) => {
    setActiveConversationId(conversation.id);
    setShowConversations(false);
    setError(null);
    setMessages(await listMessages(conversation.id));
  };

  const removeConversation = async (conversation: HarmoniaConversation) => {
    const ok = window.confirm(
      `Excluir a conversa "${conversation.titulo}"? Essa ação não tem volta.`,
    );
    if (!ok) return;
    await deleteConversation(conversation.id);
    setConversations((prev) => prev.filter((c) => c.id !== conversation.id));
    if (activeConversationId === conversation.id) {
      setActiveConversationId(null);
      setMessages([]);
    }
  };

  const send = async (
    rawText: string,
    atalho: HarmoniaAtalho | null,
    options: { retry?: boolean } = {},
  ) => {
    const text = rawText.trim().slice(0, 2000);
    if (!text || sending || blocked) return;

    const previous = messagesRef.current;
    const historySource =
      options.retry &&
      previous.length > 0 &&
      previous[previous.length - 1].papel === 'aluno'
        ? previous.slice(0, -1)
        : previous;
    const history = historySource.slice(-10).map((m) => ({
      papel: m.papel,
      conteudo: m.conteudo,
    }));

    setSending(true);
    setStreamingText('');
    setError(null);

    try {
      let conversationId = activeConversationId;
      if (!conversationId) {
        const created = await createConversation(text.slice(0, 60));
        conversationId = created.id;
        setActiveConversationId(created.id);
        setConversations((prev) => [created, ...prev]);
      }

      if (!options.retry) {
        const optimistic: HarmoniaMessage = {
          id: `temp-${Date.now()}`,
          conversationId,
          papel: 'aluno',
          conteudo: text,
          atalho,
          createdAt: new Date().toISOString(),
        };
        setMessages((prev) => [...prev, optimistic]);
        const saved = await saveMessage(conversationId, 'aluno', text, atalho);
        setMessages((prev) =>
          prev.map((m) => (m.id === optimistic.id ? saved : m)),
        );
      }

      const result = await askHarmonia({
        message: text,
        history,
        nivel: prefs.nivel,
        instrumento: prefs.instrumento,
        atalho,
        onChunk: setStreamingText,
      });
      if (result.usoHoje !== null) setUsoHoje(result.usoHoje);
      if (result.limiteDiario !== null) setLimiteDiario(result.limiteDiario);

      const answer: HarmoniaMessage = {
        id: `temp-answer-${Date.now()}`,
        conversationId,
        papel: 'assistente',
        conteudo: result.texto,
        atalho,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, answer]);
      setStreamingText('');
      const savedAnswer = await saveMessage(
        conversationId,
        'assistente',
        result.texto,
        atalho,
      );
      setMessages((prev) =>
        prev.map((m) => (m.id === answer.id ? savedAnswer : m)),
      );
      setConversations((prev) =>
        [...prev].sort((a, b) =>
          a.id === conversationId ? -1 : b.id === conversationId ? 1 : 0,
        ),
      );
    } catch (err: any) {
      // A pergunta fica na tela e o botao de tentar de novo reenvia a mesma.
      setStreamingText('');
      setError({
        message:
          err?.message ??
          'O assistente tropeçou agora. Sua pergunta não se perdeu, toque em tentar de novo.',
        text,
        atalho,
      });
    } finally {
      setSending(false);
      setLocalFallback(isHarmoniaLocalFallback());
    }
  };

  const submitFreeQuestion = () => {
    if (!input.trim()) return;
    const text = input;
    setInput('');
    void send(text, null);
  };

  const submitShortcut = () => {
    if (!openShortcut) return;
    const nivel = nivelLabel(prefs.nivel).toLowerCase();
    const instrumento = instrumentoLabel(prefs.instrumento).toLowerCase();
    let text = '';
    if (openShortcut === 'analisar') {
      if (!form.progressao?.trim()) return;
      text = `Analise esta progressão: ${form.progressao.trim()}.`;
      if (form.tom?.trim()) text += ` O tom é ${form.tom.trim()}.`;
      text +=
        ' Mostre os graus, a função de cada acorde, as tendências de resolução e o porquê de soar assim.';
    } else if (openShortcut === 'rearmonizar') {
      if (!form.progressao?.trim()) return;
      text = `Rearmonize esta progressão: ${form.progressao.trim()}.`;
      if (form.estilo?.trim()) text += ` Estilo desejado: ${form.estilo.trim()}.`;
      text +=
        ' Explique a razão musical de cada substituição e ofereça um caminho simples e um mais ousado.';
    } else if (openShortcut === 'exercicio') {
      text = `Crie um exercício de ${form.tema || TEMAS_EXERCICIO[0]} para nível ${nivel} no ${instrumento}, com passo a passo tocável, tons para praticar e critério de evolução.`;
    } else if (openShortcut === 'conceito') {
      if (!form.conceito?.trim()) return;
      text = `Explique o conceito de ${form.conceito.trim()} de forma simples, com um exemplo prático em acordes e um mini exercício para aplicar no ${instrumento}.`;
    } else if (openShortcut === 'youtube') {
      if (!form.link?.trim()) return;
      text = `Analise a harmonia desta música do YouTube: ${form.link.trim()}. Quero entender o tom, os graus, as funções e os recursos que a música usa.`;
    }
    const atalho = openShortcut;
    setOpenShortcut(null);
    setForm({ tema: TEMAS_EXERCICIO[0] });
    void send(text, atalho);
  };

  const fieldClass =
    'w-full bg-[#101622] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-[#6F4CE7]';

  return (
    <div className="flex flex-col gap-3">
      {/* Nova conversa como acao principal, Conversas agrupada ao lado */}
      <div className="flex gap-2">
        <button
          onClick={startNewConversation}
          className="flex-1 bg-brand-gradient text-white font-semibold rounded-2xl py-3 px-4 flex items-center justify-center gap-2 shadow-lg active:scale-[0.99] transition"
        >
          <span className="material-symbols-rounded">add_comment</span>
          Nova conversa
        </button>
        <button
          onClick={() => setShowConversations((v) => !v)}
          className="bg-[#1A202C] border border-white/10 text-white font-medium rounded-2xl py-3 px-4 flex items-center gap-2 active:scale-[0.99] transition"
          aria-expanded={showConversations}
        >
          <span className="material-symbols-rounded">forum</span>
          Conversas
          {conversations.length > 0 && (
            <span className="bg-[#6F4CE7] text-white text-[11px] font-bold rounded-full px-2 py-0.5">
              {conversations.length}
            </span>
          )}
        </button>
      </div>

      {showConversations && (
        <div className="bg-[#1A202C] border border-white/10 rounded-2xl p-2 max-h-72 overflow-y-auto hide-scrollbar">
          {conversations.length === 0 ? (
            <p className="text-sm text-gray-400 p-3">
              Nenhuma conversa salva ainda. Faça a primeira pergunta e ela fica
              guardada aqui para você continuar depois.
            </p>
          ) : (
            conversations.map((conversation) => (
              <div
                key={conversation.id}
                className={`flex items-center gap-2 rounded-xl px-3 py-2.5 ${
                  conversation.id === activeConversationId
                    ? 'bg-[#6F4CE7]/20 border border-[#6F4CE7]/40'
                    : 'border border-transparent'
                }`}
              >
                <button
                  onClick={() => void openConversation(conversation)}
                  className="flex-1 text-left min-w-0"
                >
                  <span className="block text-sm text-white truncate">
                    {conversation.titulo}
                  </span>
                  <span className="block text-[11px] text-gray-500">
                    {new Date(conversation.updatedAt).toLocaleDateString('pt-BR', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                </button>
                <button
                  onClick={() => void removeConversation(conversation)}
                  className="w-9 h-9 rounded-full bg-white/5 text-gray-400 flex items-center justify-center shrink-0"
                  aria-label={`Excluir conversa ${conversation.titulo}`}
                >
                  <span className="material-symbols-rounded text-[20px]">delete</span>
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* Nivel e instrumento salvos, enviados em toda pergunta */}
      <div className="bg-[#1A202C] border border-white/10 rounded-2xl p-3 flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-widest text-gray-500 w-20 shrink-0">
            Nível
          </span>
          <div className="flex flex-1 bg-[#101622] rounded-xl p-1 gap-1">
            {HARMONIA_NIVEIS.map((nivel) => (
              <button
                key={nivel.value}
                onClick={() => updatePrefs({ ...prefs, nivel: nivel.value })}
                className={`flex-1 rounded-lg py-1.5 text-[13px] font-medium transition ${
                  prefs.nivel === nivel.value
                    ? 'bg-brand-gradient text-white'
                    : 'text-gray-400'
                }`}
              >
                {nivel.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <label
            htmlFor="harmonia-instrumento"
            className="text-[11px] font-bold uppercase tracking-widest text-gray-500 w-20 shrink-0"
          >
            Instrumento
          </label>
          <select
            id="harmonia-instrumento"
            value={prefs.instrumento}
            onChange={(e) =>
              updatePrefs({
                ...prefs,
                instrumento: e.target.value as HarmoniaInstrumento,
              })
            }
            className="flex-1 bg-[#101622] border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-[#6F4CE7]"
          >
            {HARMONIA_INSTRUMENTOS.map((instrumento) => (
              <option key={instrumento.value} value={instrumento.value}>
                {instrumento.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Atalhos guiados */}
      <div className="flex flex-wrap gap-2">
        {ATALHOS.map((atalho) => (
          <button
            key={atalho.value}
            onClick={() =>
              setOpenShortcut((current) =>
                current === atalho.value ? null : atalho.value,
              )
            }
            className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-medium border transition active:scale-[0.98] ${
              openShortcut === atalho.value
                ? 'bg-brand-gradient text-white border-transparent'
                : 'bg-[#1A202C] text-gray-200 border-white/10'
            }`}
          >
            <span className="material-symbols-rounded text-[18px]">{atalho.icon}</span>
            {atalho.label}
          </button>
        ))}
      </div>

      {openShortcut && (
        <div className="bg-[#1A202C] border border-[#6F4CE7]/40 rounded-2xl p-4 flex flex-col gap-3">
          {openShortcut === 'analisar' && (
            <>
              <input
                className={fieldClass}
                placeholder="Progressão, por exemplo: Dm7 G7 Cmaj7"
                value={form.progressao ?? ''}
                onChange={(e) => setForm({ ...form, progressao: e.target.value })}
              />
              <input
                className={fieldClass}
                placeholder="Tom, se você souber (opcional)"
                value={form.tom ?? ''}
                onChange={(e) => setForm({ ...form, tom: e.target.value })}
              />
            </>
          )}
          {openShortcut === 'rearmonizar' && (
            <>
              <input
                className={fieldClass}
                placeholder="Progressão original, por exemplo: C Am Dm G7"
                value={form.progressao ?? ''}
                onChange={(e) => setForm({ ...form, progressao: e.target.value })}
              />
              <input
                className={fieldClass}
                placeholder="Estilo desejado: bossa nova, jazz, pop... (opcional)"
                value={form.estilo ?? ''}
                onChange={(e) => setForm({ ...form, estilo: e.target.value })}
              />
            </>
          )}
          {openShortcut === 'exercicio' && (
            <select
              className={fieldClass}
              value={form.tema ?? TEMAS_EXERCICIO[0]}
              onChange={(e) => setForm({ ...form, tema: e.target.value })}
              aria-label="Tema do exercício"
            >
              {TEMAS_EXERCICIO.map((tema) => (
                <option key={tema} value={tema}>
                  {tema}
                </option>
              ))}
            </select>
          )}
          {openShortcut === 'conceito' && (
            <input
              className={fieldClass}
              placeholder="Conceito, por exemplo: empréstimo modal"
              value={form.conceito ?? ''}
              onChange={(e) => setForm({ ...form, conceito: e.target.value })}
            />
          )}
          {openShortcut === 'youtube' && (
            <>
              <input
                className={fieldClass}
                placeholder="Cole o link da música no YouTube"
                inputMode="url"
                value={form.link ?? ''}
                onChange={(e) => setForm({ ...form, link: e.target.value })}
              />
              <p className="text-[12px] leading-relaxed text-gray-400">
                O assistente não ouve o áudio. Ele lê o título e o canal do
                vídeo e analisa pelo conhecimento da música. Se não tiver
                certeza da cifragem, ele pede a cifra para você em vez de
                inventar acordes.
              </p>
            </>
          )}
          <button
            onClick={submitShortcut}
            disabled={sending || blocked}
            className="bg-brand-gradient text-white font-semibold rounded-xl py-2.5 disabled:opacity-50"
          >
            Perguntar ao assistente
          </button>
        </div>
      )}

      {blocked && (
        <div className="bg-[#1A202C] border border-[#FF00BC]/40 rounded-2xl p-4 text-sm text-gray-200 leading-relaxed">
          O Assistente de Harmonia é para alunos ativos da Academia Voz que
          Conquista. Entre com sua conta de aluno ou fale com a secretaria
          pelo WhatsApp para liberar seu acesso.
        </div>
      )}

      {/* Conversa */}
      <div
        ref={scrollRef}
        className="flex flex-col gap-4 overflow-y-auto hide-scrollbar max-h-[52vh] min-h-[180px] pr-0.5"
      >
        {messages.length === 0 && !sending && (
          <div className="bg-gradient-to-br from-[#2D3748] to-[#1A202C] border border-white/5 rounded-2xl rounded-tl-none p-4 text-sm leading-relaxed text-gray-100 max-w-[92%]">
            Olá! Eu sou o Assistente de Harmonia da academia. Pergunte sobre
            acordes, progressões e conceitos, ou use um atalho acima. Toda
            explicação termina com algo para tocar no seu instrumento.
          </div>
        )}
        {messages.map((message) => (
          <div
            key={message.id}
            className={`flex flex-col ${
              message.papel === 'aluno' ? 'items-end' : 'items-start'
            }`}
          >
            <div
              className={`max-w-[92%] rounded-2xl p-4 text-sm leading-relaxed whitespace-pre-wrap ${
                message.papel === 'aluno'
                  ? 'bg-[#1A202C] text-white rounded-tr-none border border-white/10'
                  : 'bg-gradient-to-br from-[#2D3748] to-[#1A202C] text-gray-100 rounded-tl-none border border-white/5'
              }`}
            >
              {message.conteudo}
            </div>
          </div>
        ))}
        {sending && streamingText && (
          <div className="flex flex-col items-start">
            <div className="max-w-[92%] rounded-2xl rounded-tl-none p-4 text-sm leading-relaxed whitespace-pre-wrap bg-gradient-to-br from-[#2D3748] to-[#1A202C] text-gray-100 border border-white/5">
              {streamingText}
            </div>
          </div>
        )}
        {sending && !streamingText && (
          <div className="flex flex-col items-start" aria-live="polite">
            <div className="rounded-2xl rounded-tl-none px-4 py-3 bg-gradient-to-br from-[#2D3748] to-[#1A202C] border border-white/5 flex items-center gap-2">
              <span className="flex gap-1">
                <span className="w-2 h-2 rounded-full bg-[#0081FF] animate-bounce" />
                <span className="w-2 h-2 rounded-full bg-[#6F4CE7] animate-bounce [animation-delay:120ms]" />
                <span className="w-2 h-2 rounded-full bg-[#FF00BC] animate-bounce [animation-delay:240ms]" />
              </span>
              <span className="text-[11px] font-bold uppercase tracking-widest text-gray-400">
                Digitando
              </span>
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="bg-[#1A202C] border border-[#FF00BC]/50 rounded-2xl p-4 flex flex-col gap-3">
          <p className="text-sm text-gray-100 leading-relaxed">{error.message}</p>
          <button
            onClick={() => void send(error.text, error.atalho, { retry: true })}
            disabled={sending}
            className="self-start bg-brand-gradient text-white text-sm font-semibold rounded-xl px-4 py-2 flex items-center gap-2 disabled:opacity-50"
          >
            <span className="material-symbols-rounded text-[18px]">refresh</span>
            Tentar de novo
          </button>
        </div>
      )}

      {/* Campo de pergunta livre */}
      <div className="flex gap-2 items-end bg-[#1A202C] p-2 rounded-2xl border border-white/10 focus-within:border-[#6F4CE7] transition">
        <textarea
          ref={inputRef}
          value={input}
          maxLength={2000}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              submitFreeQuestion();
            }
          }}
          placeholder="Pergunte sobre harmonia..."
          rows={1}
          disabled={blocked}
          className="flex-1 bg-transparent text-white text-sm p-3 max-h-32 min-h-[44px] focus:outline-none resize-none placeholder:text-gray-500 disabled:opacity-50"
        />
        <button
          onClick={submitFreeQuestion}
          disabled={!input.trim() || sending || blocked}
          className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
            input.trim() && !blocked
              ? 'bg-brand-gradient text-white shadow-lg'
              : 'bg-white/5 text-gray-600'
          }`}
          aria-label="Enviar pergunta"
        >
          <span className="material-symbols-rounded">send</span>
        </button>
      </div>

      <div className="flex items-center justify-between gap-2 px-1">
        <p className="text-[11px] text-gray-500">
          O assistente pode errar. Confira com seu professor na aula.
        </p>
        {usoHoje !== null && limiteDiario !== null && (
          <p className="text-[11px] text-gray-500 shrink-0">
            Perguntas hoje: {usoHoje} de {limiteDiario}
          </p>
        )}
      </div>
      {localFallback && (
        <p className="text-[11px] text-gray-500 px-1">
          Suas conversas estão salvas neste aparelho por enquanto.
        </p>
      )}
    </div>
  );
};
