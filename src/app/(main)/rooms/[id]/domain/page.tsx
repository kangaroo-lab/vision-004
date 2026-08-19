'use client'
import { useState, useEffect, use } from 'react'
import { useRouter } from 'next/navigation'

type RoomInfo = {
  id: string
  title: string
  domain: string
  domain_label: string
  agent_id: string | null
  agent_name: string
  icon: string
  color: string
  system_prompt: string | null
}

type FinanceData = {
  current: { income: number; expense: number; savings_rate: number }
  monthly: Array<{ month: string; income: number; expense: number }>
  categories: Array<{ name: string; budget: number; actual: number; color: string }>
}

export default function DomainPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: roomId } = use(params)
  const router = useRouter()
  const [room, setRoom] = useState<RoomInfo | null>(null)
  const [domainData, setDomainData] = useState<FinanceData | null>(null)
  const [loading, setLoading] = useState(true)
  const [promptExpanded, setPromptExpanded] = useState(false)
  const [editingPrompt, setEditingPrompt] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveMsg, setSaveMsg] = useState('')

  useEffect(() => {
    fetch(`/api/v1/rooms/${roomId}`)
      .then(r => r.json())
      .then(async data => {
        if (data.error) { setLoading(false); return }
        setRoom(data)
        setEditingPrompt(data.system_prompt ?? '')
        if (data.domain === 'finance') {
          const stats = await fetch(`/api/v1/domain/finance`).then(r => r.json())
          setDomainData(stats)
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [roomId])

  const now = new Date()
  const monthLabel = `${now.getFullYear()}年${now.getMonth() + 1}月`

  const handleSavePrompt = async () => {
    if (!room?.agent_id) return
    setSaving(true)
    setSaveMsg('')
    try {
      const res = await fetch(`/api/v1/agents/${room.agent_id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ system_prompt: editingPrompt }),
      })
      if (res.ok) {
        setRoom(prev => prev ? { ...prev, system_prompt: editingPrompt } : prev)
        setSaveMsg('保存しました')
      } else {
        setSaveMsg('保存に失敗しました')
      }
    } catch {
      setSaveMsg('保存に失敗しました')
    } finally {
      setSaving(false)
      setTimeout(() => setSaveMsg(''), 3000)
    }
  }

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
        const data = domainData
        const cur = data?.current ?? { income: 0, expense: 0, savings_rate: 0 }
        const monthly = data?.monthly ?? []
        const categories = data?.categories ?? []
        const maxBar = monthly.length ? Math.max(...monthly.map(d => Math.max(d.income, d.expense)), 1) : 1

        if (!data || (cur.income === 0 && cur.expense === 0)) {
          return (
            <div style={{ padding: '40px 16px', textAlign: 'center' }}>
              <p style={{ fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.8 }}>
                まだ収支データがないよ。<br />
                {room.agent_name}に「今月の収入は○万円」と話しかけて記録しよう。
              </p>
            </div>
          )
        }

        return (
          <div style={{ padding: '16px' }}>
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

      {/* ── GENERIC AGENT PROFILE (finance 以外) ── */}
      {room.domain !== 'finance' && (
        <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: 14 }}>

          {/* agent identity card */}
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 18, overflow: 'hidden' }}>
            <div style={{ height: 3, background: room.color }} />
            <div style={{ padding: '18px 16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                <div style={{ width: 52, height: 52, borderRadius: 16, background: room.color + '22', border: `1.5px solid ${room.color}55`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24, flexShrink: 0 }}>
                  {room.icon}
                </div>
                <div>
                  <p style={{ fontSize: 18, fontWeight: 700, color: 'var(--text)' }}>{room.agent_name}</p>
                  <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{room.domain_label}ドメイン</p>
                </div>
              </div>
              <div style={{ background: 'var(--bg)', borderRadius: 12, padding: '10px 12px' }}>
                <p style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 4, letterSpacing: '0.08em' }}>担当ゴール</p>
                <p style={{ fontSize: 13, color: 'var(--text)', fontWeight: 500 }}>{room.title}</p>
              </div>
            </div>
          </div>

          {/* chat button */}
          <button
            onClick={() => router.push(`/rooms/${room.id}`)}
            style={{ width: '100%', background: room.color, border: 'none', borderRadius: 14, padding: '14px 0', fontSize: 15, fontWeight: 700, color: '#1C1205', cursor: 'pointer' }}
          >
            {room.agent_name}とチャットを始める →
          </button>

          {/* system prompt editor */}
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, overflow: 'hidden' }}>
            <button
              onClick={() => setPromptExpanded(p => !p)}
              style={{ width: '100%', background: 'none', border: 'none', padding: '14px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 14 }}>🧠</span>
                <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>AIへの指示（システムプロンプト）</p>
              </div>
              <span style={{ fontSize: 12, color: 'var(--text-muted)', transform: promptExpanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}>▼</span>
            </button>

            {promptExpanded && (
              <div style={{ padding: '0 16px 16px' }}>
                <p style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 10, lineHeight: 1.6 }}>
                  このエージェントへの指示を編集できます。専門知識・口調・重視してほしいことなどを追記してください。
                </p>
                <textarea
                  value={editingPrompt}
                  onChange={e => setEditingPrompt(e.target.value)}
                  style={{
                    width: '100%', minHeight: 200, background: 'var(--bg)', border: '1px solid var(--border)',
                    borderRadius: 12, padding: '12px', fontSize: 12, color: 'var(--text)',
                    resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.7, boxSizing: 'border-box',
                  }}
                  placeholder="例: TOEIC 990点保持者のように答えてください。問題演習では解説を丁寧に。英語での回答も可。"
                />
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10 }}>
                  <button
                    onClick={handleSavePrompt}
                    disabled={saving || !room.agent_id}
                    style={{
                      background: saving ? 'var(--surface-elevated)' : room.color,
                      border: 'none', borderRadius: 10, padding: '10px 20px',
                      fontSize: 13, fontWeight: 700, color: saving ? 'var(--text-muted)' : '#1C1205',
                      cursor: saving ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {saving ? '保存中...' : '保存する'}
                  </button>
                  {saveMsg && <p style={{ fontSize: 12, color: saveMsg.includes('失敗') ? '#F87171' : '#4ADE80' }}>{saveMsg}</p>}
                </div>
              </div>
            )}
          </div>

        </div>
      )}
    </div>
  )
}
