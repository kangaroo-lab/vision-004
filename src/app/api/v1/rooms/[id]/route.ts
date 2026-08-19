import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'

const DOMAIN_META: Record<string, { icon: string; color: string; label: string; default_name: string }> = {
  fitness: { icon: '💪', color: '#4ADE80', label: 'フィットネス', default_name: 'フィットネス担当' },
  finance: { icon: '💰', color: '#FACC15', label: '家計', default_name: '家計担当' },
  study:   { icon: '📚', color: '#60A5FA', label: '学習',   default_name: '学習担当' },
  custom:  { icon: '⭐', color: '#F59E0B', label: 'カスタム', default_name: 'カスタム担当' },
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, error } = await getUser()
  if (error) return error

  const { id } = await params
  const supabase = await createAdminSupabaseClient()

  // .single() + user_id フィルタの組み合わせはマッチ0件でエラーになるため
  // まず ID のみで取得し、その後 user_id を検証する
  const { data: goal } = await supabase
    .from('goals')
    .select('id, title, domain, user_id')
    .eq('id', id)
    .maybeSingle()

  if (!goal || goal.user_id !== user.id) {
    return NextResponse.json({ error: { code: 'NOT_FOUND' } }, { status: 404 })
  }

  // goal_id が完全一致するエージェントを優先、なければ同ドメインで最新を使う
  let agent: { id: string; name: string; system_prompt: string | null; icon: string; color: string } | null = null
  const { data: byGoal } = await supabase
    .from('agents')
    .select('id, name, system_prompt, icon, color')
    .eq('user_id', user.id)
    .eq('goal_id', goal.id)
    .neq('domain', 'soa')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (byGoal) {
    agent = byGoal
  } else {
    const { data: byDomain } = await supabase
      .from('agents')
      .select('id, name, system_prompt, icon, color')
      .eq('user_id', user.id)
      .eq('domain', goal.domain)
      .neq('domain', 'soa')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    agent = byDomain
  }


  const meta = DOMAIN_META[goal.domain] ?? DOMAIN_META.custom

  // このエージェントに紐づく最新の会話ID（会議ログ含む）
  let conversationId: string | null = null
  if (agent?.id) {
    const { data: conv } = await supabase
      .from('conversations')
      .select('id')
      .eq('user_id', user.id)
      .eq('agent_id', agent.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    conversationId = conv?.id ?? null
  }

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
    conversation_id: conversationId,
  })
}
