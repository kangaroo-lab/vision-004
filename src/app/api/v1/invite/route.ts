import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'

// GET /api/v1/invite — 自分の招待URLを取得
export async function GET(request: Request) {
  const { user, error } = await getUser()
  if (error) return error

  const supabase = await createAdminSupabaseClient()
  const { data: profile } = await supabase
    .from('users')
    .select('display_name, ai_name')
    .eq('id', user.id)
    .maybeSingle()

  const origin = new URL(request.url).origin
  const invite_url = `${origin}/invite/${user.id}`

  return NextResponse.json({
    invite_url,
    user_id: user.id,
    display_name: profile?.display_name ?? null,
    ai_name: profile?.ai_name ?? null,
  })
}
