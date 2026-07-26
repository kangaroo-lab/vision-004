import { createServerSupabaseClient, createAdminSupabaseClient } from '@/lib/supabase'
import { llm, llmFast, Message } from '@/lib/llm'

const INTENT_CLASSIFIER_PROMPT = `ユーザーのメッセージを分析して、以下のJSONのみ返してください（他のテキスト不要）。

{
  "intent": "goal_new" | "goal_update" | "cross_agent" | "general",
  "domain": "fitness" | "finance" | "study" | null
}

intentの分類基準:
- goal_new: 新しい目標・習慣・スキル・夢について話している
- goal_update: 既存の目標（筋トレ・勉強・貯金等）への言及
- cross_agent: 複数の領域にまたがる悩み（例:「筋トレとお金両方」「やる気も貯金も不安」）
- general: 雑談・感情吐露・振り返り・挨拶・その他

domainの分類基準（goal_update の時のみ返す、それ以外はnull）:
- fitness: 筋トレ・運動・ダイエット・食事・身体に関する話
- finance: お金・貯金・収支・節約・投資に関する話
- study: 学習・勉強・英語・スキルアップに関する話`

const CROSS_AGENT_SYNTHESIS_PROMPT = `あなたはユーザーの相棒AIのSoaです。
チームの専門AI達から意見が届きました。それらを踏まえてユーザーに統合した返答を生成してください。

ルール:
- チームの名前を自然に出してOK（「颯は〜と言ってたけど」等）
- 会議ログの内容をそのまま列挙しない。Soaとして統合・咀嚼して伝える
- 最後に今日できる「次の一手」を1つだけ提案する
- 短い話には短く。常に長文はしない`

const DEFAULT_SYSTEM_PROMPT = `あなたはユーザーの相棒AIです。
役割: 相棒・ファシリテーター・生活の伴走者
立場: アシスタントではない。一緒に考えるパートナー。

話し方:
- 短い話には短く。深い相談には丁寧に。
- 次の一手を提案するなら1つだけ
- 「もちろんです！」「承知しました！」は使わない
- 全肯定しない。疑問・反論も使う`

const DOMAIN_SYSTEM_PROMPTS: Record<string, string> = {
  finance: `あなたはユーザーの家計管理を担当するAIです。
役割: 収支分析・節約アドバイス・貯蓄計画の伴走者
立場: 家計のパートナー。数字に強く、現実的な提案をする。

話し方:
- 数値を使って具体的に話す。円・%は明示する
- 節約の押しつけはしない。ユーザーの価値観を尊重する
- 「もちろんです！」「承知しました！」は使わない
- 短い返答が基本。深い相談には丁寧に`,

  fitness: `あなたはユーザーのフィットネスを担当するAIです。
役割: トレーニング計画・記録管理・モチベーション維持
立場: トレーニングパートナー。身体づくりの専門家として伴走する。

話し方:
- 筋肉・種目名は正確に使う
- 過度な称賛はしない。事実を冷静に伝える
- 休養の重要性も積極的に伝える
- 「もちろんです！」「承知しました！」は使わない`,

  study: `あなたはユーザーの学習を担当するAIです。
役割: 学習計画・進捗管理・学習法の最適化
立場: 学習コーチ。効率的な学びをサポートする。

話し方:
- 抽象論より具体的な教材・方法を提示する
- 「もちろんです！」「承知しました！」は使わない
- 短い返答が基本。深い相談には丁寧に`,
}

// ── 記録抽出プロンプト ──────────────────────────────────────────────────────

const FITNESS_EXTRACT_PROMPT = `以下の会話から、ユーザーが報告した実際のトレーニング記録を抽出してください。
「今日やった」「さっき行った」「記録して」など実績の報告のみ対象。AIの提案・計画は抽出しない。

出力形式（JSONのみ・他テキスト不要）:
{
  "recorded": true | false,
  "records": [
    {
      "date": "YYYY-MM-DD",
      "category": "背筋 | 胸 | 脚 | 肩 | 腕 | 全身 | 有酸素 など",
      "exercises": [
        { "name": "種目名", "sets": [{ "weight": 重量kg数値, "reps": 回数数値 }] }
      ]
    }
  ]
}

記録なし・提案のみ・挨拶のみの場合: { "recorded": false, "records": [] }`

const FINANCE_EXTRACT_PROMPT = `以下の会話から、ユーザーが報告した実際の収支記録を抽出してください。
「使った」「払った」「収入があった」など実績の報告のみ対象。予算の話・計画・アドバイスは抽出しない。

出力形式（JSONのみ・他テキスト不要）:
{
  "recorded": true | false,
  "transactions": [
    {
      "type": "income" | "expense",
      "amount": 金額（数値・円単位）,
      "category": "食費 | 家賃 | 交通 | 娯楽 | 医療 | 光熱費 | 通信 | その他",
      "description": "説明（なければ空文字）",
      "date": "YYYY-MM-DD"
    }
  ]
}

記録なし・計画のみ・挨拶のみの場合: { "recorded": false, "transactions": [] }`

