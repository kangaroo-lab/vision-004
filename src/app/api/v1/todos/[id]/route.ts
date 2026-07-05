import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await getUser()
  if (error) return error

  const { id } = await params
  const body = await request.json()
  const supabase = await createAdminSupabaseClient()

  const update: Record<string, unknown> = {}
  if ('completed' in body) {
    update.completed = body.completed
    if (body.completed) update.completed_at = new Date().toISOString()
  }
  if ('title' in body) update.title = body.title
  if ('due_date' in body) update.due_date = body.due_date

  const { data, error: dbErr } = await supabase
    .from('todos')
    .update(update)
    .eq('id', id)
    .eq('user_id', user.id)
    .select()
    .single()

  if (dbErr) return NextResponse.json({ error: dbErr.message }, { status: 500 })
  return NextResponse.json({ todo: data })
}

export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await getUser()
  if (error) return error

  const { id } = await params
  const supabase = await createAdminSupabaseClient()

  const { error: dbErr } = await supabase
    .from('todos')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)

  if (dbErr) return NextResponse.json({ error: dbErr.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
