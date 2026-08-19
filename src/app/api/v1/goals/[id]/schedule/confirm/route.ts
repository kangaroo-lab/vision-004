import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'

interface DetailJson {
  action?: string
  material?: string
  structure_ref?: string
  type?: string
  progress?: { target?: number; unit?: string }
}

interface PreviewEvent {
  date: string
  title: string
  start_time?: string
  end_time?: string
  detail?: string | DetailJson | null
  checkpoint?: boolean
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, error } = await getUser()
  if (error) return error

  const { id: goalId } = await params
  const { events }: { events: PreviewEvent[] } = await request.json()

  if (!events?.length) return NextResponse.json({ error: 'eventsが空です' }, { status: 400 })

  const supabase = await createAdminSupabaseClient()

  const { error: goalErr } = await supabase
    .from('goals')
    .select('id')
    .eq('id', goalId)
    .eq('user_id', user.id)
    .single()

  if (goalErr) return NextResponse.json({ error: 'ゴールが見つかりません' }, { status: 404 })

  const rows = events.map((e) => {
    // detail は jsonb カラム: オブジェクトはそのまま、文字列は action フィールドに包む
    let detail: DetailJson | null = null
    if (e.detail && typeof e.detail === 'object') {
      detail = e.detail as DetailJson
    } else if (typeof e.detail === 'string' && e.detail.trim()) {
      detail = { action: e.detail }
    }
    return {
      user_id: user.id,
      goal_id: goalId,
      title: e.title,
      date: e.date,
      start_time: e.start_time ?? null,
      end_time: e.end_time ?? null,
      detail,
      status: 'pending',
      created_by: 'ai',
    }
  })

  const { error: insertErr } = await supabase.from('calendar_events').insert(rows)
  if (insertErr) return NextResponse.json({ error: insertErr.message }, { status: 500 })

  return NextResponse.json({ inserted: rows.length })
}
