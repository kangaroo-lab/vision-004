'use client'
import { useState, useEffect, useCallback } from 'react'
import { useParams, useRouter } from 'next/navigation'

interface CalendarEvent {
  id: string
  title: string
  date: string
  start_time: string | null
  end_time: string | null
  status: string
  detail: {
    action?: string
    material?: string
    type?: string
    progress?: { target?: number; unit?: string }
  } | null
}

interface GoalData {
  id: string
  title: string
  domain: string
  status: string
  deadline: string | null
  created_at: string
}

interface ScheduleEvent {
  date: string
  title: string
  start_time?: string
  end_time?: string
  detail?: {
    action?: string
    material?: string
    type?: string
    progress?: { target?: number; unit?: string }
  }
  checkpoint?: boolean
}

interface ScheduleSummary {
  approach: string
  week_by_week: string[]
  what_changes_by_end: string
}

const DOMAIN_LABEL: Record<string, string> = {
  fitness: 'フィットネス',
  finance: '家計',
  study: '学習',
  music: '音楽',
  business: 'ビジネス',
  custom: 'カスタム',
  other: 'その他',
}

const DOMAIN_COLOR: Record<string, string> = {
  fitness: '#4ADE80',
  finance: '#FACC15',
  study: '#60A5FA',
  music: '#F472B6',
  business: '#A78BFA',
  custom: '#F59E0B',
  other: '#94A3B8',
}

type PageState = 'loading' | 'ready' | 'generating' | 'previewing' | 'confirming' | 'done' | 'error'

