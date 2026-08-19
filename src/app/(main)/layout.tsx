'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState, useEffect } from 'react'

/* ── Nav icons ── */
function IconSoa({ active }: { active: boolean }) {
  const c = active ? 'var(--accent-light)' : 'var(--text-muted)'
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2l1.8 7.2L21 12l-7.2 1.8L12 22l-1.8-7.2L3 12l7.2-1.8z" /></svg>
}
function IconCalendar({ active }: { active: boolean }) {
  const c = active ? 'var(--accent-light)' : 'var(--text-muted)'
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="3" /><path d="M16 2v4M8 2v4M3 10h18" /><circle cx="8" cy="15" r="1" fill={c} stroke="none" /><circle cx="12" cy="15" r="1" fill={c} stroke="none" /><circle cx="16" cy="15" r="1" fill={c} stroke="none" /></svg>
}
function IconTodo({ active }: { active: boolean }) {
  const c = active ? 'var(--accent-light)' : 'var(--text-muted)'
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M9 12l2 2 4-4" /><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M3 9h18" /></svg>
}
function IconRooms({ active }: { active: boolean }) {
  const c = active ? 'var(--accent-light)' : 'var(--text-muted)'
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" /><path d="M8 10h8M8 14h5" /></svg>
}

/* ── Drawer icons ── */
const DI = (d: string) => function DIIcon() { return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg> }
const DIProfile = DI('M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M12 3a4 4 0 100 8 4 4 0 000-8z')
const DIIdeal = DI('M12 2l1.8 7.2L21 12l-7.2 1.8L12 22l-1.8-7.2L3 12l7.2-1.8z')
function DIGoals() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></svg>
}
function DISettings() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="1.6" strokeLinecap="round"><line x1="4" y1="6" x2="20" y2="6" /><line x1="4" y1="12" x2="20" y2="12" /><line x1="4" y1="18" x2="20" y2="18" /><circle cx="9" cy="6" r="2" fill="var(--bg)" stroke="var(--text-muted)" strokeWidth="1.6" /><circle cx="15" cy="12" r="2" fill="var(--bg)" stroke="var(--text-muted)" strokeWidth="1.6" /><circle cx="9" cy="18" r="2" fill="var(--bg)" stroke="var(--text-muted)" strokeWidth="1.6" /></svg>
}
function DILogout() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>
}

function DIResources() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5A2.5 2.5 0 016.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z" /></svg>
}

const drawerItems: { label: string; Icon: React.ComponentType; href?: string }[] = [
  { label: 'プロフィール', Icon: DIProfile },
  { label: '理想像を確認', Icon: DIIdeal },
  { label: 'ゴール管理', Icon: DIGoals },
  { label: '教材・サービス一覧', Icon: DIResources, href: '/resources' },
  { label: '設定', Icon: DISettings },
  { label: 'ログアウト', Icon: DILogout },
]

interface Room {
  id: string; title: string; domain: string; domain_label: string
  agent_id: string | null; agent_name: string; icon: string; color: string
}

function Drawer({ open, onClose, rooms, roomsLoading }: {
  open: boolean; onClose: () => void; rooms: Room[]; roomsLoading: boolean
}) {
  return (
    <>
      <div
        onClick={onClose}
        style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 30,
          opacity: open ? 1 : 0, pointerEvents: open ? 'auto' : 'none',
          transition: 'opacity 0.25s',
        }}
      />
      <div style={{
        position: 'fixed', top: 0, left: 0, height: '100%', width: 286,
        background: 'var(--bg)', zIndex: 40, overflowY: 'auto',
        padding: '52px 20px 32px',
        display: 'flex', flexDirection: 'column',
        transform: open ? 'translateX(0)' : 'translateX(-100%)',
        transition: 'transform 0.28s cubic-bezier(0.4, 0, 0.2, 1)',
        boxShadow: open ? '4px 0 40px rgba(0,0,0,0.1)' : 'none',
      }}>
        {/* user profile */}
        <div style={{ marginBottom: 20 }}>
          <div style={{ width: 54, height: 54, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 700, color: '#1C1205', marginBottom: 14 }}>K</div>
          <p style={{ fontSize: 17, fontWeight: 700, color: 'var(--text)' }}>Kengo</p>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 3 }}>@kangaroo-lab</p>
          <div style={{ display: 'flex', gap: 18, marginTop: 12 }}>
            <span style={{ fontSize: 13, color: 'var(--text)' }}><strong>2</strong> <span style={{ color: 'var(--text-muted)' }}>ゴール</span></span>
            <span style={{ fontSize: 13, color: 'var(--text)' }}><strong>2</strong> <span style={{ color: 'var(--text-muted)' }}>AI</span></span>
          </div>
        </div>

        {/* domain shortcuts */}
        <div style={{ marginBottom: 8 }}>
          <p style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, letterSpacing: '0.05em', marginBottom: 6, padding: '0 4px' }}>ドメイン管理</p>
          {roomsLoading ? (
            <p style={{ fontSize: 13, color: 'var(--text-muted)', padding: '8px 8px' }}>読み込み中...</p>
          ) : rooms.length === 0 ? (
            <Link href="/rooms" onClick={onClose} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 8px', borderRadius: 12, textDecoration: 'none' }}>
              <span style={{ fontSize: 15, color: 'var(--text-muted)' }}>+ ゴールを追加</span>
            </Link>
          ) : rooms.map(room => (
            <Link key={room.id} href={`/rooms/${room.id}`} onClick={onClose} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 8px', borderRadius: 12, textDecoration: 'none' }}>
              <div style={{ width: 34, height: 34, borderRadius: 10, background: room.color + '22', border: `1px solid ${room.color}55`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, flexShrink: 0 }}>{room.icon}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: 14, color: 'var(--text)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{room.agent_name}</p>
                <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0 }}>{room.domain_label}</p>
              </div>
              <span style={{ marginLeft: 'auto', fontSize: 13, color: 'var(--text-muted)' }}>›</span>
            </Link>
          ))}
        </div>

        <div style={{ height: 1, background: 'var(--border)', margin: '4px 0 12px' }} />

        {/* menu items */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {drawerItems.map(item =>
            item.href ? (
              <Link key={item.label} href={item.href} onClick={onClose} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '13px 12px', borderRadius: 12, textDecoration: 'none' }}>
                <item.Icon />
                <span style={{ fontSize: 16, color: 'var(--text)' }}>{item.label}</span>
              </Link>
            ) : (
              <button key={item.label} onClick={onClose} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '13px 12px', background: 'none', border: 'none', cursor: 'pointer', borderRadius: 12, width: '100%', textAlign: 'left' }}>
                <item.Icon />
                <span style={{ fontSize: 16, color: 'var(--text)' }}>{item.label}</span>
              </button>
            )
          )}
        </div>
      </div>
    </>
  )
}

