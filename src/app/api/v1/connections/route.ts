import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'

// GET /api/v1/connections — 自分の繋がり一覧
export async function GET() {
  const { user, error } = await getUser()
  if (error) return error

  const supabase = await createAdminSupabaseClient()

  // 自分が requester or target のどちらでも取得
  const [{ data: asRequester }, { data: asTarget }] = await Promise.all([
    supabase
      .from('user_connections')
      .select('id, target_id, created_at')
      .eq('requester_id', user.id)
      .eq('status', 'accepted'),
    supabase
      .from('user_connections')
      .select('id, requester_id, created_at')
      .eq('target_id', user.id)
      .eq('status', 'accepted'),
  ])

  // 相手のユーザーIDリストを収集
  const partnerIds = [
    ...(asRequester ?? []).map((r) => r.target_id),
    ...(asTarget ?? []).map((r) => r.requester_id),
  ]

  if (partnerIds.length === 0) return NextResponse.json({ connections: [] })

  const { data: profiles } = await supabase
    .from('users')
    .select('id, display_name, ai_name')
    .in('id', partnerIds)

  return NextResponse.json({ connections: profiles ?? [] })
}

// POST /api/v1/connections — 招待リンク経由で繋がる
export async function POST(request: Request) {
  const { user, error } = await getUser()
  if (error) return error

  const { target_id } = await request.json()
  if (!target_id) {
    return NextResponse.json({ error: 'target_id が必要です' }, { status: 400 })
  }
  if (target_id === user.id) {
    return NextResponse.json({ error: '自分自身とは繋がれません' }, { status: 400 })
  }

  const supabase = await createAdminSupabaseClient()

  // 既に繋がっているか確認（双方向チェック）
  const { data: existing } = await supabase
    .from('user_connections')
    .select('id, status')
    .or(
      `and(requester_id.eq.${user.id},target_id.eq.${target_id}),and(requester_id.eq.${target_id},target_id.eq.${user.id})`
    )
    .maybeSingle()

  if (existing) {
    return NextResponse.json({ already_connected: true, status: existing.status })
  }

  const { error: insertError } = await supabase.from('user_connections').insert({
    requester_id: user.id,
    target_id,
    status: 'accepted', // リンク経由は自動承認
  })

  if (insertError) {
    return NextResponse.json({ error: insertError.message }, { status: 500 })
  }

  // 相手のプロフィールを返す
  const { data: profile } = await supabase
    .from('users')
    .select('id, display_name, ai_name')
    .eq('id', target_id)
    .maybeSingle()

  return NextResponse.json({ ok: true, connected_user: profile })
}
