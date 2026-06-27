'use client'
import { useRouter } from 'next/navigation'

/* ── Finance data ── */
const financeMonthly = [
  { month: '1月', income: 380000, expense: 302000 },
  { month: '2月', income: 380000, expense: 288000 },
  { month: '3月', income: 395000, expense: 310000 },
  { month: '4月', income: 380000, expense: 279000 },
  { month: '5月', income: 380000, expense: 291000 },
  { month: '6月', income: 380000, expense: 298500 },
]
const financeCategories = [
  { name: '家賃', budget: 90000, actual: 90000, color: '#818CF8' },
  { name: '食費', budget: 60000, actual: 69400, color: '#FACC15' },
  { name: '交通', budget: 15000, actual: 12800, color: '#4ADE80' },
  { name: '娯楽', budget: 20000, actual: 23500, color: '#F472B6' },
  { name: '医療', budget: 10000, actual: 3200, color: '#60A5FA' },
  { name: 'その他', budget: 30000, actual: 24600, color: '#FB923C' },
]

/* ── Fitness data ── */
const fitnessWeekly = [
  { week: '5/5', count: 2, goal: 3 },
  { week: '5/12', count: 3, goal: 3 },
  { week: '5/19', count: 2, goal: 3 },
  { week: '5/26', count: 3, goal: 3 },
  { week: '6/2', count: 1, goal: 3 },
  { week: '6/16', count: 2, goal: 3 },
]
const fitnessCategories = [
  { name: '胸（大胸筋）', sessions: 8, color: '#4ADE80' },
  { name: '背中（広背筋）', sessions: 7, color: '#60A5FA' },
  { name: '脚（大腿四頭筋）', sessions: 5, color: '#FB923C' },
  { name: '肩（三角筋）', sessions: 4, color: '#F472B6' },
  { name: '腕（上腕二頭筋）', sessions: 3, color: '#FACC15' },
]
const fitnessLog = [
  { date: '6/24（水）', menu: '胸トレ', volume: '総ボリューム 8,400kg', done: true },
  { date: '6/23（火）', menu: '背筋トレ', volume: '総ボリューム 7,200kg', done: true },
  { date: '6/19（木）', menu: '脚トレ', volume: '総ボリューム 12,500kg', done: true },
]

