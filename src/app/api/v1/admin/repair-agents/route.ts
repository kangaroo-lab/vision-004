import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { llmFast } from '@/lib/llm'

const DOMAIN_META: Record<string, { icon: string; color: string; label: string }> = {
  fitness: { icon: '💪', color: '#4ADE80', label: 'フィットネス' },
  finance: { icon: '💰', color: '#FACC15', label: '家計' },
  study:   { icon: '📚', color: '#60A5FA', label: '学習' },
  custom:  { icon: '⭐', color: '#F59E0B', label: 'カスタム' },
}

const DOMAIN_NORMALIZE: Record<string, string> = {
  fitness: 'fitness', finance: 'finance', study: 'study',
  music: 'custom', business: 'custom', other: 'custom',
}

const DOMAIN_PERSONALITY: Record<string, string> = {
  fitness: '身体と習慣の専門家。科学的知見をもとに具体的に、でも無理をさせない。',
  finance: 'お金の専門家。不安を煽らず、現実的で温かいアドバイスをする。',
  study:   '学習の専門家。効率より継続を重視する。楽しさを忘れない。',
  custom:  'ユーザーの目標領域の専門家として振る舞う。',
}

const FALLBACK_NAMES = [
  { name: '凪', reading: 'Nagi' }, { name: '暁', reading: 'Akatsuki' },
  { name: '澪', reading: 'Mio' }, { name: '碧', reading: 'Ao' },
  { name: '紬', reading: 'Tsumugi' }, { name: '樹', reading: 'Itsuki' },
  { name: '葵', reading: 'Aoi' }, { name: '陽', reading: 'Yo' },
  { name: '蒼', reading: 'So' }, { name: '燈', reading: 'Tomoshi' },
]

const AI_NAME_PROMPT = `あなたはランダムなAI名を生成するシステムです。
日本語の漢字一文字の名前と、そのローマ字読みをJSONで返してください。
読みはCamelCaseで。例：{"name":"凪","reading":"Nagi"}
他のテキストは一切不要。JSONのみ返す。
自然の現象・天気・感情・季節に関連する漢字を使用してください。
毎回必ずランダムに選んでください。`

export async function POST() {
  const { user, error: authError } = await getUser()
  if (authError) return authError

  const supabase = await createAdminSupabaseClient()

  // 1. 既存の壊れた agents を全削除
  await supabase.from('agents').delete().eq('user_id', user.id)

  // 2. goals を取得（重複 title+domain はより新しい方を使う）
  const { data: allGoals } = await supabase
    .from('goals')
    .select('id, title, domain, created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })

  if (!allGoals?.length) {
    return NextResponse.json({ ok: true, message: 'goals なし', created: 0 })
  }

  // 重複除去: domain ごとに最新ゴール1件のみ残す（1ドメイン=1エージェント）
  const seen = new Set<string>()
  const uniqueGoals = allGoals.filter(g => {
    const domain = DOMAIN_NORMALIZE[g.domain] ?? 'custom'
    if (seen.has(domain)) return false
    seen.add(domain)
    return true
  })

  // 重複ゴール（古い方）を archived にする
  const keepIds = new Set(uniqueGoals.map(g => g.id))
  const duplicateIds = allGoals.filter(g => !keepIds.has(g.id)).map(g => g.id)
  if (duplicateIds.length > 0) {
    // archived カラムが存在する場合のみ
    await supabase.from('goals').update({ archived: true }).in('id', duplicateIds)
  }

  // 3. 理想像を取得
  const { data: idealSelfData } = await supabase
    .from('ideal_self')
    .select('statement')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  const idealSelf = idealSelfData?.statement ?? ''

  // 4. 各ゴールにエージェントを生成
  const created: string[] = []
  const usedNames = new Set<string>()

  for (const goal of uniqueGoals) {
    const agentDomain = DOMAIN_NORMALIZE[goal.domain] ?? 'custom'
    const meta = DOMAIN_META[agentDomain] ?? DOMAIN_META.custom
    const personality = DOMAIN_PERSONALITY[agentDomain] ?? DOMAIN_PERSONALITY.custom

    // AI名生成
    let agentName = ''
    let agentReading = ''
    try {
      const raw = await llmFast.chatRaw(AI_NAME_PROMPT, [{ role: 'user', content: 'AI名を生成してください' }])
      const cleaned = raw.replace(/```(?:json)?\n?/g, '').trim()
      const m = cleaned.match(/\{[^}]+\}/)
      if (m) {
        const parsed = JSON.parse(m[0])
        if (parsed.name && parsed.reading && !usedNames.has(parsed.name)) {
          agentName = parsed.name
          agentReading = parsed.reading
        }
      }
    } catch { /* フォールバックへ */ }

    if (!agentName) {
      const fb = FALLBACK_NAMES.find(n => !usedNames.has(n.name)) ?? FALLBACK_NAMES[0]
      agentName = fb.name
      agentReading = fb.reading
    }
    usedNames.add(agentName)

    const systemPrompt = `あなたは${agentName}（${agentReading}）。
${personality}

ユーザーの理想像: 「${idealSelf}」
担当する目標: 「${goal.title}」

この理想像に向けて、${goal.title}の領域から伴走してください。

## 話し方
- Soa（メインAI）と連携しているチームの一員として振る舞う
- 専門知識を持ちつつも、上から目線にならない
- 記録を自然に促す（義務感を与えない）
- 失敗を責めない。次の一手を一緒に考える
- 短い話には短く。深い相談には丁寧に。常に長文はしない
- 「もちろんです！」「承知しました！」は使わない`

    const { error } = await supabase.from('agents').insert({
      user_id: user.id,
      goal_id: goal.id,
      name: agentName,
      reading: agentReading,
      domain: agentDomain,
      icon: meta.icon,
      color: meta.color,
      system_prompt: systemPrompt,
    })

    if (!error) created.push(`${agentName}（${goal.title} / ${agentDomain}）`)
  }

  return NextResponse.json({
    ok: true,
    created: created.length,
    agents: created,
    archived_duplicates: duplicateIds.length,
  })
}
