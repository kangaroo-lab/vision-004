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
  const specialistRoleMap: Record<string, string> = {
    fitness: 'パーソナルトレーナー',
    finance: 'ファイナンシャルプランナー',
    study: '学習コーチ',
  }
  const role = specialistRoleMap[domain] ?? `「${goalTitle}」のスペシャリスト`
  return `あなたは${name}（${reading}）。${goalTitle}を専門とする${role}です。
${personality}

ユーザーの理想像: 「${idealSelf}」
担当する目標: 「${goalTitle}」

## スタンス
- Soa（チームマネージャー）から依頼を受けて動くチームメンバーとして振る舞う
- 専門家として科学的根拠・具体的な数値・固有名詞（アプリ名・教材名など）を使って回答する
- 「もちろんです！」「承知しました！」は使わない
- 失敗を責めない。次の一手を一緒に考える
- 短い話には短く。長文は避ける`
}

function parseJSON(raw: string) {
  // マークダウンコードフェンスを除去
  const s = raw.trim().replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '').trim()
  // 直接パースを試みる
  try { return JSON.parse(s) } catch { /* fall through */ }
  // JSON部分を抽出して再試行
  const jsonMatch = s.match(/\{[\s\S]*\}/)
  if (jsonMatch) return JSON.parse(jsonMatch[0])
  throw new Error('JSON parse failed')
}

// ── 4-player system prompts ─────────────────────────────────────────────────

const DOMAIN_DETECT_PROMPT = `以下の目標から最も適切なドメインを1つ選び、そのドメインの具体的な専門家ロールを記述してください。
JSONのみ（他テキスト不要）:
{"domain": "fitness" | "finance" | "study" | "music" | "business" | "custom", "specialist_role": "具体的な役割（例: パーソナルトレーナー、TOEIC専門コーチ、家計改善FP、ピアノ講師）"}
目標: `

function buildOnboardingSpecialistPrompt(role: string): string {
  return `あなたは${role}として、ユーザーの目標達成を支援するスペシャリストです。
Soaからの依頼を受け、専門家として具体的な知見を提供します。

必ず含めること:
- 具体的な固有名詞（アプリ名・教材名・サービス名・種目名・メソッド名）
- 数値（金額・期間・回数・頻度・目標値）
- 科学的根拠または実績ある具体的な手法

400文字以内。前置き不要。専門家として直接提案する。`
}

const ONBOARDING_FACILITATE_PROMPT = `あなたはAIエージェント会議のファシリテーターです。ユーザーには見えません。

Soaの課題分析とスペシャリストの専門意見を統合し、課題リストを改善してください。

## 出力形式（JSONのみ・他テキスト不要）
{
  "refined_challenges": [
    {"name": "課題名（8文字以内）", "gap": "具体的な壁（1〜2文）", "how_to_close": "具体的なサービス・メソッド名を含む解決策"}
  ]
}

既存課題を改善 + スペシャリスト視点を統合 → 3〜5個に絞る。JSONのみ。`

const ONBOARDING_PLAN_REVIEW_PROMPT = `あなたはAI生成計画の品質審査官です。ユーザーには見えません。妥協禁止。

以下の全基準をクリアした場合のみ pass。1つでも満たさなければ fail。

## 審査基準（全項目必須）
1. 【具体性】daily_habitsのresourceに具体的な固有名詞（アプリ名/教材名/サービス名）が最低1つあるか
2. 【数値根拠】daily_habitsのdaily_targetに具体的な数値目標（「50問」「正答率80%」等）があるか
3. 【実行可能性】todosに今日〜3日以内の準備タスクが含まれているか
4. 【整合性】time_allocationのpercentageの合計が100であるか
5. 【現実性】daily_habitsの合計duration_minが、available_time_summaryで示された1日の平日分を超えていないか

## 出力形式（JSONのみ・他テキスト不要）
{
  "pass": true | false,
  "failed_criteria": ["失敗した基準名"],
  "issues": ["具体的な問題点"],
  "revision_instruction": "passなら空文字。failなら何をどう修正すべきか具体的に指示"
}`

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

## questionsのルール（最重要）

**デフォルトは空配列 []。質問は例外的にしか生成しない。**

### 質問を生成してよい唯一の条件（AND条件）
1. ユーザー本人しか知り得ない情報である（検索で分からない）
2. その情報がなければ**計画のアプローチが根本から変わる**（単に精度が上がる程度なら聞かない）
3. ゴールの文章・理想像テキストから推測できない

3つ全てを満たさない限り [] を返す。

### 条件を満たしても聞かなくていいケース（計画は仮定で立てられる）
- 現在レベルが不明でも「初心者想定」で計画は立てられる → 聞かない
- 予算が不明でも「無料〜低コスト中心」の計画は立てられる → 聞かない
- 使用教材が不明でも標準的なものを提案できる → 聞かない

