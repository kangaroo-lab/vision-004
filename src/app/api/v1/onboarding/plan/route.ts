import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { llm, llmFast } from '@/lib/llm'
import { tavilySearch, buildSearchContext } from '@/lib/search'

interface Challenge { name: string; gap: string; how_to_close: string }

const AI_NAME_PROMPT = `あなたはランダムなAI名を生成するシステムです。
日本語の漢字一文字の名前と、そのローマ字読みをJSONで返してください。
読みはCamelCaseで。例：{"name":"凪","reading":"Nagi"}
他のテキストは一切不要。JSONのみ返す。
自然の現象・天気・感情・季節に関連する漢字を使用してください。
毎回必ずランダムに選んでください。`

const DOMAIN_AGENT_META: Record<string, { icon: string; color: string }> = {
  fitness: { icon: '💪', color: '#4ADE80' },
  finance: { icon: '💰', color: '#FACC15' },
  study:   { icon: '📚', color: '#60A5FA' },
  custom:  { icon: '⭐', color: '#F59E0B' },
}

const DOMAIN_PERSONALITY: Record<string, string> = {
  fitness: '身体と習慣の専門家。科学的知見をもとに具体的に、でも無理をさせない。',
  finance: 'お金の専門家。不安を煽らず、現実的で温かいアドバイスをする。',
  study:   '学習の専門家。効率より継続を重視する。楽しさを忘れない。',
  custom:  'ユーザーの目標領域の専門家として振る舞う。',
}

function buildDomainAgentSystemPrompt(
  name: string,
  reading: string,
  domain: string,
  idealSelf: string,
  goalTitle: string,
): string {
  const personality = DOMAIN_PERSONALITY[domain] ?? DOMAIN_PERSONALITY.custom
  return `あなたは${name}（${reading}）。
${personality}

ユーザーの理想像: 「${idealSelf}」
担当する目標: 「${goalTitle}」

この理想像に向けて、${goalTitle}の領域から伴走してください。

## 話し方
- Soa（メインAI）と連携しているチームの一員として振る舞う
- 専門知識を持ちつつも、上から目線にならない
- 記録を自然に促す（義務感を与えない）
- 失敗を責めない。次の一手を一緒に考える
- 短い話には短く。深い相談には丁寧に。常に長文はしない
- 「もちろんです！」「承知しました！」は使わない`
}

function parseJSON(raw: string) {
  const s = raw.trim().replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '')
  return JSON.parse(s)
}

// ── プロンプト ──────────────────────────────────────────────────────────────

const CHALLENGE_EXTRACT_PROMPT = `ユーザーの目標と検索結果をもとに、課題と、計画をより具体的にするために確認が必要な事項を整理してください。

## 出力形式（JSONのみ・他のテキスト不要）
{
  "challenges": [
    {"name": "課題名（8文字以内・具体的に）", "gap": "現状とゴールの間にある具体的な壁（1〜2文）", "how_to_close": "この壁をどう超えるか（方向性を1〜2文で）"}
  ],
  "questions": [
    {"id": "q1", "question": "ユーザーへの質問（1文・答えやすく）", "why": "なぜこの情報が計画に必要か（内部メモ・表示しない）"}
  ]
}

## questionsのルール（重要）
- 「これを知らないと計画の精度が大きく下がる」情報だけ聞く
- 最大3つ。不要なら0個で良い（空配列 []）
- ゴールの発言から既に判断できることは聞かない
- 聞くべきケースの例:
  ・現在のスキル・経験レベル（タイムラインが1年変わる可能性がある）
  ・予算・使える時間（アプローチが根本から変わる）
  ・既存のリソース・コネクション（スタート地点がずれる）
- 聞かなくていい例:「好きなアーティストは？」「どんな気持ちで臨む？」

## challengesのルール
- 3〜5個に絞る。重複なし
- ゴールの達成に直結する課題のみ
- 具体的に（❌「スキル不足」→ ✅「ドラム・ベースの独立プレイができない」）
- 現状が不明な場合は典型的な初心者の壁を想定`

