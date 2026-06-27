'use client'
import { useRouter } from 'next/navigation'

const domains = [
  {
    id: 'finance',
    name: '燈', domain: '家計', icon: '💰', color: '#FACC15',
    stats: [
      { label: '今月収入', value: '¥38万' },
      { label: '貯蓄率', value: '21.4%' },
      { label: '食費', value: '¥69,400 ▲' },
    ],
    lastChat: '食費が予算の115%でした',
    lastTime: '昨日',
  },
  {
    id: 'fitness',
    name: '颯', domain: 'フィットネス', icon: '💪', color: '#4ADE80',
    stats: [
      { label: '今週', value: '2/3回' },
      { label: '連続', value: '7日' },
      { label: '今月', value: '8/12回' },
    ],
    lastChat: '今週は背筋・胸トレ2回達成。いいペース！',
    lastTime: '今日',
  },
]

export default function RoomsPage() {
  const router = useRouter()

  return (
    <div style={{ minHeight: '100svh', background: 'var(--bg)' }}>

      <div className="sticky-header" style={{ padding: '16px 16px 12px', borderBottom: '1px solid var(--border)' }}>
        <p style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: '0.12em', textTransform: 'uppercase' }}>あなたのチーム</p>
        <h1 style={{ fontSize: 22, fontWeight: 600, color: 'var(--text)', marginTop: 4 }}>ルーム</h1>
      </div>

      <div style={{ padding: '16px', paddingBottom: 80 }}>

        {/* ── ドメイン管理（メイン） ── */}
        <p style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 12 }}>
          ドメイン管理
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 28 }}>
          {domains.map(d => (
            <div key={d.id} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 18, overflow: 'hidden' }}>
              {/* accent bar */}
              <div style={{ height: 3, background: d.color }} />

              <div style={{ padding: '16px 16px 14px' }}>
                {/* top row */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
                  <div style={{ width: 42, height: 42, borderRadius: 12, background: d.color + '22', border: `1.5px solid ${d.color}55`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20 }}>
                    {d.icon}
                  </div>
                  <div>
                    <p style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>{d.name}</p>
                    <p style={{ fontSize: 11, color: 'var(--text-muted)' }}>{d.domain}</p>
                  </div>
                </div>

                {/* stats row */}
                <div style={{ display: 'flex', gap: 0, marginBottom: 16, background: 'var(--surface-elevated)', borderRadius: 12, overflow: 'hidden' }}>
                  {d.stats.map((s, i) => (
                    <div key={s.label} style={{ flex: 1, padding: '10px 0', textAlign: 'center', borderRight: i < d.stats.length - 1 ? '1px solid var(--border)' : 'none' }}>
                      <p style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{s.value}</p>
                      <p style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 2 }}>{s.label}</p>
                    </div>
                  ))}
                </div>

                {/* action row */}
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    onClick={() => router.push(`/rooms/${d.id}/domain`)}
                    style={{ flex: 1, background: d.color, border: 'none', borderRadius: 12, padding: '11px 0', fontSize: 13, fontWeight: 700, color: '#1C1205', cursor: 'pointer' }}
                  >
                    管理画面を見る →
                  </button>
                  <button
                    onClick={() => router.push(`/rooms/${d.id}`)}
                    style={{ width: 46, background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 12, fontSize: 16, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    title={`${d.name}と話す`}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" /></svg>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* add goal */}
        <button style={{ width: '100%', background: 'transparent', border: '1.5px dashed var(--border)', borderRadius: 16, padding: '16px 0', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'pointer', color: 'var(--text-muted)', fontSize: 14 }}>
          <span style={{ fontSize: 20, color: 'var(--accent)', fontWeight: 300 }}>+</span>
          新しいゴールを追加
        </button>
        <p style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'center', marginTop: 10, lineHeight: 1.6 }}>
          ゴールを追加すると、専門AIが自動生成されます
        </p>

      </div>
    </div>
  )
}
