import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'

export async function GET() {
  const { user, error } = await getUser()
  if (error) return error

  const supabase = await createAdminSupabaseClient()
  const { data, error: dbErr } = await supabase
    .from('todos')
    .select('*')
    .eq('user_id', user.id)
    .eq('completed', false)
    .order('due_date', { ascending: true, nullsFirst: false })

  if (dbErr) return NextResponse.json({ error: dbErr.message }, { status: 500 })
  return NextResponse.json({ todos: data })
}

export async function POST(request: Request) {
  const { user, error } = await getUser()
  if (error) return error

  const { title, due_date } = await request.json()
  if (!title) return NextResponse.json({ error: 'titleが必要です' }, { status: 400 })

  const supabase = await createAdminSupabaseClient()
  const { data, error: dbErr } = await supabase
    .from('todos')
    .insert({ user_id: user.id, title, due_date: due_date ?? null, created_by: 'user' })
    .select()
    .single()

  if (dbErr) return NextResponse.json({ error: dbErr.message }, { status: 500 })
  return NextResponse.json({ todo: data })
}
