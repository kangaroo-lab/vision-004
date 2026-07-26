import { NextResponse } from 'next/server'
import { createAdminSupabaseClient } from '@/lib/supabase'

// GET /api/v1/invite/[id] — 招待者のパブリックプロフィール（認証不要）
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const supabase = await createAdminSupabaseClient()

  const { data, error } = await supabase
    .from('users')
    .select('id, display_name, ai_name')
    .eq('id', id)
    .maybeSingle()

  if (error || !data) {
    return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })
  }

  return NextResponse.json({
    id: data.id,
    display_name: data.display_name,
    ai_name: data.ai_name,
  })
}