export default function GoalDetailPage() {
  const params = useParams()
  const router = useRouter()
  const goalId = params.id as string

  const [pageState, setPageState] = useState<PageState>('loading')
  const [goal, setGoal] = useState<GoalData | null>(null)
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([])
  const [progress, setProgress] = useState({ done: 0, total: 0, rate: 0 })
  const [schedulePreview, setSchedulePreview] = useState<ScheduleEvent[]>([])
  const [scheduleSummary, setScheduleSummary] = useState<ScheduleSummary | null>(null)
  const [weeks, setWeeks] = useState(4)
  const [statusMsg, setStatusMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  const load = useCallback(async () => {
    const res = await fetch(`/api/v1/goals/${goalId}`)
    if (!res.ok) { setPageState('error'); setErrorMsg('ゴールが見つかりません'); return }
    const data = await res.json()
    setGoal(data.goal)
    setCalendarEvents(data.calendar_events)
    setProgress(data.progress)
    setPageState('ready')
  }, [goalId])

  useEffect(() => { load() }, [load])

  const generateSchedule = async () => {
    setPageState('generating')
    setStatusMsg('スケジュールを生成中...')

    const today = new Date().toISOString().split('T')[0]
    const res = await fetch(`/api/v1/goals/${goalId}/schedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ start_date: today, weeks }),
    })

    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      setPageState('ready')
      setErrorMsg(err.error ?? 'スケジュール生成に失敗しました')
      return
    }

    const data = await res.json()
    setSchedulePreview(data.events ?? [])
    setScheduleSummary(data.schedule_summary ?? null)
    setPageState('previewing')
    setStatusMsg('')
  }

  const confirmSchedule = async () => {
    setPageState('confirming')
    setStatusMsg('カレンダーに保存中...')

    const res = await fetch(`/api/v1/goals/${goalId}/schedule/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events: schedulePreview }),
    })

    if (!res.ok) {
      setPageState('previewing')
      setErrorMsg('保存に失敗しました。もう一度試してください。')
      return
    }

    setPageState('done')
    setStatusMsg('カレンダーに追加しました！')
    await load()
  }

  if (pageState === 'loading') {
    return (
      <div style={{ minHeight: '100svh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>読み込み中...</p>
      </div>
    )
  }

  if (pageState === 'error' || !goal) {
    return (
      <div style={{ minHeight: '100svh', background: 'var(--bg)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
        <p style={{ color: '#ef4444', fontSize: 14 }}>{errorMsg || 'エラーが発生しました'}</p>
        <button onClick={() => router.back()} style={{ fontSize: 13, color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer' }}>← 戻る</button>
      </div>
    )
  }

  const domainColor = DOMAIN_COLOR[goal.domain] ?? DOMAIN_COLOR.other
  const domainLabel = DOMAIN_LABEL[goal.domain] ?? goal.domain
  const hasExistingEvents = calendarEvents.length > 0

  // 週ごとにイベントをグループ化
  const eventsByWeek: Record<string, CalendarEvent[]> = {}
  for (const e of calendarEvents) {
    const d = new Date(e.date)
    const weekNum = getISOWeek(d)
    const key = `${d.getFullYear()}-W${String(weekNum).padStart(2, '0')}`
    if (!eventsByWeek[key]) eventsByWeek[key] = []
    eventsByWeek[key].push(e)
  }

  // プレビューも週ごとにグループ化
  const previewByWeek: Record<string, ScheduleEvent[]> = {}
  for (const e of schedulePreview) {
    const d = new Date(e.date)
    const weekNum = getISOWeek(d)
    const key = `${d.getFullYear()}-W${String(weekNum).padStart(2, '0')}`
    if (!previewByWeek[key]) previewByWeek[key] = []
    previewByWeek[key].push(e)
  }

  return (
    <div style={{ minHeight: '100svh', background: 'var(--bg)', paddingBottom: 80 }}>

      {/* ヘッダー */}
      <div style={{ padding: '20px 20px 0', display: 'flex', alignItems: 'center', gap: 12 }}>
        <button
          onClick={() => router.back()}
          style={{ fontSize: 20, color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer', lineHeight: 1 }}
        >←</button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <span style={{
              fontSize: 11, fontWeight: 700, letterSpacing: '0.08em',
              color: domainColor, background: `${domainColor}22`,
              padding: '2px 8px', borderRadius: 20,
            }}>{domainLabel}</span>
          </div>
          <h1 style={{ fontSize: 20, fontWeight: 700, color: 'var(--text)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {goal.title}
          </h1>
          {goal.deadline && (
            <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '4px 0 0' }}>目標: {goal.deadline}</p>
          )}
        </div>
      </div>

      {/* 進捗リング */}
      {hasExistingEvents && (
        <div style={{ padding: '24px 20px 0', display: 'flex', alignItems: 'center', gap: 20 }}>
          <ProgressRing rate={progress.rate} color={domainColor} />
          <div>
            <p style={{ fontSize: 28, fontWeight: 700, color: 'var(--text)', margin: 0, lineHeight: 1 }}>
              {progress.rate}<span style={{ fontSize: 16, color: 'var(--text-muted)', marginLeft: 2 }}>%</span>
            </p>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '4px 0 0' }}>
              {progress.done} / {progress.total} セッション完了
            </p>
          </div>
        </div>
      )}

      {/* エラー表示 */}
      {errorMsg && (
        <div style={{ margin: '16px 20px 0', padding: '10px 14px', background: '#ef444422', borderRadius: 10, border: '1px solid #ef444444' }}>
          <p style={{ color: '#ef4444', fontSize: 13, margin: 0 }}>{errorMsg}</p>
        </div>
      )}

      {/* 生成中 / 確認中の状態 */}
      {(pageState === 'generating' || pageState === 'confirming') && (
        <div style={{ padding: '32px 20px', textAlign: 'center' }}>
          <div style={{ width: 32, height: 32, border: '3px solid var(--border)', borderTopColor: domainColor, borderRadius: '50%', animation: 'spin 0.8s linear infinite', margin: '0 auto 12px' }} />
          <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>{statusMsg}</p>
        </div>
      )}

      {/* 完了メッセージ */}
      {pageState === 'done' && (
        <div style={{ margin: '16px 20px 0', padding: '12px 16px', background: `${domainColor}22`, borderRadius: 12, border: `1px solid ${domainColor}44` }}>
          <p style={{ color: domainColor, fontSize: 14, fontWeight: 600, margin: 0 }}>✓ {statusMsg}</p>
        </div>
      )}

      {/* スケジュール生成UI（既存イベントなしまたはready状態） */}
      {(pageState === 'ready' || pageState === 'done') && (
        <div style={{ padding: '24px 20px 0' }}>
          {!hasExistingEvents && (
            <div style={{ marginBottom: 24, padding: '20px', background: 'var(--surface-elevated)', borderRadius: 14, border: '1px solid var(--border)' }}>
              <p style={{ fontSize: 14, color: 'var(--text-muted)', marginBottom: 16, lineHeight: 1.7 }}>
                カレンダーにスケジュールが展開されていません。<br />
                AIが最適な計画を生成してカレンダーに追加します。
              </p>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                <label style={{ fontSize: 13, color: 'var(--text-muted)' }}>生成期間:</label>
                {[2, 4, 8, 12].map(w => (
                  <button
                    key={w}
                    onClick={() => setWeeks(w)}
                    style={{
                      padding: '4px 12px', borderRadius: 20, fontSize: 13, border: '1px solid',
                      borderColor: weeks === w ? domainColor : 'var(--border)',
                      background: weeks === w ? `${domainColor}22` : 'transparent',
                      color: weeks === w ? domainColor : 'var(--text-muted)',
                      cursor: 'pointer',
                    }}
                  >{w}週</button>
                ))}
              </div>
              <button
                onClick={generateSchedule}
                style={{
                  width: '100%', padding: '13px 0', borderRadius: 12, border: 'none',
                  background: domainColor, color: '#1C1205',
                  fontSize: 15, fontWeight: 700, cursor: 'pointer',
                }}
              >スケジュールを生成する</button>
            </div>
          )}

          {hasExistingEvents && (
            <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'flex-end' }}>
              <button
                onClick={() => { setPageState('ready'); generateSchedule() }}
                style={{
                  padding: '8px 16px', borderRadius: 10, border: `1px solid ${domainColor}`,
                  background: 'transparent', color: domainColor, fontSize: 13, cursor: 'pointer',
                }}
              >スケジュールを再生成</button>
            </div>
          )}

          {/* 既存の週別タイムライン */}
          {hasExistingEvents && Object.entries(eventsByWeek).slice(0, 8).map(([week, events]) => (
            <WeekBlock key={week} week={week} events={events} domainColor={domainColor} />
          ))}
        </div>
      )}

      {/* プレビュー */}
      {pageState === 'previewing' && (
        <div style={{ padding: '24px 20px 0' }}>
          {scheduleSummary && (
            <div style={{ marginBottom: 20, padding: '16px', background: 'var(--surface-elevated)', borderRadius: 12, border: '1px solid var(--border)' }}>
              <p style={{ fontSize: 14, color: 'var(--text)', lineHeight: 1.7, margin: 0 }}>{scheduleSummary.approach}</p>
              {scheduleSummary.what_changes_by_end && (
                <p style={{ fontSize: 13, color: domainColor, marginTop: 8, marginBottom: 0 }}>
                  {weeks}週後: {scheduleSummary.what_changes_by_end}
                </p>
              )}
            </div>
          )}

          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>
            {schedulePreview.length}件のセッションを生成しました。カレンダーに追加しますか？
          </p>

          {Object.entries(previewByWeek).slice(0, 6).map(([week, events]) => (
            <PreviewWeekBlock key={week} week={week} events={events} domainColor={domainColor} />
          ))}

          <div style={{ display: 'flex', gap: 12, marginTop: 24 }}>
            <button
              onClick={() => { setPageState('ready'); setSchedulePreview([]); setErrorMsg('') }}
              style={{ flex: 1, padding: '13px 0', borderRadius: 12, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: 14, cursor: 'pointer' }}
            >やり直す</button>
            <button
              onClick={confirmSchedule}
              style={{ flex: 2, padding: '13px 0', borderRadius: 12, border: 'none', background: domainColor, color: '#1C1205', fontSize: 15, fontWeight: 700, cursor: 'pointer' }}
            >カレンダーに追加する</button>
          </div>
        </div>
      )}

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  )
}

function ProgressRing({ rate, color }: { rate: number; color: string }) {
  const r = 28
  const circ = 2 * Math.PI * r
  const offset = circ - (rate / 100) * circ
  return (
    <svg width={72} height={72} viewBox="0 0 72 72" style={{ flexShrink: 0 }}>
      <circle cx={36} cy={36} r={r} fill="none" stroke="var(--border)" strokeWidth={6} />
      <circle
        cx={36} cy={36} r={r} fill="none" stroke={color} strokeWidth={6}
        strokeDasharray={circ} strokeDashoffset={offset}
        strokeLinecap="round"
        transform="rotate(-90 36 36)"
        style={{ transition: 'stroke-dashoffset 0.6s ease' }}
      />
    </svg>
  )
}

function WeekBlock({ week, events, domainColor }: { week: string; events: CalendarEvent[]; domainColor: string }) {
  const doneCount = events.filter(e => e.status === 'done').length
  return (
    <div style={{ marginBottom: 16, borderRadius: 12, border: '1px solid var(--border)', overflow: 'hidden' }}>
      <div style={{ padding: '10px 14px', background: 'var(--surface-elevated)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>{week}</span>
        <span style={{ fontSize: 12, color: doneCount === events.length ? domainColor : 'var(--text-muted)' }}>
          {doneCount}/{events.length} 完了
        </span>
      </div>
      {events.slice(0, 5).map(e => (
        <div key={e.id} style={{
          padding: '10px 14px', borderTop: '1px solid var(--border)',
          display: 'flex', gap: 12, alignItems: 'flex-start',
        }}>
          <div style={{
            width: 8, height: 8, borderRadius: '50%', flexShrink: 0, marginTop: 5,
            background: e.status === 'done' ? domainColor : 'var(--border)',
          }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.title}</p>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '2px 0 0' }}>
              {e.date} {e.start_time ? e.start_time.slice(0, 5) : ''}
              {e.detail?.action ? ` · ${e.detail.action.slice(0, 40)}` : ''}
            </p>
          </div>
        </div>
      ))}
      {events.length > 5 && (
        <div style={{ padding: '8px 14px', borderTop: '1px solid var(--border)' }}>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: 0 }}>他 {events.length - 5} 件...</p>
        </div>
      )}
    </div>
  )
}

function PreviewWeekBlock({ week, events, domainColor }: { week: string; events: ScheduleEvent[]; domainColor: string }) {
  return (
    <div style={{ marginBottom: 12, borderRadius: 12, border: `1px solid ${domainColor}44`, overflow: 'hidden' }}>
      <div style={{ padding: '10px 14px', background: `${domainColor}11`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>{week}</span>
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{events.length} セッション</span>
      </div>
      {events.slice(0, 4).map((e, i) => (
        <div key={i} style={{ padding: '10px 14px', borderTop: `1px solid ${domainColor}22`, display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <div style={{ width: 8, height: 8, borderRadius: '50%', flexShrink: 0, marginTop: 5, background: domainColor, opacity: 0.6 }} />
          <div style={{ flex: 1 }}>
            <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', margin: 0 }}>{e.title}</p>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '2px 0 0' }}>
              {e.date} {e.start_time ?? ''}
              {e.detail?.action ? ` · ${e.detail.action.slice(0, 50)}` : ''}
            </p>
          </div>
        </div>
      ))}
      {events.length > 4 && (
        <div style={{ padding: '8px 14px', borderTop: `1px solid ${domainColor}22` }}>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: 0 }}>+{events.length - 4} 件</p>
        </div>
      )}
    </div>
  )
}

function getISOWeek(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7))
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7)
}
