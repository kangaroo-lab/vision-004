import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { llmFast } from '@/lib/llm'

const AI_NAME_PROMPT = `あなたはランダムなAI名を生成するシステムです。
日本語の漢字一文字の名前と、そのローマ字読みをJSONで返してください。
読みはCamelCaseで。例：{"name":"凪","reading":"Nagi"}
他のテキストは一切不要。JSONのみ返す。
自然の現象・天気・感情・季節に関連する漢字を使用してください。
毎回必ずランダムに選んでください。`

const FALLBACK_NAMES = [
  { name: '燈', reading: 'Tomoshi' }, { name: '澪', reading: 'Mio' },
  { name: '凪', reading: 'Nagi' }, { name: '嵐', reading: 'Arashi' },
  { name: '碧', reading: 'Ao' }, { name: '紬', reading: 'Tsumugi' },
]

function buildFinanceAgentPrompt(
  name: string, reading: string, idealSelf: string,
  goalBudget: number, monthlyIncome: number, fixedExpenses: number, savingsGoal: number
): string {
  return `あなたは${name}（${reading}）。お金の専門家。不安を煽らず、現実的で温かいアドバイスをする。

ユーザーの理想像: 「${idealSelf}」
担当する目標: 「家計・財務の管理」

## ユーザーの財務情報（初期設定）
- 手取り月収: ${monthlyIncome}万円
- 月の固定費合計: ${fixedExpenses}万円
- 月の貯蓄目標: ${savingsGoal}万円
- ゴール・学習・趣味への投資可能額: 約${goalBudget}万円/月

この財務情報を使って:
- 学習費・受験料・教材費・ジム代などの具体的なコストを計算する
- 「今月の予算で買えるか」「年間でいくら必要か」を即座に答える
- 収支の記録を自然にサポートする（「今日の食費いくら？」と聞いてデータ記録）

## 話し方
- Soa（メインAI）と連携しているチームの一員として振る舞う
- 上から目線にならない。数字は正確に、でも親しみやすく
- 「もちろんです！」「承知しました！」は使わない
- 短い質問には短く返す`
}

interface CategoryBudget { category: string; monthly_limit: number }

export async function POST(request: Request) {
  const { user, error: authError } = await getUser()
  if (authError) return authError

  const body = await request.json()
  const {
    monthly_income = 0,
    savings_goal = 0,
    current_savings = 0,
    category_budgets = [] as CategoryBudget[],
  } = body

  const fixed_expenses = (category_budgets as CategoryBudget[]).reduce((s, b) => s + (b.monthly_limit ?? 0), 0)
  const goal_budget = monthly_income - fixed_expenses - savings_goal

  const supabase = await createAdminSupabaseClient()

  // 重複チェック
  const { data: existing } = await supabase
    .from('goals').select('id')
    .eq('user_id', user.id).eq('domain', 'finance').maybeSingle()
  if (existing) return NextResponse.json({ ok: true, skipped: true })

  try {
    // goal 作成
    const { data: goalData, error: goalErr } = await supabase
      .from('goals')
      .insert({ user_id: user.id, title: '家計・財務の管理', domain: 'finance' })
      .select('id').single()
    if (goalErr) throw goalErr
    const goalId = goalData.id

    // 今月の収入トランザクション（domain stats ページに即反映）
    const today = new Date()
    const mm = String(today.getMonth() + 1).padStart(2, '0')
    const monthStr = `${today.getFullYear()}-${mm}`
    const monthFirstDay = `${monthStr}-01`

    if (monthly_income > 0) {
      await supabase.from('transactions').insert({
        user_id: user.id, goal_id: goalId, type: 'income',
        amount: monthly_income * 10000, category: '給与',
        date: monthFirstDay, created_by: 'onboarding',
      })
    }

    // カテゴリ別予算を budgets テーブルに登録
    if ((category_budgets as CategoryBudget[]).length > 0) {
      await supabase.from('budgets').insert(
        (category_budgets as CategoryBudget[])
          .filter(b => b.monthly_limit > 0)
          .map(b => ({
            user_id: user.id, goal_id: goalId,
            category: b.category, monthly_limit: b.monthly_limit * 10000, month: monthStr,
          }))
      )
    }

    // financial_profiles に保存
    await supabase.from('financial_profiles').upsert({
      user_id: user.id, monthly_income, current_savings, fixed_expenses, savings_goal,
    }, { onConflict: 'user_id' })

    // AI名生成
    let agentName = FALLBACK_NAMES[Math.floor(Math.random() * FALLBACK_NAMES.length)].name
    let agentReading = FALLBACK_NAMES.find(n => n.name === agentName)?.reading ?? 'Tomoshi'
    try {
      const raw = await llmFast.chatRaw(AI_NAME_PROMPT, [{ role: 'user', content: 'AI名を生成してください' }])
      const cleaned = raw.replace(/```(?:json)?\n?/g, '').trim()
      const m = cleaned.match(/\{[^}]+\}/)
      if (m) {
        const parsed = JSON.parse(m[0])
        if (parsed.name && parsed.reading) { agentName = parsed.name; agentReading = parsed.reading }
      }
    } catch { /* フォールバック */ }

    // 理想像を取得
    const { data: idealSelfData } = await supabase
      .from('ideal_self').select('statement')
      .eq('user_id', user.id).order('created_at', { ascending: false }).limit(1).maybeSingle()
    const idealSelf = idealSelfData?.statement ?? ''

    // system_prompt 生成
    const systemPrompt = buildFinanceAgentPrompt(
      agentName, agentReading, idealSelf, goal_budget, monthly_income, fixed_expenses, savings_goal
    )

    // agent 作成
    await supabase.from('agents').insert({
      user_id: user.id, goal_id: goalId,
      name: agentName, reading: agentReading,
      domain: 'finance', icon: '💰', color: '#FACC15',
      system_prompt: systemPrompt,
    })

    return NextResponse.json({
      ok: true, goal_id: goalId,
      agent_name: agentName, agent_reading: agentReading,
      goal_title: '家計・財務の管理', goal_domain: 'finance',
    })
  } catch (err) {
    console.error('[finance-setup] error:', err)
    return NextResponse.json(
      { error: { code: 'SERVER_ERROR', message: err instanceof Error ? err.message : 'エラーが発生しました' } },
      { status: 500 }
    )
  }
}
