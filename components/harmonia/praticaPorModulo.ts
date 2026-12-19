// Mapa de prática do Assistente de Harmonia por módulo de Teoria Musical.
// Chave: número do módulo (01..12) ou trecho do título. Ferramenta: id em Ferramentas.
export interface PraticaModulo { ferramenta: string; rotulo: string; pergunta: string }
const MAPA: Record<string, PraticaModulo> = {
  '01': { ferramenta: 'montar', rotulo: 'Ouvir notas e montar acorde maior e menor', pergunta: 'Me explique os fundamentos do som com um exercício prático no meu instrumento.' },
  '02': { ferramenta: 'montar', rotulo: 'Teclado e braço com nome das notas', pergunta: 'Me ajude a ler cifras e notas com um exercício de notação musical.' },
  '03': { ferramenta: 'escalas', rotulo: 'Backing tracks para praticar o pulso', pergunta: 'Crie um exercício de ritmo e divisão para eu praticar contando em voz alta.' },
  '04': { ferramenta: 'modos', rotulo: 'Modos gregos e campo harmônico maior', pergunta: 'Me explique a escala maior e os modos com aplicação no meu instrumento.' },
  '05': { ferramenta: 'campo', rotulo: 'Campo menor nas três formas e arpejos', pergunta: 'Compare as escalas menores natural, harmônica e melódica com exemplos em acordes.' },
  '06': { ferramenta: 'montar', rotulo: 'Montar acorde CAGED e piano com inversões', pergunta: 'Me ensine a formar tríades e tétrades com exercício de montagem de acordes.' },
  '07': { ferramenta: 'campo', rotulo: 'Exercício de fixação no seu nível', pergunta: 'Crie um quiz de fixação de teoria no meu nível, uma pergunta por vez.' },
  '08': { ferramenta: 'campo', rotulo: 'Campo harmônico nos 12 tons, ouvir cada grau', pergunta: 'Me explique o campo harmônico maior com exercício nos 12 tons.' },
  '09': { ferramenta: '251', rotulo: 'II-V-I maior e menor e funções', pergunta: 'Analise as funções tônica, subdominante e dominante num II-V-I.' },
  '10': { ferramenta: 'substituir', rotulo: 'Substituir acordes e cadências', pergunta: 'Me mostre cadências e preparações com substituições práticas.' },
  '11': { ferramenta: 'substituir', rotulo: 'Dominantes secundários e SubV7', pergunta: 'Me explique dominantes secundários e SubV7 com exemplos tocáveis.' },
  '12': { ferramenta: 'substituir', rotulo: 'Empréstimo modal, backdoor e análise por link', pergunta: 'Me explique empréstimo modal e backdoor, e como analisar uma música clássica.' },
};
export function praticaDoModulo(numero: string, titulo: string): PraticaModulo {
  const n = (numero || '').replace(/\D/g, '').padStart(2, '0').slice(-2);
  return MAPA[n] || { ferramenta: 'campo', rotulo: 'Praticar no Assistente de Harmonia', pergunta: `Me ajude a praticar o módulo ${titulo} com um exercício no meu instrumento.` };
}
