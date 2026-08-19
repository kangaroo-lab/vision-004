import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, error } = await getUser()
  if (error) return error

  const { id: goalId } = await params
  const supabase = await createAdminSupabaseClient()

  const [{ data: goal, error: goalErr }, { data: calEvents }] = await Promise.all([
    supabase
      .from('goals')
      .select('id, title, domain, structure, status, created_at')
      .eq('id', goalId)
      .eq('user_id', user.id)
      .single(),
    supabase
      .from('calendar_events')
      .select('id, title, date, start_time, end_time, status, detail, created_by')
      .eq('user_id', user.id)
      .eq('goal_id', goalId)
      .eq('created_by', 'ai')
      .order('date', { ascending: true })
      .order('start_time', { ascending: true })
      .limit(200),
  ])

  if (goalErr || !goal) {
    return NextResponse.json({ error: 'ゴールが見つかりません' }, { status: 404 })
  }

  const structure = goal.structure as Record<string, unknown> | null
  const deadline = (structure?.deadline as string | undefined) ?? null
  const doneCount = calEvents?.filter(e => e.status === 'done').length ?? 0
  const totalCount = calEvents?.length ?? 0

  return NextResponse.json({
    goal: {
      id: goal.id,
      title: goal.title,
      domain: goal.domain,
      status: goal.status,
      deadline,
      structure,
      created_at: goal.created_at,
    },
    calendar_events: calEvents ?? [],
    progress: {
      done: doneCount,
      total: totalCount,
      rate: totalCount > 0 ? Math.round(doneCount / totalCount * 100) : 0,
    },
  })
}
