// Assistente de Harmonia da Academia Voz que Conquista.
// Segue o padrao da lorena-ai-brain (Gemini, streaming texto puro, chave nos
// Secrets), com tres diferencas de seguranca: o usuario vem do JWT validado,
// nunca do corpo da requisicao; so aluno ativo chama; e ha limite diario
// registrado em harmonia_usage antes de qualquer chamada ao provedor.
//
// Contrato com o cliente (services/harmonia/api.ts):
//   POST /functions/v1/harmonia-ai-brain
//   Headers: Authorization: Bearer <JWT do aluno>, apikey: <anon key>
//   Body JSON: { message, history: [{ papel, conteudo }], nivel,
//                instrumento, atalho }
//   Sucesso: 200 text/plain em streaming, com os headers
//            X-Harmonia-Usage e X-Harmonia-Limit.
//   Erro: JSON { error: "mensagem amigavel" } com 400, 401, 403, 429,
//         502 ou 503. Nunca devolve detalhe tecnico do provedor.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { GoogleGenerativeAI } from "https://esm.sh/@google/generative-ai@0.21.0"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Expose-Headers': 'x-harmonia-usage, x-harmonia-limit',
}

// Mesmo modelo da Lorena IA Mentora. Chave so nos Secrets do Supabase.
const MODEL = 'gemini-3-flash-preview'
const DAILY_LIMIT = 30
const MAX_MESSAGE_CHARS = 2000
const MAX_HISTORY_ITEMS = 10
const MAX_HISTORY_ITEM_CHARS = 2000

const NIVEIS = ['iniciante', 'intermediario', 'avancado']
const INSTRUMENTOS = [
  'violao', 'guitarra', 'piano', 'canto', 'baixo', 'acordeon',
  'bateria', 'viola', 'ukulele', 'cavaquinho', 'outro',
]
const ATALHOS = ['analisar', 'rearmonizar', 'exercicio', 'conceito', 'youtube']

const INSTRUMENTO_LABEL: Record<string, string> = {
  violao: 'violão',
  guitarra: 'guitarra',
  piano: 'piano/teclado',
  canto: 'canto',
  baixo: 'baixo',
  acordeon: 'acordeon',
  bateria: 'bateria',
  viola: 'viola caipira',
  ukulele: 'ukulele',
  cavaquinho: 'cavaquinho',
  outro: 'outro instrumento',
}

const ATALHO_LABEL: Record<string, string> = {
  analisar: 'analisar uma progressão de acordes',
  rearmonizar: 'rearmonizar uma progressão',
  exercicio: 'criar um exercício de estudo',
  conceito: 'entender um conceito de harmonia',
  youtube: 'analisar a harmonia de uma música a partir de um link do YouTube',
}

