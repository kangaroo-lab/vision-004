import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { llmFast } from '@/lib/llm'

const EVENING_PROMPT = `あなたはユーザーの相棒AIです。
今日一日のデータをもとに、夜のまとめを3〜4文で作ってください。

ルール:
- ゴール向け予定の達成状況（完了X/Y件）がある場合は最初に触れる
- 今日やったこと・記録されたことをさらっと伝える
- 良かったことは素直に触れる。ただし過剰に褒めない
- 明日へのひとことを最後に添える（押しつけがましくなく）
- 「おつかれさまです」は使わない。テンポよく始める
- Markdown記法は使わない。プレーンテキストで`

export async function GET(request: Request) {
  const { user, error } = await getUser()
  if (error) return error

  const today = new Date().toISOString().split('T')[0]

  const url = new URL(request.url)
  const convId = url.searchParams.get('conv')

  const supabase = await createAdminSupabaseClient()

  const [
    { data: records },
    { data: transactions },
    { data: events },
    { data: aiCalEvents },
  ] = await Promise.all([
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
    // 今日のゴール向けAI予定（記録確認のため）
    supabase
      .from('calendar_events')
      .select('id, title, status, goal_id')
      .eq('user_id', user.id)
      .eq('date', today)
      .eq('created_by', 'ai')
      .not('goal_id', 'is', null),
  ])

  const stats = {
    records_count: records?.length ?? 0,
    transactions_count: transactions?.length ?? 0,
  }

  const contextParts: string[] = [`今日: ${today}`]

  // ゴール向け予定の達成状況
  if (aiCalEvents?.length) {
    const doneCount = aiCalEvents.filter(e => e.status === 'done').length
    const total = aiCalEvents.length
    const doneList = aiCalEvents.filter(e => e.status === 'done').map(e => e.title)
    const pendingList = aiCalEvents.filter(e => e.status !== 'done').map(e => e.title)
    contextParts.push(`ゴール向け予定: 完了${doneCount}/${total}件`)
    if (doneList.length) contextParts.push(`完了済み: ${doneList.join('・')}`)
    if (pendingList.length) contextParts.push(`未確認: ${pendingList.join('・')}`)
  }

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
  if (stats.records_count === 0 && stats.transactions_count === 0 && !aiCalEvents?.length) {
    contextParts.push('記録なし（静かな一日）')
  }

  let summary = ''
  try {
    summary = await llmFast.chat(EVENING_PROMPT, [{ role: 'user', content: contextParts.join('\n') }])
  } catch {
    summary = `今日も一日お疲れさま。記録 ${stats.records_count}件。明日もいい一日に。`
  }

  // ブリーフィングをmessagesテーブルに保存（翌朝の文脈引き継ぎのため）
  if (convId && summary) {
    void supabase.from('messages').insert({
      conversation_id: convId,
      role: 'assistant',
      content: summary,
      metadata: { is_briefing: true, briefing_date: today, type: 'evening' },
    })
  }

  return NextResponse.json({
    summary,
    stats,
    ai_events: aiCalEvents ?? [],
  })
}