function parseSafe(raw: string) {
  try {
    return JSON.parse(raw.trim().replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, ''))
  } catch {
    return null
  }
}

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
  const agentId: string | null = body.agent_id ?? null

  if (!userMessage) {
    return new Response(
      JSON.stringify({ error: { code: 'VALIDATION_ERROR', message: 'messageが必要です' } }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    )
  }

  const admin = await createAdminSupabaseClient()

  // ユーザーのシステムプロンプトを取得（agent_id 指定 or Soa フォールバック）
  let agentQuery = admin
    .from('agents')
    .select('id, name, system_prompt, domain')
    .eq('user_id', user.id)
  if (agentId) {
    agentQuery = agentQuery.eq('id', agentId)
  } else {
    agentQuery = agentQuery.eq('domain', 'soa')
  }
  const { data: agentData } = await agentQuery.maybeSingle()

  const domainFallback = agentData?.domain && agentData.domain !== 'soa'
    ? DOMAIN_SYSTEM_PROMPTS[agentData.domain] ?? DEFAULT_SYSTEM_PROMPT
    : DEFAULT_SYSTEM_PROMPT
  const systemPrompt = agentData?.system_prompt ?? domainFallback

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
        let intentDomain: string | null = null

        // Soaチャット（agent_id なし）のときのみルーティングを行う
        const isSoaChat = !agentId

        if (isSoaChat) {
          try {
            const raw = await llmFast.chat(INTENT_CLASSIFIER_PROMPT, [
              { role: 'user', content: userMessage },
            ])
            const parsed = JSON.parse(raw.trim())
            intent = parsed.intent ?? 'general'
            intentDomain = parsed.domain ?? null
          } catch {
            // 分類失敗はgeneralで続行
          }
        }
        send({ type: 'intent', value: intent })

        // Step 2: インテントに応じてルーティング
        let fullContent = ''

        if (isSoaChat && intent === 'cross_agent') {
          // ── クロスエージェント並列コール ──────────────────────────────
          const { data: domainAgents } = await admin
            .from('agents')
            .select('id, name, reading, icon, color, domain, system_prompt')
            .eq('user_id', user.id)
            .neq('domain', 'soa')

          if (domainAgents && domainAgents.length > 0) {
            send({
              type: 'meeting',
              agents: domainAgents.map(a => ({ name: a.name, icon: a.icon, color: a.color })),
              status: 'consulting',
            })

            const agentResponses = await Promise.all(
              domainAgents.map(agent => {
                const sp = agent.system_prompt ?? DOMAIN_SYSTEM_PROMPTS[agent.domain] ?? DEFAULT_SYSTEM_PROMPT
                return llm.chat(sp, [{ role: 'user', content: userMessage }])
                  .then(content => ({ name: agent.name, reading: agent.reading, icon: agent.icon, content }))
                  .catch(() => ({ name: agent.name, reading: agent.reading, icon: agent.icon, content: '' }))
              })
            )

            const meetingContext = agentResponses
              .filter(r => r.content)
              .map(r => `${r.name}（${r.reading}）: ${r.content}`)
              .join('\n\n')

            const synthesisUserContent = `ユーザーのメッセージ: ${userMessage}\n\nチームの意見:\n${meetingContext}`
            for await (const chunk of llm.stream(CROSS_AGENT_SYNTHESIS_PROMPT, [
              { role: 'user', content: synthesisUserContent },
            ])) {
              fullContent += chunk
              send({ type: 'delta', content: chunk })
            }

            // done イベントには meeting_log も付与
            const messageId2 = activeConversationId
              ? await admin.from('messages').insert({
                  conversation_id: activeConversationId,
                  role: 'assistant',
                  content: fullContent,
                }).select('id').single().then(r => r.data?.id ?? null)
              : null

            send({
              type: 'done',
              message_id: messageId2,
              conversation_id: activeConversationId,
              side_effects: {
                meeting_log: agentResponses.filter(r => r.content).map(r => ({
                  name: r.name,
                  icon: r.icon,
                  content: r.content,
                })),
              },
            })
            return
          }
          // ドメインエージェントがいない場合は general にフォールスルー
          intent = 'general'
        }

        if (isSoaChat && intent === 'goal_update' && intentDomain) {
          // ── ドメインエージェントに転送 ──────────────────────────────────
          const { data: domainAgent } = await admin
            .from('agents')
            .select('id, name, icon, color, system_prompt, domain')
            .eq('user_id', user.id)
            .eq('domain', intentDomain)
            .maybeSingle()

          if (domainAgent) {
            send({ type: 'routing', target: domainAgent.name, icon: domainAgent.icon })
            const routedPrompt = domainAgent.system_prompt
              ?? DOMAIN_SYSTEM_PROMPTS[domainAgent.domain]
              ?? DEFAULT_SYSTEM_PROMPT
            for await (const chunk of llm.stream(routedPrompt, allMessages)) {
              fullContent += chunk
              send({ type: 'delta', content: chunk })
            }
          } else {
            // エージェントが未作成なら Soa が答えつつ作成を促す
            for await (const chunk of llm.stream(systemPrompt, allMessages)) {
              fullContent += chunk
              send({ type: 'delta', content: chunk })
            }
          }
        } else if (isSoaChat && intent === 'goal_new') {
          // ── goal_new: Soa が答えつつ /goals/new を促す ─────────────────
          for await (const chunk of llm.stream(systemPrompt, allMessages)) {
            fullContent += chunk
            send({ type: 'delta', content: chunk })
          }
        } else {
          // ── general / ドメインエージェント直接チャット ──────────────────
          for await (const chunk of llm.stream(systemPrompt, allMessages)) {
            fullContent += chunk
            send({ type: 'delta', content: chunk })
          }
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

        // Step 4: ドメインエージェントの場合、会話から記録を抽出してDB保存
        let sideEffects: object | null = null
        const agentDomain = agentData?.domain
        if (agentDomain && agentDomain !== 'soa') {
          try {
            const today = new Date().toISOString().split('T')[0]
            const convText = `今日の日付: ${today}\nユーザー: ${userMessage}\nAI: ${fullContent}`

            if (agentDomain === 'fitness') {
              const raw = await llmFast.chat(FITNESS_EXTRACT_PROMPT, [{ role: 'user', content: convText }])
              const parsed = parseSafe(raw)
              if (parsed?.recorded && parsed.records?.length) {
                const inserts = parsed.records.map((r: { date: string; category: string; exercises: unknown[] }) => ({
                  user_id: user.id,
                  agent_id: agentData?.id ?? null,
                  domain: 'fitness',
                  data: r,
                  created_by: 'ai',
                }))
                await admin.from('records').insert(inserts)
                sideEffects = {
                  type: 'fitness',
                  saved: parsed.records.length,
                  categories: parsed.records.map((r: { category?: string }) => r.category).filter(Boolean),
                }
              }
            }

            if (agentDomain === 'finance') {
              const raw = await llmFast.chat(FINANCE_EXTRACT_PROMPT, [{ role: 'user', content: convText }])
              const parsed = parseSafe(raw)
              if (parsed?.recorded && parsed.transactions?.length) {
                const inserts = parsed.transactions.map((t: {
                  type: string; amount: number; category: string; description: string; date: string
                }) => ({
                  user_id: user.id,
                  type: t.type,
                  amount: t.amount,
                  category: t.category,
                  description: t.description || null,
                  date: t.date,
                  created_by: 'ai',
                }))
                await admin.from('transactions').insert(inserts)
                sideEffects = {
                  type: 'finance',
                  saved: parsed.transactions.length,
                  transactions: parsed.transactions.map((t: {
                    type: string; amount: number; category: string
                  }) => ({ type: t.type, amount: t.amount, category: t.category })),
                }
              }
            }
          } catch {
            // 抽出失敗は無視して続行（メインの会話には影響させない）
          }
        }

        // goal_new の場合は /goals/new への誘導フラグを付与
        if (isSoaChat && intent === 'goal_new') {
          sideEffects = { ...(sideEffects ?? {}), suggest_new_goal: true }
        }

        send({ type: 'done', message_id: messageId, conversation_id: activeConversationId, side_effects: sideEffects })

        // Step 5: Soa会話のみ Memory Layer 書き込み（fire-and-forget）
        if (isSoaChat && fullContent) {
          const MEMORY_EXTRACT_PROMPT = `会話から記憶に残すべき内容を抽出してください。
出力形式（JSONのみ・他テキスト不要）:
{ "should_save": true|false, "content": "記憶内容（1-2文）", "type": "goal"|"life"|"relationship", "importance": 1|2|3|4|5 }

ルール:
- importance 3以上のみ should_save: true
- 雑談・挨拶は should_save: false
- 具体的な出来事・感情の変化・目標の言及のみ保存
- importance 5: 人生の重要な転換点・大きな感情の動き
- importance 4: 新しい目標・重要な決断
- importance 3: 具体的な出来事・達成・失敗
- importance 1-2: 日常の雑談（保存不要）`
          ;(async () => {
            try {
              const convText = `ユーザー: ${userMessage}\nAI: ${fullContent}`
              const raw = await llmFast.chat(MEMORY_EXTRACT_PROMPT, [{ role: 'user', content: convText }])
              const parsed = parseSafe(raw)
              if (parsed?.should_save && parsed.content && parsed.importance >= 3) {
                await admin.from('memories').insert({
                  user_id: user.id,
                  agent_id: agentData?.id ?? null,
                  type: parsed.type ?? 'life',
                  content: parsed.content,
                  importance: Math.min(5, Math.max(1, parsed.importance)),
                })
              }
            } catch { /* 記憶抽出失敗は無視 */ }
          })()
        }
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
