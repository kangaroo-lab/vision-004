'use client'
import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'

type PlanState = 'analyzing' | 'questioning' | 'planning' | 'reviewing' | 'saving' | 'done'

interface Challenge { name: string; gap: string; how_to_close: string }
interface Question { id: string; question: string; why: string }
interface DailyScheduleItem { time: string; task: string }
interface TimelineItem {
  period: string
  date_range: string
  focus?: string
  milestone: string
  actions?: string[]
  daily_schedule?: DailyScheduleItem[]
  weekly_target?: string
  key_service?: { name: string; how_to_use: string }
}
interface GoalAnalysis { final_goal: string; challenges: Challenge[] }
interface TimeAllocation {
  category: string
  percentage: number
  weekly_min: number
  reason: string
}
interface DailyHabit {
  title: string
  category?: string
  resource?: string
  what_to_do?: string
  daily_target?: string
  phase_note?: string
  detail?: string
  frequency: string
  duration_min: number
  preferred_time: string
  start_time: string
}
interface Todo { title: string; due_date: string }
interface CalEvent { title: string; date: string; start_time: string; end_time: string }
interface SearchSource { title: string; url: string }

interface Plan {
  message: string
  goal_title: string
  goal_domain: string
  available_time_summary?: string
  goal_analysis: GoalAnalysis
  time_allocation?: TimeAllocation[]
  daily_habits?: DailyHabit[]
  timeline: TimelineItem[]
  todos: Todo[]
  calendar_events: CalEvent[]
  search_sources?: SearchSource[]
}

const COL = { maxWidth: 680, margin: '0 auto', padding: '0 20px' }

function formatDate(d: string) {
  if (!d) return ''
  const dt = new Date(d)
  return `${dt.getMonth() + 1}/${dt.getDate()}(${['日','月','火','水','木','金','土'][dt.getDay()]})`
}

const LOADING_LABELS: Record<string, string> = {
  analyzing: '① 目標と課題を分析中',
  planning: '② 課題別の解決策を調べて計画を作成中',
  saving: '計画を保存中',
}

const isLoadingState = (s: PlanState) =>
  s === 'analyzing' || s === 'planning' || s === 'saving'

function StatusText({ message }: { message: string }) {
  if (!message) return null
  return (
    <span style={{ fontSize: 15, color: 'var(--text)' }}>
      {message}..<span style={{ animation: 'blink 1s step-start infinite' }}>.</span>
    </span>
  )
}

async function readSSEToResult(
  res: Response,
  onStatus: (msg: string) => void,
): Promise<Record<string, unknown>> {
  if (!res.body) throw new Error('no body')
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let result: Record<string, unknown> = {}
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const line of lines) {
      if (!line.startsWith('data: ')) continue
      try {
        const event = JSON.parse(line.slice(6)) as Record<string, unknown>
        if (event.type === 'status') onStatus(event.message as string)
        else if (event.type === 'done') result = event
        else if (event.type === 'error') throw new Error(event.message as string)
      } catch (e) {
        if (e instanceof Error && e.message !== 'Unexpected token') throw e
      }
    }
  }
  return result
}