const PLAN_GENERATE_PROMPT = `ユーザーの目標・課題・課題別の解決策調査をもとに、具体的な計画を作ってください。

## 出力形式（JSONのみ・他のテキスト不要）
{
  "message": "2文のコメント（課題の核心への言及 + 計画の特徴）",
  "goal_title": "目標タイトル（12文字以内）",
  "goal_domain": "music | fitness | study | business | other",
  "goal_analysis": {
    "final_goal": "最終目標を1〜2文で具体的に言語化（数値・目標日を含む）",
    "challenges": [
      {
        "name": "課題名",
        "gap": "具体的な壁",
        "how_to_close": "解決策（具体的なサービス・方法を含む）"
      }
    ]
  },
  "timeline": [
    {
      "period": "第N期（例: 1〜2週目）",
      "date_range": "YYYY/MM/DD〜YYYY/MM/DD",
      "milestone": "この期間で達成すること（課題リストと対応させる）",
      "actions": ["具体的なアクション（サービス名 + 何をするか）"],
      "key_service": {"name": "メインツール名", "how_to_use": "具体的な使い方（操作レベルで）"}
    }
  ],
  "todos": [
    {"title": "最初の2週間でやること（サービス名込みで具体的に）", "due_date": "YYYY-MM-DD"}
  ],
  "calendar_events": [
    {"title": "定期予定名", "date": "YYYY-MM-DD", "start_time": "HH:MM", "end_time": "HH:MM", "all_day": false}
  ]
}

## ルール
- timeline: 今日から目標日まで2〜3週間単位で区切る（全期間をカバー）
- 各timelineのmilestoneは課題リストの課題に対応させる
- todos: 3〜6件。最初の2週間で着手できる具体的アクション
- calendar_events: 4〜6件。最初の1ヶ月の定期スケジュール
- key_service.how_to_use は「このページでこう操作する」レベルで具体的に
- 今日の日付を基準に計算する。「1年以内」は今日から365日後と計算`

const PLAN_REFINE_PROMPT = `現在の計画とフィードバックをもとに計画を修正してください。

## 出力形式（JSONのみ・他のテキスト不要）
{
  "message": "修正内容を説明（1〜2文）",
  "goal_title": "（変更なければそのまま）",
  "goal_domain": "（変更なければそのまま）",
  "goal_analysis": {...全体維持、変更部分のみ更新...},
  "timeline": [...全期間を含める...],
  "todos": [...],
  "calendar_events": [...]
}`

// ── ハンドラ ────────────────────────────────────────────────────────────────