export default function DomainPage({ params }: { params: { id: string } }) {
  const router = useRouter()
  const isFinance = params.id === 'finance'

  return (
    <div style={{ minHeight: '100svh', background: 'var(--bg)', paddingBottom: 80 }}>

      {/* header */}
      <div className="sticky-header" style={{ padding: '14px 16px 12px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 12 }}>
        <button onClick={() => router.back()} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 22, cursor: 'pointer', padding: '0 2px', lineHeight: 1 }}>‹</button>
        <span style={{ fontSize: 20 }}>{isFinance ? '💰' : '💪'}</span>
        <p style={{ fontSize: 17, fontWeight: 600, color: 'var(--text)' }}>{isFinance ? '家計ドメイン' : 'フィットネスドメイン'}</p>
        <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--text-muted)' }}>2026年6月</span>
      </div>

      {/* ── FINANCE ── */}
      {isFinance && (() => {
        const cur = financeMonthly[financeMonthly.length - 1]
        const savings = cur.income - cur.expense
        const savingsRate = ((savings / cur.income) * 100).toFixed(1)
        const maxBar = Math.max(...financeMonthly.map(d => d.income))
        return (
          <div style={{ padding: '16px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 20 }}>
              {[
                { label: '収入', value: `¥${(cur.income / 10000).toFixed(0)}万`, color: '#4ADE80' },
                { label: '支出', value: `¥${(cur.expense / 10000).toFixed(1)}万`, color: '#F87171' },
                { label: '貯蓄率', value: `${savingsRate}%`, color: '#FACC15' },
              ].map(card => (
                <div key={card.label} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: '12px 10px', textAlign: 'center' }}>
                  <p style={{ fontSize: 18, fontWeight: 700, color: card.color }}>{card.value}</p>
                  <p style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4 }}>{card.label}</p>
                </div>
              ))}
            </div>

            <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: '16px', marginBottom: 16 }}>
              <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', marginBottom: 14 }}>月次収支</p>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 80 }}>
                {financeMonthly.map((d, i) => {
                  const isLast = i === financeMonthly.length - 1
                  return (
                    <div key={d.month} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                      <div style={{ width: '100%', display: 'flex', gap: 2, alignItems: 'flex-end', justifyContent: 'center' }}>
                        <div style={{ width: '45%', height: (d.income / maxBar) * 80, background: isLast ? '#4ADE80' : '#4ADE8040', borderRadius: '3px 3px 0 0' }} />
                        <div style={{ width: '45%', height: (d.expense / maxBar) * 80, background: isLast ? '#F87171' : '#F8717140', borderRadius: '3px 3px 0 0' }} />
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

            <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: '16px' }}>
              <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', marginBottom: 14 }}>カテゴリ別</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {financeCategories.map(cat => {
                  const pct = (cat.actual / cat.budget) * 100
                  const over = pct > 100
                  return (
                    <div key={cat.name}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                        <span style={{ fontSize: 12, color: 'var(--text)' }}>{cat.name}</span>
                        <span style={{ fontSize: 12, color: over ? '#F87171' : 'var(--text-muted)' }}>
                          ¥{cat.actual.toLocaleString()} / ¥{cat.budget.toLocaleString()}{over && ' ▲'}
                        </span>
                      </div>
                      <div style={{ height: 5, background: 'var(--surface-elevated)', borderRadius: 3, overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${Math.min(pct, 100)}%`, background: over ? '#F87171' : cat.color, borderRadius: 3 }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )
      })()}

      {/* ── FITNESS ── */}
      {!isFinance && (
        <div style={{ padding: '16px' }}>

          {/* summary cards */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 20 }}>
            {[
              { label: '今週', value: '2/3回', color: '#4ADE80' },
              { label: '連続', value: '7日', color: '#FACC15' },
              { label: '今月', value: '8/12回', color: '#60A5FA' },
            ].map(card => (
              <div key={card.label} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: '12px 10px', textAlign: 'center' }}>
                <p style={{ fontSize: 18, fontWeight: 700, color: card.color }}>{card.value}</p>
                <p style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4 }}>{card.label}</p>
              </div>
            ))}
          </div>

          {/* weekly frequency chart */}
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: '16px', marginBottom: 16 }}>
            <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', marginBottom: 14 }}>週別トレーニング回数</p>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 72 }}>
              {fitnessWeekly.map((w, i) => {
                const isLast = i === fitnessWeekly.length - 1
                const h = (w.count / w.goal) * 72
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
            <p style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 8 }}>目標: 週3回</p>
          </div>

          {/* muscle group breakdown */}
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: '16px', marginBottom: 16 }}>
            <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', marginBottom: 14 }}>部位別トレーニング（今月）</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {fitnessCategories.map(cat => {
                const maxSessions = Math.max(...fitnessCategories.map(c => c.sessions))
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

          {/* recent log */}
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: '16px' }}>
            <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', marginBottom: 14 }}>直近のログ</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {fitnessLog.map((log, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 10, background: '#4ADE8022', border: '1px solid #4ADE8055', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, flexShrink: 0 }}>✅</div>
                  <div style={{ flex: 1 }}>
                    <p style={{ fontSize: 13, fontWeight: 500, color: 'var(--text)' }}>{log.menu}</p>
                    <p style={{ fontSize: 10, color: 'var(--text-muted)' }}>{log.volume}</p>
                  </div>
                  <p style={{ fontSize: 10, color: 'var(--text-muted)', flexShrink: 0 }}>{log.date}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
