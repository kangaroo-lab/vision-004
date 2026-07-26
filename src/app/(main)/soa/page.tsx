'use client'
import { useState, useRef, useEffect } from 'react'
import MarkdownMessage from '@/components/MarkdownMessage'

type MeetingEntry = { name: string; icon: string; content: string }
type Message = {
  role: 'ai' | 'user'
  text: string
  time: string
  meetingLog?: MeetingEntry[]
  suggestNewGoal?: boolean
  routingName?: string
}

function currentTime() {
  return new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })
}

function MeetingLogCard({ log }: { log: MeetingEntry[] }) {
  const [open, setOpen] = useState(false)
  return (
    <div style={{ marginTop: 10 }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 10, padding: '6px 12px', fontSize: 12, color: 'var(--text-muted)', cursor: 'pointer' }}
      >
        <span>🤝 チームの会議ログ</span>
        <span style={{ fontSize: 10 }}>{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {log.map((entry, i) => (
            <div key={i} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '10px 14px' }}>
              <p style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>{entry.icon} {entry.name}</p>
              <p style={{ fontSize: 13, color: 'var(--text)', lineHeight: 1.6, margin: 0 }}>{entry.content}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function SoaPage() {
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [streaming, setStreaming] = useState(false)
  const [consultingTeam, setConsultingTeam] = useState(false)
  const [aiName, setAiName] = useState('凪')
  const [idealSelf, setIdealSelf] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const name = sessionStorage.getItem('ai_name') ?? '凪'
    const ideal = sessionStorage.getItem('ideal_self_statement') ?? ''
    setAiName(name)
    setIdealSelf(ideal)

    const today = new Date().toISOString().split('T')[0]
    const hour = new Date().getHours()

    // 夜まとめ（20:00以降・当日未取得）
    const eveningDate = localStorage.getItem('vision_evening_date')
    if (hour >= 20 && eveningDate !== today) {
      setMessages([{ role: 'ai', text: '今日の振り返りをまとめてるよ...', time: currentTime() }])
      fetch('/api/v1/batch/evening')
        .then(r => r.json())
        .then(data => {
          const text = data.summary || '今日もお疲れさま。また明日。'
          localStorage.setItem('vision_evening_date', today)
          setMessages([{ role: 'ai', text, time: currentTime() }])
        })
        .catch(() => {
          setMessages([{ role: 'ai', text: '今日はどんな一日だった？', time: currentTime() }])
        })
      return
    }

    // 朝ブリーフィング（当日未取得）
    const briefingDate = localStorage.getItem('vision_briefing_date')
    if (briefingDate === today) {
      const cached = localStorage.getItem('vision_briefing_text')
      setMessages([{ role: 'ai', text: cached ?? 'おはよう。今日はどんな日にしたい？', time: currentTime() }])
    } else {
      setMessages([{ role: 'ai', text: '今日のブリーフィングを準備してる...', time: currentTime() }])
      fetch('/api/v1/batch/morning')
        .then(r => r.json())
        .then(data => {
          const text = data.briefing || 'おはよう。今日はどんな日にしたい？'
          localStorage.setItem('vision_briefing_date', today)
          localStorage.setItem('vision_briefing_text', text)
          setMessages([{ role: 'ai', text, time: currentTime() }])
        })
        .catch(() => {
          setMessages([{ role: 'ai', text: 'おはよう。今日はどんな日にしたい？', time: currentTime() }])
        })
    }
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, consultingTeam])

  const handleSend = async () => {
    const text = input.trim()
    if (!text || streaming) return

    setInput('')
    if (textareaRef.current) textareaRef.current.style.height = 'auto'
    setStreaming(true)
    setConsultingTeam(false)

    const userMsg: Message = { role: 'user', text, time: currentTime() }
    setMessages((prev) => [...prev, userMsg])

    const aiTime = currentTime()
    setMessages((prev) => [...prev, { role: 'ai', text: '', time: aiTime }])

    let pendingMeetingLog: MeetingEntry[] | undefined
    let pendingRoutingName: string | undefined

    try {
      const res = await fetch('/api/v1/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, conversation_id: conversationId }),
      })
      if (!res.ok || !res.body) throw new Error('通信エラー')

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let aiText = ''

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
            if (event.type === 'meeting') {
              setConsultingTeam(true)
            } else if (event.type === 'routing') {
              pendingRoutingName = event.target
            } else if (event.type === 'delta') {
              setConsultingTeam(false)
              aiText += event.content
              setMessages((prev) => {
                const next = [...prev]
                next[next.length - 1] = { role: 'ai', text: aiText, time: aiTime, routingName: pendingRoutingName }
                return next
              })
            } else if (event.type === 'done') {
              if (event.conversation_id) setConversationId(event.conversation_id)
              if (event.side_effects?.meeting_log) pendingMeetingLog = event.side_effects.meeting_log
              const suggestNewGoal = event.side_effects?.suggest_new_goal ?? false
              setMessages((prev) => {
                const next = [...prev]
                next[next.length - 1] = {
                  role: 'ai',
                  text: aiText,
                  time: aiTime,
                  meetingLog: pendingMeetingLog,
                  suggestNewGoal,
                  routingName: pendingRoutingName,
                }
                return next
              })
            }
          } catch { /* skip */ }
        }
      }
    } catch {
      setMessages((prev) => {
        const next = [...prev]
        next[next.length - 1] = { role: 'ai', text: 'ごめん、うまく受け取れなかった。もう一度送ってみて。', time: currentTime() }
        return next
      })
    } finally {
      setStreaming(false)
      setConsultingTeam(false)
    }
  }

  return (
    <div style={{ height: '100%', background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>

      {/* header */}
      <div className="sticky-header" style={{ flexShrink: 0, padding: '14px 24px', borderBottom: '1px solid var(--border)' }}>
        <div style={{ maxWidth: 680, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: '#1C1205' }}>{aiName}</div>
            <div>
              <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>{aiName}</span>
              <span style={{ fontSize: 11, color: '#4ADE80', marginLeft: 8 }}>● オンライン</span>
            </div>
          </div>
          {idealSelf && (
            <div style={{ background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 20, padding: '4px 12px', display: 'flex', alignItems: 'center', gap: 6, maxWidth: '55%' }}>
              <span style={{ fontSize: 10, color: 'var(--accent)', fontWeight: 600 }}>✦</span>
              <span style={{ fontSize: 11, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{idealSelf}</span>
            </div>
          )}
        </div>
      </div>

      {/* messages */}
      <div style={{ flex: 1, overflowY: 'auto', paddingTop: 32, minHeight: 0 }}>
        {messages.map((msg, i) =>
          msg.role === 'ai' ? (
            <div key={i} style={{ maxWidth: 680, margin: '0 auto 28px', padding: '0 24px', display: 'flex', gap: 14, alignItems: 'flex-start' }}>
              <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--surface-elevated)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: 'var(--accent-light)', flexShrink: 0, marginTop: 2 }}>{aiName}</div>
              <div style={{ flex: 1 }}>
                {msg.routingName && (
                  <p style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
                    → <span style={{ color: 'var(--accent-light)' }}>{msg.routingName}</span> が答えます
                  </p>
                )}
                {msg.text
                  ? <MarkdownMessage text={msg.text} />
                  : <span style={{ color: 'var(--text-muted)', fontSize: 16 }}>…</span>
                }
                {msg.meetingLog && msg.meetingLog.length > 0 && (
                  <MeetingLogCard log={msg.meetingLog} />
                )}
                {msg.suggestNewGoal && (
                  <div style={{ marginTop: 10 }}>
                    <a href="/goals/new" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'var(--accent)', color: '#1C1205', borderRadius: 10, padding: '7px 14px', fontSize: 13, fontWeight: 600, textDecoration: 'none' }}>
                      + 新しいゴールを追加 →
                    </a>
                  </div>
                )}
                <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>{msg.time}</p>
              </div>
            </div>
          ) : (
            <div key={i} style={{ maxWidth: 680, margin: '0 auto 28px', padding: '0 24px', display: 'flex', justifyContent: 'flex-end' }}>
              <div>
                <div style={{ background: '#EDE4D4', borderRadius: '20px 20px 4px 20px', padding: '12px 18px', maxWidth: 480 }}>
                  <p style={{ fontSize: 16, lineHeight: 1.65, color: 'var(--text)', margin: 0, whiteSpace: 'pre-wrap' }}>{msg.text}</p>
                </div>
                <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4, textAlign: 'right' }}>{msg.time}</p>
              </div>
            </div>
          )
        )}

        {/* チームが相談中バナー */}
        {consultingTeam && (
          <div style={{ maxWidth: 680, margin: '0 auto 16px', padding: '0 24px' }}>
            <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 16 }}>🤝</span>
              <div>
                <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', margin: 0 }}>チームが相談中...</p>
                <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0, marginTop: 2 }}>各専門AIから意見を集めています</p>
              </div>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* input */}
      <div style={{ flexShrink: 0, padding: '12px 24px 24px', background: 'var(--bg)', borderTop: '1px solid var(--border)' }}>
        <div style={{ maxWidth: 680, margin: '0 auto' }}>
          <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: 16, padding: '12px 16px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => {
                setInput(e.target.value)
                e.target.style.height = 'auto'
                e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`
              }}
              onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && (e.preventDefault(), handleSend())}
              placeholder={`${aiName}に話しかける...`}
              disabled={streaming}
              rows={1}
              style={{ width: '100%', background: 'transparent', border: 'none', outline: 'none', resize: 'none', fontSize: 16, color: 'var(--text)', lineHeight: 1.6, fontFamily: 'inherit', display: 'block' }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
              <button
                onClick={handleSend}
                disabled={!input.trim() || streaming}
                style={{ width: 34, height: 34, borderRadius: '50%', background: input.trim() && !streaming ? 'var(--accent)' : 'var(--border)', border: 'none', color: '#1C1205', fontSize: 15, cursor: input.trim() && !streaming ? 'pointer' : 'not-allowed', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'background 0.15s' }}
              >↑</button>
            </div>
          </div>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center', marginTop: 8 }}>Shift+Enter で改行</p>
        </div>
      </div>
    </div>
  )
}
