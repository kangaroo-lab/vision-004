'use client'
import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'

type Room = {
  id: string
  title: string
  domain: string
  domain_label: string
  agent_id: string | null
  agent_name: string
  icon: string
  color: string
}

export default function RoomsPage() {
  const router = useRouter()
  const [rooms, setRooms] = useState<Room[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch('/api/v1/rooms')
      .then(r => r.json())
      .then(d => setRooms(d.rooms ?? []))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  return (
    <div style={{ minHeight: '100svh', background: 'var(--bg)' }}>

      <div className="sticky-header" style={{ padding: '16px 16px 12px', borderBottom: '1px solid var(--border)' }}>
        <p style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: '0.12em', textTransform: 'uppercase' }}>あなたのチーム</p>
        <h1 style={{ fontSize: 22, fontWeight: 600, color: 'var(--text)', marginTop: 4 }}>ルーム</h1>
      </div>

      <div style={{ padding: '16px', paddingBottom: 80 }}>

        <p style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 12 }}>
          ドメイン管理
        </p>

        {loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 28 }}>
            {[0, 1].map(i => (
              <div key={i} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 18, height: 160, opacity: 0.5 }} />
            ))}
          </div>
        ) : rooms.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px 0' }}>
            <p style={{ fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.8 }}>
              まだゴールがないよ。<br />
              下の「+」からゴールを追加してみて。
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 28 }}>
            {rooms.map(room => (
              <div key={room.id} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 18, overflow: 'hidden' }}>
                <div style={{ height: 3, background: room.color }} />
                <div style={{ padding: '16px 16px 14px' }}>
                  {/* top row */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                    <div style={{ width: 42, height: 42, borderRadius: 12, background: room.color + '22', border: `1.5px solid ${room.color}55`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20 }}>
                      {room.icon}
                    </div>
                    <div>
                      <p style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>{room.agent_name}</p>
                      <p style={{ fontSize: 11, color: 'var(--text-muted)' }}>{room.domain_label}</p>
                    </div>
                  </div>

                  {/* goal title */}
                  <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 14, lineHeight: 1.5, paddingLeft: 2 }}>
                    {room.title}
                  </p>

                  {/* action row */}
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      onClick={() => router.push(`/rooms/${room.id}/domain`)}
                      style={{ flex: 1, background: room.color, border: 'none', borderRadius: 12, padding: '11px 0', fontSize: 13, fontWeight: 700, color: '#1C1205', cursor: 'pointer' }}
                    >
                      管理画面を見る →
                    </button>
                    <button
                      onClick={() => router.push(`/rooms/${room.id}`)}
                      style={{ width: 46, background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 12, fontSize: 16, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                      title={`${room.agent_name}と話す`}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
                      </svg>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* add goal */}
        <button
          onClick={() => router.push('/goals/new')}
          style={{ width: '100%', background: 'transparent', border: '1.5px dashed var(--border)', borderRadius: 16, padding: '16px 0', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'pointer', color: 'var(--text-muted)', fontSize: 14 }}
        >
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
