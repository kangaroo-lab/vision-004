import Groq from 'groq-sdk'

export interface Message {
  role: 'user' | 'assistant'
  content: string
}

export interface LLMProvider {
  chat(systemPrompt: string, messages: Message[]): Promise<string>
  stream(systemPrompt: string, messages: Message[]): AsyncIterable<string>
}

class GroqProvider implements LLMProvider {
  private client: Groq
  private model: string

  constructor(model: string) {
    this.client = new Groq({ apiKey: process.env.GROQ_API_KEY })
    this.model = model
  }

  async chat(systemPrompt: string, messages: Message[]): Promise<string> {
    const res = await this.client.chat.completions.create({
      model: this.model,
      messages: [{ role: 'system', content: systemPrompt }, ...messages],
    })
    return res.choices[0].message.content ?? ''
  }

  async *stream(systemPrompt: string, messages: Message[]): AsyncIterable<string> {
    const stream = await this.client.chat.completions.create({
      model: this.model,
      messages: [{ role: 'system', content: systemPrompt }, ...messages],
      stream: true,
    })
    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content
      if (delta) yield delta
    }
  }
}

// 通常会話・WHYドリリング用（高品質）
export const llm = new GroqProvider('llama-3.3-70b-versatile')
// インテント分類・軽量処理用（高速）
export const llmFast = new GroqProvider('llama-3.1-8b-instant')