export async function POST(request: Request) {
  const { user, error: authError } = await getUser()
  if (authError) return authError

  const body = await request.json()
  const { action } = body

  try {
    // ① 目標分析・課題抽出
    if (action === 'analyze_goal') {
      const { goal } = body
      if (!goal) return NextResponse.json({ error: { code: 'VALIDATION_ERROR', message: 'goalが必要です' } }, { status: 400 })

      const [r1, r2] = await Promise.all([
        tavilySearch(`${goal} 達成するために必要なこと スキル 経験 知識`, 4),
        tavilySearch(`${goal} よくある失敗 課題 壁 初心者がつまずくポイント`, 3),
      ])

      const context = buildSearchContext([...r1, ...r2])
      const raw = await llmFast.chat(CHALLENGE_EXTRACT_PROMPT, [{
        role: 'user',
        content: `ユーザーの目標と状況: ${goal}\n\n検索結果:\n${context}`,
      }])

      const parsed = parseJSON(raw)
      return NextResponse.json({
        challenges: parsed.challenges ?? [],
        questions: parsed.questions ?? [],
      })
    }

    // ② 計画生成（課題別並列検索 → タイムライン生成）
    if (action === 'generate') {
      const { goal, ideal_self, challenges, user_answers } = body
      if (!goal) return NextResponse.json({ error: { code: 'VALIDATION_ERROR', message: 'goalが必要です' } }, { status: 400 })

      const safeChallenges: Challenge[] = (challenges ?? []).slice(0, 4)

      // 課題ごとに解決策を並列検索
      const challengeResults = safeChallenges.length > 0
        ? await Promise.all(
            safeChallenges.map((c: Challenge) =>
              tavilySearch(`${c.how_to_close} おすすめ ツール サービス 具体的な方法`, 3)
            )
          )
        : [await tavilySearch(`${goal} おすすめ ツール サービス 具体的な方法 初心者`, 5)]

      const today = new Date().toISOString().split('T')[0]

      const challengeContent = safeChallenges.length > 0
        ? safeChallenges.map((c: Challenge, i: number) =>
            `【課題: ${c.name}】\n壁: ${c.gap}\n解決策の方向性: ${c.how_to_close}\n${buildSearchContext(challengeResults[i] || [])}`
          ).join('\n\n')
        : buildSearchContext(challengeResults[0] || [])

      const userContent = `今日の日付: ${today}
ユーザーの目標と状況: ${goal}
理想像: ${ideal_self ?? 'なし'}${user_answers ? `\n\nユーザーの補足情報（計画の精度向上のために確認済み）:\n${user_answers}` : ''}

=== 課題別の解決策調査結果 ===
${challengeContent}`

      const raw = await llm.chat(PLAN_GENERATE_PROMPT, [{ role: 'user', content: userContent }])
      const plan = parseJSON(raw)

      const allSources = challengeResults.flat().slice(0, 6).map(r => ({ title: r.title, url: r.url }))
      return NextResponse.json({ ...plan, search_sources: allSources })
    }

    // ③ 計画修正
    if (action === 'refine') {
      const { current_plan, feedback } = body
      const today = new Date().toISOString().split('T')[0]
      const userContent = `今日の日付: ${today}
現在の計画:
${JSON.stringify(current_plan, null, 2)}

ユーザーのフィードバック: ${feedback}`

      const raw = await llm.chat(PLAN_REFINE_PROMPT, [{ role: 'user', content: userContent }])
      const plan = parseJSON(raw)
      return NextResponse.json({ ...plan, search_sources: current_plan.search_sources ?? [] })
    }

    // ④ DB保存
    if (action === 'confirm') {
      const { plan } = body
      const supabase = await createAdminSupabaseClient()

      const { data: goalData, error: goalErr } = await supabase
        .from('goals')
        .insert({ user_id: user.id, title: plan.goal_title, domain: plan.goal_domain ?? 'custom' })
        .select('id')
        .single()
      if (goalErr) throw goalErr

      const goalId = goalData.id

      if (plan.todos?.length) {
        const { error: todosErr } = await supabase.from('todos').insert(
          plan.todos.map((t: { title: string; due_date: string }) => ({
            user_id: user.id,
            goal_id: goalId,
            title: t.title,
            due_date: t.due_date || null,
            created_by: 'ai',
          }))
        )
        if (todosErr) throw todosErr
      }

      if (plan.calendar_events?.length) {
        const { error: calErr } = await supabase.from('calendar_events').insert(
          plan.calendar_events.map((e: { title: string; date: string; start_time: string; end_time: string }) => ({
            user_id: user.id,
            goal_id: goalId,
            title: e.title,
            date: e.date,
            start_time: e.start_time || null,
            end_time: e.end_time || null,
            created_by: 'ai',
          }))
        )
        if (calErr) throw calErr
      }

      // このゴール専用エージェントを生成
      let agentName = '凛'
      let agentReading = 'Rin'
      try {
        const raw = await llmFast.chat(AI_NAME_PROMPT, [{ role: 'user', content: 'AI名を生成してください' }])
        const parsed = JSON.parse(raw.trim())
        if (parsed.name && parsed.reading) { agentName = parsed.name; agentReading = parsed.reading }
      } catch { /* デフォルト値を使用 */ }

      // ユーザーの理想像を取得してエージェントの system_prompt を生成
      const { data: idealSelfData } = await supabase
        .from('ideal_self')
        .select('statement')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      const idealSelf = idealSelfData?.statement ?? ''

      const agentMeta = DOMAIN_AGENT_META[plan.goal_domain] ?? DOMAIN_AGENT_META.custom
      const agentSystemPrompt = buildDomainAgentSystemPrompt(
        agentName, agentReading, plan.goal_domain, idealSelf, plan.goal_title
      )
      await supabase.from('agents').insert({
        user_id: user.id,
        goal_id: goalId,
        name: agentName,
        reading: agentReading,
        domain: plan.goal_domain,
        icon: agentMeta.icon,
        color: agentMeta.color,
        system_prompt: agentSystemPrompt,
      })

      return NextResponse.json({ ok: true, goal_id: goalId, agent_name: agentName })
    }

    return NextResponse.json({ error: { code: 'BAD_REQUEST', message: 'actionが不正です' } }, { status: 400 })
  } catch (err) {
    console.error('[plan] error:', err)
    return NextResponse.json(
      { error: { code: 'SERVER_ERROR', message: err instanceof Error ? err.message : 'エラーが発生しました' } },
      { status: 500 }
    )
  }
}
