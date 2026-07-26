import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { llmFast } from '@/lib/llm'

const EVENING_PROMPT = `あなたはユーザーの相棒AIです。
今日一日のデータをもとに、夜のまとめを3〜4文で作ってください。

ルール:
- 今日やったこと・記録されたことをさらっと伝える
- 良かったことは素直に触れる。ただし過剰に褒めない
- 明日へのひとことを最後に添える（押しつけがましくなく）
- 「おつかれさまです」は使わない。テンポよく始める
- Markdown記法は使わない。プレーンテキストで`

export async function GET() {
  const { user, error } = await getUser()
  if (error) return error

  const today = new Date().toISOString().split('T')[0]
  const supabase = await createAdminSupabaseClient()

  const [
    { data: messages },
    { data: records },
    { data: transactions },
    { data: events },
  ] = await Promise.all([
    supabase
      .from('messages')
      .select('role, content, created_at')
      .eq('user_id', user.id)
      .gte('created_at', `${today}T00:00:00`)
      .eq('role', 'user')
      .order('created_at', { ascending: false })
      .limit(10),
    supabase
      .from('records')
      .select('domain, data, created_at')
      .eq('user_id', user.id)
      .gte('created_at', `${today}T00:00:00`),
    supabase
      .from('transactions')
      .select('type, amount, category, description')
      .eq('user_id', user.id)
      .eq('date', today),
    supabase
      .from('calendar_events')
      .select('title, start_time, all_day')
      .eq('user_id', user.id)
      .eq('date', today),
  ])

  const stats = {
    messages_count: messages?.length ?? 0,
    records_count: records?.length ?? 0,
    transactions_count: transactions?.length ?? 0,
  }

  const contextParts: string[] = [`今日: ${today}`]

  if (records?.length) {
    const domains = [...new Set(records.map(r => r.domain))]
    contextParts.push(`トレーニング記録: ${records.length}件 (${domains.join('・')})`)
  }
  if (transactions?.length) {
    const expense = transactions.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0)
    const income  = transactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
    if (expense) contextParts.push(`今日の支出: ¥${expense.toLocaleString()}`)
    if (income)  contextParts.push(`今日の収入: ¥${income.toLocaleString()}`)
  }
  if (events?.length) {
    contextParts.push(`今日の予定: ${events.map(e => e.title).join('・')}`)
  }
  if (messages?.length) {
    contextParts.push(`会話: ${messages.length}件のメッセージ`)
  }
  if (stats.records_count === 0 && stats.transactions_count === 0 && stats.messages_count === 0) {
    contextParts.push('記録なし（静かな一日）')
  }

  let summary = ''
  try {
    summary = await llmFast.chat(EVENING_PROMPT, [{ role: 'user', content: contextParts.join('\n') }])
  } catch {
    summary = `今日も一日お疲れさま。記録 ${stats.records_count}件、会話 ${stats.messages_count}件。明日もいい一日に。`
  }

  return NextResponse.json({ summary, stats })
}
