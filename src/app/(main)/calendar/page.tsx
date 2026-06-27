'use client'
import { useState } from 'react'

type View = 'month' | 'day'

const DOW = ['日', '月', '火', '水', '木', '金', '土']
const today = 26
// June 2026: day % 7 → 0=Sun,1=Mon,...,5=Fri ✓
const getDOW = (day: number) => DOW[day % 7]

const calDays: (number | null)[] = [null, ...Array.from({ length: 30 }, (_, i) => i + 1)]

const monthEvents: Record<number, { label: string; color: string }[]> = {
  23: [{ label: 'VISION設計', color: '#F59E0B' }],
  24: [{ label: '胸トレ', color: '#FB923C' }],
  26: [{ label: '有給', color: '#4ADE80' }, { label: '筋トレ', color: '#FB923C' }],
  28: [{ label: 'YouTube公開', color: '#F472B6' }],
  29: [{ label: '週次レビュー', color: '#F59E0B' }],
  30: [{ label: 'W杯 25:30', color: '#FACC15' }],
}

const allDayEvents: Record<number, { label: string; color: string }> = {
  26: { label: '有給休暇', color: '#4ADE80' },
}

const slotEvents: Record<number, { label: string; color: string }> = {
  10: { label: 'VISION-004 モック', color: '#F59E0B' },
  15: { label: '筋トレ', color: '#FB923C' },
  17: { label: 'サウナ', color: '#60A5FA' },
}

const CURRENT_HOUR = 16

export default function CalendarPage() {
  const [view, setView] = useState<View>('month')
  const [selectedDay, setSelectedDay] = useState(today)
  const goToDay = (day: number) => {
    setSelectedDay(day)
    setView('day')
  }

  const allDay = allDayEvents[selectedDay]

  return (
    <div style={{
      ...(view === 'day' ? { height: '100%' } : { minHeight: '100%' }),
      background: 'var(--bg)', display: 'flex', flexDirection: 'column',
    }}>

      {/* ── sticky header ── */}
      <div className="sticky-header" style={{ flexShrink: 0, padding: '14px 16px 10px', borderBottom: '1px solid var(--border)' }}>

        {/* month nav + today button */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <button style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 22, cursor: 'pointer', padding: '0 6px', lineHeight: 1 }}>‹</button>
            <p style={{ fontSize: 17, fontWeight: 600, color: 'var(--text)' }}>2026年 6月</p>
            <button style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 22, cursor: 'pointer', padding: '0 6px', lineHeight: 1 }}>›</button>
          </div>
          <button
            onClick={() => goToDay(today)}
            style={{ background: 'var(--accent)', color: '#1C1205', border: 'none', borderRadius: 10, padding: '5px 12px', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
          >
            今日
          </button>
        </div>

        {/* view toggle */}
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

        {/* day subheader — shown only in day view, all-day collapses on scroll */}
        {view === 'day' && (
          <div style={{ marginTop: 12 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 6 }}>
              <p style={{ fontSize: 20, fontWeight: 700, color: 'var(--text)' }}>
                6月{selectedDay}日
              </p>
              <span style={{ fontSize: 14, color: 'var(--text-muted)' }}>（{getDOW(selectedDay)}）</span>
            </div>

            {allDay ? (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: allDay.color + '18', border: `1px solid ${allDay.color}55`, borderRadius: 8, padding: '5px 10px' }}>
                <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>終日</span>
                <span style={{ fontSize: 13, color: 'var(--text)', fontWeight: 500 }}>{allDay.label}</span>
              </div>
            ) : (
              <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>終日予定なし</p>
            )}
          </div>
        )}
      </div>

      {/* ── MONTH VIEW ── */}
      {view === 'month' && (
        <div style={{ padding: '12px 16px 24px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', marginBottom: 6 }}>
            {DOW.map((d, i) => (
              <div key={d} style={{ textAlign: 'center', fontSize: 11, color: i === 0 ? '#F87171' : i === 6 ? '#60A5FA' : 'var(--text-muted)', padding: '4px 0' }}>{d}</div>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '2px 0' }}>
            {calDays.map((day, i) => (
              <div
                key={i}
                style={{ minHeight: 52, padding: '4px 2px', cursor: day ? 'pointer' : 'default' }}
                onClick={() => day && goToDay(day)}
              >
                {day !== null && (
                  <>
                    <div style={{
                      width: 28, height: 28, borderRadius: '50%',
                      background: day === today ? 'var(--accent)' : 'transparent',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      margin: '0 auto 2px',
                      fontSize: 13, fontWeight: day === today ? 700 : 400,
                      color: day === today ? '#1C1205' : i % 7 === 0 ? '#F87171' : i % 7 === 6 ? '#60A5FA' : 'var(--text)',
                    }}>{day}</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 1, alignItems: 'center' }}>
                      {(monthEvents[day] || []).map((ev, j) => (
                        <div key={j} style={{ width: '90%', height: 4, borderRadius: 2, background: ev.color }} />
                      ))}
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>

          <div style={{ marginTop: 16 }}>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 8 }}>今日のスケジュール</p>
            {(monthEvents[today] || []).map((ev, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '12px 14px', marginBottom: 8 }}>
                <div style={{ width: 4, height: 36, borderRadius: 2, background: ev.color, flexShrink: 0 }} />
                <p style={{ fontSize: 14, color: 'var(--text)' }}>{ev.label}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── DAY VIEW — internal scroll ── */}
      {view === 'day' && (
        <div
          style={{ flex: 1, overflowY: 'auto', minHeight: 0 }}
        >
          {/* 28px top margin so 0:00 line doesn't start flush at the edge */}
          <div style={{ height: 28 }} />

          {Array.from({ length: 24 }, (_, i) => {
            const h = String(i).padStart(2, '0')
            const ev = slotEvents[i]
            const isCurrent = i === CURRENT_HOUR
            return (
              <div key={i} style={{ display: 'flex', minHeight: 56 }}>
                {/* time label: negative marginTop so it sits ON the line */}
                <div style={{ width: 60, flexShrink: 0, paddingRight: 10, textAlign: 'right', marginTop: -9 }}>
                  <span style={{
                    fontSize: 11, lineHeight: 1,
                    color: isCurrent ? 'var(--accent)' : 'var(--text-muted)',
                    fontWeight: isCurrent ? 600 : 400,
                  }}>
                    {h}:00
                  </span>
                </div>
                {/* border IS the line; content starts below it */}
                <div style={{
                  flex: 1,
                  borderTop: `1px solid ${isCurrent ? 'var(--accent)' : 'var(--border)'}`,
                  paddingTop: 6, paddingRight: 16, position: 'relative',
                }}>
                  {/* current-time dot */}
                  {isCurrent && (
                    <div style={{ position: 'absolute', top: -4, left: -4, width: 8, height: 8, borderRadius: '50%', background: 'var(--accent)' }} />
                  )}
                  {ev && (
                    <div style={{ background: ev.color + '18', borderLeft: `3px solid ${ev.color}`, borderRadius: '0 10px 10px 0', padding: '7px 12px', marginBottom: 2 }}>
                      <p style={{ fontSize: 13, fontWeight: 500, color: 'var(--text)' }}>{ev.label}</p>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
          <div style={{ height: 40 }} />
        </div>
      )}
    </div>
  )
}
