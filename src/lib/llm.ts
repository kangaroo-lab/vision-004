import Groq from 'groq-sdk'

export interface Message {
  role: 'user' | 'assistant'
  content: string
}

export interface LLMProvider {
  chat(systemPrompt: string, messages: Message[]): Promise<string>
  chatRaw(systemPrompt: string, messages: Message[]): Promise<string>
  stream(systemPrompt: string, messages: Message[]): AsyncIterable<string>
}

// Llamaの他言語混入を防ぐガード（Geminiは不要だが付与しても無害）
const JP_GUARD = '【言語規則】出力は必ず日本語のみ。日本語の漢字・ひらがな・カタカナ・英数字のみ使用。中国語・ベトナム語・韓国語など他言語の文字を一切混入しないこと。\n\n'

class GroqProvider implements LLMProvider {
  private client: Groq
  private model: string

  constructor(model: string) {
    this.client = new Groq({ apiKey: process.env.GROQ_API_KEY })
    this.model = model
  }

  private guard(systemPrompt: string): string {
    return JP_GUARD + systemPrompt
  }

  async chat(systemPrompt: string, messages: Message[]): Promise<string> {
    const res = await this.client.chat.completions.create({
      model: this.model,
      messages: [{ role: 'system', content: this.guard(systemPrompt) }, ...messages],
    })
    return res.choices[0].message.content ?? ''
  }

  async chatRaw(systemPrompt: string, messages: Message[]): Promise<string> {
    const res = await this.client.chat.completions.create({
      model: this.model,
      messages: [{ role: 'system', content: systemPrompt }, ...messages],
    })
    return res.choices[0].message.content ?? ''
  }

  async *stream(systemPrompt: string, messages: Message[]): AsyncIterable<string> {
    const stream = await this.client.chat.completions.create({
      model: this.model,
      messages: [{ role: 'system', content: this.guard(systemPrompt) }, ...messages],
      stream: true,
    })
    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content
      if (delta) yield delta
    }
  }
}

// OpenAI互換API用プロバイダー（Gemini / OpenRouter / Together.ai / Fireworks.ai など）
class OpenAICompatibleProvider implements LLMProvider {
  private baseURL: string
  private apiKey: string
  private model: string

  constructor(baseURL: string, apiKey: string, model: string) {
    this.baseURL = baseURL
    this.apiKey = apiKey
    this.model = model
  }

