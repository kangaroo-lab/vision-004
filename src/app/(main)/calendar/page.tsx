'use client'
import { useState, useEffect, useCallback, useRef } from 'react'

type View = 'month' | 'day'
type EventStatus = 'pending' | 'done' | 'skipped'
type DetailJson = {
  action?: string
  material?: string
  structure_ref?: string
  type?: string
  progress?: { target?: number; unit?: string; from?: number; to?: number; session_num?: number }
}

type WeekScheduleBlock = { start: string; end: string; label: string }
type WeeklySchedule = {
  weekday: { blocks: WeekScheduleBlock[]; notes: string }
  saturday: { blocks: WeekScheduleBlock[]; notes: string }
  sunday: { blocks: WeekScheduleBlock[]; notes: string }
}

function getScheduleKey(dateStr: string): keyof WeeklySchedule {
  const dow = new Date(dateStr + 'T12:00:00').getDay()
  if (dow === 0) return 'sunday'
  if (dow === 6) return 'saturday'
  return 'weekday'
}

function getBlockAtHour(blocks: WeekScheduleBlock[], hour: number): string | null {
  for (const b of blocks) {
    const s = parseInt(b.start.slice(0, 2), 10)
    const e = parseInt(b.end.slice(0, 2), 10)
    if (b.end < b.start) {
      if (hour >= s || hour < e) return b.label
    } else {
      if (hour >= s && hour < e) return b.label
    }
  }
  return null
}
type CalEvent = {
  id: string
  title: string
  date: string
  start_time: string | null
  end_time?: string | null
  all_day: boolean
  goal_id?: string | null
  status?: EventStatus
  detail?: DetailJson | string | null
  series_id?: string | null
  recurrence_label?: string | null
}

const DOW = ['日', '月', '火', '水', '木', '金', '土']

function eventColor(title: string) {
  const palette = ['#F59E0B', '#FB923C', '#F472B6', '#4ADE80', '#60A5FA', '#A78BFA', '#FACC15']
  let h = 0
  for (const c of title) h = (h * 31 + c.charCodeAt(0)) & 0xffff
  return palette[h % palette.length]
}

