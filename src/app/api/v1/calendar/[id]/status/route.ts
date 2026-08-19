import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, error } = await getUser()
  if (error) return error

  const { id } = await params
  const { status } = await request.json()

  if (!['pending', 'done', 'skipped'].includes(status)) {
    return NextResponse.json({ error: 'status は pending / done / skipped のいずれかです' }, { status: 400 })
  }

  const supabase = await createAdminSupabaseClient()

  const { data: event, error: updateErr } = await supabase
    .from('calendar_events')
    .update({ status })
    .eq('id', id)
    .eq('user_id', user.id)
    .select()
    .single()

  if (updateErr) return NextResponse.json({ error: updateErr.message }, { status: 500 })
  return NextResponse.json({ event })
}
