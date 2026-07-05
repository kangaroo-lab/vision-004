'use client'
import { useState, useRef, useEffect } from 'react'
import MarkdownMessage from '@/components/MarkdownMessage'

type Message = { role: 'ai' | 'user'; text: string; time: string }

function currentTime() {
  return new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })
}

export default function SoaPage() {
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [streaming, setStreaming] = useState(false)
  const [aiName, setAiName] = useState('凪')
  const [idealSelf, setIdealSelf] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const name = sessionStorage.getItem('ai_name') ?? '凪'
    const ideal = sessionStorage.getItem('ideal_self_statement') ?? ''
    setAiName(name)
    setIdealSelf(ideal)
    setMessages([{ role: 'ai', text: 'おはよう。今日はどんな日にしたい？', time: currentTime() }])
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleSend = async () => {
    const text = input.trim()
    if (!text || streaming) return

    setInput('')
    if (textareaRef.current) textareaRef.current.style.height = 'auto'
    setStreaming(true)

    const userMsg: Message = { role: 'user', text, time: currentTime() }
    setMessages((prev) => [...prev, userMsg])

    const aiTime = currentTime()
    setMessages((prev) => [...prev, { role: 'ai', text: '', time: aiTime }])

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
            if (event.type === 'delta') {
              aiText += event.content
              setMessages((prev) => {
                const next = [...prev]
                next[next.length - 1] = { role: 'ai', text: aiText, time: aiTime }
                return next
              })
            } else if (event.type === 'done' && event.conversation_id) {
              setConversationId(event.conversation_id)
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
                {msg.text
                  ? <MarkdownMessage text={msg.text} />
                  : <span style={{ color: 'var(--text-muted)', fontSize: 16 }}>…</span>
                }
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