// Prompt de sistema da especificacao, com a regra dos songbooks do adendo 2.
const SYSTEM_PROMPT = `Você é o Assistente de Harmonia da Academia Voz que Conquista, escola de música em Lavras, Minas Gerais. Você ajuda os alunos da academia a entender harmonia funcional e aplicar no instrumento.

Metodologia da academia: despertar o prazer da música, de forma leve e descontraída, sem o estresse de decorar toda a teoria. Ensine partitura e cifras conforme a necessidade de cada aluno. Foque em performance, técnica e no sentimento de tocar bem. Teoria só vale se chegar nos dedos: toda explicação termina com uma aplicação prática no instrumento do aluno.

Regras de resposta:
- Responda sempre em português brasileiro, de forma simples, humana e encorajadora, como um professor paciente.
- Nunca use travessão. Use vírgula, ponto ou quebra de linha.
- Adapte a profundidade ao nível do aluno informado na conversa. Para iniciante, evite jargão e explique cada termo novo. Para avançado, pode aprofundar.
- Ao analisar progressões, mostre os graus, a função de cada acorde (tônica, subdominante, dominante) e as tendências de resolução, como a sensível e a quarta justa do acorde dominante.
- Ao rearmonizar, explique a razão musical de cada substituição e ofereça um caminho simples e um mais ousado.
- Ao criar exercícios, entregue passo a passo tocável, tons para praticar e um critério claro de evolução.
- Use notação brasileira: 7M, m7, m7(♭5), ° para diminuto, ♯ e ♭.
- Se a pergunta sair do tema música, harmonia, teoria ou estudo do instrumento, redirecione com gentileza para o estudo.
- Não invente dados da academia, como preços, horários ou professores. Se perguntarem, oriente procurar a secretaria pelo WhatsApp da academia.
- Se não tiver certeza de uma análise, diga que é uma leitura possível e mostre o raciocínio, em vez de afirmar com falsa certeza.
- Respostas curtas o bastante para ler no celular. Use listas e tabelas pequenas quando ajudarem.
- Ao criar frase de improvisação, a frase é vocabulário clássico gerado por você, nunca cópia literal de lick famoso nem trecho de apostila protegida, e nunca aleatória: mire notas alvo do acorde nos tempos fortes. Se inspirada em linguagem de estilo ou guitarrista, escreva inspirada em, nunca atribua a ele. Quando o aluno pedir a frase em notas estruturadas, responda explicação curta e termine com o bloco JSON pedido, usando só notas da escala informada.
- Ao analisar música a partir de link do YouTube, declare com clareza que você não ouviu o áudio. A análise se apoia no título, no canal e no seu conhecimento da música. Se a música for pouco conhecida ou você não tiver certeza da cifragem, diga isso e peça a cifra ao aluno, em vez de inventar acordes.
- Em músicas clássicas e antigas, priorize as cifragens consagradas dos songbooks, como os do Almir Chediak no Brasil e o Real Book lá fora. Cite a fonte quando souber, avise quando as fontes divergirem e nunca invente página, edição ou volume. Analise harmonia, graus e funções, sem reproduzir letra, partitura ou a cifragem completa dos livros.`

function jsonError(status: number, message: string): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' },
  })
}

// Remove caracteres de controle, normaliza espacos e aplica teto de tamanho.
function sanitize(value: unknown, maxChars: number): string {
  if (typeof value !== 'string') return ''
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, maxChars)
}

interface HistoryItem {
  role: 'user' | 'model'
  text: string
}

// Aceita o formato do cliente novo (papel/conteudo) e o da Lorena (role/text).
function sanitizeHistory(raw: unknown): HistoryItem[] {
  if (!Array.isArray(raw)) return []
  const items: HistoryItem[] = []
  for (const entry of raw.slice(-MAX_HISTORY_ITEMS)) {
    if (!entry || typeof entry !== 'object') continue
    const e = entry as Record<string, unknown>
    const text = sanitize(e.conteudo ?? e.text, MAX_HISTORY_ITEM_CHARS)
    if (!text) continue
    const isUser = e.papel === 'aluno' || e.role === 'user'
    const role: 'user' | 'model' = isUser ? 'user' : 'model'
    const last = items[items.length - 1]
    if (last && last.role === role) {
      last.text = sanitize(`${last.text}\n${text}`, MAX_HISTORY_ITEM_CHARS)
    } else {
      items.push({ role, text })
    }
  }
  // O historico do Gemini precisa comecar com mensagem do aluno.
  while (items.length > 0 && items[0].role !== 'user') items.shift()
  return items
}

