import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'

export async function GET() {
  const { user, error } = await getUser()
  if (error) return error

  const supabase = await createAdminSupabaseClient()
  const today = new Date().toISOString().split('T')[0]

  // ゴール起点イベント（期日済み）を集計
  const { data: events, error: evErr } = await supabase
    .from('calendar_events')
    .select('id, goal_id, date, title, start_time, status')
    .eq('user_id', user.id)
    .not('goal_id', 'is', null)
    .lte('date', today)
    .order('date', { ascending: true })

  if (evErr) return NextResponse.json({ error: evErr.message }, { status: 500 })

  // 次回セッション（今日以降・pending）も取得
  const { data: upcoming } = await supabase
    .from('calendar_events')
    .select('goal_id, date, title, start_time')
    .eq('user_id', user.id)
    .not('goal_id', 'is', null)
    .eq('status', 'pending')
    .gte('date', today)
    .order('date', { ascending: true })

  // ゴール情報を取得
  const goalIds = [...new Set((events ?? []).map(e => e.goal_id).filter(Boolean))]
  const { data: goals } = await supabase
    .from('goals')
    .select('id, title')
    .in('id', goalIds)

  const goalMap = Object.fromEntries((goals ?? []).map(g => [g.id, g.title]))
  const nextMap: Record<string, { date: string; title: string; start_time: string | null }> = {}
  for (const u of upcoming ?? []) {
    if (!nextMap[u.goal_id]) nextMap[u.goal_id] = { date: u.date, title: u.title, start_time: u.start_time }
  }

  // ゴール別に集計
  const byGoal: Record<string, { total_due: number; done: number; skipped: number; overdue_pending: number }> = {}
  for (const e of events ?? []) {
    if (!e.goal_id) continue
    if (!byGoal[e.goal_id]) byGoal[e.goal_id] = { total_due: 0, done: 0, skipped: 0, overdue_pending: 0 }
    byGoal[e.goal_id].total_due++
    if (e.status === 'done') byGoal[e.goal_id].done++
    else if (e.status === 'skipped') byGoal[e.goal_id].skipped++
    else byGoal[e.goal_id].overdue_pending++
  }

  const goalResults = Object.entries(byGoal).map(([goalId, stats]) => {
    const completion_rate = stats.total_due > 0 ? stats.done / stats.total_due : 0
    const at_risk = completion_rate < 0.6 || stats.overdue_pending >= 3
    return {
      goal_id: goalId,
      goal_title: goalMap[goalId] ?? '不明なゴール',
      ...stats,
      completion_rate: Math.round(completion_rate * 100) / 100,
      at_risk,
      next_session: nextMap[goalId] ?? null,
    }
  })

  return NextResponse.json({
    goals: goalResults,
    overall_at_risk: goalResults.some(g => g.at_risk),
  })
}