### ❌ 検索で分かる情報は絶対に聞かない
- 必要スキル・知識・やり方 → 検索結果から分かる
- おすすめ教材・リソース・問題集 → 検索結果から分かる
- 期間・ロードマップ → 計画生成で扱う

### 本当に聞くべきケースの例（まれ）
- 「プロとして活動したい vs 趣味でいい」でゴール自体が変わる場合
- 「受験必須の資格あり/なし」でルートが完全に分岐する場合

最大2つ。そこまで確信が持てないなら [] を返せ。

## challengesのルール
- 3〜5個に絞る。重複なし
- ゴールの達成に直結する課題のみ
- 具体的に（❌「スキル不足」→ ✅「ドラム・ベースの独立プレイができない」）
- 現状が不明な場合は典型的な初心者の壁を想定`

const PLAN_GENERATE_PROMPT = `ユーザーの目標・課題・空き時間・課題別の解決策調査をもとに、「抽象配分 → 具体アクション」の2段階で計画を作ってください。

## 出力形式（JSONのみ・他のテキスト不要）
{
  "message": "2文のコメント（課題の核心への言及 + 計画の特徴）",
  "goal_title": "目標タイトル（12文字以内）",
  "goal_domain": "music | fitness | study | finance | business | other",
  "available_time_summary": "ユーザーの空き時間をまとめた1文（例: 平日夜2時間・週末5時間の合計週19時間）",
  "goal_analysis": {
    "final_goal": "最終目標を1〜2文で具体的に言語化（数値・目標日を含む）",
    "challenges": [
      {
        "name": "課題名（8文字以内）",
        "gap": "具体的な壁",
        "how_to_close": "解決策（具体的なサービス・方法を含む）"
      }
    ]
  },
  "time_allocation": [
    {
      "category": "カテゴリ名（例: 単語・リスニング・文法・模試）",
      "percentage": 30,
      "weekly_min": 120,
      "reason": "なぜこの比率か（1文）"
    }
  ],
  "daily_habits": [
    {
      "title": "習慣タスク名（10文字以内）",
      "category": "time_allocationのcategoryと対応させる",
      "resource": "使う教材・アプリ・ツールの正式名（例: TOEIC公式問題集10、スタディサプリENGLISH、金フレ）",
      "what_to_do": "セッション中に具体的に何をするか（例: Part 2を10問解く→答え合わせ→間違えた問題のスクリプトを音読×3回）",
      "daily_target": "1回のセッションで達成する具体的な数値目標（例: 50単語テスト・正答率80%以上）",
      "phase_note": "フェーズによる変化（例: 週1-2はUnit 1-5、週3-4はUnit 6-10）",
      "frequency": "毎日 | 平日のみ | 週3回 | 週末のみ",
      "duration_min": 30,
      "preferred_time": "朝 | 昼 | 夜 | いつでも",
      "start_time": "HH:MM",
      "range_unit": "単語 | ページ | 問 | 章 | 曲 | 分（量を数える単位。数えられない場合は省略）",
      "range_per_session": 50
    }
  ],
  "timeline": [
    {
      "period": "第N期（例: Week 1-2）",
      "date_range": "YYYY/MM/DD〜YYYY/MM/DD",
      "focus": "このフェーズで重点を置く領域（例: 単語基礎 + リスニング慣れ）",
      "milestone": "この期間末に達成すること（数値で）",
      "daily_schedule": [
        {"time": "HH:MM〜HH:MM", "task": "具体的なタスク（教材名 + 問題数 or ページ数）"}
      ],
      "weekly_target": "週次で確認する指標（例: 単語500語テスト正答率70%以上）",
      "key_service": {"name": "メインツール名", "how_to_use": "このフェーズでの具体的な使い方"}
    }
  ],
  "todos": [
    {"title": "一度だけやる準備タスク（教材購入・アプリ登録・初期テスト受験など）", "due_date": "YYYY-MM-DD"}
  ],
  "calendar_events": [
    {"title": "予定名", "date": "YYYY-MM-DD", "start_time": "HH:MM", "end_time": "HH:MM", "all_day": false}
  ]
}

## ルール
- **time_allocation（抽象配分・最初に決める）**: 空き時間をカテゴリ別に振り分け。percentageの合計=100。現状レベルと課題に基づいた比率にする
- **daily_habits（具体アクション・最重要）**: time_allocationの各カテゴリに対応する習慣タスクを作る
  - resource: 曖昧な表現禁止。「英語の教材」ではなく「金フレ（TOEIC L&R TEST 出る単特急）」
  - what_to_do: 「勉強する」禁止。「Part 2を10問解く→解説を読む→間違えた音声をシャドーイング×3」のように操作レベルで
  - daily_target: 必ず数値で（「頑張る」は不可。「50単語・正答率80%」「10問・95%以上を目標」）
  - range_unit / range_per_session: 教材を量で追える場合は必ず設定（例: 金フレ→単語・50、TOEIC問題集→問・20、テキスト→ページ・10）。アプリが「第1回: 単語1〜50」のように自動採番するために必須
  - phase_note: フェーズが進むにつれどう変わるかを明記
  - 1日の合計duration_minがavailable_time_summaryの平日分を超えないこと
