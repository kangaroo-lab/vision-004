'use client'
import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'

type RoomInfo = {
  domain: string
  domain_label: string
  agent_name: string
  icon: string
  color: string
}

type FinanceData = {
  current: { income: number; expense: number; savings_rate: number }
  monthly: Array<{ month: string; income: number; expense: number }>
  categories: Array<{ name: string; budget: number; actual: number; color: string }>
}

type FitnessData = {
  summary: { this_week: number; week_goal: number; streak: number; this_month: number; month_goal: number }
  weekly: Array<{ week: string; count: number; goal: number }>
  categories: Array<{ name: string; sessions: number; color: string }>
  recent_logs: Array<{ date: string; menu: string; volume: string }>
}

export default function DomainPage({ params }: { params: { id: string } }) {
  const router = useRouter()
  const [room, setRoom] = useState<RoomInfo | null>(null)
  const [domainData, setDomainData] = useState<FinanceData | FitnessData | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch(`/api/v1/rooms/${params.id}`)
      .then(r => r.json())
      .then(async data => {
        if (data.error) return
        setRoom(data)
        const stats = await fetch(`/api/v1/domain/${data.domain}`).then(r => r.json())
        setDomainData(stats)
      })
      .finally(() => setLoading(false))
  }, [params.id])

  const now = new Date()
  const monthLabel = `${now.getFullYear()}年${now.getMonth() + 1}月`

  if (loading) {
    return (
      <div style={{ minHeight: '100svh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ fontSize: 14, color: 'var(--text-muted)' }}>読み込み中...</p>
      </div>
    )
  }

  if (!room) {
    return (
      <div style={{ minHeight: '100svh', background: 'var(--bg)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
        <p style={{ fontSize: 14, color: 'var(--text-muted)' }}>データが見つかりませんでした</p>
        <button onClick={() => router.back()} style={{ fontSize: 13, color: 'var(--accent-light)', background: 'none', border: 'none', cursor: 'pointer' }}>← 戻る</button>
      </div>
    )
  }

  return (
    <div style={{ minHeight: '100svh', background: 'var(--bg)', paddingBottom: 80 }}>

      {/* header */}
      <div className="sticky-header" style={{ padding: '14px 16px 12px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 12 }}>
        <button onClick={() => router.back()} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 22, cursor: 'pointer', padding: '0 2px', lineHeight: 1 }}>‹</button>
        <span style={{ fontSize: 20 }}>{room.icon}</span>
        <p style={{ fontSize: 17, fontWeight: 600, color: 'var(--text)' }}>{room.domain_label}ドメイン</p>
        <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--text-muted)' }}>{monthLabel}</span>
      </div>

      {/* ── FINANCE ── */}
      {room.domain === 'finance' && (() => {
        const data = domainData as FinanceData | null
        const cur = data?.current ?? { income: 0, expense: 0, savings_rate: 0 }
        const monthly = data?.monthly ?? []
        const categories = data?.categories ?? []
        const maxBar = monthly.length ? Math.max(...monthly.map(d => Math.max(d.income, d.expense)), 1) : 1

        if (!data || (cur.income === 0 && cur.expense === 0)) {
          return (
            <div style={{ padding: '40px 16px', textAlign: 'center' }}>
              <p style={{ fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.8 }}>
                まだ収支データがないよ。<br />
                燈に「今月の収入は○万円」と話しかけて記録しよう。
              </p>
            </div>
          )
        }

        return (
          <div style={{ padding: '16px' }}>
            {/* summary cards */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 20 }}>
              {[
                { label: '収入', value: `¥${(cur.income / 10000).toFixed(0)}万`, color: '#4ADE80' },
                { label: '支出', value: `¥${(cur.expense / 10000).toFixed(1)}万`, color: '#F87171' },
                { label: '貯蓄率', value: `${cur.savings_rate}%`, color: '#FACC15' },
              ].map(card => (
                <div key={card.label} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: '12px 10px', textAlign: 'center' }}>
                  <p style={{ fontSize: 18, fontWeight: 700, color: card.color }}>{card.value}</p>
                  <p style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4 }}>{card.label}</p>
                </div>
              ))}
            </div>

            {/* monthly chart */}
            {monthly.length > 0 && (
              <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: '16px', marginBottom: 16 }}>
                <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', marginBottom: 14 }}>月次収支</p>
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 80 }}>
                  {monthly.map((d, i) => {
                    const isLast = i === monthly.length - 1
                    return (
                      <div key={d.month} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                        <div style={{ width: '100%', display: 'flex', gap: 2, alignItems: 'flex-end', justifyContent: 'center' }}>
                          <div style={{ width: '45%', height: Math.max((d.income / maxBar) * 80, 2), background: isLast ? '#4ADE80' : '#4ADE8040', borderRadius: '3px 3px 0 0' }} />
                          <div style={{ width: '45%', height: Math.max((d.expense / maxBar) * 80, 2), background: isLast ? '#F87171' : '#F8717140', borderRadius: '3px 3px 0 0' }} />
                        </div>
                        <p style={{ fontSize: 9, color: isLast ? 'var(--text)' : 'var(--text-muted)' }}>{d.month}</p>
                      </div>
                    )
                  })}
                </div>
                <div style={{ display: 'flex', gap: 14, marginTop: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}><div style={{ width: 8, height: 8, borderRadius: 2, background: '#4ADE80' }} /><span style={{ fontSize: 10, color: 'var(--text-muted)' }}>収入</span></div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}><div style={{ width: 8, height: 8, borderRadius: 2, background: '#F87171' }} /><span style={{ fontSize: 10, color: 'var(--text-muted)' }}>支出</span></div>
                </div>
              </div>
            )}

            {/* category breakdown */}
            {categories.length > 0 && (
              <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: '16px' }}>
                <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', marginBottom: 14 }}>カテゴリ別</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {categories.map(cat => {
                    const hasBudget = cat.budget > 0
                    const pct = hasBudget ? (cat.actual / cat.budget) * 100 : 100
                    const over = hasBudget && pct > 100
                    return (
                      <div key={cat.name}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                          <span style={{ fontSize: 12, color: 'var(--text)' }}>{cat.name}</span>
                          <span style={{ fontSize: 12, color: over ? '#F87171' : 'var(--text-muted)' }}>
                            ¥{cat.actual.toLocaleString()}{hasBudget && ` / ¥${cat.budget.toLocaleString()}`}{over && ' ▲'}
                          </span>
                        </div>
                        {hasBudget && (
                          <div style={{ height: 5, background: 'var(--surface-elevated)', borderRadius: 3, overflow: 'hidden' }}>
                            <div style={{ height: '100%', width: `${Math.min(pct, 100)}%`, background: over ? '#F87171' : cat.color, borderRadius: 3 }} />
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        )
      })()}

      {/* ── FITNESS ── */}
      {room.domain === 'fitness' && (() => {
        const data = domainData as FitnessData | null
        const summary = data?.summary ?? { this_week: 0, week_goal: 3, streak: 0, this_month: 0, month_goal: 12 }
        const weekly = data?.weekly ?? []
        const categories = data?.categories ?? []
        const recentLogs = data?.recent_logs ?? []

        if (!data || (summary.this_month === 0 && recentLogs.length === 0)) {
          return (
            <div style={{ padding: '40px 16px', textAlign: 'center' }}>
              <p style={{ fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.8 }}>
                まだトレーニング記録がないよ。<br />
                颯に「今日の筋トレ記録して」と話しかけてみよう。
              </p>
            </div>
          )
        }

        return (
          <div style={{ padding: '16px' }}>
            {/* summary cards */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 20 }}>
              {[
                { label: '今週', value: `${summary.this_week}/${summary.week_goal}回`, color: '#4ADE80' },
                { label: '連続', value: `${summary.streak}日`, color: '#FACC15' },
                { label: '今月', value: `${summary.this_month}/${summary.month_goal}回`, color: '#60A5FA' },
              ].map(card => (
                <div key={card.label} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: '12px 10px', textAlign: 'center' }}>
                  <p style={{ fontSize: 18, fontWeight: 700, color: card.color }}>{card.value}</p>
                  <p style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4 }}>{card.label}</p>
                </div>
              ))}
            </div>

            {/* weekly chart */}
            {weekly.length > 0 && (
              <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: '16px', marginBottom: 16 }}>
                <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', marginBottom: 14 }}>週別トレーニング回数</p>
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 72 }}>
                  {weekly.map((w, i) => {
                    const isLast = i === weekly.length - 1
                    const h = Math.max((w.count / w.goal) * 72, w.count > 0 ? 6 : 0)
                    const full = w.count >= w.goal
                    return (
                      <div key={w.week} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                        <div style={{ width: '70%', height: h, background: isLast ? '#4ADE80' : full ? '#4ADE8070' : '#4ADE8030', borderRadius: '4px 4px 0 0', position: 'relative' }}>
                          {full && !isLast && <div style={{ position: 'absolute', top: -8, left: '50%', transform: 'translateX(-50%)', fontSize: 8, color: '#4ADE80' }}>✓</div>}
                        </div>
                        <p style={{ fontSize: 9, color: isLast ? 'var(--text)' : 'var(--text-muted)' }}>{w.week}</p>
                      </div>
                    )
                  })}
                </div>
                <p style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 8 }}>目標: 週{summary.week_goal}回</p>
              </div>
            )}

            {/* muscle group */}
            {categories.length > 0 && (
              <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: '16px', marginBottom: 16 }}>
                <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', marginBottom: 14 }}>部位別トレーニング（今月）</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {categories.map(cat => {
                    const maxSessions = Math.max(...categories.map(c => c.sessions), 1)
                    const pct = (cat.sessions / maxSessions) * 100
                    return (
                      <div key={cat.name}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                          <span style={{ fontSize: 12, color: 'var(--text)' }}>{cat.name}</span>
                          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{cat.sessions}回</span>
                        </div>
                        <div style={{ height: 5, background: 'var(--surface-elevated)', borderRadius: 3, overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${pct}%`, background: cat.color, borderRadius: 3 }} />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* recent logs */}
            {recentLogs.length > 0 && (
              <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: '16px' }}>
                <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', marginBottom: 14 }}>直近のログ</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {recentLogs.map((log, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div style={{ width: 32, height: 32, borderRadius: 10, background: '#4ADE8022', border: '1px solid #4ADE8055', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, flexShrink: 0 }}>✅</div>
                      <div style={{ flex: 1 }}>
                        <p style={{ fontSize: 13, fontWeight: 500, color: 'var(--text)' }}>{log.menu}</p>
                        {log.volume && <p style={{ fontSize: 10, color: 'var(--text-muted)' }}>{log.volume}</p>}
                      </div>
                      <p style={{ fontSize: 10, color: 'var(--text-muted)', flexShrink: 0 }}>{log.date}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )
      })()}

      {/* ── OTHER DOMAINS ── */}
      {room.domain !== 'finance' && room.domain !== 'fitness' && (
        <div style={{ padding: '40px 16px', textAlign: 'center' }}>
          <p style={{ fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.8 }}>
            {room.agent_name}と話して、記録を積み上げていこう。<br />
            データが溜まるとここに可視化されます。
          </p>
        </div>
      )}
    </div>
  )
}
