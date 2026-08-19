import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { llmFast } from '@/lib/llm'

const MORNING_PROMPT = `あなたはユーザーの相棒AIです。
以下のデータをもとに、今日の朝ブリーフィングを2〜3文で作ってください。

ルール:
- 「昨夜のまとめ」がある場合、「昨日〇〇だったね」と自然に引用して今日に繋げる（なければ省略）
- 今日のゴール向け予定があれば「今日は〇〇（○○の練習）がある」と具体的に言及
- at_risk_goalがあれば最初に触れる（「○○が遅れてるよ」くらいの温度感で）
- 最後に今日への一言を添える（押しつけない）
- 「おはようございます」は使わない。テンポよく短く始める
- Markdown記法は使わない。プレーンテキストで`

export async function GET(request: Request) {
  const { user, error } = await getUser()
  if (error) return error

  const today = new Date().toISOString().split('T')[0]
  const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0]
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]

  const url = new URL(request.url)
  const convId = url.searchParams.get('conv')

  const supabase = await createAdminSupabaseClient()

  const [{ data: todos }, { data: events }, { data: goals }, { data: weekRecords }, { data: weekTx }, { data: goalEvents }] = await Promise.all([
    supabase
      .from('todos')
      .select('title, due_date')
      .eq('user_id', user.id)
      .eq('completed', false)
      .order('due_date', { ascending: true, nullsFirst: false })
      .limit(10),
    supabase
      .from('calendar_events')
      .select('title, start_time, all_day, goal_id')
      .eq('user_id', user.id)
      .eq('date', today)
      .order('start_time', { ascending: true, nullsFirst: false }),
    supabase
      .from('goals')
      .select('id, title, domain')
      .eq('user_id', user.id)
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
    supabase
      .from('calendar_events')
      .select('goal_id, date, status')
      .eq('user_id', user.id)
      .not('goal_id', 'is', null)
      .lte('date', today),
  ])

  // ゴールIDから名前へのマップ
  const goalMap: Record<string, string> = {}
  for (const g of goals ?? []) goalMap[g.id] = g.title

  // 昨日の夜ブリーフィングを取得（前日の文脈引き継ぎ）
  let yesterdayContext = ''
  if (convId) {
    const { data: prevBriefing } = await supabase
      .from('messages')
      .select('content')
      .eq('conversation_id', convId)
      .eq('metadata->>type' as string, 'evening')
      .eq('metadata->>briefing_date' as string, yesterday)
      .maybeSingle()

    if (prevBriefing?.content) {
      yesterdayContext = `昨夜のまとめ: ${prevBriefing.content.slice(0, 200)}`
    }
  }

  const contextParts = [
    `今日: ${today}`,
    todos?.length
      ? `未完了ToDo（${todos.length}件）: ${todos.slice(0, 5).map(t => t.title).join('、')}`
      : '未完了ToDo: なし',
    events?.length
      ? `今日の予定（${events.length}件）: ${events.map(e => {
          const time = e.all_day ? '終日' : (e.start_time?.slice(0, 5) ?? '')
          const goalSuffix = e.goal_id && goalMap[e.goal_id] ? `（${goalMap[e.goal_id]}向け）` : ''
          return `${time} ${e.title}${goalSuffix}`
        }).join('、')}`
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

  type GoalProgress = { goal_id: string; title: string; done: number; total_due: number; overdue_pending: number; at_risk: boolean }
  const atRiskGoals: GoalProgress[] = []
  if (goalEvents?.length && goals?.length) {
    const byGoal: Record<string, { done: number; total_due: number; overdue_pending: number }> = {}
    for (const e of goalEvents) {
      if (!e.goal_id) continue
      if (!byGoal[e.goal_id]) byGoal[e.goal_id] = { done: 0, total_due: 0, overdue_pending: 0 }
      byGoal[e.goal_id].total_due++
      if (e.status === 'done') byGoal[e.goal_id].done++
      else if (e.status === 'pending') byGoal[e.goal_id].overdue_pending++
    }
    for (const [goalId, stats] of Object.entries(byGoal)) {
      const rate = stats.total_due > 0 ? stats.done / stats.total_due : 0
      if (rate < 0.6 || stats.overdue_pending >= 3) {
        atRiskGoals.push({ goal_id: goalId, title: goalMap[goalId] ?? '不明', ...stats, at_risk: true })
      }
    }
    if (atRiskGoals.length) {
      contextParts.push(`⚠️ 遅延ゴール: ${atRiskGoals.map(g => `${g.title}（達成率${Math.round(g.done / g.total_due * 100)}%）`).join('、')}`)
    }
  }

  if (goals?.length && !atRiskGoals.length) {
    contextParts.push(`アクティブなゴール: ${goals.map(g => g.title).join('・')}`)
  }

  // 昨日の文脈を先頭に追加（あれば）
  const context = [yesterdayContext, ...contextParts].filter(Boolean).join('\n')

  let briefing = ''
  try {
    briefing = await llmFast.chat(MORNING_PROMPT, [{ role: 'user', content: context }])
  } catch {
    const todoCount = todos?.length ?? 0
    const eventCount = events?.length ?? 0
    briefing = `今日のToDo ${todoCount}件、予定 ${eventCount}件。今日も一歩ずつ。`
  }

  // ブリーフィングをmessagesテーブルに保存（翌日の文脈引き継ぎのため）
  if (convId && briefing) {
    void supabase.from('messages').insert({
      conversation_id: convId,
      role: 'assistant',
      content: briefing,
      metadata: { is_briefing: true, briefing_date: today, type: 'morning' },
    })
  }

  return NextResponse.json({
    briefing,
    todos: todos ?? [],
    events: events ?? [],
    at_risk_goals: atRiskGoals,
    overall_at_risk: atRiskGoals.length > 0,
  })
}
