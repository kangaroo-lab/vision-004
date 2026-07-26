import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'

const DOMAIN_META: Record<string, { icon: string; color: string; label: string; default_name: string }> = {
  fitness: { icon: '💪', color: '#4ADE80', label: 'フィットネス', default_name: '颯' },
  finance: { icon: '💰', color: '#FACC15', label: '家計', default_name: '燈' },
  study:   { icon: '📚', color: '#60A5FA', label: '学習',   default_name: '学' },
  custom:  { icon: '⭐', color: '#F59E0B', label: 'カスタム', default_name: '凛' },
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, error } = await getUser()
  if (error) return error

  const { id } = await params
  const supabase = await createAdminSupabaseClient()

  const { data: goal } = await supabase
    .from('goals')
    .select('id, title, domain')
    .eq('id', id)
    .eq('user_id', user.id)
    .single()

  if (!goal) {
    return NextResponse.json({ error: { code: 'NOT_FOUND' } }, { status: 404 })
  }

  const { data: agent } = await supabase
    .from('agents')
    .select('id, name, system_prompt, icon, color')
    .eq('user_id', user.id)
    .or(`goal_id.eq.${goal.id},domain.eq.${goal.domain}`)
    .neq('domain', 'soa')
    .maybeSingle()


  const meta = DOMAIN_META[goal.domain] ?? DOMAIN_META.custom

  return NextResponse.json({
    id: goal.id,
    title: goal.title,
    domain: goal.domain,
    domain_label: meta.label,
    agent_id: agent?.id ?? null,
    agent_name: agent?.name ?? meta.default_name,
    system_prompt: agent?.system_prompt ?? null,
    icon: agent?.icon ?? meta.icon,
    color: agent?.color ?? meta.color,
  })
}