function toDateStr(y: number, m: number, d: number) {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

function parseHour(t: string | null) {
  if (!t) return null
  return parseInt(t.slice(0, 2), 10)
}

function timeToMinutes(t: string | null): number {
  if (!t) return 0
  const [h, m] = t.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

function getDetail(ev: CalEvent): DetailJson | null {
  if (!ev.detail) return null
  if (typeof ev.detail === 'object') return ev.detail
  return { action: ev.detail }
}

function downloadIcs(ev: CalEvent) {
  const d = ev.date.replace(/-/g, '')
  const isAllDay = ev.all_day || !ev.start_time
  const dtStart = isAllDay ? d : `${d}T${(ev.start_time ?? '09:00').replace(':', '')}00`
  const dtEnd   = isAllDay ? d : `${d}T${(ev.end_time ?? ev.start_time ?? '10:00').replace(':', '')}00`
  const detail  = getDetail(ev)
  const desc    = [detail?.action, detail?.material].filter(Boolean).join(' / ')
  const lines   = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//OTOMO//OTOMO//JA',
    'BEGIN:VEVENT',
    `UID:${ev.id}@otomo`,
    `SUMMARY:${ev.title}`,
    isAllDay ? `DTSTART;VALUE=DATE:${d}` : `DTSTART:${dtStart}`,
    isAllDay ? `DTEND;VALUE=DATE:${d}`   : `DTEND:${dtEnd}`,
    desc ? `DESCRIPTION:${desc}` : null,
    'END:VEVENT', 'END:VCALENDAR',
  ].filter(Boolean).join('\r\n')
  const blob = new Blob([lines], { type: 'text/calendar;charset=utf-8' })
  const url  = URL.createObjectURL(blob)
  const a    = document.createElement('a')
  a.href = url; a.download = `${ev.title}.ics`; a.click()
  URL.revokeObjectURL(url)
}

// ── Event Detail Modal ──────────────────────────────────────────────────────
function EventDetailModal({ ev, onClose, onStatusChange }: {
  ev: CalEvent
  onClose: () => void
  onStatusChange: (ev: CalEvent, next: EventStatus) => void
}) {
  const detail = getDetail(ev)
  const statusLabels: Record<EventStatus, string> = { pending: '⬜ 未完了', done: '✅ 完了', skipped: '⏭ スキップ' }
  const nextStatus: Record<EventStatus, EventStatus> = { pending: 'done', done: 'skipped', skipped: 'pending' }
  const cur: EventStatus = ev.status ?? 'pending'

  return (
    <div
      onClick={e => e.target === e.currentTarget && onClose()}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 200, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
    >
      <div style={{ width: '100%', maxWidth: 560, background: 'var(--bg)', borderRadius: '24px 24px 0 0', padding: '20px 20px 36px' }}>
        <div style={{ width: 40, height: 4, borderRadius: 2, background: 'var(--border)', margin: '0 auto 16px' }} />

        <p style={{ fontSize: 18, fontWeight: 700, color: 'var(--text)', marginBottom: 4 }}>{ev.title}</p>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>
          {ev.date}{ev.start_time ? ` ${ev.start_time.slice(0, 5)}${ev.end_time ? `〜${ev.end_time.slice(0, 5)}` : ''}` : '（終日）'}
        </p>

        {detail && (
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: '14px 16px', marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {detail.action && (
              <div>
                <p style={{ fontSize: 10, color: 'var(--accent-light)', fontWeight: 600, letterSpacing: '0.1em', marginBottom: 4 }}>やること</p>
                <p style={{ fontSize: 14, color: 'var(--text)', lineHeight: 1.65, margin: 0 }}>{detail.action}</p>
              </div>
            )}
            {detail.material && (
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                <p style={{ fontSize: 10, color: 'var(--accent-light)', fontWeight: 600, letterSpacing: '0.1em', marginBottom: 4 }}>教材・ツール</p>
                <p style={{ fontSize: 13, color: 'var(--text)', margin: 0 }}>📚 {detail.material}</p>
              </div>
            )}
            {detail.progress && (detail.progress.from != null || detail.progress.target != null) && (
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                <p style={{ fontSize: 10, color: 'var(--accent-light)', fontWeight: 600, letterSpacing: '0.1em', marginBottom: 4 }}>今回の範囲</p>
                <p style={{ fontSize: 13, color: 'var(--text)', margin: 0 }}>
                  {detail.progress.from != null && detail.progress.to != null
                    ? `${detail.progress.unit ?? ''}${detail.progress.from}〜${detail.progress.to}`
                    : `${detail.progress.target}${detail.progress.unit ?? ''}`
                  }
                  {detail.progress.session_num != null
                    ? <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 6 }}>（第{detail.progress.session_num}回）</span>
                    : null}
                </p>
              </div>
            )}
          </div>
        )}

        {ev.goal_id && (
          <button
            onClick={() => onStatusChange(ev, nextStatus[cur])}
            style={{ width: '100%', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '12px 0', fontSize: 14, color: 'var(--text)', cursor: 'pointer', marginBottom: 10 }}
          >
            {statusLabels[cur]} → タップで変更
          </button>
        )}

        <button
          onClick={() => downloadIcs(ev)}
          style={{ width: '100%', background: 'var(--accent)', border: 'none', borderRadius: 14, padding: '14px 0', fontSize: 15, fontWeight: 600, color: '#1C1205', cursor: 'pointer', marginBottom: 10 }}
        >
          カレンダーアプリに追加（.ics）
        </button>

        <button
          onClick={onClose}
          style={{ width: '100%', background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 14, padding: '8px 0', cursor: 'pointer' }}
        >
          閉じる
        </button>
      </div>
    </div>
  )
}

// ── Add Event Modal ─────────────────────────────────────────────────────────
type AddEventForm = { title: string; date: string; start_time: string; end_time: string; all_day: boolean }

