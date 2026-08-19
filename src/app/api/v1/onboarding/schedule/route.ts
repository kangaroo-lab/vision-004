import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'

export async function POST(request: Request) {
  const { user, error } = await getUser()
  if (error) return error

  const body = await request.json()
  const { weekly_schedule } = body

  if (!weekly_schedule) {
    return NextResponse.json({ error: 'weekly_schedule が必要です' }, { status: 400 })
  }

  const supabase = await createAdminSupabaseClient()

  const { error: updateErr } = await supabase
    .from('users')
    .update({ weekly_schedule })
    .eq('id', user.id)

  if (updateErr) return NextResponse.json({ error: updateErr.message }, { status: 500 })

  return NextResponse.json({ ok: true })
}
