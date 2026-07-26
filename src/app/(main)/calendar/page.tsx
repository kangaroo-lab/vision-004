'use client'
import { useState, useEffect, useCallback } from 'react'

type View = 'month' | 'day'
type CalEvent = { id: string; title: string; date: string; start_time: string | null; all_day: boolean }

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

type AddEventForm = {
  title: string
  date: string
  start_time: string
  end_time: string
  all_day: boolean
}

function AddEventModal({ defaultDate, onClose, onSaved }: {
  defaultDate: string
  onClose: () => void
  onSaved: (ev: CalEvent) => void
}) {
  const [form, setForm] = useState<AddEventForm>({
    title: '',
    date: defaultDate,
    start_time: '09:00',
    end_time: '10:00',
    all_day: false,
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.title.trim()) { setError('タイトルを入力してください'); return }
    setSaving(true)
    setError(null)
    try {
      const body: Record<string, unknown> = {
        title: form.title.trim(),
        date: form.date,
        all_day: form.all_day,
      }
      if (!form.all_day) {
        body.start_time = form.start_time
        body.end_time = form.end_time
      }
      const res = await fetch('/api/v1/calendar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) throw new Error()
      const data = await res.json()
      onSaved(data.event)
    } catch {
      setError('保存に失敗しました')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      onClick={e => e.target === e.currentTarget && onClose()}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 100, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
    >
      <div style={{ width: '100%', maxWidth: 560, background: 'var(--bg)', borderRadius: '24px 24px 0 0', padding: '28px 20px 36px' }}>
        <div style={{ width: 40, height: 4, borderRadius: 2, background: 'var(--border)', margin: '0 auto 20px' }} />
        <p style={{ fontSize: 16, fontWeight: 600, color: 'var(--text)', marginBottom: 20 }}>予定を追加</p>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

          <div>
            <label style={{ fontSize: 11, color: 'var(--text-muted)', display: 'block', marginBottom: 5 }}>タイトル</label>
            <input
              type="text"
              value={form.title}
              onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
              placeholder="ジム・英語学習・..."
              autoFocus
              style={{ width: '100%', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '12px 14px', fontSize: 15, color: 'var(--text)', outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box' }}
            />
          </div>

          <div>
            <label style={{ fontSize: 11, color: 'var(--text-muted)', display: 'block', marginBottom: 5 }}>日付</label>
            <input
              type="date"
              value={form.date}
              onChange={e => setForm(f => ({ ...f, date: e.target.value }))}
              style={{ width: '100%', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '12px 14px', fontSize: 15, color: 'var(--text)', outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box' }}
            />
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
            <div
              onClick={() => setForm(f => ({ ...f, all_day: !f.all_day }))}
              style={{ width: 44, height: 24, borderRadius: 12, background: form.all_day ? 'var(--accent)' : 'var(--border)', position: 'relative', transition: 'background 0.2s', flexShrink: 0 }}
            >
              <div style={{ position: 'absolute', top: 3, left: form.all_day ? 23 : 3, width: 18, height: 18, borderRadius: '50%', background: form.all_day ? '#1C1205' : 'var(--bg)', transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }} />
            </div>
            <span style={{ fontSize: 14, color: 'var(--text)' }}>終日</span>
          </label>

          {!form.all_day && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label style={{ fontSize: 11, color: 'var(--text-muted)', display: 'block', marginBottom: 5 }}>開始時刻</label>
                <input
                  type="time"
                  value={form.start_time}
                  onChange={e => setForm(f => ({ ...f, start_time: e.target.value }))}
                  style={{ width: '100%', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '12px 14px', fontSize: 15, color: 'var(--text)', outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box' }}
                />
              </div>
              <div>
                <label style={{ fontSize: 11, color: 'var(--text-muted)', display: 'block', marginBottom: 5 }}>終了時刻</label>
                <input
                  type="time"
                  value={form.end_time}
                  onChange={e => setForm(f => ({ ...f, end_time: e.target.value }))}
                  style={{ width: '100%', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '12px 14px', fontSize: 15, color: 'var(--text)', outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box' }}
                />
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

export default function CalendarPage() {
  const now = new Date()
  const [view, setView] = useState<View>('month')
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth()) // 0-indexed
  const [selectedDay, setSelectedDay] = useState(now.getDate())
  const [events, setEvents] = useState<CalEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [showAddModal, setShowAddModal] = useState(false)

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
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadEvents(year, month) }, [year, month, loadEvents])

  const prevMonth = () => {
    if (month === 0) { setYear(y => y - 1); setMonth(11) }
    else setMonth(m => m - 1)
  }
  const nextMonth = () => {
    if (month === 11) { setYear(y => y + 1); setMonth(0) }
    else setMonth(m => m + 1)
  }
  const goToToday = () => {
    setYear(now.getFullYear()); setMonth(now.getMonth()); setSelectedDay(now.getDate()); setView('day')
  }
  const goToDay = (day: number) => { setSelectedDay(day); setView('day') }

  const handleEventSaved = (ev: CalEvent) => {
    setEvents(prev => [...prev, ev])
    setShowAddModal(false)
  }

  // Build calendar grid
  const firstDOW = new Date(year, month, 1).getDay() // 0=Sun
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const calDays: (number | null)[] = [
    ...Array(firstDOW).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ]

  // Build event maps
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

  const addDefaultDate = toDateStr(year, month, selectedDay)

  return (
    <div style={{ ...(view === 'day' ? { height: '100%' } : { minHeight: '100%' }), background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>

      <div className="sticky-header" style={{ flexShrink: 0, padding: '14px 16px 10px', borderBottom: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <button onClick={prevMonth} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 22, cursor: 'pointer', padding: '0 6px', lineHeight: 1 }}>‹</button>
            <p style={{ fontSize: 17, fontWeight: 600, color: 'var(--text)' }}>{year}年 {month + 1}月</p>
            <button onClick={nextMonth} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 22, cursor: 'pointer', padding: '0 6px', lineHeight: 1 }}>›</button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button onClick={() => setShowAddModal(true)} style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--accent)', border: 'none', color: '#1C1205', fontSize: 20, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1 }}>+</button>
            <button onClick={goToToday} style={{ background: 'var(--surface-elevated)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 10, padding: '5px 12px', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>今日</button>
          </div>
        </div>

        <div style={{ display: 'flex', background: 'var(--surface-elevated)', borderRadius: 10, padding: 3 }}>
          {(['month', 'day'] as View[]).map(v => (
            <button key={v} onClick={() => setView(v)} style={{
              flex: 1, background: view === v ? 'var(--surface)' : 'transparent', border: 'none',
              borderRadius: 8, padding: '7px 0', fontSize: 13,
              fontWeight: view === v ? 600 : 400,
              color: view === v ? 'var(--accent-light)' : 'var(--text-muted)',
              cursor: 'pointer',
              boxShadow: view === v ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
              transition: 'all 0.15s',
            }}>
              {v === 'month' ? '月' : '日'}
            </button>
          ))}
        </div>

        {view === 'day' && (
          <div style={{ marginTop: 12 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 6 }}>
              <p style={{ fontSize: 20, fontWeight: 700, color: 'var(--text)' }}>{month + 1}月{selectedDay}日</p>
              <span style={{ fontSize: 14, color: 'var(--text-muted)' }}>（{DOW[new Date(year, month, selectedDay).getDay()]}）</span>
            </div>
            {allDayEvents.length > 0 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {allDayEvents.map(ev => {
                  const color = eventColor(ev.title)
                  return (
                    <div key={ev.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: color + '18', border: `1px solid ${color}55`, borderRadius: 8, padding: '5px 10px' }}>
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
        <div style={{ padding: '12px 16px 24px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', marginBottom: 6 }}>
            {DOW.map((d, i) => (
              <div key={d} style={{ textAlign: 'center', fontSize: 11, color: i === 0 ? '#F87171' : i === 6 ? '#60A5FA' : 'var(--text-muted)', padding: '4px 0' }}>{d}</div>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '2px 0' }}>
            {calDays.map((day, i) => {
              const colIndex = i % 7
              const isT = isCurrentMonth && day === todayDay
              return (
                <div key={i} style={{ minHeight: 52, padding: '4px 2px', cursor: day ? 'pointer' : 'default' }} onClick={() => day && goToDay(day)}>
                  {day !== null && (
                    <>
                      <div style={{ width: 28, height: 28, borderRadius: '50%', background: isT ? 'var(--accent)' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 2px', fontSize: 13, fontWeight: isT ? 700 : 400, color: isT ? '#1C1205' : colIndex === 0 ? '#F87171' : colIndex === 6 ? '#60A5FA' : 'var(--text)' }}>{day}</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 1, alignItems: 'center' }}>
                        {(monthEventsMap[day] || []).slice(0, 3).map((ev) => (
                          <div key={ev.id} style={{ width: '90%', height: 4, borderRadius: 2, background: eventColor(ev.title) }} />
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )
            })}
          </div>

          <div style={{ marginTop: 16 }}>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 8 }}>今日のスケジュール</p>
            {loading ? (
              <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>読み込み中...</p>
            ) : (monthEventsMap[isCurrentMonth ? todayDay : selectedDay] || []).length === 0 ? (
              <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>予定なし</p>
            ) : (monthEventsMap[isCurrentMonth ? todayDay : selectedDay] || []).map(ev => {
              const color = eventColor(ev.title)
              return (
                <div key={ev.id} style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '12px 14px', marginBottom: 8 }}>
                  <div style={{ width: 4, height: 36, borderRadius: 2, background: color, flexShrink: 0 }} />
                  <div>
                    <p style={{ fontSize: 14, color: 'var(--text)', margin: 0 }}>{ev.title}</p>
                    {ev.start_time && <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{ev.start_time.slice(0, 5)}</p>}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* DAY VIEW */}
      {view === 'day' && (
        <div style={{ flex: 1, overflowY: 'auto', minHeight: 0 }}>
          <div style={{ height: 28 }} />
          {Array.from({ length: 24 }, (_, i) => {
            const h = String(i).padStart(2, '0')
            const slot = slotMap[i] ?? []
            const isCurrent = isToday && i === currentHour
            return (
              <div key={i} style={{ display: 'flex', minHeight: 56 }}>
                <div style={{ width: 60, flexShrink: 0, paddingRight: 10, textAlign: 'right', marginTop: -9 }}>
                  <span style={{ fontSize: 11, lineHeight: 1, color: isCurrent ? 'var(--accent)' : 'var(--text-muted)', fontWeight: isCurrent ? 600 : 400 }}>{h}:00</span>
                </div>
                <div style={{ flex: 1, borderTop: `1px solid ${isCurrent ? 'var(--accent)' : 'var(--border)'}`, paddingTop: 6, paddingRight: 16, position: 'relative' }}>
                  {isCurrent && <div style={{ position: 'absolute', top: -4, left: -4, width: 8, height: 8, borderRadius: '50%', background: 'var(--accent)' }} />}
                  {slot.map(ev => {
                    const color = eventColor(ev.title)
                    return (
                      <div key={ev.id} style={{ background: color + '18', borderLeft: `3px solid ${color}`, borderRadius: '0 10px 10px 0', padding: '7px 12px', marginBottom: 2 }}>
                        <p style={{ fontSize: 13, fontWeight: 500, color: 'var(--text)', margin: 0 }}>{ev.title}</p>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
          <div style={{ height: 40 }} />
        </div>
      )}

      {showAddModal && (
        <AddEventModal
          defaultDate={addDefaultDate}
          onClose={() => setShowAddModal(false)}
          onSaved={handleEventSaved}
        />
      )}
    </div>
  )
}