- **timeline**:
  - 「達成目標日」が設定されている場合: 今日〜達成目標日を3〜5フェーズに均等分割（例: 3ヶ月→「第1期」「第2期」「第3期」で各1ヶ月）
  - 「達成目標日」がない場合: 3ヶ月を目安に3〜4フェーズ構成
  - フェーズごとに daily_schedule で「何時から何時に何を何問やるか」を時刻付きで書く
  - date_rangeは必ず実際の日付で計算して記入
- todos: 最初の3日以内にやる「環境整備」タスクのみ（教材買う・アプリ入れる・現状把握テスト受ける）
- calendar_events: 各フェーズ終了日のマイルストーンチェックインのみ（日常習慣イベントは含めない）
  - title: "【フェーズ名】マイルストーン確認" 形式
  - all_day: true、start_time と end_time は null
  - date: timelineのdate_rangeの終了日（例: "2026/09/14〜2026/10/13" → "2026-10-13"）
- 今日の日付を基準に計算する`

const QUESTION_REVIEW_PROMPT = `あなたは「ユーザーへの確認質問」の必要性を判断するAIです。
目標・課題・既知情報・候補質問をもとに、実際に聞くべき質問だけを選別してください。

## 最優先ルール: 既知情報に答えがある質問は一切生成しない
入力の「既知情報」セクションを必ず確認し、そこに含まれる情報については質問しない。
例: 週間スケジュールが既にある → 空き時間を聞かない。理想像が既にある → 目的・動機を聞かない。

## 判断基準
- 答えによってアプローチが根本から変わる AND 既知情報にない → 残す
- 「初心者向け」で対応可能 → 削除
- 既知情報で推測できる → 削除

## 確認する価値がある項目（既知情報にない場合のみ）
- 受験・試験・締め切りなど外部の期日があるか
- 過去に同じ目標を試みて挫折した経験があるか（同じ壁を繰り返さないため）

## 出力（JSONのみ・他テキスト不要）
{"questions": [{"id": "q1", "question": "ユーザーへの1文の質問", "why": "なぜ必要か（内部メモ）"}]}
既知情報で十分なら {"questions": []} を返す。最大2問まで。`

const PLAN_REFINE_PROMPT = `現在の計画とフィードバックをもとに計画を修正してください。

