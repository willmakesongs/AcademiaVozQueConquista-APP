import React, { useState } from 'react';
import { HarmoniaChat } from '../components/harmonia/HarmoniaChat';
import { Ferramentas } from '../components/harmonia/Ferramentas';
import TocarJunto from '../components/harmonia/TocarJunto';

export interface HarmoniaScreenProps {
  onBack?: () => void;
  /** Pergunta inicial vinda de um modulo de teoria. Preenche o chat,
   *  sem enviar, para o aluno revisar antes. */
  initialQuestion?: string;
  /** Ferramenta inicial vinda de um modulo de teoria. Abre na aba
   *  Ferramentas, na ferramenta indicada. */
  initialTool?: string;
}

type HarmoniaTab = 'perguntar' | 'tocar' | 'ferramentas';

export const HarmoniaScreen: React.FC<HarmoniaScreenProps> = ({
  onBack,
  initialQuestion,
  initialTool,
}) => {
  const [tab, setTab] = useState<HarmoniaTab>(
    initialTool ? 'ferramentas' : 'perguntar',
  );
  const [pendingQuestion, setPendingQuestion] = useState<string | undefined>(
    initialQuestion,
  );
  const [questionNonce, setQuestionNonce] = useState(0);

  // Vindo das Ferramentas: troca para Perguntar com a pergunta preenchida,
  // aguardando o aluno confirmar o envio.
  const handlePerguntar = (pergunta: string) => {
    setPendingQuestion(pergunta);
    setQuestionNonce((n) => n + 1);
    setTab('perguntar');
  };

  return (
    <div className="min-h-screen bg-[#101622] flex flex-col">
      {/* Cabecalho com a logo oficial em evidencia e o slogan da area */}
      <header className={`${tab === 'tocar' ? 'pt-4 pb-3' : 'pt-8 pb-4'} px-5 bg-[#101622]/95 backdrop-blur-sm z-20 border-b border-white/5 sticky top-0`}>
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              onClick={onBack}
              className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center text-white shrink-0"
              aria-label="Voltar"
            >
              <span className="material-symbols-rounded">arrow_back</span>
            </button>
          )}
          <img
            src="/logo-vqc-simbolo.svg"
            alt="Logo Academia Voz que Conquista"
            className={`${tab === 'tocar' ? 'w-10 h-10' : 'w-14 h-14'} object-contain shrink-0`}
          />
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-white leading-tight">
              Assistente de Harmonia
            </h1>
            {tab !== 'tocar' && (<p className="text-[15px] font-semibold leading-tight">
              <span className="text-[#0081FF]">Entenda.</span>{' '}
              <span className="text-[#6F4CE7]">Toque.</span>{' '}
              <span className="text-[#FF00BC]">Conquiste.</span>
            </p>)}
            {tab !== 'tocar' && (<p className="text-[11px] text-gray-400">
              Academia Voz que Conquista
            </p>)}
          </div>
        </div>

        {/* Navegacao principal em largura total, aba ativa no degrade */}
        <nav
          className={`${tab === 'tocar' ? 'mt-3' : 'mt-4'} flex w-full bg-[#1A202C] border border-white/10 rounded-2xl p-1 gap-1`}
          aria-label="Assistente de Harmonia"
        >
          <button
            onClick={() => setTab('perguntar')}
            aria-pressed={tab === 'perguntar'}
            className={`flex-1 rounded-xl py-2.5 font-semibold text-sm flex items-center justify-center gap-2 transition ${
              tab === 'perguntar'
                ? 'bg-brand-gradient text-white shadow-lg'
                : 'text-gray-400'
            }`}
          >
            <span className="material-symbols-rounded text-[20px]">chat</span>
            Perguntar
          </button>
          <button
            onClick={() => setTab('tocar')}
            aria-pressed={tab === 'tocar'}
            className={`flex-1 rounded-xl py-2.5 font-semibold text-sm flex items-center justify-center gap-2 transition ${
              tab === 'tocar'
                ? 'bg-brand-gradient text-white shadow-lg'
                : 'text-gray-400'
            }`}
          >
            <span className="material-symbols-rounded text-[20px]">play_circle</span>
            Tocar junto
          </button>
          <button
            onClick={() => setTab('ferramentas')}
            aria-pressed={tab === 'ferramentas'}
            className={`flex-1 rounded-xl py-2.5 font-semibold text-sm flex items-center justify-center gap-2 transition ${
              tab === 'ferramentas'
                ? 'bg-brand-gradient text-white shadow-lg'
                : 'text-gray-400'
            }`}
          >
            <span className="material-symbols-rounded text-[20px]">piano</span>
            Ferramentas
          </button>
        </nav>
      </header>

      <main className="flex-1 px-4 py-4 w-full max-w-2xl mx-auto">
        {/* O chat fica montado ao trocar de aba, para nao perder a conversa.
            Nova conversa e Conversas ficam agrupadas no topo do chat. */}
        <div className={tab === 'perguntar' ? '' : 'hidden'}>
          <HarmoniaChat
            initialQuestion={pendingQuestion}
            initialQuestionNonce={questionNonce}
          />
        </div>
        {tab === 'tocar' && <TocarJunto />}
        {tab === 'ferramentas' && (
          <Ferramentas onPerguntar={handlePerguntar} initialTool={initialTool} />
        )}
      </main>

      <footer className="px-5 pt-4 pb-36 border-t border-white/5 flex flex-col items-center gap-1.5 text-center">
        <img
          src="/logo-vqc-simbolo.svg"
          alt="Logo Academia Voz que Conquista"
          className="w-10 h-10 object-contain"
        />
        <p className="text-[13px] font-medium text-gray-200">
          Desenvolvido por Will · <a href="https://www.instagram.com/wilsonclaudiano" target="_blank" rel="noopener noreferrer" className="font-bold text-brand-pink underline">@wilsonclaudiano</a>
        </p>
        <p className="text-[12px] text-gray-400">
          Versão 1.38 · Atualizado em 1 de janeiro de 2027
        </p>
        <p className="text-[11px] leading-relaxed text-gray-500 max-w-md">
          Amostras de piano: Salamander Grand Piano (Yamaha C5), CC BY 3.0.
          Violão de aço do Tocar junto: Meta Steel Guitar, CC0, com reserva
          FluidR3 GM, CC BY 3.0.
        </p>
      </footer>
    </div>
  );
};
