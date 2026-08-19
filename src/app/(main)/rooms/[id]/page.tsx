'use client'
import { useState, useRef, useEffect, use } from 'react'
import { useRouter } from 'next/navigation'
import MarkdownMessage from '@/components/MarkdownMessage'

type SideEffects =
  | { type: 'fitness'; saved: number; categories: string[] }
  | { type: 'finance'; saved: number; transactions: Array<{ type: string; amount: number; category: string }> }
  | null

type SourceItem = { title: string; url: string }
type EvalResult = { confidence: 'medium' | 'low'; reason: string }

type ChatMessage = { role: 'ai' | 'user'; text: string; time: string; sideEffects?: SideEffects; sources?: SourceItem[]; eval?: EvalResult; suggestNewGoal?: string }

type RoomInfo = {
  id: string
  title: string
  domain: string
  domain_label: string
  agent_id: string | null
  agent_name: string
  icon: string
  color: string
  conversation_id: string | null
}

function SideEffectsCard({ effects, color }: { effects: NonNullable<SideEffects>; color: string }) {
  if (effects.type === 'fitness') {
    const label = effects.categories.length > 0
      ? `${effects.categories.join('・')}トレを記録したよ`
      : `トレーニング ${effects.saved}件を記録したよ`
    return (
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: `${color}18`, border: `1px solid ${color}40`, borderRadius: 10, padding: '5px 10px', marginTop: 8 }}>
        <span style={{ fontSize: 13 }}>✅</span>
        <span style={{ fontSize: 12, color: color, fontWeight: 600 }}>{label}</span>
      </div>
    )
  }
  if (effects.type === 'finance') {
    const total = effects.transactions.reduce((s, t) => s + t.amount, 0)
    const label = effects.transactions.length === 1
      ? `${effects.transactions[0].category} ¥${effects.transactions[0].amount.toLocaleString()} を記録したよ`
      : `収支 ${effects.saved}件（¥${total.toLocaleString()}）を記録したよ`
    return (
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: `${color}18`, border: `1px solid ${color}40`, borderRadius: 10, padding: '5px 10px', marginTop: 8 }}>
        <span style={{ fontSize: 13 }}>✅</span>
        <span style={{ fontSize: 12, color: color, fontWeight: 600 }}>{label}</span>
      </div>
    )
  }
  return null
}

function currentTime() {
  return new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })
}

