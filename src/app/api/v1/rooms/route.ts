import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'

const DOMAIN_META: Record<string, { icon: string; color: string; label: string; default_name: string }> = {
  fitness: { icon: '💪', color: '#4ADE80', label: 'フィットネス', default_name: 'フィットネス担当' },
  finance: { icon: '💰', color: '#FACC15', label: '家計', default_name: '家計担当' },
  study:   { icon: '📚', color: '#60A5FA', label: '学習',   default_name: '学習担当' },
  custom:  { icon: '⭐', color: '#F59E0B', label: 'カスタム', default_name: 'カスタム担当' },
}

export async function GET() {
  const { user, error } = await getUser()
  if (error) return error

  const supabase = await createAdminSupabaseClient()

  // archived カラムが存在しない場合（migration未適用）はフォールバック
  let { data: goals, error: goalsError } = await supabase
    .from('goals')
    .select('id, title, domain, created_at')
    .eq('user_id', user.id)
    .eq('archived', false)
    .order('created_at', { ascending: false })

  if (goalsError) {
    const fallback = await supabase
      .from('goals')
      .select('id, title, domain, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
    goals = fallback.data
  }

  const { data: agents } = await supabase
    .from('agents')
    .select('id, name, goal_id, domain, icon, color')
    .eq('user_id', user.id)

  const rooms = (goals ?? []).map(goal => {
    // goal_id 完全一致を優先、なければ同ドメイン最新（soa 除く）
    const byGoal = (agents ?? []).find(a => a.goal_id === goal.id && a.domain !== 'soa')
    const byDomain = (agents ?? []).find(a => a.domain === goal.domain && a.domain !== 'soa')
    const agent = byGoal ?? byDomain
    const meta = DOMAIN_META[goal.domain] ?? DOMAIN_META.custom
    return {
      id: goal.id,
      title: goal.title,
      domain: goal.domain,
      domain_label: meta.label,
      agent_id: agent?.id ?? null,
      agent_name: agent?.name ?? meta.default_name,
      icon: agent?.icon ?? meta.icon,
      color: agent?.color ?? meta.color,
    }
  })

  return NextResponse.json({ rooms })
}