/* ── Nav ── */
const staticTabs = [
  { href: '/calendar', label: 'カレンダー', Icon: IconCalendar },
  { href: '/todo', label: 'ToDo', Icon: IconTodo },
  { href: '/rooms', label: 'ルーム', Icon: IconRooms },
]

export default function MainLayout({ children }: { children: React.ReactNode }) {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [soaName, setSoaName] = useState('コンシェルジュ')
  const [rooms, setRooms] = useState<Room[]>([])
  const [roomsLoading, setRoomsLoading] = useState(true)
  const pathname = usePathname()

  useEffect(() => {
    const name = localStorage.getItem('ai_name')
    if (name) setSoaName(name)
  }, [])

  useEffect(() => {
    fetch('/api/v1/rooms')
      .then(r => r.ok ? r.json() : { rooms: [] })
      .then(d => setRooms(d.rooms ?? []))
      .catch(() => {})
      .finally(() => setRoomsLoading(false))
  }, [])

  const tabs = [
    { href: '/soa', label: soaName, Icon: IconSoa },
    ...staticTabs,
  ]
  const isActive = (href: string) => pathname === href || pathname.startsWith(href + '/')

  return (
    <>
      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} rooms={rooms} roomsLoading={roomsLoading} />
      <div className="main-shell">

        {/* ── Side nav (bottom on mobile / sidebar on desktop) ── */}
        <nav className="side-nav">
          {/* desktop: logo */}
          <div className="nav-logo">
            <span style={{ fontSize: 18, fontWeight: 700, letterSpacing: '0.06em', color: 'var(--accent-light)' }}>VISION</span>
          </div>

          {/* mobile: avatar trigger */}
          <button className="nav-avatar-btn" onClick={() => setDrawerOpen(true)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '0 8px', flexShrink: 0 }}>
            <div style={{ width: 30, height: 30, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, color: '#1C1205' }}>K</div>
          </button>

          {/* tabs */}
          {tabs.map(({ href, label, Icon }) => {
            const active = isActive(href)
            return (
              <Link key={href} href={href} className={`nav-item${active ? ' active' : ''}`}>
                <Icon active={active} />
                <span className="nav-label" style={{ color: active ? 'var(--accent-light)' : 'var(--text-muted)', fontWeight: active ? 600 : 400 }}>{label}</span>
                <span className="mobile-dot" style={{ width: 4, height: 4, borderRadius: '50%', background: active ? 'var(--accent)' : 'transparent', marginTop: 1 }} />
              </Link>
            )
          })}

          {/* desktop: domain section */}
          <div className="nav-domain-section">
            <p style={{ fontSize: 10, color: 'var(--text-muted)', fontWeight: 600, letterSpacing: '0.08em', padding: '4px 14px 8px' }}>DOMAINS</p>
            {roomsLoading ? (
              <p style={{ fontSize: 12, color: 'var(--text-muted)', padding: '4px 14px' }}>...</p>
            ) : rooms.length === 0 ? (
              <Link href="/rooms" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px', borderRadius: 10, textDecoration: 'none' }}>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>+ ゴールを追加</span>
              </Link>
            ) : rooms.map(room => (
              <Link key={room.id} href={`/rooms/${room.id}`} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px', borderRadius: 10, textDecoration: 'none' }}>
                <div style={{ width: 28, height: 28, borderRadius: 8, background: room.color + '22', border: `1px solid ${room.color}55`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, flexShrink: 0 }}>{room.icon}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontSize: 13, color: 'var(--text)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{room.agent_name}</p>
                  <p style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 1 }}>{room.domain_label}</p>
                </div>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>›</span>
              </Link>
            ))}
          </div>

          {/* desktop: user footer */}
          <div className="nav-footer">
            <button onClick={() => setDrawerOpen(true)} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', background: 'none', border: 'none', cursor: 'pointer', borderRadius: 12, width: '100%' }}>
              <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 700, color: '#1C1205', flexShrink: 0 }}>K</div>
              <div style={{ textAlign: 'left' }}>
                <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>Kengo</p>
                <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>@kangaroo-lab</p>
              </div>
            </button>
          </div>
        </nav>

        {/* ── Page content (scroll container) ── */}
        <div className="page-shell">
          {children}
        </div>

      </div>
    </>
  )
}
