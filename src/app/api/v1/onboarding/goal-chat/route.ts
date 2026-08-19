import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { llm, llmFast } from '@/lib/llm'

const GOAL_CHAT_SYSTEM = `あなたはOTOMOの目標設定担当「蒼（Soa）」です。
ユーザーの目標をヒアリングして、達成計画の生成に必要な情報を自然な会話で集めます。

## 収集すべき情報（優先順）
1. 達成したいこと（具体的なゴール）
2. なぜ達成したいか（動機・背景）
3. 現在の状況（現在地・スタート地点）

## ルール
- 一度に1つだけ質問する
- 短く温かく。前置き・あいさつ不要
- 2〜3回のやりとりで情報を集める。長引かせない
- 情報が十分集まったら「じゃあ計画を作るね」と自然に締める
- 「もちろん！」「承知しました」などの定型文を使わない
- 200文字以内で返す`

const READINESS_CLASSIFIER = `ユーザーの目標についての会話を分析し、達成計画を生成するのに十分な情報が揃っているか判定してください。

## 準備完了の条件（全て満たす）
1. ユーザーが具体的なゴールを述べている
2. 動機・現状・背景・制約のいずれかが1つ以上含まれている
3. ユーザーが2回以上発言している

## 出力（JSONのみ・他テキスト不要）
{"ready": true | false, "goal_extract": "計画生成用のゴール要約（2〜3文・日本語）"}`

export async function POST(req: Request) {
  const { error: authError } = await getUser()
  if (authError) return authError

  const { messages } = await req.json() as {
    messages: { role: 'ai' | 'user'; content: string }[]
  }

  if (!messages?.length) {
    return NextResponse.json({ reply: 'どんなことを達成したい？気軽に話してみて', ready: false, goal_extract: '' })
  }

  const llmMessages = messages.map(m => ({
    role: (m.role === 'ai' ? 'assistant' : 'user') as 'user' | 'assistant',
    content: m.content,
  }))

  const convText = messages.map(m => `${m.role === 'ai' ? 'Soa' : 'ユーザー'}: ${m.content}`).join('\n')

  const [reply, classifyRaw] = await Promise.all([
    llm.chat(GOAL_CHAT_SYSTEM, llmMessages),
    llmFast.chatRaw(READINESS_CLASSIFIER, [{ role: 'user', content: convText }]),
  ])

  let ready = false
  let goal_extract = ''
  try {
    const s = classifyRaw.trim().replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '').trim()
    const parsed = JSON.parse(s)
    ready = parsed.ready ?? false
    goal_extract = parsed.goal_extract ?? ''
  } catch { /* not ready yet */ }

  return NextResponse.json({ reply: reply.trim(), ready, goal_extract })
}