  private async request(systemPrompt: string, messages: Message[], useJPGuard = true): Promise<string> {
    const sp = useJPGuard ? JP_GUARD + systemPrompt : systemPrompt
    const res = await fetch(`${this.baseURL}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${this.apiKey}` },
      body: JSON.stringify({
        model: this.model,
        messages: [{ role: 'system', content: sp }, ...messages],
      }),
    })
    if (!res.ok) throw new Error(`LLM API error: ${res.status} ${await res.text()}`)
    const data = await res.json()
    return data.choices?.[0]?.message?.content ?? ''
  }

  async chat(systemPrompt: string, messages: Message[]): Promise<string> {
    return this.request(systemPrompt, messages, true)
  }

  async chatRaw(systemPrompt: string, messages: Message[]): Promise<string> {
    return this.request(systemPrompt, messages, false)
  }

  async *stream(systemPrompt: string, messages: Message[]): AsyncIterable<string> {
    const sp = JP_GUARD + systemPrompt
    const res = await fetch(`${this.baseURL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages: [{ role: 'system', content: sp }, ...messages],
        stream: true,
      }),
    })
    if (!res.ok) throw new Error(`LLM API stream error: ${res.status}`)
    const reader = res.body!.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue
        const data = line.slice(6).trim()
        if (data === '[DONE]') return
        try {
          const parsed = JSON.parse(data)
          const delta = parsed.choices?.[0]?.delta?.content
          if (delta) yield delta
        } catch { /* skip malformed SSE chunk */ }
      }
    }
  }
}

// ─── フォールバック付きプロバイダー ──────────────────────────────
// 503 / 429 / 500 系のサーバーエラー時に次のプロバイダーへ自動切替
class WithFallback implements LLMProvider {
  private providers: LLMProvider[]

  constructor(...providers: LLMProvider[]) {
    this.providers = providers
  }

  private isRetryable(err: unknown): boolean {
    if (!(err instanceof Error)) return false
    // メッセージに HTTP ステータスコードが含まれる（OpenAICompatibleProvider の throw パターン）
    if (/\b(503|429|500|502|504)\b/.test(err.message)) return true
    // Groq SDK / OpenAI SDK は err.status にステータスコードを持つ
    const status = (err as { status?: number }).status
    if (status && [429, 500, 502, 503, 504].includes(status)) return true
    // モデルが存在しない (404 model_not_found) → 次プロバイダーへ
    if (status === 404) return true
    const code = (err as { error?: { code?: string }; code?: string }).error?.code ?? (err as { code?: string }).code
    if (code === 'model_not_found' || code === 'model_decommissioned') return true
    return false
  }

  async chat(systemPrompt: string, messages: Message[]): Promise<string> {
    let lastErr: unknown
    for (const p of this.providers) {
      try { return await p.chat(systemPrompt, messages) } catch (e) {
        if (this.isRetryable(e)) { lastErr = e; continue }
        throw e
      }
    }
    throw lastErr
  }

  async chatRaw(systemPrompt: string, messages: Message[]): Promise<string> {
    let lastErr: unknown
    for (const p of this.providers) {
      try { return await p.chatRaw(systemPrompt, messages) } catch (e) {
        if (this.isRetryable(e)) { lastErr = e; continue }
        throw e
      }
    }
    throw lastErr
  }

  async *stream(systemPrompt: string, messages: Message[]): AsyncIterable<string> {
    let lastErr: unknown
    for (const p of this.providers) {
      try {
        // 503 はストリーム開始前（fetch 直後）に throw されるのでここでキャッチ可能
        yield* p.stream(systemPrompt, messages)
        return
      } catch (e) {
        if (this.isRetryable(e)) { lastErr = e; continue }
        throw e
      }
    }
    throw lastErr
  }
}

// ─── Provider 優先度 ──────────────────────────────────────────────
// Gemini → Groq → OpenRouter の順でフォールバック
// ─────────────────────────────────────────────────────────────────

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/openai'
const OPENROUTER_BASE = 'https://openrouter.ai/api/v1'

function makeMainProvider(openrouterModel: string, geminiModel: string, groqModel: string): LLMProvider {
  const providers: LLMProvider[] = []
  if (process.env.GEMINI_API_KEY)
    providers.push(new OpenAICompatibleProvider(GEMINI_BASE, process.env.GEMINI_API_KEY, geminiModel))
  if (process.env.GROQ_API_KEY)
    providers.push(new GroqProvider(groqModel))
  if (process.env.OPENROUTER_API_KEY)
    providers.push(new OpenAICompatibleProvider(OPENROUTER_BASE, process.env.OPENROUTER_API_KEY, openrouterModel))
  if (providers.length === 0)
    throw new Error('No LLM provider: set GEMINI_API_KEY, GROQ_API_KEY, or OPENROUTER_API_KEY')
  return providers.length === 1 ? providers[0] : new WithFallback(...providers)
}

// 通常会話・WHYドリリング用
export const llm = makeMainProvider(
  'google/gemma-4-26b-a4b-it:free',
  'gemini-3.7-flash',
  'llama-3.3-70b-versatile',
)

// インテント分類・軽量処理用
export const llmFast = makeMainProvider(
  'openai/gpt-oss-20b:free',
  'gemini-3.5-flash-lite',
  'llama-3.1-8b-instant',
)

// 複雑な推論・OTOMO-Lang遵守・PM型判断用
function makeReasonProvider(): LLMProvider {
  const providers: LLMProvider[] = []
  if (process.env.TOGETHER_API_KEY)
    providers.push(new OpenAICompatibleProvider('https://api.together.xyz/v1', process.env.TOGETHER_API_KEY, 'Qwen/Qwen2.5-72B-Instruct'))
  if (process.env.GEMINI_API_KEY)
    providers.push(new OpenAICompatibleProvider(GEMINI_BASE, process.env.GEMINI_API_KEY, 'gemini-3.7-flash'))
  if (process.env.GROQ_API_KEY)
    providers.push(new GroqProvider('llama-3.3-70b-versatile'))
  if (process.env.OPENROUTER_API_KEY)
    providers.push(new OpenAICompatibleProvider(OPENROUTER_BASE, process.env.OPENROUTER_API_KEY, 'google/gemma-4-31b-it:free'))
  if (providers.length === 0)
    throw new Error('No LLM provider configured')
  return providers.length === 1 ? providers[0] : new WithFallback(...providers)
}

export const llmReason: LLMProvider = makeReasonProvider()
