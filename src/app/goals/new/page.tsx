'use client'
import { useState, useRef, useEffect } from 'react'
import { useRouter } from 'next/navigation'

type PlanState = 'input' | 'analyzing' | 'planning' | 'reviewing' | 'saving' | 'done'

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

const COL = { maxWidth: 680, margin: '0 auto', padding: '0 20px' }

export default function NewGoalPage() {
  const router = useRouter()
  const [planState, setPlanState] = useState<PlanState>('input')
  const [goalInput, setGoalInput] = useState('')
  const [plan, setPlan] = useState<Plan | null>(null)
  const [refineFeedback, setRefineFeedback] = useState('')
  const [error, setError] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const refineRef = useRef<HTMLTextAreaElement>(null)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [plan, planState])

  const handleGenerate = async () => {
    const goal = goalInput.trim()
    if (!goal || planState !== 'input') return
    setError(null)

    // analyze + generate (skip questioning step for simplicity)
    setPlanState('analyzing')
    let challenges: Challenge[] = []
    try {
      const res = await fetch('/api/v1/onboarding/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'analyze_goal', goal }),
      })
      if (res.ok) {
        const data = await res.json()
        challenges = data.challenges ?? []
      }
    } catch { /* 課題なしで続行 */ }

    setPlanState('planning')
    try {
      const res = await fetch('/api/v1/onboarding/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generate', goal, ideal_self: goal, challenges }),
      })
      if (!res.ok) throw new Error('計画の生成に失敗しました')
      const data = await res.json()
      setPlan(data)
      setPlanState('reviewing')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'エラーが発生しました')
      setPlanState('input')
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
        body: JSON.stringify({ action: 'confirm', plan }),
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

  return (
    <div style={{ height: '100svh', display: 'flex', flexDirection: 'column', background: 'var(--bg)' }}>

      {/* header */}
      <div style={{ flexShrink: 0, padding: '14px 20px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 12 }}>
        <button onClick={() => router.back()} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 22, cursor: 'pointer', lineHeight: 1 }}>‹</button>
        <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>新しいゴールを追加</span>
      </div>

      {/* scroll area */}
      <div style={{ flex: 1, overflowY: 'auto', paddingTop: 28, paddingBottom: 20 }}>

        {/* input phase */}
        {planState === 'input' && (
          <div style={{ ...COL }}>
            <p style={{ fontSize: 16, fontWeight: 600, color: 'var(--text)', marginBottom: 6 }}>どんなことを達成したい？</p>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 20, lineHeight: 1.6 }}>
              目標・期限・背景を自由に書いてください。<br />AIが計画を自動生成します。
            </p>
            <div style={{ background: 'var(--surface)', border: '1.5px solid var(--accent)', borderRadius: 16, padding: '16px' }}>
              <textarea
                ref={textareaRef}
                value={goalInput}
                onChange={e => {
                  setGoalInput(e.target.value)
                  e.target.style.height = 'auto'
                  e.target.style.height = `${Math.min(e.target.scrollHeight, 200)}px`
                }}
                onKeyDown={e => e.key === 'Enter' && e.metaKey && handleGenerate()}
                placeholder="例: 来年3月までに体脂肪15%にしたい。今は23%で週1ジム程度。バンドのライブに向けて見た目を整えたい。"
                rows={4}
                style={{ width: '100%', background: 'transparent', border: 'none', outline: 'none', resize: 'none', fontSize: 16, color: 'var(--text)', lineHeight: 1.7, fontFamily: 'inherit' }}
              />
            </div>
            {error && <p style={{ fontSize: 13, color: '#ef4444', marginTop: 12, textAlign: 'center' }}>{error}</p>}
            <button
              onClick={handleGenerate}
              disabled={!goalInput.trim()}
              style={{ width: '100%', marginTop: 16, background: goalInput.trim() ? 'var(--accent)' : 'var(--border)', color: '#1C1205', borderRadius: 14, padding: '15px 0', fontSize: 15, fontWeight: 600, border: 'none', cursor: goalInput.trim() ? 'pointer' : 'not-allowed' }}
            >
              このゴールで計画を作る →
            </button>
            <p style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'center', marginTop: 8 }}>⌘+Enter でも送信</p>
          </div>
        )}

        {/* loading */}
        {isLoading && (
          <div style={{ ...COL, display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 28 }}>
            <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: '#1C1205', flexShrink: 0 }}>AI</div>
            <div>
              <p style={{ fontSize: 15, lineHeight: 1.75, color: 'var(--text)', margin: 0 }}>
                {planState === 'analyzing' ? '① ゴールと課題を分析中...' : planState === 'saving' ? '計画を保存中...' : '② 計画を作成中...'}
              </p>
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
            <p style={{ fontSize: 16, color: 'var(--text)', lineHeight: 1.8 }}>
              ✅ ゴールを追加したよ！<br />
              {plan?.agent_name && <span>新しい相棒 <strong>{plan.agent_name}</strong> がルームで待ってる。</span>}
            </p>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* refine input — reviewing 時のみ */}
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