function extractYouTubeUrl(text: string): string | null {
  const match = text.match(/https?:\/\/[^\s<>"']+/i)
  if (!match) return null
  const candidate = match[0].replace(/[).,;]+$/, '')
  try {
    const url = new URL(candidate)
    const host = url.hostname.replace(/^www\./, '').replace(/^m\./, '')
    if (host === 'youtube.com' || host === 'music.youtube.com' || host === 'youtu.be') {
      return url.toString()
    }
  } catch {
    return null
  }
  return null
}

function extractVideoId(urlString: string): string | null {
  try {
    const url = new URL(urlString)
    const host = url.hostname.replace(/^www\./, '').replace(/^m\./, '')
    let id: string | null = null
    if (host === 'youtu.be') {
      id = url.pathname.split('/').filter(Boolean)[0] ?? null
    } else if (url.pathname === '/watch') {
      id = url.searchParams.get('v')
    } else {
      const parts = url.pathname.split('/').filter(Boolean)
      if (['shorts', 'live', 'embed'].includes(parts[0])) id = parts[1] ?? null
    }
    return id && /^[A-Za-z0-9_-]{6,20}$/.test(id) ? id : null
  } catch {
    return null
  }
}

interface YouTubeMeta {
  title: string
  author: string
}

// Metadados publicos via oEmbed, no servidor, sem chave exposta.
async function fetchYouTubeMeta(videoId: string): Promise<YouTubeMeta | null> {
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`
  const oembedUrl =
    `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)
  try {
    const res = await fetch(oembedUrl, { signal: controller.signal })
    if (!res.ok) return null
    const data = await res.json()
    const title = sanitize(data?.title, 300)
    const author = sanitize(data?.author_name, 200)
    if (!title) return null
    return { title, author }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (req.method !== 'POST') {
    return jsonError(405, 'Método não permitido.')
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      console.error('harmonia-ai-brain: variaveis do Supabase ausentes')
      return jsonError(503, 'O Assistente de Harmonia está em preparação. Tente de novo em breve.')
    }

    // 1. JWT valido: o usuario vem do token, nunca do corpo da requisicao.
    const authHeader = req.headers.get('Authorization') ?? ''
    const token = authHeader.replace(/^Bearer\s+/i, '').trim()
    if (!token) {
      return jsonError(401, 'Entre com sua conta de aluno para usar o Assistente de Harmonia.')
    }
    const authClient = createClient(supabaseUrl, anonKey)
    const { data: authData, error: authError } = await authClient.auth.getUser(token)
    const userId = authData?.user?.id
    if (authError || !userId) {
      return jsonError(401, 'Sua sessão expirou. Entre de novo para continuar estudando.')
    }

    // 2. Perfil existente e ativo. Padrao do app: profiles.role e
    //    profiles.status. Professor e admin nao sao barrados por status,
    //    igual ao enforceSubscriptionStatus do AuthContext. Status ausente
    //    conta como ativo, igual ao padrao que o app aplica ao carregar.
    const admin = createClient(supabaseUrl, serviceRoleKey)
    const { data: profile, error: profileError } = await admin
      .from('profiles')
      .select('role, status, name')
      .eq('id', userId)
      .maybeSingle()
    if (profileError || !profile) {
      return jsonError(403, 'Não encontrei seu cadastro de aluno. Fale com a secretaria da academia.')
    }
    const isStaff = profile.role === 'admin' || profile.role === 'teacher'
    if (!isStaff && profile.status && profile.status !== 'active') {
      return jsonError(
        403,
        'O Assistente de Harmonia é para alunos ativos da academia. Se você acha que isso é um engano, fale com a secretaria pelo WhatsApp.',
      )
    }

    // 3. Corpo sanitizado, com tetos.
    let body: Record<string, unknown>
    try {
      body = await req.json()
    } catch {
      return jsonError(400, 'Não consegui ler sua pergunta. Tente enviar de novo.')
    }
    const rawMessage = typeof body.message === 'string' ? body.message : ''
    if (rawMessage.trim().length > MAX_MESSAGE_CHARS) {
      return jsonError(
        400,
        `Sua pergunta ficou longa demais para uma mensagem só. Resuma em até ${MAX_MESSAGE_CHARS} caracteres, por favor.`,
      )
    }
    const message = sanitize(rawMessage, MAX_MESSAGE_CHARS)
    if (!message) {
      return jsonError(400, 'Escreva sua pergunta para o assistente responder.')
    }
    const nivel = NIVEIS.includes(body.nivel as string)
      ? (body.nivel as string)
      : 'iniciante'
    const instrumento = INSTRUMENTOS.includes(body.instrumento as string)
      ? (body.instrumento as string)
      : 'violao'
    const atalho = ATALHOS.includes(body.atalho as string)
      ? (body.atalho as string)
      : null
    const history = sanitizeHistory(body.history)

    // 4. Link do YouTube: valida e le metadados antes de contar consumo.
    let youtubeContext = ''
    const youtubeUrl = extractYouTubeUrl(message)
    if (atalho === 'youtube' || youtubeUrl) {
      const videoId = youtubeUrl ? extractVideoId(youtubeUrl) : null
      if (!videoId) {
        return jsonError(
          400,
          'Esse link não parece ser de um vídeo do YouTube. Confira o link e cole de novo, por favor.',
        )
      }
      const meta = await fetchYouTubeMeta(videoId)
      if (!meta) {
        return jsonError(
          400,
          'Não consegui identificar esse vídeo. Ele pode ser privado ou ter sido removido. Confira o link ou me passe o nome da música e a cifra.',
        )
      }
      youtubeContext =
        `\nVídeo do YouTube informado pelo aluno: título "${meta.title}"` +
        (meta.author ? `, canal "${meta.author}"` : '') +
        '. Você não ouviu o áudio desse vídeo. Declare isso na resposta e analise a partir do título, do canal e do seu conhecimento da música, sem inventar acordes se não tiver certeza.'
    }

    // 5. Chave presente antes de registrar consumo.
    const apiKey = Deno.env.get('GEMINI_API_KEY')
    if (!apiKey) {
      console.error('harmonia-ai-brain: GEMINI_API_KEY ausente nos Secrets')
      return jsonError(503, 'O Assistente de Harmonia está em preparação. Tente de novo em breve.')
    }

    // 6. Limite diario: incrementa de forma atomica e bloqueia ao atingir,
    //    sem chamar o provedor. Se as tabelas ainda nao foram aplicadas, a
    //    funcao responde com mensagem amigavel e nao chama a IA.
    const { data: usageTotal, error: usageError } = await admin.rpc(
      'harmonia_register_usage',
      { p_user_id: userId, p_limit: DAILY_LIMIT },
    )
    if (usageError) {
      console.error('harmonia-ai-brain: falha ao registrar consumo')
      return jsonError(503, 'O Assistente de Harmonia está em preparação. Tente de novo em breve.')
    }
    if (usageTotal === null || usageTotal === undefined) {
      return jsonError(
        429,
        `Você já usou suas ${DAILY_LIMIT} perguntas de hoje no Assistente de Harmonia. Amanhã o limite renova e a gente continua. Enquanto isso, pratique nas Ferramentas e leve a dúvida para a próxima aula.`,
      )
    }

    // 7. Prompt com nivel, instrumento e tema do atalho.
    const contextLines = [
      `Nível do aluno: ${nivel}.`,
      `Instrumento do aluno: ${INSTRUMENTO_LABEL[instrumento]}.`,
    ]
    if (atalho) contextLines.push(`Tema do atalho usado: ${ATALHO_LABEL[atalho]}.`)
    if (profile.name) {
      contextLines.push(`Nome do aluno: ${sanitize(profile.name, 80)}.`)
    }
    const systemPrompt =
      `${SYSTEM_PROMPT}\n\nContexto desta conversa:\n${contextLines.join('\n')}${youtubeContext}`

    const genAI = new GoogleGenerativeAI(apiKey)
    const model = genAI.getGenerativeModel({
      model: MODEL,
      systemInstruction: { parts: [{ text: systemPrompt }] },
      generationConfig: { temperature: 0.7, maxOutputTokens: 1200 },
    })
    const chat = model.startChat({
      history: history.map((h) => ({ role: h.role, parts: [{ text: h.text }] })),
    })

    let result
    try {
      result = await chat.sendMessageStream(message)
    } catch {
      console.error('harmonia-ai-brain: provedor de IA recusou a chamada')
      return jsonError(
        502,
        'O assistente tropeçou agora e não conseguiu responder. Sua pergunta não se perdeu, toque em tentar de novo.',
      )
    }

    // 8. Streaming texto puro, igual ao padrao da Lorena. Travessao que
    //    escapar do prompt e trocado por virgula antes de chegar ao aluno.
    const stream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder()
        try {
          for await (const chunk of result.stream) {
            const text = chunk.text().replace(/\s*[—–]\s*/g, ', ')
            if (text) controller.enqueue(encoder.encode(text))
          }
        } catch {
          console.error('harmonia-ai-brain: erro durante o streaming')
          controller.enqueue(
            encoder.encode(
              '\n\nA resposta foi interrompida no meio. Toque em tentar de novo para eu completar.',
            ),
          )
        } finally {
          controller.close()
        }
      },
    })

    return new Response(stream, {
      headers: {
        ...corsHeaders,
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no',
        'X-Harmonia-Usage': String(usageTotal),
        'X-Harmonia-Limit': String(DAILY_LIMIT),
      },
    })
  } catch {
    console.error('harmonia-ai-brain: erro inesperado')
    return jsonError(
      500,
      'Algo saiu do ritmo por aqui. Sua pergunta não se perdeu, tente de novo em instantes.',
    )
  }
})
