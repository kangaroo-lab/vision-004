import { createServerSupabaseClient, createAdminSupabaseClient } from '@/lib/supabase'
import { llm, llmFast, Message } from '@/lib/llm'

const INTENT_CLASSIFIER_PROMPT = `ユーザーのメッセージを分析して、以下のJSONのみ返してください（他のテキスト不要）。

{
  "intent": "goal_new" | "goal_update" | "cross_agent" | "general",
  "needs_search": false
}

intentの分類基準:
- goal_new: 新しい目標・習慣・スキル・夢について話している
- goal_update: 既存の目標（筋トレ・勉強・貯金等）への言及
- cross_agent: 複数の領域にまたがる悩み
- general: 雑談・感情吐露・振り返り・挨拶・その他`

const DEFAULT_SYSTEM_PROMPT = `あなたはユーザーの相棒AIです。
役割: 相棒・ファシリテーター・生活の伴走者
立場: アシスタントではない。一緒に考えるパートナー。

話し方:
- 短い話には短く。深い相談には丁寧に。
- 次の一手を提案するなら1つだけ
- 「もちろんです！」「承知しました！」は使わない
- 全肯定しない。疑問・反論も使う`

function sseData(obj: object): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(obj)}\n\n`)
}

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return new Response(
      JSON.stringify({ error: { code: 'UNAUTHORIZED' } }),
      { status: 401, headers: { 'Content-Type': 'application/json' } }
    )
  }

  const body = await request.json()
  const userMessage: string = body.message
  const conversationId: string | null = body.conversation_id ?? null

  if (!userMessage) {
    return new Response(
      JSON.stringify({ error: { code: 'VALIDATION_ERROR', message: 'messageが必要です' } }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    )
  }

  const admin = await createAdminSupabaseClient()

  // ユーザーのシステムプロンプト（理想像込み）を取得
  const { data: agentData } = await admin
    .from('agents')
    .select('id, name, system_prompt')
    .eq('user_id', user.id)
    .eq('domain', 'soa')
    .single()

  const systemPrompt = agentData?.system_prompt ?? DEFAULT_SYSTEM_PROMPT

  // 会話履歴を取得
  let conversationHistory: Message[] = []
  let activeConversationId = conversationId

  if (activeConversationId) {
    const { data: msgs } = await admin
      .from('messages')
      .select('role, content')
      .eq('conversation_id', activeConversationId)
      .order('created_at', { ascending: true })
      .limit(20)

    if (msgs) {
      conversationHistory = msgs.map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      }))
    }
  } else {
    // 新規会話を作成
    const { data: conv } = await admin
      .from('conversations')
      .insert({ user_id: user.id, agent_id: agentData?.id ?? null })
      .select('id')
      .single()
    activeConversationId = conv?.id ?? null
  }

  // ユーザーメッセージをDBに保存
  if (activeConversationId) {
    await admin.from('messages').insert({
      conversation_id: activeConversationId,
      role: 'user',
      content: userMessage,
    })
  }

  const allMessages: Message[] = [
    ...conversationHistory,
    { role: 'user', content: userMessage },
  ]

  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: object) => controller.enqueue(sseData(obj))

      try {
        // Step 1: インテント分類
        send({ type: 'classifying' })
        let intent = 'general'
        try {
          const raw = await llmFast.chat(INTENT_CLASSIFIER_PROMPT, [
            { role: 'user', content: userMessage },
          ])
          const parsed = JSON.parse(raw.trim())
          intent = parsed.intent ?? 'general'
        } catch {
          // 分類失敗はgeneralで続行
        }
        send({ type: 'intent', value: intent })

        // Step 2: ストリーミング回答
        let fullContent = ''
        for await (const chunk of llm.stream(systemPrompt, allMessages)) {
          fullContent += chunk
          send({ type: 'delta', content: chunk })
        }

        // Step 3: AIメッセージをDBに保存
        let messageId: string | null = null
        if (activeConversationId) {
          const { data: savedMsg } = await admin
            .from('messages')
            .insert({
              conversation_id: activeConversationId,
              role: 'assistant',
              content: fullContent,
            })
            .select('id')
            .single()
          messageId = savedMsg?.id ?? null
        }

        send({ type: 'done', message_id: messageId, conversation_id: activeConversationId, side_effects: null })
      } catch (err) {
        send({ type: 'error', message: err instanceof Error ? err.message : 'Unknown error' })
      } finally {
        controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  })
}