export default function OnboardingPlan() {
  const router = useRouter()
  const [planState, setPlanState] = useState<PlanState>('analyzing')
  const [plan, setPlan] = useState<Plan | null>(null)
  const [input, setInput] = useState('')
  const [aiName, setAiName] = useState('コンシェルジュ')
  const [error, setError] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState('')
  const [questions, setQuestions] = useState<Question[]>([])
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [pendingGenerate, setPendingGenerate] = useState<{ goal: string; idealSelf: string; challenges: Challenge[] } | null>(null)
  const [canRetry, setCanRetry] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const initialized = useRef(false)

  useEffect(() => {
    if (initialized.current) return
    initialized.current = true
    setAiName(localStorage.getItem('ai_name') ?? 'コンシェルジュ')
    generatePlan()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [plan, planState])

  const generatePlan = async () => {
    const goal = sessionStorage.getItem('ideal_self_draft') ?? sessionStorage.getItem('ideal_self_statement') ?? ''
    const idealSelf = sessionStorage.getItem('ideal_self_statement') ?? ''

    setError(null)
    setStatusMessage('')
    // Step 1: 目標分析・課題抽出・質問生成
    setPlanState('analyzing')
    let challenges: Challenge[] = []
    let qs: Question[] = []
    try {
      const res = await fetch('/api/v1/onboarding/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'analyze_goal', goal }),
      })
      if (res.ok) {
        const data = await readSSEToResult(res, setStatusMessage)
        challenges = (data.challenges as Challenge[]) ?? []
        qs = (data.questions as Question[]) ?? []
      }
    } catch { /* 課題なしで続行 */ }

    // 質問がある場合はユーザーへ確認
    // 分析結果をsessionStorageに保存（ネットワーク切断対策）
    sessionStorage.setItem('otomo_onboarding_retry', JSON.stringify({ goal, idealSelf, challenges }))

    if (qs.length > 0) {
      setQuestions(qs)
      setPendingGenerate({ goal, idealSelf, challenges })
      setPlanState('questioning')
      return
    }

    // 質問なし → そのまま計画生成
    await callGenerate({ goal, idealSelf, challenges, userAnswers: '' })
  }

  const handleRetryGenerate = async () => {
    const saved = sessionStorage.getItem('otomo_onboarding_retry')
    if (!saved) { generatePlan(); return }
    try {
      const cached = JSON.parse(saved) as { goal: string; idealSelf: string; challenges: Challenge[] }
      setError(null)
      setCanRetry(false)
      await callGenerate({ ...cached, userAnswers: '' })
    } catch {
      generatePlan()
    }
  }

  const callGenerate = async ({
    goal, idealSelf, challenges, userAnswers,
  }: { goal: string; idealSelf: string; challenges: Challenge[]; userAnswers: string }) => {
    setStatusMessage('')
    setCanRetry(false)
    setPlanState('planning')
    try {
      const res = await fetch('/api/v1/onboarding/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generate', goal, ideal_self: idealSelf, challenges, user_answers: userAnswers || undefined }),
      })
      if (!res.ok) throw new Error('計画の生成に失敗しました')
      const data = await readSSEToResult(res, setStatusMessage)
      if (data.error) throw new Error((data.error as { message: string }).message)
      sessionStorage.removeItem('otomo_onboarding_retry')
      setPlan(data as unknown as Plan)
      setPlanState('reviewing')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'エラーが発生しました')
      setCanRetry(true)
      setPlanState('reviewing')
    }
  }

  const handleSubmitAnswers = async () => {
    if (!pendingGenerate) return
    const answerText = questions.map(q =>
      `Q: ${q.question}\nA: ${answers[q.id]?.trim() || '（特になし）'}`
    ).join('\n\n')
    await callGenerate({ ...pendingGenerate, userAnswers: answerText })
  }

  const handleRefine = async () => {
    const text = input.trim()
    if (!text || !plan) return
    setInput('')
    if (textareaRef.current) textareaRef.current.style.height = 'auto'
    setPlanState('planning')
    try {
      const res = await fetch('/api/v1/onboarding/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'refine', current_plan: plan, feedback: text }),
      })
      if (!res.ok) throw new Error('計画の修正に失敗しました')
      const data = await res.json()
      setPlan(data)
      setPlanState('reviewing')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'エラーが発生しました')
      setPlanState('reviewing')
    }
  }


  const handleConfirm = async () => {
    if (!plan) return
    setPlanState('saving')
    try {
      const res = await fetch('/api/v1/onboarding/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'confirm', plan }),
      })
      if (!res.ok) throw new Error('保存に失敗しました')
      const data = await res.json()
      if (data.agent_name) {
        sessionStorage.setItem('new_agent', JSON.stringify({
          name: data.agent_name,
          reading: data.agent_reading ?? '',
          goal_title: data.goal_title ?? '',
          domain: data.goal_domain ?? '',
        }))
      }
      setPlanState('done')
      await new Promise(r => setTimeout(r, 1200))
      router.push('/onboarding/finance')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'エラーが発生しました')
      setPlanState('reviewing')
    }
  }

  const isLoading = isLoadingState(planState)
  const aiInitial = aiName[0] ?? 'A'

  const Avatar = () => (
    <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: '#1C1205', flexShrink: 0 }}>{aiInitial}</div>
  )

  return (
    <div style={{ height: '100svh', display: 'flex', flexDirection: 'column', background: 'var(--bg)' }}>

      {/* ヘッダー */}
      <div style={{ flexShrink: 0, padding: '14px 20px', borderBottom: '1px solid var(--border)' }}>
        <div style={{ ...COL, display: 'flex', alignItems: 'center', gap: 10 }}>
          <Avatar />
          <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>{aiName}</span>
          <span style={{ fontSize: 13, color: 'var(--text-muted)', marginLeft: 4 }}>— 最初の計画を立てよう</span>
        </div>
      </div>

      {/* スクロールエリア */}
      <div style={{ flex: 1, overflowY: 'auto', paddingTop: 28, paddingBottom: 20 }}>

        {/* ローディング */}
        {isLoading && (
          <div style={{ ...COL, marginBottom: 28, display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <div style={{ marginTop: 2 }}><Avatar /></div>
            <div>
              <StatusText message={statusMessage || LOADING_LABELS[planState]} />
              <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>少し待ってね</p>
            </div>
          </div>
        )}

        {/* 確認質問フェーズ */}
        {planState === 'questioning' && questions.length > 0 && (
          <div style={{ ...COL }}>
            {/* AIメッセージ */}
            <div style={{ marginBottom: 20, display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <div style={{ marginTop: 2 }}><Avatar /></div>
              <div>
                <p style={{ fontSize: 15, lineHeight: 1.75, color: 'var(--text)', margin: 0 }}>
                  計画をより具体的にするために、{questions.length}つ確認させて！
                </p>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>回答は1〜2文で大丈夫だよ</p>
              </div>
            </div>

            {/* 質問カード群 */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 20 }}>
              {questions.map((q, i) => (
                <div key={q.id} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden' }}>
                  <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)', display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                    <span style={{ width: 20, height: 20, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: '#1C1205', flexShrink: 0 }}>{i + 1}</span>
                    <p style={{ fontSize: 14, color: 'var(--text)', fontWeight: 500, margin: 0, lineHeight: 1.5 }}>{q.question}</p>
                  </div>
                  <div style={{ padding: '10px 14px' }}>
                    <textarea
                      value={answers[q.id] ?? ''}
                      onChange={e => setAnswers(prev => ({ ...prev, [q.id]: e.target.value }))}
                      placeholder="ここに回答を入力..."
                      rows={2}
                      style={{ width: '100%', background: 'transparent', border: 'none', outline: 'none', resize: 'none', fontSize: 14, color: 'var(--text)', lineHeight: 1.6, fontFamily: 'inherit' }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <button
              onClick={handleSubmitAnswers}
              style={{ width: '100%', background: 'var(--accent)', color: '#1C1205', borderRadius: 14, padding: '14px 0', fontSize: 15, fontWeight: 600, border: 'none', cursor: 'pointer', marginBottom: 8 }}
            >
              回答して計画を作る →
            </button>
            <button
              onClick={() => pendingGenerate && callGenerate({ ...pendingGenerate, userAnswers: '' })}
              style={{ width: '100%', background: 'transparent', color: 'var(--text-muted)', border: 'none', padding: '8px 0', fontSize: 13, cursor: 'pointer' }}
            >
              スキップして計画を作る
            </button>
          </div>
        )}

        {/* 計画表示 */}
        {plan && !isLoading && (
          <>
            {/* AIメッセージ */}
            <div style={{ ...COL, marginBottom: 24, display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <div style={{ marginTop: 2 }}><Avatar /></div>
              <p style={{ fontSize: 15, lineHeight: 1.75, color: 'var(--text)', margin: 0 }}>{plan.message}</p>
            </div>

            {/* 最終目標バナー */}
            {plan.goal_analysis?.final_goal && (
              <div style={{ ...COL, marginBottom: 24 }}>
                <div style={{ background: 'var(--surface)', border: '1.5px solid var(--accent)', borderRadius: 16, padding: '16px 18px' }}>
                  <p style={{ fontSize: 11, color: 'var(--accent-light)', fontWeight: 600, letterSpacing: '0.1em', marginBottom: 8 }}>🎯 最終目標</p>
                  <p style={{ fontSize: 15, color: 'var(--text)', fontWeight: 500, lineHeight: 1.6, margin: 0 }}>{plan.goal_analysis.final_goal}</p>
                  {plan.available_time_summary && (
                    <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)', margin: 0 }}>⏱ {plan.available_time_summary}</p>
                  )}
                </div>
              </div>
            )}

            {/* 時間配分（抽象レベル） */}
            {plan.time_allocation && plan.time_allocation.length > 0 && (
              <div style={{ ...COL, marginBottom: 28 }}>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600, letterSpacing: '0.08em', marginBottom: 10 }}>⏱ 時間の使い方（週次配分）</p>
                <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden' }}>
                  {/* バー */}
                  <div style={{ display: 'flex', height: 8 }}>
                    {plan.time_allocation.map((a, i) => {
                      const colors = ['#F59E0B', '#60A5FA', '#4ADE80', '#F472B6', '#A78BFA', '#FACC15']
                      return <div key={i} style={{ flex: a.percentage, background: colors[i % colors.length] }} />
                    })}
                  </div>
                  {/* 凡例 */}
                  <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {plan.time_allocation.map((a, i) => {
                      const colors = ['#F59E0B', '#60A5FA', '#4ADE80', '#F472B6', '#A78BFA', '#FACC15']
                      return (
                        <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                          <div style={{ width: 10, height: 10, borderRadius: 2, background: colors[i % colors.length], flexShrink: 0, marginTop: 3 }} />
                          <div style={{ flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>{a.category}</span>
                              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{a.percentage}%（週{Math.round(a.weekly_min / 60 * 10) / 10}時間）</span>
                            </div>
                            {a.reason && <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: '2px 0 0', lineHeight: 1.5 }}>{a.reason}</p>}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* 日常習慣タスク（具体アクション） */}
            {plan.daily_habits && plan.daily_habits.length > 0 && (
              <div style={{ ...COL, marginBottom: 28 }}>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600, letterSpacing: '0.08em', marginBottom: 10 }}>🔁 毎日の習慣タスク</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {plan.daily_habits.map((h, i) => (
                    <div key={i} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden' }}>
                      {/* ヘッダー */}
                      <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <div>
                          <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)', margin: 0 }}>{h.title}</p>
                          {h.resource && <p style={{ fontSize: 11, color: 'var(--accent-light)', margin: '3px 0 0' }}>📚 {h.resource}</p>}
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                          <span style={{ fontSize: 11, color: 'var(--accent-light)', background: 'var(--surface-elevated)', borderRadius: 6, padding: '3px 8px' }}>{h.frequency}</span>
                          <span style={{ fontSize: 11, color: 'var(--text-muted)', background: 'var(--surface-elevated)', borderRadius: 6, padding: '3px 8px' }}>{h.duration_min}分</span>
                        </div>
                      </div>
                      {/* 具体アクション */}
                      <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {(h.what_to_do ?? h.detail) && (
                          <div>
                            <p style={{ fontSize: 10, color: 'var(--text-muted)', fontWeight: 600, letterSpacing: '0.08em', marginBottom: 4 }}>やること</p>
                            <p style={{ fontSize: 13, color: 'var(--text)', lineHeight: 1.65, margin: 0 }}>{h.what_to_do ?? h.detail}</p>
                          </div>
                        )}
                        {h.daily_target && (
                          <div style={{ background: 'var(--surface-elevated)', borderRadius: 8, padding: '8px 10px', borderLeft: '3px solid var(--accent)' }}>
                            <p style={{ fontSize: 11, color: 'var(--accent-light)', fontWeight: 600, marginBottom: 2 }}>1回の目標</p>
                            <p style={{ fontSize: 12, color: 'var(--text)', margin: 0 }}>{h.daily_target}</p>
                          </div>
                        )}
                        {h.phase_note && (
                          <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0, fontStyle: 'italic' }}>📈 {h.phase_note}</p>
                        )}
                        <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0 }}>{h.preferred_time}{h.start_time ? ` ${h.start_time}〜` : ''}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 課題セクション */}
            {plan.goal_analysis?.challenges?.length > 0 && (
              <div style={{ ...COL, marginBottom: 28 }}>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600, letterSpacing: '0.08em', marginBottom: 10 }}>⚠️ 乗り越えるべき課題</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {plan.goal_analysis.challenges.map((c, i) => (
                    <div key={i} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden' }}>
                      <div style={{ padding: '10px 16px', borderBottom: '1px solid var(--border)', background: 'var(--surface-elevated)' }}>
                        <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', margin: 0 }}>{c.name}</p>
                      </div>
                      <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div>
                          <p style={{ fontSize: 10, color: '#ef4444', fontWeight: 600, letterSpacing: '0.08em', marginBottom: 4 }}>壁</p>
                          <p style={{ fontSize: 13, color: 'var(--text)', lineHeight: 1.6, margin: 0 }}>{c.gap}</p>
                        </div>
                        <div>
                          <p style={{ fontSize: 10, color: 'var(--accent-light)', fontWeight: 600, letterSpacing: '0.08em', marginBottom: 4 }}>解決策</p>
                          <p style={{ fontSize: 13, color: 'var(--text)', lineHeight: 1.6, margin: 0 }}>{c.how_to_close}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* タイムライン */}
            {plan.timeline?.length > 0 && (
              <div style={{ ...COL, marginBottom: 28 }}>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600, letterSpacing: '0.08em', marginBottom: 10 }}>📅 目標までのタイムライン</p>
                <div style={{ position: 'relative', paddingLeft: 16 }}>
                  {/* 縦線 */}
                  <div style={{ position: 'absolute', left: 5, top: 8, bottom: 8, width: 2, background: 'var(--border)', borderRadius: 1 }} />

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    {plan.timeline.map((item, i) => (
                      <div key={i} style={{ position: 'relative' }}>
                        {/* ドット */}
                        <div style={{ position: 'absolute', left: -19, top: 12, width: 10, height: 10, borderRadius: '50%', background: i === 0 ? 'var(--accent)' : 'var(--border)', border: `2px solid ${i === 0 ? 'var(--accent)' : 'var(--surface-elevated)'}` }} />

                        <div style={{ background: 'var(--surface)', border: `1px solid ${i === 0 ? 'var(--accent)' : 'var(--border)'}`, borderRadius: 14, overflow: 'hidden' }}>
                          {/* 期間ヘッダー */}
                          <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                            <p style={{ fontSize: 12, fontWeight: 700, color: i === 0 ? 'var(--accent-light)' : 'var(--text-muted)', margin: 0 }}>{item.period}</p>
                            {item.date_range && <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0, flexShrink: 0 }}>{item.date_range}</p>}
                          </div>

                          <div style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                            {/* フォーカス + マイルストーン */}
                            {item.focus && <p style={{ fontSize: 11, color: 'var(--accent-light)', fontWeight: 600, margin: 0 }}>🎯 {item.focus}</p>}
                            <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)', lineHeight: 1.5, margin: 0 }}>{item.milestone}</p>

                            {/* 日次スケジュール */}
                            {item.daily_schedule && item.daily_schedule.length > 0 && (
                              <div style={{ background: 'var(--surface-elevated)', borderRadius: 10, padding: '10px 12px' }}>
                                <p style={{ fontSize: 10, color: 'var(--text-muted)', fontWeight: 600, letterSpacing: '0.08em', marginBottom: 8 }}>1日のスケジュール</p>
                                {item.daily_schedule.map((s, j) => (
                                  <div key={j} style={{ display: 'flex', gap: 10, marginBottom: j < item.daily_schedule!.length - 1 ? 6 : 0 }}>
                                    <span style={{ fontSize: 11, color: 'var(--accent-light)', fontWeight: 600, flexShrink: 0, minWidth: 80 }}>{s.time}</span>
                                    <p style={{ fontSize: 12, color: 'var(--text)', margin: 0, lineHeight: 1.5 }}>{s.task}</p>
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* アクション（fallback） */}
                            {!item.daily_schedule && item.actions && item.actions.length > 0 && (
                              <div>
                                {item.actions.map((action, j) => (
                                  <div key={j} style={{ display: 'flex', gap: 8, marginBottom: j < item.actions!.length - 1 ? 5 : 0 }}>
                                    <span style={{ color: 'var(--accent)', fontSize: 11, flexShrink: 0, lineHeight: 1.7 }}>▸</span>
                                    <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: 0, lineHeight: 1.6 }}>{action}</p>
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* 週次目標 */}
                            {item.weekly_target && (
                              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                                <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0 }}>📊 週次確認: {item.weekly_target}</p>
                              </div>
                            )}

                            {/* メインツール */}
                            {item.key_service && (
                              <div style={{ background: 'var(--surface-elevated)', borderRadius: 10, padding: '8px 12px', borderLeft: '3px solid var(--accent)' }}>
                                <p style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent-light)', margin: 0, marginBottom: 3 }}>🔧 {item.key_service.name}</p>
                                <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: 0, lineHeight: 1.6 }}>{item.key_service.how_to_use}</p>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* まずやること */}
            {plan.todos?.length > 0 && (
              <div style={{ ...COL, marginBottom: 24 }}>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600, letterSpacing: '0.08em', marginBottom: 10 }}>📋 今日からの最初のアクション</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {plan.todos.map((t, i) => (
                    <div key={i} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '12px 14px', display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                      <div style={{ width: 20, height: 20, borderRadius: 6, border: '1.5px solid var(--accent)', flexShrink: 0, marginTop: 2 }} />
                      <div style={{ flex: 1 }}>
                        <p style={{ fontSize: 13, color: 'var(--text)', margin: 0, lineHeight: 1.5 }}>{t.title}</p>
                        {t.due_date && <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>{formatDate(t.due_date)}まで</p>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* カレンダー予定 */}
            {plan.calendar_events?.length > 0 && (
              <div style={{ ...COL, marginBottom: 24 }}>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600, letterSpacing: '0.08em', marginBottom: 10 }}>📅 定期スケジュール</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {plan.calendar_events.map((e, i) => (
                    <div key={i} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div style={{ background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 8, padding: '5px 8px', textAlign: 'center', flexShrink: 0, minWidth: 52 }}>
                        <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0, lineHeight: 1.4 }}>{formatDate(e.date)}</p>
                      </div>
                      <div style={{ flex: 1 }}>
                        <p style={{ fontSize: 13, color: 'var(--text)', margin: 0 }}>{e.title}</p>
                        {e.start_time && <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{e.start_time}〜{e.end_time}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 参考情報 */}
            {plan.search_sources?.length ? (
              <div style={{ ...COL, marginBottom: 24 }}>
                <div style={{ background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 12, padding: '12px 14px' }}>
                  <p style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, letterSpacing: '0.08em', marginBottom: 8 }}>🔍 参考にした情報</p>
                  {plan.search_sources.map((s, i) => (
                    <a key={i} href={s.url} target="_blank" rel="noopener noreferrer"
                      style={{ display: 'block', fontSize: 12, color: 'var(--accent-light)', textDecoration: 'none', marginBottom: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      → {s.title}
                    </a>
                  ))}
                </div>
              </div>
            ) : null}

            {/* 確定ボタン */}
            {planState === 'reviewing' && (
              <div style={{ ...COL, marginBottom: 8 }}>
                <button onClick={handleConfirm}
                  style={{ width: '100%', background: 'var(--accent)', color: '#1C1205', borderRadius: 14, padding: '15px 0', fontSize: 15, fontWeight: 600, border: 'none', cursor: 'pointer' }}>
                  この計画でいく →
                </button>
              </div>
            )}

            {planState === 'done' && (
              <div style={{ ...COL, marginBottom: 8 }}>
                <p style={{ fontSize: 14, color: 'var(--text)', textAlign: 'center', marginBottom: 16 }}>✓ ToDo {plan.todos?.length}件・予定 {plan.calendar_events?.length}件を登録したよ</p>
                {plan.calendar_events?.length > 0 && (
                  <button
                    onClick={() => {
                      const vevents = plan.calendar_events.map((e, i) => {
                        const d = e.date.replace(/-/g, '')
                        const dtStart = e.start_time ? `${d}T${e.start_time.replace(':', '')}00` : `${d}`
                        const dtEnd   = e.end_time   ? `${d}T${e.end_time.replace(':', '')}00`   : dtStart
                        return [
                          'BEGIN:VEVENT',
                          `UID:onboarding-${i}-${Date.now()}@otomo`,
                          `SUMMARY:${e.title}`,
                          e.start_time ? `DTSTART:${dtStart}` : `DTSTART;VALUE=DATE:${d}`,
                          e.start_time ? `DTEND:${dtEnd}`     : `DTEND;VALUE=DATE:${d}`,
                          'END:VEVENT',
                        ].join('\r\n')
                      }).join('\r\n')
                      const ics = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//OTOMO//OTOMO//JA\r\n${vevents}\r\nEND:VCALENDAR`
                      const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' })
                      const url = URL.createObjectURL(blob)
                      const a = document.createElement('a'); a.href = url; a.download = 'otomo-plan.ics'; a.click()
                      URL.revokeObjectURL(url)
                    }}
                    style={{ width: '100%', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: '14px 0', fontSize: 14, color: 'var(--text)', cursor: 'pointer' }}
                  >
                    カレンダーアプリに追加（.ics）
                  </button>
                )}
              </div>
            )}
          </>
        )}

        {error && (
          <div style={{ ...COL, marginBottom: 16 }}>
            <p style={{ fontSize: 13, color: '#ef4444', textAlign: 'center', marginBottom: canRetry ? 10 : 0 }}>{error}</p>
            {canRetry && (
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={handleRetryGenerate}
                  style={{ flex: 1, background: 'var(--accent)', color: '#1C1205', borderRadius: 12, padding: '11px 0', fontSize: 13, fontWeight: 600, border: 'none', cursor: 'pointer' }}
                >
                  再試行（分析結果を再利用）
                </button>
                <button
                  onClick={() => { setCanRetry(false); setError(null); generatePlan() }}
                  style={{ flex: 1, background: 'var(--surface)', color: 'var(--text-muted)', borderRadius: 12, padding: '11px 0', fontSize: 13, border: '1px solid var(--border)', cursor: 'pointer' }}
                >
                  最初からやり直す
                </button>
              </div>
            )}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* 修正入力 */}
      {planState === 'reviewing' && (
        <div style={{ flexShrink: 0, padding: '10px 20px 20px', borderTop: '1px solid var(--border)' }}>
          <div style={{ ...COL }}>
            <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: 16, padding: '10px 14px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value)
                  e.target.style.height = 'auto'
                  e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`
                }}
                onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && (e.preventDefault(), handleRefine())}
                placeholder="修正したいことを伝えて..."
                rows={1}
                style={{ width: '100%', background: 'transparent', border: 'none', outline: 'none', resize: 'none', fontSize: 15, color: 'var(--text)', lineHeight: 1.6, fontFamily: 'inherit', display: 'block' }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 6 }}>
                <button onClick={handleRefine} disabled={!input.trim()}
                  style={{ width: 32, height: 32, borderRadius: '50%', background: input.trim() ? 'var(--accent)' : 'var(--border)', border: 'none', color: '#1C1205', fontSize: 14, cursor: input.trim() ? 'pointer' : 'not-allowed', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>↑</button>
              </div>
            </div>
            <p style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'center', marginTop: 6 }}>修正がなければ「この計画でいく」を押して</p>
          </div>
        </div>
      )}
    </div>
  )
}
