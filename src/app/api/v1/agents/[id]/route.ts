import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, error } = await getUser()
  if (error) return error

  const { id } = await params
  const body = await req.json()
  const { system_prompt } = body

  if (typeof system_prompt !== 'string') {
    return NextResponse.json({ error: { code: 'BAD_REQUEST', message: 'system_prompt is required' } }, { status: 400 })
  }

  const supabase = await createAdminSupabaseClient()

  // 自分のエージェントであることを確認
  const { data: agent } = await supabase
    .from('agents')
    .select('id')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle()

  if (!agent) {
    return NextResponse.json({ error: { code: 'NOT_FOUND' } }, { status: 404 })
  }

  const { error: updateError } = await supabase
    .from('agents')
    .update({ system_prompt })
    .eq('id', id)

  if (updateError) {
    return NextResponse.json({ error: { code: 'SERVER_ERROR', message: updateError.message } }, { status: 500 })
  }

  return NextResponse.json({ ok: true })
}
