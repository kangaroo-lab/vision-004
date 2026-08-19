'use client'
import { useState, useRef, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'

// 'conversing' replaces 'input' + 'questioning' — readiness is decided by LLM classifier, not message count
type PlanState = 'conversing' | 'deadline' | 'analyzing' | 'planning' | 'reviewing' | 'saving' | 'done'

type ConvMessage = { role: 'ai' | 'user'; content: string }
interface Challenge { name: string; gap: string; how_to_close: string }
interface TimelineItem { period: string; date_range: string; milestone: string; actions: string[] }
interface Plan {
  message: string
  goal_title: string
  goal_domain: string
  goal_analysis: { final_goal: string; challenges: Challenge[] }
  timeline: TimelineItem[]
  todos: Array<{ title: string; due_date: string }>
  calendar_events: Array<{ title: string; date: string; start_time: string; end_time: string }>
  agent_name?: string
}

function formatDate(d: string) {
  if (!d) return ''
  const dt = new Date(d)
  return `${dt.getMonth() + 1}/${dt.getDate()}(${['日','月','火','水','木','金','土'][dt.getDay()]})`
}

function StatusText({ message }: { message: string }) {
  if (!message) return null
  return (
    <span style={{ fontSize: 14, color: 'var(--text)' }}>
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

const COL = { maxWidth: 680, margin: '0 auto', padding: '0 20px' }

export default function NewGoalPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [planState, setPlanState] = useState<PlanState>('conversing')
  const [goalInput, setGoalInput] = useState('')
  const [deadline, setDeadline] = useState('')
  const [plan, setPlan] = useState<Plan | null>(null)
  const [refineFeedback, setRefineFeedback] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [retryAvailable, setRetryAvailable] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')
  const refineRef = useRef<HTMLTextAreaElement>(null)
  const bottomRef = useRef<HTMLDivElement>(null)

  // Conversational goal capture
  const [convMessages, setConvMessages] = useState<ConvMessage[]>([
    { role: 'ai', content: 'どんなことを達成したい？気軽に話してみて' },
  ])
  const [convInput, setConvInput] = useState('')
  const [convLoading, setConvLoading] = useState(false)
  const [goalReady, setGoalReady] = useState(false)
  const [goalExtract, setGoalExtract] = useState('')
  const [convHistory, setConvHistory] = useState('')
  const convInputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [plan, planState, convMessages, convLoading, goalReady])

  // チャットから遷移した場合：?goal= があれば conversing フェーズをスキップ
  useEffect(() => {
    const goalParam = searchParams.get('goal')
    if (goalParam) {
      setGoalInput(goalParam)
      setPlanState('deadline')
    }
  }, [searchParams])

  const handleConvSend = async () => {
    const text = convInput.trim()
    if (!text || convLoading) return
    setConvInput('')
    if (convInputRef.current) convInputRef.current.style.height = 'auto'
    const newMessages: ConvMessage[] = [...convMessages, { role: 'user', content: text }]
    setConvMessages(newMessages)
    setConvLoading(true)
    try {
      const res = await fetch('/api/v1/onboarding/goal-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: newMessages }),
      })
      if (!res.ok) throw new Error()
      const data = await res.json() as { reply: string; ready: boolean; goal_extract: string }
      setConvMessages(prev => [...prev, { role: 'ai', content: data.reply }])
      if (data.ready && !goalReady) {
        setGoalReady(true)
        setGoalExtract(data.goal_extract)
      }
    } catch {
      setConvMessages(prev => [...prev, { role: 'ai', content: 'うまく聞き取れなかった。もう一度話してみて' }])
    } finally {
      setConvLoading(false)
    }
  }

  const handleGoalReady = () => {
    const histText = convMessages.map(m => `${m.role === 'ai' ? 'Soa' : 'ユーザー'}: ${m.content}`).join('\n')
    setConvHistory(histText)
    setGoalInput(goalExtract)
    setPlanState('deadline')
  }

  const callGenerate = async (challenges: Challenge[], userAnswers: string) => {
    const goal = goalInput.trim()
    sessionStorage.setItem('otomo_plan_retry', JSON.stringify({ goal, challenges }))
    setStatusMessage('')
    setPlanState('planning')
    try {
      const res = await fetch('/api/v1/onboarding/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate',
          goal,
          ideal_self: goal,
          challenges,
          deadline: deadline || undefined,
          user_answers: userAnswers || undefined,
        }),
      })
      if (!res.ok) throw new Error('計画の生成に失敗しました')
      const data = await readSSEToResult(res, setStatusMessage)
      sessionStorage.removeItem('otomo_plan_retry')
      setPlan(data as unknown as Plan)
      setPlanState('reviewing')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'エラーが発生しました')
      setRetryAvailable(true)
      setPlanState('deadline')
    }
  }

  const handleDeadlineConfirm = async () => {
    const goal = goalInput.trim()
    if (!goal) return
    setError(null)
    setRetryAvailable(false)
    setStatusMessage('')
    setPlanState('analyzing')

    let challenges: Challenge[] = []
    try {
      const res = await fetch('/api/v1/onboarding/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'analyze_goal', goal }),
      })
      if (res.ok) {
        const data = await readSSEToResult(res, setStatusMessage)
        challenges = (data.challenges as Challenge[]) ?? []
        // questions ignored — conversation already collected context
      }
    } catch { /* continue without challenges */ }

    await callGenerate(challenges, convHistory)
  }

  const handleRetry = async () => {
    const saved = sessionStorage.getItem('otomo_plan_retry')
    if (!saved) { await handleDeadlineConfirm(); return }
    try {
      const { challenges } = JSON.parse(saved) as { goal: string; challenges: Challenge[] }
      setError(null)
      await callGenerate(challenges, convHistory)
    } catch {
      await handleDeadlineConfirm()
    }
  }

  const handleRefine = async () => {
    const fb = refineFeedback.trim()
    if (!fb || !plan) return
    setRefineFeedback('')
    if (refineRef.current) refineRef.current.style.height = 'auto'
    setPlanState('planning')
    try {
      const res = await fetch('/api/v1/onboarding/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'refine', current_plan: plan, feedback: fb }),
      })
      if (!res.ok) throw new Error()
      const data = await res.json()
      setPlan(data)
      setPlanState('reviewing')
    } catch {
      setError('修正に失敗しました')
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
        body: JSON.stringify({ action: 'confirm', plan, deadline: deadline || undefined }),
      })
      if (!res.ok) throw new Error()
      const data = await res.json()
      if (data.agent_name) setPlan(p => p ? { ...p, agent_name: data.agent_name } : p)
      setPlanState('done')
      await new Promise(r => setTimeout(r, 1400))
      router.push('/rooms')
    } catch {
      setError('保存に失敗しました')
      setPlanState('reviewing')
    }
  }

  const isLoading = planState === 'analyzing' || planState === 'planning' || planState === 'saving'
  const loadingLabel = planState === 'analyzing' ? 'ゴールと課題を分析中' : planState === 'saving' ? '計画を保存中' : '計画を作成中'

  return (
    <div style={{ height: '100svh', display: 'flex', flexDirection: 'column', background: 'var(--bg)' }}>

      {/* header */}
      <div style={{ flexShrink: 0, padding: '14px 20px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 12 }}>
        <button onClick={() => router.back()} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 22, cursor: 'pointer', lineHeight: 1 }}>‹</button>
        <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>新しいゴールを追加</span>
      </div>

      {/* scroll area */}
      <div style={{ flex: 1, overflowY: 'auto', paddingTop: 16, paddingBottom: 20 }}>

        {/* CONVERSING phase: chat UI */}
        {planState === 'conversing' && (
          <div style={{ ...COL, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {convMessages.map((msg, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: msg.role === 'ai' ? 'flex-start' : 'flex-end', alignItems: 'flex-end', gap: 8 }}>
                {msg.role === 'ai' && (
                  <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: '#1C1205', flexShrink: 0 }}>蒼</div>
                )}
                <div style={{
                  background: msg.role === 'ai' ? 'var(--surface)' : 'var(--accent)',
                  color: msg.role === 'ai' ? 'var(--text)' : '#1C1205',
                  border: msg.role === 'ai' ? '1px solid var(--border)' : 'none',
                  borderRadius: msg.role === 'ai' ? '4px 16px 16px 16px' : '16px 4px 16px 16px',
                  padding: '10px 14px',
                  maxWidth: '78%',
                  fontSize: 14,
                  lineHeight: 1.65,
                }}>
                  {msg.content}
                </div>
              </div>
            ))}

            {/* Loading dots */}
            {convLoading && (
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
                <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: '#1C1205', flexShrink: 0 }}>蒼</div>
                <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '4px 16px 16px 16px', padding: '12px 16px', display: 'flex', gap: 4 }}>
                  {[0, 1, 2].map(j => (
                    <span key={j} style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--text-muted)', display: 'inline-block', animation: `blink 1.2s ${j * 0.2}s step-start infinite` }} />
                  ))}
                </div>
              </div>
            )}

            {/* Readiness button — appears when LLM classifier confirms enough info */}
            {goalReady && !convLoading && (
              <div style={{ paddingLeft: 36, marginTop: 4 }}>
                <button
                  onClick={handleGoalReady}
                  style={{ background: 'var(--accent)', color: '#1C1205', border: 'none', borderRadius: 14, padding: '12px 20px', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}
                >
                  計画を作る →
                </button>
              </div>
            )}

            <div ref={bottomRef} />
          </div>
        )}

        {/* deadline phase */}
        {planState === 'deadline' && (
          <div style={{ ...COL }}>
            <p style={{ fontSize: 16, fontWeight: 600, color: 'var(--text)', marginBottom: 6 }}>いつまでに達成したい？</p>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 20, lineHeight: 1.6 }}>
              期限があると計画がより具体的になります。<br />
              スキップして後から変更することもできます。
            </p>

            <div style={{ background: 'var(--surface)', border: '1.5px solid var(--accent)', borderRadius: 16, padding: '16px 18px', marginBottom: 16 }}>
              <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>達成目標日</p>
              <input
                type="date"
                value={deadline}
                onChange={e => setDeadline(e.target.value)}
                min={new Date().toISOString().slice(0, 10)}
                style={{ width: '100%', background: 'transparent', border: 'none', outline: 'none', fontSize: 18, fontWeight: 600, color: 'var(--text)', fontFamily: 'inherit', cursor: 'pointer' }}
              />
            </div>

            {error && <p style={{ fontSize: 13, color: '#ef4444', marginBottom: 12, textAlign: 'center' }}>{error}</p>}

            {retryAvailable ? (
              <>
                <button onClick={handleRetry} style={{ width: '100%', background: 'var(--accent)', color: '#1C1205', borderRadius: 14, padding: '15px 0', fontSize: 15, fontWeight: 600, border: 'none', cursor: 'pointer', marginBottom: 8 }}>
                  再試行（分析結果を再利用）
                </button>
                <button onClick={handleDeadlineConfirm} style={{ width: '100%', background: 'none', border: '1px solid var(--border)', color: 'var(--text-muted)', borderRadius: 14, padding: '10px 0', fontSize: 13, cursor: 'pointer', marginBottom: 8 }}>
                  最初からやり直す
                </button>
              </>
            ) : (
              <button onClick={handleDeadlineConfirm} style={{ width: '100%', background: 'var(--accent)', color: '#1C1205', borderRadius: 14, padding: '15px 0', fontSize: 15, fontWeight: 600, border: 'none', cursor: 'pointer', marginBottom: 8 }}>
                {deadline ? 'この期限で計画を作る →' : '計画を作る →'}
              </button>
            )}
            <button onClick={() => setPlanState('conversing')} style={{ width: '100%', background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 13, padding: '8px 0', cursor: 'pointer' }}>
              ← ゴールを修正する
            </button>
          </div>
        )}

        {/* loading */}
        {isLoading && (
          <div style={{ ...COL, display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 28 }}>
            <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: '#1C1205', flexShrink: 0 }}>AI</div>
            <div>
              <StatusText message={statusMessage || loadingLabel} />
              <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>少し待ってね</p>
            </div>
          </div>
        )}

        {/* plan display */}
        {plan && !isLoading && planState !== 'done' && (
          <>
            <div style={{ ...COL, marginBottom: 24, display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: '#1C1205', flexShrink: 0 }}>AI</div>
              <p style={{ fontSize: 15, lineHeight: 1.75, color: 'var(--text)', margin: 0 }}>{plan.message}</p>
            </div>

            {plan.goal_analysis?.final_goal && (
              <div style={{ ...COL, marginBottom: 24 }}>
                <div style={{ background: 'var(--surface)', border: '1.5px solid var(--accent)', borderRadius: 16, padding: '16px 18px' }}>
                  <p style={{ fontSize: 11, color: 'var(--accent-light)', fontWeight: 600, letterSpacing: '0.1em', marginBottom: 8 }}>🎯 最終目標</p>
                  <p style={{ fontSize: 15, color: 'var(--text)', fontWeight: 500, lineHeight: 1.6, margin: 0 }}>{plan.goal_analysis.final_goal}</p>
                </div>
              </div>
            )}

            {plan.timeline?.length > 0 && (
              <div style={{ ...COL, marginBottom: 28 }}>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600, letterSpacing: '0.08em', marginBottom: 10 }}>📅 タイムライン</p>
                <div style={{ position: 'relative', paddingLeft: 16 }}>
                  <div style={{ position: 'absolute', left: 5, top: 8, bottom: 8, width: 2, background: 'var(--border)', borderRadius: 1 }} />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {plan.timeline.map((item, i) => (
                      <div key={i} style={{ position: 'relative' }}>
                        <div style={{ position: 'absolute', left: -19, top: 12, width: 10, height: 10, borderRadius: '50%', background: i === 0 ? 'var(--accent)' : 'var(--border)', border: `2px solid ${i === 0 ? 'var(--accent)' : 'var(--surface-elevated)'}` }} />
                        <div style={{ background: 'var(--surface)', border: `1px solid ${i === 0 ? 'var(--accent)' : 'var(--border)'}`, borderRadius: 14, overflow: 'hidden' }}>
                          <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                            <p style={{ fontSize: 12, fontWeight: 700, color: i === 0 ? 'var(--accent-light)' : 'var(--text-muted)', margin: 0 }}>{item.period}</p>
                            {item.date_range && <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0, flexShrink: 0 }}>{item.date_range}</p>}
                          </div>
                          <div style={{ padding: '12px 14px' }}>
                            <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)', lineHeight: 1.5, margin: 0, marginBottom: 8 }}>{item.milestone}</p>
                            {item.actions?.map((a, j) => (
                              <div key={j} style={{ display: 'flex', gap: 8 }}>
                                <span style={{ color: 'var(--accent)', fontSize: 11, flexShrink: 0, lineHeight: 1.7 }}>▸</span>
                                <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: 0, lineHeight: 1.6, marginBottom: j < item.actions.length - 1 ? 4 : 0 }}>{a}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {plan.todos?.length > 0 && (
              <div style={{ ...COL, marginBottom: 24 }}>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600, letterSpacing: '0.08em', marginBottom: 10 }}>📋 最初のアクション</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {plan.todos.map((t, i) => (
                    <div key={i} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div style={{ width: 20, height: 20, borderRadius: 6, border: '1.5px solid var(--accent)', flexShrink: 0 }} />
                      <div>
                        <p style={{ fontSize: 13, color: 'var(--text)', margin: 0 }}>{t.title}</p>
                        {t.due_date && <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{formatDate(t.due_date)}まで</p>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {error && (
              <div style={{ ...COL, marginBottom: 16 }}>
                <p style={{ fontSize: 13, color: '#ef4444', textAlign: 'center' }}>{error}</p>
              </div>
            )}

            {planState === 'reviewing' && (
              <div style={{ ...COL, marginBottom: 8 }}>
                <button onClick={handleConfirm} style={{ width: '100%', background: 'var(--accent)', color: '#1C1205', borderRadius: 14, padding: '15px 0', fontSize: 15, fontWeight: 600, border: 'none', cursor: 'pointer' }}>
                  この計画でゴールを追加する →
                </button>
              </div>
            )}
          </>
        )}

        {planState === 'done' && (
          <div style={{ ...COL, textAlign: 'center', paddingTop: 20 }}>
            <p style={{ fontSize: 16, color: 'var(--text)', lineHeight: 1.8, marginBottom: 20 }}>
              ✅ ゴールを追加したよ！<br />
              {plan?.agent_name && <span>新しい相棒 <strong>{plan.agent_name}</strong> がルームで待ってる。</span>}
            </p>
            {(plan?.calendar_events?.length ?? 0) > 0 && (
              <button
                onClick={() => {
                  const evs = plan!.calendar_events
                  const vevents = evs.map((e, i) => {
                    const d = e.date.replace(/-/g, '')
                    const dtStart = e.start_time ? `${d}T${e.start_time.replace(':', '')}00` : d
                    const dtEnd   = e.end_time   ? `${d}T${e.end_time.replace(':', '')}00`   : dtStart
                    return [
                      'BEGIN:VEVENT',
                      `UID:goal-${i}-${Date.now()}@otomo`,
                      `SUMMARY:${e.title}`,
                      e.start_time ? `DTSTART:${dtStart}` : `DTSTART;VALUE=DATE:${d}`,
                      e.start_time ? `DTEND:${dtEnd}`     : `DTEND;VALUE=DATE:${d}`,
                      'END:VEVENT',
                    ].join('\r\n')
                  }).join('\r\n')
                  const ics = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//OTOMO//OTOMO//JA\r\n${vevents}\r\nEND:VCALENDAR`
                  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' })
                  const url = URL.createObjectURL(blob)
                  const a = document.createElement('a'); a.href = url; a.download = 'otomo-goal.ics'; a.click()
                  URL.revokeObjectURL(url)
                }}
                style={{ width: '100%', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: '14px 0', fontSize: 14, color: 'var(--text)', cursor: 'pointer' }}
              >
                カレンダーアプリに追加（.ics）
              </button>
            )}
          </div>
        )}

        {planState !== 'conversing' && <div ref={bottomRef} />}
      </div>

      {/* Bottom input bar — conversing phase */}
      {planState === 'conversing' && (
        <div style={{ flexShrink: 0, padding: '10px 20px 20px', borderTop: '1px solid var(--border)' }}>
          <div style={{ ...COL }}>
            <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: '10px 14px' }}>
              <textarea
                ref={convInputRef}
                value={convInput}
                onChange={e => {
                  setConvInput(e.target.value)
                  e.target.style.height = 'auto'
                  e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    handleConvSend()
                  }
                }}
                placeholder={goalReady ? '追加で話すこともできる...' : '何でも話してみて...'}
                disabled={convLoading}
                rows={1}
                style={{ width: '100%', background: 'transparent', border: 'none', outline: 'none', resize: 'none', fontSize: 15, color: 'var(--text)', lineHeight: 1.6, fontFamily: 'inherit', display: 'block' }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 6 }}>
                <button
                  onClick={handleConvSend}
                  disabled={!convInput.trim() || convLoading}
                  style={{ width: 32, height: 32, borderRadius: '50%', background: convInput.trim() && !convLoading ? 'var(--accent)' : 'var(--border)', border: 'none', color: '#1C1205', fontSize: 14, cursor: convInput.trim() && !convLoading ? 'pointer' : 'not-allowed', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  ↑
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bottom refine bar — reviewing phase */}
      {planState === 'reviewing' && (
        <div style={{ flexShrink: 0, padding: '10px 20px 20px', borderTop: '1px solid var(--border)' }}>
          <div style={{ ...COL }}>
            <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: 16, padding: '10px 14px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
              <textarea
                ref={refineRef}
                value={refineFeedback}
                onChange={e => {
                  setRefineFeedback(e.target.value)
                  e.target.style.height = 'auto'
                  e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`
                }}
                onKeyDown={e => e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && (e.preventDefault(), handleRefine())}
                placeholder="修正したいことがあれば..."
                rows={1}
                style={{ width: '100%', background: 'transparent', border: 'none', outline: 'none', resize: 'none', fontSize: 15, color: 'var(--text)', lineHeight: 1.6, fontFamily: 'inherit', display: 'block' }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 6 }}>
                <button onClick={handleRefine} disabled={!refineFeedback.trim()} style={{ width: 32, height: 32, borderRadius: '50%', background: refineFeedback.trim() ? 'var(--accent)' : 'var(--border)', border: 'none', color: '#1C1205', fontSize: 14, cursor: refineFeedback.trim() ? 'pointer' : 'not-allowed', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>↑</button>
              </div>
            </div>
            <p style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'center', marginTop: 6 }}>修正がなければ上のボタンで追加</p>
          </div>
        </div>
      )}
    </div>
  )
}
