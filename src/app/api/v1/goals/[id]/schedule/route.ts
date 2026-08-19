import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { llmReason } from '@/lib/llm'
import { tavilySearch, buildSearchContext } from '@/lib/search'

interface WeeklyScheduleBlock {
  start: string
  end: string
  label: string
}
interface DaySchedule {
  blocks: WeeklyScheduleBlock[]
  notes: string
}
interface WeeklySchedule {
  weekday: DaySchedule
  saturday: DaySchedule
  sunday: DaySchedule
}

function summarizeWeeklySchedule(ws: WeeklySchedule | null): string {
  if (!ws) return '不明（週3〜5日・1セッション30〜60分を想定）'
  const lines: string[] = []
  const dayMap: Array<[keyof WeeklySchedule, string]> = [
    ['weekday', '平日（月〜金）'],
    ['saturday', '土曜日'],
    ['sunday', '日曜日'],
  ]
  for (const [key, label] of dayMap) {
    const day = ws[key]
    const busy = day.blocks.map(b => {
      const endLabel = b.end < b.start ? `翌${b.end}` : b.end
      return `${b.start}〜${endLabel} ${b.label}`
    }).join(', ')
    const note = day.notes ? ` / 備考: ${day.notes}` : ''
    lines.push(`${label}: ${busy || 'なし（自由時間）'}${note}`)
  }
  return lines.join('\n')
}

const SCHEDULE_SYSTEM_PROMPT = `あなたはOTOMOの計画エージェントです。
ユーザーのゴール・週間スケジュール・調査結果をもとに、カレンダーに展開する日次セッションを生成してください。

【最重要ルール】
- 各セッションのdetailは必ずJSONオブジェクトとして生成（文字列は不可）
- actionには「何を・何問・何ページ・どう」の操作レベルを書く（「勉強する」禁止）
- materialには正式な教材名・アプリ名を書く（「英語の教材」など曖昧な表現禁止）
- ユーザーの週間スケジュールの空き時間にのみセッションを入れる（既存の予定時間は除外）
- 初週は必ず軽め（習慣化のための摩擦ゼロ設計）
- 必ずJSON形式のみで返す。前後にテキストを付けない`

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, error } = await getUser()
  if (error) return error

  const { id: goalId } = await params
  const body = await request.json()
  const { start_date, weeks = 4 } = body

  const supabase = await createAdminSupabaseClient()

  const [{ data: goal, error: goalErr }, { data: userData }, { data: idealData }] = await Promise.all([
    supabase
      .from('goals')
      .select('title, domain, structure')
      .eq('id', goalId)
      .eq('user_id', user.id)
      .single(),
    supabase
      .from('users')
      .select('weekly_schedule')
      .eq('id', user.id)
      .single(),
    supabase
      .from('ideal_self')
      .select('statement')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])

  if (goalErr || !goal) return NextResponse.json({ error: 'ゴールが見つかりません' }, { status: 404 })

  const weeklySchedule = userData?.weekly_schedule as WeeklySchedule | null
  const scheduleSummary = summarizeWeeklySchedule(weeklySchedule)
  const structure = goal.structure as Record<string, unknown> | null
  const deadline = (structure?.deadline as string | undefined) ?? null

  // Tavily で教材・具体的なやり方を検索
  let searchContext = ''
  try {
    const results = await tavilySearch(`${goal.title} 独学 具体的なやり方 おすすめ教材 アプリ`, 5)
    searchContext = buildSearchContext(results)
  } catch { /* 検索失敗時はスキップ */ }

  const userPrompt = `以下のゴール情報をもとに、カレンダーに展開する日次セッションを生成してください。

## ゴール情報
- ゴール: ${goal.title}
- ドメイン: ${goal.domain}
- 理想像: ${idealData?.statement ?? '未設定'}
- 開始日: ${start_date}
- 期間: ${weeks}週間
${deadline ? `- 達成目標日: ${deadline}` : ''}
${structure ? `- 目標の内部構造: ${JSON.stringify(structure)}` : ''}

## ユーザーの週間スケジュール（空き時間を計算して使うこと）
${scheduleSummary}
${searchContext}

## 出力形式（JSON・他のテキスト不要）
{
  "schedule_summary": {
    "approach": "この計画の全体戦略（1〜2文）",
    "week_by_week": ["Week 1: 〜", "Week 2: 〜", "Week 3: 〜", "Week 4: 〜"],
    "what_changes_by_end": "${weeks}週後に何が変わっているか（行動レベルで）"
  },
  "events": [
    {
      "date": "YYYY-MM-DD",
      "title": "セッションタイトル（[ドメイン略称]: [具体内容]の形式）",
      "start_time": "HH:MM",
      "end_time": "HH:MM",
      "detail": {
        "action": "今日やる具体的な操作（例: Part 2を10問解いて→解説確認→間違えた音声をシャドーイング×3）",
        "material": "使う教材・アプリの正式名（例: TOEIC公式問題集10・金フレ・Anki）",
        "structure_ref": "goalsのstructureへのポインタ（例: chapters[0]・phases[1]。structureがnullなら空文字）",
        "type": "habit | review | milestone",
        "progress": { "target": 10, "unit": "問" }
      },
      "checkpoint": false
    }
  ],
  "total_sessions": 数値,
  "milestone_dates": ["YYYY-MM-DD"]
}`

  let parsed: { schedule_summary: unknown; events: unknown[]; total_sessions: number; milestone_dates: string[] }
  try {
    const raw = await llmReason.chatRaw(SCHEDULE_SYSTEM_PROMPT, [{ role: 'user', content: userPrompt }])
    const jsonMatch = raw.match(/\{[\s\S]*\}/)
    if (!jsonMatch) throw new Error('JSON not found')
    parsed = JSON.parse(jsonMatch[0])
  } catch {
    return NextResponse.json({ error: 'スケジュール生成に失敗しました。もう一度試してください。' }, { status: 500 })
  }

  return NextResponse.json({
    goal_id: goalId,
    ...parsed,
  })
}
