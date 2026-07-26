import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'

const DOMAIN_META: Record<string, { icon: string; color: string; label: string; default_name: string }> = {
  fitness: { icon: '💪', color: '#4ADE80', label: 'フィットネス', default_name: '颯' },
  finance: { icon: '💰', color: '#FACC15', label: '家計', default_name: '燈' },
  study:   { icon: '📚', color: '#60A5FA', label: '学習',   default_name: '学' },
  custom:  { icon: '⭐', color: '#F59E0B', label: 'カスタム', default_name: '凛' },
}

export async function GET() {
  const { user, error } = await getUser()
  if (error) return error

  const supabase = await createAdminSupabaseClient()

  const [{ data: goals }, { data: agents }] = await Promise.all([
    supabase
      .from('goals')
      .select('id, title, domain, created_at')
      .eq('user_id', user.id)
      .eq('archived', false)
      .order('created_at', { ascending: false }),
    supabase
      .from('agents')
      .select('id, name, goal_id, domain, icon, color')
      .eq('user_id', user.id),
  ])

  const rooms = (goals ?? []).map(goal => {
    const agent = (agents ?? []).find(
      a => a.goal_id === goal.id || (a.domain === goal.domain && a.domain !== 'soa')
    )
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
