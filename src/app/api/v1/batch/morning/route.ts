import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { llmFast } from '@/lib/llm'

const MORNING_PROMPT = `あなたはユーザーの相棒AIです。
以下のデータをもとに、今日の朝ブリーフィングを2〜3文で作ってください。

ルール:
- タスク数・今日の予定のハイライトを伝える
- 目標進捗があれば自然に触れる（「今週フィットネス〇回」等）
- 最後に今日への一言を添える（押しつけない）
- 「おはようございます」は使わない。テンポよく短く始める
- Markdown記法は使わない。プレーンテキストで`

export async function GET() {
  const { user, error } = await getUser()
  if (error) return error

  const today = new Date().toISOString().split('T')[0]
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
  const supabase = await createAdminSupabaseClient()

  const [{ data: todos }, { data: events }, { data: goals }, { data: weekRecords }, { data: weekTx }] = await Promise.all([
    supabase
      .from('todos')
      .select('title, due_date')
      .eq('user_id', user.id)
      .eq('completed', false)
      .order('due_date', { ascending: true, nullsFirst: false })
      .limit(10),
    supabase
      .from('calendar_events')
      .select('title, start_time, all_day')
      .eq('user_id', user.id)
      .eq('date', today)
      .order('start_time', { ascending: true, nullsFirst: false }),
    supabase
      .from('goals')
      .select('title, domain')
      .eq('user_id', user.id)
      .eq('archived', false)
      .limit(5),
    supabase
      .from('records')
      .select('domain, created_at')
      .eq('user_id', user.id)
      .gte('created_at', `${weekAgo}T00:00:00`),
    supabase
      .from('transactions')
      .select('type, amount')
      .eq('user_id', user.id)
      .gte('date', weekAgo),
  ])

  const contextParts = [
    `今日: ${today}`,
    todos?.length
      ? `未完了ToDo（${todos.length}件）: ${todos.slice(0, 5).map(t => t.title).join('、')}`
      : '未完了ToDo: なし',
    events?.length
      ? `今日の予定（${events.length}件）: ${events.map(e => `${e.all_day ? '終日' : (e.start_time?.slice(0, 5) ?? '')} ${e.title}`).join('、')}`
      : '今日の予定: なし',
  ]

  if (weekRecords?.length) {
    const fitnessCount = weekRecords.filter(r => r.domain === 'fitness').length
    if (fitnessCount > 0) contextParts.push(`今週のフィットネス: ${fitnessCount}回`)
  }
  if (weekTx?.length) {
    const expense = weekTx.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0)
    if (expense > 0) contextParts.push(`今週の支出合計: ¥${expense.toLocaleString()}`)
  }
  if (goals?.length) {
    contextParts.push(`アクティブなゴール: ${goals.map(g => g.title).join('・')}`)
  }

  const context = contextParts.join('\n')

  let briefing = ''
  try {
    briefing = await llmFast.chat(MORNING_PROMPT, [{ role: 'user', content: context }])
  } catch {
    const todoCount = todos?.length ?? 0
    const eventCount = events?.length ?? 0
    briefing = `今日のToDo ${todoCount}件、予定 ${eventCount}件。今日も一歩ずつ。`
  }

  return NextResponse.json({
    briefing,
    todos: todos ?? [],
    events: events ?? [],
  })
}