function AddEventModal({ defaultDate, onClose, onSaved }: {
  defaultDate: string
  onClose: () => void
  onSaved: (ev: CalEvent) => void
}) {
  const [form, setForm] = useState<AddEventForm>({ title: '', date: defaultDate, start_time: '09:00', end_time: '10:00', all_day: false })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.title.trim()) { setError('タイトルを入力してください'); return }
    setSaving(true); setError(null)
    try {
      const body: Record<string, unknown> = { title: form.title.trim(), date: form.date, all_day: form.all_day }
      if (!form.all_day) { body.start_time = form.start_time; body.end_time = form.end_time }
      const res = await fetch('/api/v1/calendar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      if (!res.ok) throw new Error()
      const data = await res.json()
      onSaved(data.event)
    } catch { setError('保存に失敗しました') }
    finally { setSaving(false) }
  }

  const inputStyle = { width: '100%', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '12px 14px', fontSize: 15, color: 'var(--text)', outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box' as const }

  return (
    <div onClick={e => e.target === e.currentTarget && onClose()} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 100, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: 560, background: 'var(--bg)', borderRadius: '24px 24px 0 0', padding: '28px 20px 36px' }}>
        <div style={{ width: 40, height: 4, borderRadius: 2, background: 'var(--border)', margin: '0 auto 20px' }} />
        <p style={{ fontSize: 16, fontWeight: 600, color: 'var(--text)', marginBottom: 20 }}>予定を追加</p>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={{ fontSize: 11, color: 'var(--text-muted)', display: 'block', marginBottom: 5 }}>タイトル</label>
            <input type="text" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="ジム・英語学習・..." autoFocus style={inputStyle} />
          </div>
          <div>
            <label style={{ fontSize: 11, color: 'var(--text-muted)', display: 'block', marginBottom: 5 }}>日付</label>
            <input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} style={inputStyle} />
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
            <div onClick={() => setForm(f => ({ ...f, all_day: !f.all_day }))} style={{ width: 44, height: 24, borderRadius: 12, background: form.all_day ? 'var(--accent)' : 'var(--border)', position: 'relative', transition: 'background 0.2s', flexShrink: 0 }}>
              <div style={{ position: 'absolute', top: 3, left: form.all_day ? 23 : 3, width: 18, height: 18, borderRadius: '50%', background: form.all_day ? '#1C1205' : 'var(--bg)', transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }} />
            </div>
            <span style={{ fontSize: 14, color: 'var(--text)' }}>終日</span>
          </label>
          {!form.all_day && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label style={{ fontSize: 11, color: 'var(--text-muted)', display: 'block', marginBottom: 5 }}>開始</label>
                <input type="time" value={form.start_time} onChange={e => setForm(f => ({ ...f, start_time: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={{ fontSize: 11, color: 'var(--text-muted)', display: 'block', marginBottom: 5 }}>終了</label>
                <input type="time" value={form.end_time} onChange={e => setForm(f => ({ ...f, end_time: e.target.value }))} style={inputStyle} />
              </div>
            </div>
          )}
          {error && <p style={{ fontSize: 13, color: '#ef4444', textAlign: 'center' }}>{error}</p>}
          <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
            <button type="button" onClick={onClose} style={{ flex: 1, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: '14px 0', fontSize: 15, color: 'var(--text-muted)', cursor: 'pointer' }}>キャンセル</button>
            <button type="submit" disabled={saving || !form.title.trim()} style={{ flex: 2, background: saving || !form.title.trim() ? 'var(--border)' : 'var(--accent)', border: 'none', borderRadius: 14, padding: '14px 0', fontSize: 15, fontWeight: 600, color: '#1C1205', cursor: saving || !form.title.trim() ? 'not-allowed' : 'pointer' }}>
              {saving ? '保存中...' : '追加する'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ── Main Page ───────────────────────────────────────────────────────────────
export default function CalendarPage() {
  const now = new Date()
  const [view, setView] = useState<View>('month')
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth())
  const [selectedDay, setSelectedDay] = useState(now.getDate())
  const [focusDay, setFocusDay] = useState(now.getDate()) // month view: which day is shown in bottom panel
  const [events, setEvents] = useState<CalEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [showAddModal, setShowAddModal] = useState(false)
  const [selectedEvent, setSelectedEvent] = useState<CalEvent | null>(null)
  const [weeklySchedule, setWeeklySchedule] = useState<WeeklySchedule | null>(null)
  const dayViewRef = useRef<HTMLDivElement>(null)

  const todayStr = toDateStr(now.getFullYear(), now.getMonth(), now.getDate())
  const currentHour = now.getHours()

  const loadEvents = useCallback(async (y: number, m: number) => {
    setLoading(true)
    const from = toDateStr(y, m, 1)
    const lastDay = new Date(y, m + 1, 0).getDate()
    const to = toDateStr(y, m, lastDay)
    try {
      const res = await fetch(`/api/v1/calendar?from=${from}&to=${to}`)
      if (!res.ok) return
      const data = await res.json()
      setEvents(data.events ?? [])
    } finally { setLoading(false) }
  }, [])

  useEffect(() => { loadEvents(year, month) }, [year, month, loadEvents])

  useEffect(() => {
    fetch('/api/v1/me/schedule')
      .then(r => r.json())
      .then(d => { if (d.weekly_schedule) setWeeklySchedule(d.weekly_schedule) })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (view !== 'day' || !dayViewRef.current) return
    const HOUR_H = 60
    const scrollTo = isToday
      ? Math.max(0, now.getHours() * HOUR_H - 60)
      : 7 * HOUR_H
    dayViewRef.current.scrollTop = scrollTo
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, year, month, selectedDay])

  const prevMonth = () => { if (month === 0) { setYear(y => y - 1); setMonth(11) } else setMonth(m => m - 1) }
  const nextMonth = () => { if (month === 11) { setYear(y => y + 1); setMonth(0) } else setMonth(m => m + 1) }
  const prevDay = () => {
    if (selectedDay > 1) { setSelectedDay(d => d - 1) }
    else if (month === 0) { setYear(y => y - 1); setMonth(11); setSelectedDay(31) }
    else { setMonth(m => m - 1); setSelectedDay(new Date(year, month, 0).getDate()) }
  }
  const nextDay = () => {
    const last = new Date(year, month + 1, 0).getDate()
    if (selectedDay < last) { setSelectedDay(d => d + 1) }
    else if (month === 11) { setYear(y => y + 1); setMonth(0); setSelectedDay(1) }
    else { setMonth(m => m + 1); setSelectedDay(1) }
  }
  const goToToday = () => { setYear(now.getFullYear()); setMonth(now.getMonth()); setSelectedDay(now.getDate()); setFocusDay(now.getDate()); setView('day') }
  const goToDay = (day: number) => { setSelectedDay(day); setView('day') }
  const focusOnDay = (day: number) => { setFocusDay(day) }
  const handleEventSaved = (ev: CalEvent) => { setEvents(prev => [...prev, ev]); setShowAddModal(false) }
  const handleStatusChange = async (ev: CalEvent, next: EventStatus) => {
    setEvents(prev => prev.map(e => e.id === ev.id ? { ...e, status: next } : e))
    setSelectedEvent(prev => prev?.id === ev.id ? { ...prev, status: next } : prev)
    await fetch(`/api/v1/calendar/${ev.id}/status`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: next }) })
  }

  const firstDOW = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const calDays: (number | null)[] = [...Array(firstDOW).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)]

  const monthEventsMap: Record<number, CalEvent[]> = {}
  for (const ev of events) {
    const d = parseInt(ev.date.slice(8, 10), 10)
    if (!monthEventsMap[d]) monthEventsMap[d] = []
    monthEventsMap[d].push(ev)
  }

  const selectedDateStr = toDateStr(year, month, selectedDay)
  const dayEvents = events.filter(ev => ev.date === selectedDateStr)
  const allDayEvents = dayEvents.filter(ev => ev.all_day)
  const timedEvents = dayEvents.filter(ev => !ev.all_day && ev.start_time)
  const slotMap: Record<number, CalEvent[]> = {}
  for (const ev of timedEvents) {
    const h = parseHour(ev.start_time)
    if (h !== null) { if (!slotMap[h]) slotMap[h] = []; slotMap[h].push(ev) }
  }

  const isToday = selectedDateStr === todayStr
  const todayDay = now.getDate()
  const isCurrentMonth = year === now.getFullYear() && month === now.getMonth()

  // ── Timeline (day view) ──────────────────────────────────────────────────
  const HOUR_H = 60 // px per hour = 1px per minute
  const currentTotalMin = now.getHours() * 60 + now.getMinutes()
  const schedKey = getScheduleKey(selectedDateStr)
  const rawSchedBlocks = weeklySchedule?.[schedKey]?.blocks ?? []
  const schedItems: { topMin: number; durMin: number; label: string }[] = []
  for (const b of rawSchedBlocks) {
    const s = timeToMinutes(b.start)
    const e = timeToMinutes(b.end)
    if (b.end < b.start) {
      schedItems.push({ topMin: s, durMin: 24 * 60 - s, label: b.label })
      if (e > 0) schedItems.push({ topMin: 0, durMin: e, label: b.label })
    } else {
      schedItems.push({ topMin: s, durMin: Math.max(e - s, 0), label: b.label })
    }
  }

  return (
    <div style={{ ...(view === 'day' ? { height: '100%' } : { minHeight: '100%' }), background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>

      {/* ヘッダー */}
      <div className="sticky-header" style={{ flexShrink: 0, padding: '14px 16px 10px', borderBottom: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <button onClick={view === 'day' ? prevDay : prevMonth} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 22, cursor: 'pointer', padding: '0 6px', lineHeight: 1 }}>‹</button>
            <p style={{ fontSize: 17, fontWeight: 600, color: 'var(--text)' }}>
              {view === 'day' ? `${month + 1}月${selectedDay}日（${DOW[new Date(year, month, selectedDay).getDay()]}）` : `${year}年 ${month + 1}月`}
            </p>
            <button onClick={view === 'day' ? nextDay : nextMonth} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 22, cursor: 'pointer', padding: '0 6px', lineHeight: 1 }}>›</button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button onClick={() => setShowAddModal(true)} style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--accent)', border: 'none', color: '#1C1205', fontSize: 20, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1 }}>+</button>
            <button onClick={goToToday} style={{ background: 'var(--surface-elevated)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 10, padding: '5px 12px', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>今日</button>
          </div>
        </div>

        <div style={{ display: 'flex', background: 'var(--surface-elevated)', borderRadius: 10, padding: 3 }}>
          {(['month', 'day'] as View[]).map(v => (
            <button key={v} onClick={() => setView(v)} style={{ flex: 1, background: view === v ? 'var(--surface)' : 'transparent', border: 'none', borderRadius: 8, padding: '7px 0', fontSize: 13, fontWeight: view === v ? 600 : 400, color: view === v ? 'var(--accent-light)' : 'var(--text-muted)', cursor: 'pointer', boxShadow: view === v ? '0 1px 4px rgba(0,0,0,0.08)' : 'none', transition: 'all 0.15s' }}>
              {v === 'month' ? '月' : '日'}
            </button>
          ))}
        </div>

        {view === 'day' && (
          <div style={{ marginTop: 12 }}>
            {allDayEvents.length > 0 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {allDayEvents.map(ev => {
                  const color = eventColor(ev.title)
                  return (
                    <div key={ev.id} onClick={() => setSelectedEvent(ev)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: color + '18', border: `1px solid ${color}55`, borderRadius: 8, padding: '5px 10px', cursor: 'pointer' }}>
                      <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>終日</span>
                      <span style={{ fontSize: 13, color: 'var(--text)', fontWeight: 500 }}>{ev.title}</span>
                    </div>
                  )
                })}
              </div>
            ) : (
              <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>終日予定なし</p>
            )}
          </div>
        )}
      </div>

      {/* MONTH VIEW */}
      {view === 'month' && (
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>

          {/* Calendar grid */}
          <div style={{ padding: '8px 8px 0' }}>
            {/* DOW header */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', marginBottom: 4 }}>
              {DOW.map((d, i) => (
                <div key={d} style={{ textAlign: 'center', fontSize: 10, color: i === 0 ? '#F87171' : i === 6 ? '#60A5FA' : 'var(--text-muted)', padding: '2px 0', fontWeight: 600, letterSpacing: '0.05em' }}>{d}</div>
              ))}
            </div>

            {/* Day cells */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden' }}>
              {calDays.map((day, i) => {
                const colIndex = i % 7
                const isT = isCurrentMonth && day === todayDay
                const isFocused = day === focusDay
                const dayEvts = day ? (monthEventsMap[day] || []) : []
                const MAX_CHIPS = 2
                const overflow = dayEvts.length - MAX_CHIPS

                return (
                  <div
                    key={i}
                    onClick={() => day && focusOnDay(day)}
                    onDoubleClick={() => day && goToDay(day)}
                    style={{
                      minHeight: 72,
                      padding: '5px 3px 4px',
                      cursor: day ? 'pointer' : 'default',
                      background: isFocused && day ? 'rgba(255,255,255,0.04)' : 'transparent',
                      borderRight: colIndex < 6 ? '1px solid var(--border)' : 'none',
                      borderBottom: i < calDays.length - 7 ? '1px solid var(--border)' : 'none',
                      boxSizing: 'border-box' as const,
                    }}
                  >
                    {day !== null && (
                      <>
                        {/* Day number */}
                        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 3 }}>
                          <div style={{
                            width: 24, height: 24, borderRadius: '50%',
                            background: isT ? 'var(--accent)' : isFocused ? 'rgba(255,255,255,0.12)' : 'transparent',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: 11, fontWeight: isT ? 700 : isFocused ? 600 : 400,
                            color: isT ? '#1C1205' : colIndex === 0 ? '#F87171' : colIndex === 6 ? '#60A5FA' : 'var(--text)',
                          }}>{day}</div>
                        </div>

                        {/* Event chips */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                          {dayEvts.slice(0, MAX_CHIPS).map(ev => {
                            const isMil = (ev.detail && typeof ev.detail === 'object' && (ev.detail as DetailJson).type === 'milestone')
                            const colorHex = isMil ? '#A78BFA' : ev.goal_id ? '#F59E0B' : eventColor(ev.title)
                            return (
                              <div key={ev.id} style={{
                                background: colorHex + '30',
                                borderLeft: `2px solid ${colorHex}`,
                                borderRadius: '0 3px 3px 0',
                                padding: '1px 3px',
                                fontSize: 9,
                                color: 'var(--text)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                                lineHeight: 1.5,
                                opacity: ev.status === 'skipped' ? 0.4 : ev.status === 'done' ? 0.6 : 1,
                              }}>
                                {ev.title}
                              </div>
                            )
                          })}
                          {overflow > 0 && (
                            <div style={{ fontSize: 9, color: 'var(--text-muted)', paddingLeft: 4, lineHeight: 1.5 }}>+{overflow}</div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          {/* Bottom panel: focused day's schedule */}
          <div style={{ flex: 1, overflowY: 'auto', minHeight: 0, padding: '12px 16px 24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>
                {month + 1}月{focusDay}日（{DOW[new Date(year, month, focusDay).getDay()]}）
              </p>
              <button
                onClick={() => goToDay(focusDay)}
                style={{ background: 'none', border: '1px solid var(--border)', borderRadius: 8, padding: '4px 10px', fontSize: 11, color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                日ビューで見る →
              </button>
            </div>

            {loading ? (
              <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>読み込み中...</p>
            ) : (monthEventsMap[focusDay] || []).length === 0 ? (
              <div style={{ textAlign: 'center', paddingTop: 20 }}>
                <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>予定なし</p>
              </div>
            ) : [...(monthEventsMap[focusDay] || [])].sort((a, b) => (a.start_time ?? '').localeCompare(b.start_time ?? '')).map(ev => {
              const isMil = (ev.detail && typeof ev.detail === 'object' && (ev.detail as DetailJson).type === 'milestone')
              const color = isMil ? '#A78BFA' : ev.goal_id ? '#F59E0B' : eventColor(ev.title)
              return (
                <div key={ev.id} onClick={() => setSelectedEvent(ev)} style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '11px 14px', marginBottom: 6, cursor: 'pointer' }}>
                  <div style={{ width: 3, height: 32, borderRadius: 2, background: color, flexShrink: 0 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 13, color: ev.status === 'done' ? 'var(--text-muted)' : 'var(--text)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: ev.status === 'done' ? 'line-through' : 'none' }}>{ev.title}</p>
                    {ev.start_time && <p style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 1 }}>{ev.start_time.slice(0, 5)}{ev.end_time ? `〜${ev.end_time.slice(0, 5)}` : ''}</p>}
                  </div>
                  <span style={{ fontSize: 13, color: 'var(--text-muted)', flexShrink: 0 }}>
                    {ev.status === 'done' ? '✅' : ev.status === 'skipped' ? '⏭' : '›'}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* DAY VIEW — timeline */}
      {view === 'day' && (
        <div ref={dayViewRef} style={{ flex: 1, overflowY: 'auto', minHeight: 0 }}>

          {/* All-day / milestone events */}
          {allDayEvents.length > 0 && (
            <div style={{ padding: '6px 8px 6px 52px', borderBottom: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 3 }}>
              {allDayEvents.map(ev => {
                const isMil = getDetail(ev)?.type === 'milestone'
                const color = isMil ? '#A78BFA' : ev.goal_id ? '#F59E0B' : eventColor(ev.title)
                return (
                  <div key={ev.id} onClick={() => setSelectedEvent(ev)}
                    style={{ background: color + '22', borderLeft: `3px solid ${color}`, borderRadius: '0 6px 6px 0', padding: '4px 10px', cursor: 'pointer' }}>
                    <p style={{ fontSize: 12, color: 'var(--text)', margin: 0 }}>{ev.title}</p>
                  </div>
                )
              })}
            </div>
          )}

          {/* Positioned timeline */}
          <div style={{ position: 'relative', height: HOUR_H * 24, marginBottom: 60 }}>

            {/* Hour lines + labels */}
            {Array.from({ length: 25 }, (_, i) => {
              const isCurHour = isToday && i === now.getHours()
              return (
                <div key={i} style={{ position: 'absolute', top: i * HOUR_H, left: 0, right: 0, pointerEvents: 'none' }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start' }}>
                    <span style={{ width: 44, fontSize: 10, color: isCurHour ? '#EF4444' : 'var(--text-muted)', textAlign: 'right', paddingRight: 8, flexShrink: 0, lineHeight: 1, fontWeight: isCurHour ? 700 : 400 }}>
                      {i < 24 ? `${String(i).padStart(2, '0')}:00` : ''}
                    </span>
                    <div style={{ flex: 1, borderTop: `1px solid ${isCurHour ? '#EF444440' : 'var(--border)'}` }} />
                  </div>
                  {/* 30-min dashed guide */}
                  {i < 24 && (
                    <div style={{ position: 'absolute', top: HOUR_H / 2, left: 44, right: 0, borderTop: '1px dashed rgba(255,255,255,0.05)' }} />
                  )}
                </div>
              )
            })}

            {/* Current time indicator */}
            {isToday && (
              <div style={{ position: 'absolute', top: currentTotalMin, left: 40, right: 0, height: 2, background: '#EF4444', zIndex: 30, pointerEvents: 'none' }}>
                <div style={{ position: 'absolute', left: -4, top: -3, width: 8, height: 8, borderRadius: '50%', background: '#EF4444' }} />
              </div>
            )}

            {/* Weekly schedule blocks (grey background) */}
            {schedItems.map((item, idx) => (
              <div key={`sch-${idx}`} style={{
                position: 'absolute',
                top: item.topMin,
                left: 48, right: 6,
                height: Math.max(item.durMin, 10),
                background: 'rgba(100,116,139,0.1)',
                border: '1px solid rgba(100,116,139,0.2)',
                borderRadius: 6,
                padding: item.durMin >= 24 ? '3px 8px' : 0,
                overflow: 'hidden',
                zIndex: 1,
                pointerEvents: 'none',
              }}>
                {item.durMin >= 24 && (
                  <p style={{ fontSize: 10, color: 'rgba(148,163,184,0.6)', margin: 0, lineHeight: 1.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {item.label}
                  </p>
                )}
              </div>
            ))}

            {/* Calendar events (positioned by time) */}
            {timedEvents.map(ev => {
              const startMin = timeToMinutes(ev.start_time)
              const endMin   = ev.end_time ? timeToMinutes(ev.end_time) : startMin + 30
              const durMin   = Math.max(endMin - startMin, 15)
              const isMil    = getDetail(ev)?.type === 'milestone'
              const colorHex = isMil ? '#A78BFA' : ev.goal_id ? '#F59E0B' : eventColor(ev.title)
              const detail   = getDetail(ev)
              const statusIcon = ev.status === 'done' ? '✅' : ev.status === 'skipped' ? '⏭' : null
              return (
                <div key={ev.id} onClick={() => setSelectedEvent(ev)} style={{
                  position: 'absolute',
                  top: startMin,
                  left: 52, right: 4,
                  height: Math.max(durMin, 28),
                  background: colorHex + '25',
                  borderLeft: `3px solid ${colorHex}`,
                  borderRadius: '0 8px 8px 0',
                  padding: '3px 8px',
                  overflow: 'hidden',
                  cursor: 'pointer',
                  zIndex: 10,
                  boxShadow: '0 1px 4px rgba(0,0,0,0.2)',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                    <p style={{ fontSize: durMin >= 30 ? 12 : 11, fontWeight: 600, color: ev.status === 'done' ? 'var(--text-muted)' : 'var(--text)', margin: 0, lineHeight: 1.3, textDecoration: ev.status === 'done' ? 'line-through' : 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {ev.title}
                    </p>
                    {statusIcon && <span style={{ fontSize: 11, flexShrink: 0 }}>{statusIcon}</span>}
                  </div>
                  {durMin >= 30 && ev.start_time && (
                    <p style={{ fontSize: 10, color: colorHex + 'CC', margin: '1px 0 0' }}>
                      {ev.start_time.slice(0, 5)}{ev.end_time ? `〜${ev.end_time.slice(0, 5)}` : ''}
                    </p>
                  )}
                  {durMin >= 45 && detail?.action && ev.status !== 'done' && (
                    <p style={{ fontSize: 10, color: 'var(--text-muted)', margin: '2px 0 0', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' as const }}>
                      {detail.action}
                    </p>
                  )}
                  {durMin >= 45 && detail?.progress?.from != null && (
                    <p style={{ fontSize: 10, color: colorHex, margin: '1px 0 0' }}>
                      {detail.progress.unit}{detail.progress.from}〜{detail.progress.to}
                      {detail.progress.session_num != null ? `（第${detail.progress.session_num}回）` : ''}
                    </p>
                  )}
                  {durMin >= 45 && detail?.material && (
                    <p style={{ fontSize: 10, color: colorHex + 'AA', margin: '1px 0 0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      📚 {detail.material}
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {showAddModal && <AddEventModal defaultDate={toDateStr(year, month, selectedDay)} onClose={() => setShowAddModal(false)} onSaved={handleEventSaved} />}
      {selectedEvent && <EventDetailModal ev={selectedEvent} onClose={() => setSelectedEvent(null)} onStatusChange={handleStatusChange} />}
    </div>
  )
}
