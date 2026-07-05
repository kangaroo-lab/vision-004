import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'

export async function GET(request: Request) {
  const { user, error } = await getUser()
  if (error) return error

  const { searchParams } = new URL(request.url)
  const from = searchParams.get('from') ?? new Date().toISOString().split('T')[0]
  const to = searchParams.get('to') ?? (() => {
    const d = new Date(); d.setMonth(d.getMonth() + 2); return d.toISOString().split('T')[0]
  })()

  const supabase = await createAdminSupabaseClient()
  const { data, error: dbErr } = await supabase
    .from('calendar_events')
    .select('*')
    .eq('user_id', user.id)
    .gte('date', from)
    .lte('date', to)
    .order('date', { ascending: true })

  if (dbErr) return NextResponse.json({ error: dbErr.message }, { status: 500 })
  return NextResponse.json({ events: data })
}

export async function POST(request: Request) {
  const { user, error } = await getUser()
  if (error) return error

  const { title, date, start_time, end_time, all_day } = await request.json()
  if (!title || !date) return NextResponse.json({ error: 'title・dateが必要です' }, { status: 400 })

  const supabase = await createAdminSupabaseClient()
  const { data, error: dbErr } = await supabase
    .from('calendar_events')
    .insert({ user_id: user.id, title, date, start_time: start_time ?? null, end_time: end_time ?? null, all_day: all_day ?? false, created_by: 'user' })
    .select()
    .single()

  if (dbErr) return NextResponse.json({ error: dbErr.message }, { status: 500 })
  return NextResponse.json({ event: data })
}