export default function RoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: roomId } = use(params)
  const router = useRouter()
  const [room, setRoom] = useState<RoomInfo | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    fetch(`/api/v1/rooms/${roomId}`)
      .then(r => r.json())
      .then(async data => {
        if (data.error) { setLoadError(true); return }
        setRoom(data)

        // APIから返ってきたconversation_idを優先（Soa会議ログ含む）
        const convId = data.conversation_id ?? localStorage.getItem(`vision_conv_${roomId}`)
        if (convId) {
          setConversationId(convId)
          localStorage.setItem(`vision_conv_${roomId}`, convId)
          try {
            const histRes = await fetch(`/api/v1/conversations/${convId}`)
            if (histRes.ok) {
              const histData = await histRes.json()
              if (histData.messages?.length) {
                const restored: ChatMessage[] = histData.messages.map((m: { role: string; content: string; created_at: string }) => ({
                  role: m.role === 'assistant' ? 'ai' : 'user',
                  text: m.content,
                  time: new Date(m.created_at).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }),
                }))
                setMessages(restored)
                return
              }
            }
          } catch { /* 復元失敗時はウェルカムメッセージで続行 */ }
        }

        setMessages([{
          role: 'ai',
          text: `こんにちは！${data.domain_label}について何でも相談して。`,
          time: currentTime(),
        }])
      })
      .catch(() => setLoadError(true))
  }, [roomId])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleSend = async () => {
    const text = input.trim()
    if (!text || streaming || !room) return

    setInput('')
    if (textareaRef.current) textareaRef.current.style.height = 'auto'
    setStreaming(true)

    const userMsg: ChatMessage = { role: 'user', text, time: currentTime() }
    setMessages(prev => [...prev, userMsg])

    const aiTime = currentTime()
    setMessages(prev => [...prev, { role: 'ai', text: '', time: aiTime }])

    try {
      const res = await fetch('/api/v1/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          conversation_id: conversationId,
          agent_id: room.agent_id,
        }),
      })
      if (!res.ok || !res.body) throw new Error('通信エラー')

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let aiText = ''
      let pendingSources: SourceItem[] | undefined
      let pendingEval: EvalResult | undefined

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          try {
            const event = JSON.parse(line.slice(6))
            if (event.type === 'searching') {
              setMessages(prev => {
                const next = [...prev]
                next[next.length - 1] = { role: 'ai', text: `🔍 「${event.query}」を検索中...`, time: aiTime }
                return next
              })
            } else if (event.type === 'sources') {
              pendingSources = event.items
            } else if (event.type === 'eval') {
              pendingEval = { confidence: event.confidence, reason: event.reason }
            } else if (event.type === 'delta') {
              aiText += event.content
              setMessages(prev => {
                const next = [...prev]
                next[next.length - 1] = { role: 'ai', text: aiText, time: aiTime }
                return next
              })
            } else if (event.type === 'done') {
              if (event.conversation_id) {
                setConversationId(event.conversation_id)
                localStorage.setItem(`vision_conv_${roomId}`, event.conversation_id)
              }
              setMessages(prev => {
                const next = [...prev]
                const last = { ...next[next.length - 1] }
                if (event.side_effects) last.sideEffects = event.side_effects
                if (event.side_effects?.suggest_new_goal) last.suggestNewGoal = String(event.side_effects.suggest_new_goal)
                if (pendingSources) last.sources = pendingSources
                if (pendingEval) last.eval = pendingEval
                next[next.length - 1] = last
                return next
              })
            }
          } catch { /* skip */ }
        }
      }
    } catch {
      setMessages(prev => {
        const next = [...prev]
        next[next.length - 1] = {
          role: 'ai',
          text: 'ごめん、うまく受け取れなかった。もう一度送ってみて。',
          time: currentTime(),
        }
        return next
      })
    } finally {
      setStreaming(false)
    }
  }

  if (loadError) {
    return (
      <div style={{ height: '100%', background: 'var(--bg)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
        <p style={{ fontSize: 14, color: 'var(--text-muted)' }}>ルームが見つかりませんでした</p>
        <button onClick={() => router.back()} style={{ fontSize: 13, color: 'var(--accent-light)', background: 'none', border: 'none', cursor: 'pointer' }}>← 戻る</button>
      </div>
    )
  }

  if (!room) {
    return (
      <div style={{ height: '100%', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ fontSize: 14, color: 'var(--text-muted)' }}>読み込み中...</p>
      </div>
    )
  }

  return (
    <div style={{ height: '100%', background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>

      {/* header */}
      <div className="sticky-header" style={{ padding: '14px 16px 12px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
        <button onClick={() => router.back()} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 22, cursor: 'pointer', padding: '0 2px', lineHeight: 1 }}>‹</button>
        <div style={{ width: 36, height: 36, borderRadius: '50%', background: `${room.color}25`, border: `2px solid ${room.color}60`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16 }}>{room.icon}</div>
        <div style={{ flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <p style={{ fontSize: 15, fontWeight: 600, color: 'var(--text)' }}>{room.agent_name}</p>
            <span style={{ fontSize: 10, color: room.color, background: `${room.color}20`, borderRadius: 8, padding: '1px 7px' }}>{room.domain_label}</span>
          </div>
          <p style={{ fontSize: 11, color: '#4ADE80' }}>● オンライン</p>
        </div>
        <button
          onClick={() => router.push(`/rooms/${roomId}/domain`)}
          style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, padding: '6px 12px', fontSize: 12, color: 'var(--accent-light)', cursor: 'pointer', flexShrink: 0 }}
        >
          詳細 →
        </button>
      </div>

      {/* messages */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '24px 20px', display: 'flex', flexDirection: 'column', gap: 24, minHeight: 0 }}>
        {messages.map((msg, i) => (
          <div key={i}>
            {msg.role === 'ai' ? (
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <div style={{ width: 32, height: 32, borderRadius: '50%', background: `${room.color}25`, border: `1.5px solid ${room.color}60`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, flexShrink: 0 }}>
                  {room.icon}
                </div>
                <div style={{ flex: 1, paddingTop: 6, minWidth: 0 }}>
                  {msg.text
                    ? <MarkdownMessage text={msg.text} />
                    : <span style={{ color: 'var(--text-muted)', fontSize: 16 }}>…</span>
                  }
                  {msg.sideEffects && <SideEffectsCard effects={msg.sideEffects} color={room.color} />}
                  {msg.sources && msg.sources.length > 0 && (
                    <div style={{ marginTop: 10, padding: '10px 12px', background: 'var(--surface-elevated)', borderRadius: 12, borderLeft: `2px solid ${room.color}` }}>
                      <p style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 6, letterSpacing: '0.06em' }}>参考リンク</p>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {msg.sources.map((s, si) => (
                          <a key={si} href={s.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: room.color, textDecoration: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block' }}>
                            ↗ {s.title || s.url}
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                  {msg.eval && (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginTop: 8, background: msg.eval.confidence === 'low' ? '#F8717120' : '#FACC1520', border: `1px solid ${msg.eval.confidence === 'low' ? '#F8717160' : '#FACC1560'}`, borderRadius: 8, padding: '3px 9px' }}>
                      <span style={{ fontSize: 11 }}>{msg.eval.confidence === 'low' ? '🔴' : '🟡'}</span>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>要確認{msg.eval.reason ? `・${msg.eval.reason}` : ''}</span>
                    </div>
                  )}
                  {msg.suggestNewGoal && (
                    <div style={{ marginTop: 10 }}>
                      <a href={'/goals/new' + (msg.suggestNewGoal ? '?goal=' + encodeURIComponent(msg.suggestNewGoal) : '')} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'var(--accent)', color: '#1C1205', borderRadius: 10, padding: '7px 14px', fontSize: 13, fontWeight: 600, textDecoration: 'none' }}>
                        + 新しいゴールを追加 →
                      </a>
                    </div>
                  )}
                  <p style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 6 }}>{msg.time}</p>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <div style={{ maxWidth: '75%' }}>
                  <div style={{ background: 'var(--accent)', borderRadius: '20px 20px 4px 20px', padding: '11px 16px', display: 'inline-block' }}>
                    <p style={{ fontSize: 15, lineHeight: 1.6, color: '#1C1205', whiteSpace: 'pre-line', margin: 0 }}>{msg.text}</p>
                  </div>
                  <p style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4, textAlign: 'right' }}>{msg.time}</p>
                </div>
              </div>
            )}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* input */}
      <div style={{ flexShrink: 0, padding: '12px 16px 20px', background: 'rgba(255,251,244,0.95)', backdropFilter: 'blur(14px)', borderTop: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end' }}>
          <textarea
            ref={textareaRef}
            value={input}
            onChange={e => {
              setInput(e.target.value)
              e.target.style.height = 'auto'
              e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`
            }}
            onKeyDown={e => e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && (e.preventDefault(), handleSend())}
            placeholder={`${room.agent_name}に話しかける...`}
            disabled={streaming}
            rows={1}
            style={{ flex: 1, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 24, padding: '11px 18px', fontSize: 15, color: 'var(--text)', outline: 'none', resize: 'none', fontFamily: 'inherit', lineHeight: 1.5 }}
          />
          <button
            onClick={handleSend}
            disabled={!input.trim() || streaming}
            style={{ width: 40, height: 40, borderRadius: '50%', background: input.trim() && !streaming ? room.color : 'var(--border)', border: 'none', color: '#1C1205', fontSize: 16, cursor: input.trim() && !streaming ? 'pointer' : 'not-allowed', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transition: 'background 0.15s' }}
          >↑</button>
        </div>
        <p style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'center', marginTop: 6 }}>Shift+Enter で改行</p>
      </div>
    </div>
  )
}