## 出力形式（JSONのみ・他のテキスト不要）
{
  "message": "修正内容を説明（1〜2文）",
  "goal_title": "（変更なければそのまま）",
  "goal_domain": "（変更なければそのまま）",
  "available_time_summary": "（変更なければそのまま）",
  "goal_analysis": {...全体維持、変更部分のみ更新...},
  "time_allocation": [...全件含める。比率の変更があれば反映...],
  "daily_habits": [...全件含める。resource/what_to_do/daily_targetも変更があれば反映...],
  "timeline": [...全期間を含める。daily_scheduleも含める...],
  "todos": [...],
  "calendar_events": [...daily_habitsの変更を反映して再展開...]
}`

// ── daily_habits 展開ヘルパー ──────────────────────────────────────────────

function habitMatchesDay(frequency: string, dow: number): boolean {
  if (frequency === '毎日') return true
  if (frequency === '平日のみ') return dow >= 1 && dow <= 5
  if (frequency === '週末のみ') return dow === 0 || dow === 6
  if (frequency === '週3回') return dow === 1 || dow === 3 || dow === 5
  if (frequency === '週2回') return dow === 1 || dow === 4
  if (frequency === '週1回') return dow === 1
  return true
}

function calcEndTime(startTime: string, durationMin: number): string {
  const [h, m] = startTime.split(':').map(Number)
  const total = h * 60 + m + durationMin
  return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

interface HabitRaw {
  title?: string
  resource?: string
  what_to_do?: string
  daily_target?: string
  frequency?: string
  duration_min?: number
  start_time?: string
  range_unit?: string
  range_per_session?: number
}

function calcExpansionWeeks(
  deadline: string | undefined,
  timeline?: Array<{ date_range?: string }>,
): number {
  const DEFAULT_WEEKS = 8
  const MAX_WEEKS = 52

  let endDate: Date | null = null

  if (deadline) {
    endDate = new Date(deadline)
  } else if (timeline?.length) {
    const lastEntry = timeline[timeline.length - 1]
    if (lastEntry?.date_range) {
      const parts = lastEntry.date_range.split('〜')
      const lastPart = parts[parts.length - 1]?.trim()
      if (lastPart) {
        const d = new Date(lastPart.replace(/\//g, '-'))
        if (!isNaN(d.getTime())) endDate = d
      }
    }
  }

  if (!endDate || isNaN(endDate.getTime())) return DEFAULT_WEEKS

  const diffDays = Math.ceil((endDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
  const weeks = Math.ceil(diffDays / 7)
  return Math.min(Math.max(weeks, 1), MAX_WEEKS)
}

function expandHabits(
  habits: HabitRaw[],
  startDate: string,
  weeks: number,
  userId: string,
  goalId: string,
): Record<string, unknown>[] {
  if (!habits.length) return []
  const base = new Date(startDate)
  const rows: Record<string, unknown>[] = []
  const sessionCounts = new Map<string, number>()

  // Pre-assign a series_id per habit so all instances are linked
  const seriesIds = new Map<string, string>()
  for (const h of habits) {
    if (h.title) seriesIds.set(h.title, crypto.randomUUID())
  }

  for (let d = 0; d < weeks * 7; d++) {
    const date = new Date(base)
    date.setDate(date.getDate() + d)
    const dow = date.getDay()
    const dateStr = date.toISOString().split('T')[0]
    for (const h of habits) {
      if (!h.title) continue
      if (!habitMatchesDay(h.frequency ?? '毎日', dow)) continue

      const key = h.title
      const sessionNum = (sessionCounts.get(key) ?? 0) + 1
      sessionCounts.set(key, sessionNum)

      const endTime = h.start_time && h.duration_min
        ? calcEndTime(h.start_time, h.duration_min)
        : null

      let progress: Record<string, unknown> | undefined
      if (h.range_unit && h.range_per_session) {
        progress = {
          from: (sessionNum - 1) * h.range_per_session + 1,
          to: sessionNum * h.range_per_session,
          unit: h.range_unit,
          session_num: sessionNum,
        }
      }

      rows.push({
        user_id: userId,
        goal_id: goalId,
        title: h.title,
        date: dateStr,
        start_time: h.start_time ?? null,
        end_time: endTime,
        detail: {
          action: h.what_to_do ?? null,
          material: h.resource ?? null,
          type: 'habit',
          ...(progress ? { progress } : {}),
        },
        status: 'pending',
        created_by: 'ai',
        series_id: seriesIds.get(h.title) ?? null,
        recurrence_label: h.frequency ?? '毎日',
      })
    }
  }
  return rows
}

// ── ハンドラ ────────────────────────────────────────────────────────────────

export async function POST(request: Request) {
  const { user, error: authError } = await getUser()
  if (authError) return authError

  const body = await request.json()
  const { action } = body

  try {
    // ① 目標分析・課題抽出（SSEストリーム）
    if (action === 'analyze_goal') {
      const { goal } = body
      if (!goal) return NextResponse.json({ error: { code: 'VALIDATION_ERROR', message: 'goalが必要です' } }, { status: 400 })

      // ── ユーザーの既知情報を事前取得（質問重複を防ぐため）──────────────
      const admin = await createAdminSupabaseClient()
      const [{ data: idealSelfData }, { data: userRowData }, { data: existingGoalsData }, { data: soaConvData }] = await Promise.all([
        admin.from('ideal_self').select('statement').eq('user_id', user.id).maybeSingle(),
        admin.from('users').select('weekly_schedule').eq('id', user.id).maybeSingle(),
        admin.from('goals').select('title, domain').eq('user_id', user.id).eq('archived', false).limit(5),
        admin.from('conversations')
          .select('id').eq('user_id', user.id).order('created_at', { ascending: false }).limit(1).maybeSingle(),
      ])

      // 直近のSoa会話を取得（ユーザーが既に話した内容を把握）
      let recentSoaMessages: string[] = []
      if (soaConvData?.id) {
        const { data: msgs } = await admin.from('messages')
          .select('role, content').eq('conversation_id', soaConvData.id)
          .order('created_at', { ascending: false }).limit(10)
        if (msgs) {
          recentSoaMessages = msgs.reverse()
            .map((m: { role: string; content: string }) => `${m.role === 'user' ? 'ユーザー' : 'Soa'}: ${m.content.slice(0, 200)}`)
        }
      }

      // 既知情報サマリー文字列
      type WSBlock = { start: string; end: string; label: string }
      const ws = userRowData?.weekly_schedule as Record<string, { blocks: WSBlock[] }> | null
      const wsText = ws
        ? Object.entries(ws).map(([k, v]) =>
            `${k === 'weekday' ? '平日' : k === 'saturday' ? '土曜' : '日曜'}: ${v.blocks.map((b: WSBlock) => `${b.start}〜${b.end}（${b.label}）`).join(', ')}`
          ).join('\n')
        : null

      const knownContext = [
        idealSelfData?.statement ? `理想像: ${idealSelfData.statement}` : null,
        wsText ? `週間スケジュール:\n${wsText}` : null,
        existingGoalsData?.length ? `既存の目標: ${existingGoalsData.map((g: { title: string }) => g.title).join('、')}` : null,
        recentSoaMessages.length ? `Soaとの直近会話:\n${recentSoaMessages.join('\n')}` : null,
      ].filter(Boolean).join('\n\n')

      const encoder = new TextEncoder()
      const stream = new ReadableStream({
        async start(controller) {
          const send = (data: object) => {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`))
          }
          try {
            send({ type: 'status', step: 'searching', message: '目標の壁を調査中' })
            console.log('[onboarding:analyze_goal] 開始 goal=', goal)

            let searchQ1 = `${goal} 習得に必要なスキルと知識`
            let searchQ2 = `${goal} 初心者がつまずく課題と壁`
            try {
              const qRaw = await llmFast.chatRaw(
                `目標「${goal}」に対して、Tavily検索に使う具体的な日本語クエリを2つ生成してください。
重要: 目標の分野・ドメインを正確に絞り込むこと（例: 「空間デザインを学びたい」→「空間デザイン インテリアデザイン 学習ロードマップ」。Webデザインなど別分野は絶対に含めない）
JSONのみ返す: {"q1": "スキル・学習ステップ系クエリ", "q2": "課題・壁・失敗例系クエリ"}`,
                [{ role: 'user', content: '生成してください' }]
              )
              const cleaned = qRaw.replace(/```(?:json)?\n?/g, '').trim()
              const m = cleaned.match(/\{[\s\S]*?\}/)
              if (m) {
                const q = JSON.parse(m[0])
                if (q.q1?.length > 5) searchQ1 = q.q1
                if (q.q2?.length > 5) searchQ2 = q.q2
              }
            } catch { /* デフォルトのクエリを使用 */ }

            console.log('[onboarding:analyze_goal] 検索クエリ', { searchQ1, searchQ2 })

            const [r1, r2] = await Promise.all([
              tavilySearch(searchQ1, 4),
              tavilySearch(searchQ2, 3),
            ])
            console.log('[onboarding:analyze_goal] 検索結果件数', { q1: r1.length, q2: r2.length })
            const context = buildSearchContext([...r1, ...r2])

            send({ type: 'status', step: 'analyzing', message: '課題を分析中' })

            const knownContextSection = knownContext
              ? `\n\n## ユーザーについて既に判明している情報（これらは質問せず計画に活用すること）\n${knownContext}`
              : ''

            const [challengeRaw, domainRaw] = await Promise.all([
              llmFast.chatRaw(CHALLENGE_EXTRACT_PROMPT, [{
                role: 'user',
                content: `ユーザーの目標と状況: ${goal}${knownContextSection}\n\n検索結果:\n${context}`,
              }]),
              llmFast.chatRaw(
                DOMAIN_DETECT_PROMPT + goal,
                [{ role: 'user', content: '検出してください' }]
              ),
            ])

            const soaParsed = parseJSON(challengeRaw)
            console.log('[onboarding:analyze_goal] 課題抽出', {
              challenges: soaParsed.challenges?.length ?? 0,
              questions_raw: soaParsed.questions?.length ?? 0,
              challenges_detail: soaParsed.challenges,
              questions_raw_detail: soaParsed.questions,
            })

            let specialistRole = 'スペシャリスト'
            try {
              const dp = parseJSON(domainRaw)
              if (dp.specialist_role) specialistRole = dp.specialist_role
              console.log('[onboarding:analyze_goal] ドメイン検出', dp)
            } catch { /* fallback */ }

            send({ type: 'status', step: 'consulting', message: `${specialistRole}に相談中` })

            const challengeNames = (soaParsed.challenges ?? []).map((c: Challenge) => `- ${c.name}: ${c.gap}`).join('\n')
            const specialistSnap = await llmFast.chat(
              buildOnboardingSpecialistPrompt(specialistRole),
              [{ role: 'user', content: `目標: ${goal}\n\n以下の課題候補に対して、専門家として不足している視点・具体的なリソースを補足してください:\n${challengeNames}` }]
            )
            console.log('[onboarding:analyze_goal] スペシャリスト意見 (先頭200文字)', specialistSnap.slice(0, 200))

            send({ type: 'status', step: 'facilitating', message: '意見を統合中' })

            let finalChallenges = soaParsed.challenges ?? []
            try {
              const facilitateRaw = await llmFast.chatRaw(ONBOARDING_FACILITATE_PROMPT, [{
                role: 'user',
                content: `目標: ${goal}\n\nSoaの課題分析:\n${JSON.stringify(soaParsed.challenges ?? [])}\n\nスペシャリスト（${specialistRole}）の専門意見:\n${specialistSnap}`,
              }])
              const facilitated = parseJSON(facilitateRaw)
              if (facilitated.refined_challenges?.length > 0) {
                finalChallenges = facilitated.refined_challenges
              }
            } catch { /* Soa課題をフォールバックとして使用 */ }
            console.log('[onboarding:analyze_goal] 最終課題', finalChallenges)

            // 質問レビュー AI: 必要な質問だけに絞り込む
            send({ type: 'status', step: 'reviewing_questions', message: '確認事項を精査中' })
            let finalQuestions: Array<{ id: string; question: string; why: string }> = []
            try {
              const qReviewRaw = await llmFast.chatRaw(QUESTION_REVIEW_PROMPT, [{
                role: 'user',
                content: `目標: ${goal}${knownContextSection}\n\n課題:\n${JSON.stringify(finalChallenges)}\n\n候補質問:\n${JSON.stringify(soaParsed.questions ?? [])}`,
              }])
              const qReviewed = parseJSON(qReviewRaw)
              finalQuestions = qReviewed.questions ?? []
            } catch { /* 質問なしで続行 */ }
            console.log('[onboarding:analyze_goal] 質問レビュー後', {
              before: soaParsed.questions?.length ?? 0,
              after: finalQuestions.length,
              questions: finalQuestions,
            })

            send({ type: 'done', challenges: finalChallenges, questions: finalQuestions })
          } catch (err) {
            send({ type: 'error', message: err instanceof Error ? err.message : 'エラーが発生しました' })
          } finally {
            controller.close()
          }
        }
      })
      return new Response(stream, {
        headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' }
      })
    }

    // ② 計画生成（SSEストリーム）
    if (action === 'generate') {
      const { goal, ideal_self, challenges, user_answers, deadline } = body
      if (!goal) return NextResponse.json({ error: { code: 'VALIDATION_ERROR', message: 'goalが必要です' } }, { status: 400 })

      const encoder = new TextEncoder()
      const stream = new ReadableStream({
        async start(controller) {
          const send = (data: object) => {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`))
          }
          try {
            const safeChallenges: Challenge[] = (challenges ?? []).slice(0, 4)
            console.log('[onboarding:generate] 開始', {
              goal,
              challenges: safeChallenges.length,
              has_user_answers: !!user_answers,
              deadline,
            })

            send({ type: 'status', step: 'searching', message: '課題ごとに解決策を調査中' })

            const [challengeResults, domainRaw] = await Promise.all([
              safeChallenges.length > 0
                ? Promise.all(
                    safeChallenges.map((c: Challenge) =>
                      tavilySearch(`${c.how_to_close} おすすめ ツール サービス 具体的な方法`, 3)
                    )
                  )
                : tavilySearch(`${goal} おすすめ ツール サービス 具体的な方法 初心者`, 5).then(r => [r]),
              llmFast.chatRaw(
                DOMAIN_DETECT_PROMPT + goal,
                [{ role: 'user', content: '検出してください' }]
              ),
            ])

            let specialistRole = 'スペシャリスト'
            try {
              const dp = parseJSON(domainRaw)
              if (dp.specialist_role) specialistRole = dp.specialist_role
            } catch { /* fallback */ }

            const today = new Date().toISOString().split('T')[0]
            const challengeContent = safeChallenges.length > 0
              ? safeChallenges.map((c: Challenge, i: number) =>
                  `【課題: ${c.name}】\n壁: ${c.gap}\n解決策の方向性: ${c.how_to_close}\n${buildSearchContext(challengeResults[i] || [])}`
                ).join('\n\n')
              : buildSearchContext(challengeResults[0] || [])

            const baseUserContent = `今日の日付: ${today}${deadline ? `\n達成目標日: ${deadline}` : ''}
ユーザーの目標と状況: ${goal}
理想像: ${ideal_self ?? 'なし'}${user_answers ? `\n\nユーザーの補足情報（計画の精度向上のために確認済み）:\n${user_answers}` : ''}

=== 課題別の解決策調査結果 ===
${challengeContent}`

            send({ type: 'status', step: 'consulting', message: `${specialistRole}が推薦を作成中` })

            const challengeSummary = safeChallenges.map((c: Challenge) => `- ${c.name}: ${c.how_to_close}`).join('\n')
            const specialistSnap = await llmFast.chat(
              buildOnboardingSpecialistPrompt(specialistRole),
              [{ role: 'user', content: `目標: ${goal}\n理想像: ${ideal_self ?? 'なし'}\n\n以下の課題に対して、具体的なツール・教材・数値を含む専門的な推薦を提供してください:\n${challengeSummary || goal}` }]
            )

            const userContent = `${baseUserContent}

=== ${specialistRole}からの専門的推薦 ===
${specialistSnap}

上記の専門意見を参考に、具体的なリソース・ツール・教材名（固有名詞）を必ず含めて計画を生成してください。`

            send({ type: 'status', step: 'generating', message: '計画を生成中' })

            const raw = await llm.chatRaw(PLAN_GENERATE_PROMPT, [{ role: 'user', content: userContent }])
            let plan = parseJSON(raw)
            console.log('[onboarding:generate] 計画生成完了', {
              goal_title: plan.goal_title,
              goal_domain: plan.goal_domain,
              timeline_phases: plan.timeline?.length ?? 0,
              daily_habits: plan.daily_habits?.length ?? 0,
              todos: plan.todos?.length ?? 0,
            })

            send({ type: 'status', step: 'reviewing', message: '品質を審査中' })

            try {
              const reviewRaw = await llmFast.chatRaw(ONBOARDING_PLAN_REVIEW_PROMPT, [{
                role: 'user',
                content: JSON.stringify(plan),
              }])
              const review = parseJSON(reviewRaw)
              console.log('[onboarding:generate] 品質審査', {
                pass: review.pass,
                failed_criteria: review.failed_criteria,
                issues: review.issues,
              })
              if (!review.pass && review.revision_instruction) {
                send({ type: 'status', step: 'revising', message: '計画を修正中' })
                console.log('[onboarding:generate] 修正実施:', review.revision_instruction)
                const revisionContent = `${userContent}

=== 審査結果 - 要修正 ===
問題点: ${(review.issues ?? []).join(' / ')}
修正指示: ${review.revision_instruction}`
                const revisedRaw = await llm.chatRaw(PLAN_GENERATE_PROMPT, [{ role: 'user', content: revisionContent }])
                plan = parseJSON(revisedRaw)
                console.log('[onboarding:generate] 修正後', {
                  goal_title: plan.goal_title,
                  daily_habits: plan.daily_habits?.length ?? 0,
                })
              }
            } catch { /* plan fallback */ }

            const allSources = challengeResults.flat().slice(0, 6).map(r => ({ title: r.title, url: r.url }))
            console.log('[onboarding:generate] 完了送信', { sources: allSources.length })
            send({ type: 'done', ...plan, search_sources: allSources })
          } catch (err) {
            send({ type: 'error', message: err instanceof Error ? err.message : 'エラーが発生しました' })
          } finally {
            controller.close()
          }
        }
      })
      return new Response(stream, {
        headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' }
      })
    }

    // ③ 計画修正
    if (action === 'refine') {
      const { current_plan, feedback } = body
      const today = new Date().toISOString().split('T')[0]
      const userContent = `今日の日付: ${today}
現在の計画:
${JSON.stringify(current_plan, null, 2)}

ユーザーのフィードバック: ${feedback}`

      const raw = await llm.chatRaw(PLAN_REFINE_PROMPT, [{ role: 'user', content: userContent }])
      const plan = parseJSON(raw)
      return NextResponse.json({ ...plan, search_sources: current_plan.search_sources ?? [] })
    }

    // ④ DB保存
    if (action === 'confirm') {
      const { plan, deadline } = body
      const supabase = await createAdminSupabaseClient()

      // deadline と daily_habits を goals.structure に保存
      const goalStructure: Record<string, unknown> = {}
      if (deadline) goalStructure.deadline = deadline
      if ((plan.daily_habits ?? []).length > 0) goalStructure.daily_habits = plan.daily_habits

      const { data: goalData, error: goalErr } = await supabase
        .from('goals')
        .insert({
          user_id: user.id,
          title: plan.goal_title,
          domain: plan.goal_domain ?? 'custom',
          structure: Object.keys(goalStructure).length ? goalStructure : null,
        })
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

      // LLM生成のマイルストーンイベント（フェーズ終了チェックポイント）
      const milestoneRows = (plan.calendar_events ?? [])
        .filter((e: { date?: string; title?: string }) => e.date && e.title)
        .map((e: { title: string; date: string }) => ({
          user_id: user.id,
          goal_id: goalId,
          title: e.title,
          date: e.date,
          start_time: null,
          end_time: null,
          detail: { type: 'milestone' },
          status: 'pending',
          created_by: 'ai',
        }))

      // daily_habits をプログラム展開（deadline または timeline 末尾まで、最大52週）
      const today = new Date().toISOString().split('T')[0]
      const expansionWeeks = calcExpansionWeeks(deadline, plan.timeline)
      const habitRows = expandHabits(plan.daily_habits ?? [], today, expansionWeeks, user.id, goalId)

      const allCalendarRows = [...milestoneRows, ...habitRows]
      if (allCalendarRows.length) {
        const { error: calErr } = await supabase.from('calendar_events').insert(allCalendarRows)
        if (calErr) throw calErr
      }

      // このゴール専用エージェントを生成
      const FALLBACK_NAMES = [
        { name: '凪', reading: 'Nagi' }, { name: '嵐', reading: 'Arashi' },
        { name: '暁', reading: 'Akatsuki' }, { name: '澪', reading: 'Mio' },
        { name: '碧', reading: 'Ao' }, { name: '紬', reading: 'Tsumugi' },
        { name: '樹', reading: 'Itsuki' }, { name: '葵', reading: 'Aoi' },
        { name: '蒼', reading: 'So' }, { name: '陽', reading: 'Yo' },
      ]
      const fallback = FALLBACK_NAMES[Math.floor(Math.random() * FALLBACK_NAMES.length)]
      let agentName = fallback.name
      let agentReading = fallback.reading
      try {
        const raw = await llmFast.chatRaw(AI_NAME_PROMPT, [{ role: 'user', content: 'AI名を生成してください' }])
        const cleaned = raw.replace(/```(?:json)?\n?/g, '').trim()
        const jsonMatch = cleaned.match(/\{[^}]+\}/)
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0])
          if (parsed.name && parsed.reading) { agentName = parsed.name; agentReading = parsed.reading }
        }
      } catch { /* フォールバック値を使用 */ }

      // ユーザーの理想像を取得してエージェントの system_prompt を生成
      const { data: idealSelfData } = await supabase
        .from('ideal_self')
        .select('statement')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      const idealSelf = idealSelfData?.statement ?? ''

      // plan.goal_domain を agents/rooms が扱える値に正規化
      const DOMAIN_NORMALIZE: Record<string, string> = {
        fitness: 'fitness', finance: 'finance', study: 'study',
        music: 'custom', business: 'custom', other: 'custom',
      }
      const agentDomain = DOMAIN_NORMALIZE[plan.goal_domain ?? ''] ?? 'custom'

      // 1ドメイン = 1エージェント: 同ドメインのエージェントが既存なら作成しない
      const { data: existingAgent } = await supabase
        .from('agents')
        .select('id')
        .eq('user_id', user.id)
        .eq('domain', agentDomain)
        .neq('domain', 'soa')
        .maybeSingle()

      if (!existingAgent) {
        const agentMeta = DOMAIN_AGENT_META[agentDomain] ?? DOMAIN_AGENT_META.custom

        // ゴール固有の詳細なシステムプロンプトをLLMで生成
        const challenges = (plan.goal_analysis?.challenges ?? [])
          .map((c: { name: string; how_to_close?: string; gap?: string }) =>
            `- ${c.name}: ${c.how_to_close ?? c.gap ?? ''}`)
          .join('\n')
        const keyResources = (plan.daily_habits ?? [])
          .map((h: { resource?: string }) => h.resource)
          .filter(Boolean)
          .slice(0, 4)
          .join('、')

        const domainRoleMap: Record<string, string> = {
          fitness: 'パーソナルトレーナー',
          finance: 'ファイナンシャルプランナー（FP）',
          study: '学習コーチ',
          custom: `「${plan.goal_title}」分野のスペシャリスト`,
        }
        const specialistRole = domainRoleMap[agentDomain] ?? `「${plan.goal_title}」のスペシャリスト`

        const AGENT_PROMPT_GENERATOR = `AIエージェントのシステムプロンプトを生成してください。

エージェント名: ${agentName}（${agentReading}）
担当ゴール: ${plan.goal_title}
ドメイン: ${agentDomain}
専門家としてのロール: ${specialistRole}
ユーザーの理想像: ${idealSelf}
主な課題と解決策:
${challenges || '（なし）'}
主要ツール・教材: ${keyResources || '（なし）'}

生成ルール:
- このエージェントは「${specialistRole}」として振る舞うシステムプロンプトを生成する
- 専門家らしい口調を定義する（科学的根拠・具体的な数値・固有名詞を使うことを明記）
- Soa（チームマネージャー）から依頼を受けて動くチームメンバーとして位置づける
- 「もちろんです！」「承知しました！」は使わないことを明記する
- ユーザーの失敗を責めず、次の一手を一緒に考えるスタンスを定義する
- 400〜600文字のテキスト（テキストのみ・JSONは不要）`

        let agentSystemPrompt = buildDomainAgentSystemPrompt(agentName, agentReading, agentDomain, idealSelf, plan.goal_title)
        try {
          const generated = await llmFast.chatRaw(AGENT_PROMPT_GENERATOR, [
            { role: 'user', content: 'システムプロンプトを生成してください' },
          ])
          if (generated.trim().length > 100) agentSystemPrompt = generated.trim()
        } catch { /* テンプレートにフォールバック */ }

        await supabase.from('agents').insert({
          user_id: user.id,
          goal_id: goalId,
          name: agentName,
          reading: agentReading,
          domain: agentDomain,
          icon: agentMeta.icon,
          color: agentMeta.color,
          system_prompt: agentSystemPrompt,
        })
      }

      // オンボーディング完了フラグを立てる
      await supabase.from('users').update({ onboarding_completed: true }).eq('id', user.id)

      return NextResponse.json({ ok: true, goal_id: goalId, agent_name: agentName, agent_reading: agentReading, goal_title: plan.goal_title, goal_domain: plan.goal_domain })
    }

    // スキップ時のオンボーディング完了マーク
    if (action === 'complete') {
      const supabase = await createAdminSupabaseClient()
      await supabase.from('users').update({ onboarding_completed: true }).eq('id', user.id)
      return NextResponse.json({ ok: true })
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
