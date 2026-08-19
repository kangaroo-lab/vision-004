'use client'
import { useState, useRef, useEffect } from 'react'
import { useRouter } from 'next/navigation'

type ChatMessage = { role: 'ai' | 'user'; text: string }

const INITIAL_AI_MSG: ChatMessage = {
  role: 'ai',
  text: '今、一番やりたいこと・達成したいことを教えて。',
}

const COL = { maxWidth: 680, margin: '0 auto', padding: '0 24px' }

export default function OnboardingWhy() {
  const router = useRouter()
  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_AI_MSG])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [researching, setResearching] = useState(false)
  const [searchContext, setSearchContext] = useState('')
  const [reachedValues, setReachedValues] = useState(false)
  const [idealSelfDraft, setIdealSelfDraft] = useState<string | null>(null)
  const [aiName, setAiName] = useState('凪')
  const bottomRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const isFirstMessage = useRef(true)

  useEffect(() => {
    setAiName(localStorage.getItem('ai_name') ?? '凪')
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, researching])

  const handleSend = async () => {
    const text = input.trim()
    if (!text || loading) return

    const userMsg: ChatMessage = { role: 'user', text }
    const nextMessages = [...messages, userMsg]
    setMessages(nextMessages)
    setInput('')
    if (textareaRef.current) textareaRef.current.style.height = 'auto'
    setLoading(true)

    // 最初のメッセージ: goal領域を調査して確認事項の仮説を取得
    let contextForThisTurn = searchContext
    if (isFirstMessage.current) {
      isFirstMessage.current = false
      setResearching(true)
      try {
        const r = await fetch('/api/v1/onboarding/intent-research', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ goal: text }),
        })
        if (r.ok) {
          const d = await r.json()
          if (d.research) {
            const ctx = [
              `ドメイン概要: ${d.research.domain_summary ?? ''}`,
              `一般的な期間: ${d.research.typical_timeline ?? ''}`,
              `現状レベル確認: ${d.research.level_check ?? ''}`,
              `よくある壁: ${(d.research.common_barriers ?? []).join(' / ')}`,
              `有効なリソース: ${(d.research.key_resources ?? []).join(' / ')}`,
            ].join('\n')
            setSearchContext(ctx)
            contextForThisTurn = ctx
          }
        }
      } catch { /* 調査失敗は無視して続行 */ } finally {
        setResearching(false)
      }
    }

    try {
      const apiMessages = nextMessages.map((m) => ({
        role: m.role === 'ai' ? 'assistant' : 'user',
        content: m.text,
      }))
      const res = await fetch('/api/v1/onboarding/why-drill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: apiMessages, search_context: contextForThisTurn }),
      })
      if (!res.ok) throw new Error(`${res.status}`)
      const data = await res.json()
      setMessages((prev) => [...prev, { role: 'ai', text: data.reply }])
      setReachedValues(data.reached_values)
      if (data.reached_values && data.ideal_self_draft) {
        setIdealSelfDraft(data.ideal_self_draft)
      }
    } catch (e) {
      console.error('why-drill error:', e)
      setMessages((prev) => [...prev, { role: 'ai', text: 'ごめん、うまく受け取れなかった。もう一度送ってみて。' }])
    } finally {
      setLoading(false)
    }
  }

  const handleNext = () => {
    if (idealSelfDraft) sessionStorage.setItem('ideal_self_draft', idealSelfDraft)
    router.push('/onboarding/ideal')
  }

  return (
    <div style={{ height: '100svh', display: 'flex', flexDirection: 'column', background: 'var(--bg)' }}>

      {/* header */}
      <div style={{ flexShrink: 0, padding: '14px 24px', borderBottom: '1px solid var(--border)' }}>
        <div style={{ ...COL, display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: '#1C1205', flexShrink: 0 }}>{aiName}</div>
          <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>{aiName}</span>
          <span style={{ fontSize: 13, color: 'var(--text-muted)', marginLeft: 4 }}>— あなたの目標を聞かせて</span>
        </div>
      </div>

      {/* messages */}
      <div style={{ flex: 1, overflowY: 'auto', paddingTop: 32 }}>
        {messages.map((msg, i) =>
          msg.role === 'ai' ? (
            <div key={i} style={{ ...COL, marginBottom: 28, display: 'flex', gap: 14, alignItems: 'flex-start' }}>
              <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: '#1C1205', flexShrink: 0, marginTop: 2 }}>{aiName}</div>
              <p style={{ fontSize: 16, lineHeight: 1.75, color: 'var(--text)', margin: 0 }}>{msg.text}</p>
            </div>
          ) : (
            <div key={i} style={{ ...COL, marginBottom: 28, display: 'flex', justifyContent: 'flex-end' }}>
              <div style={{ background: '#EDE4D4', borderRadius: '20px 20px 4px 20px', padding: '12px 18px', maxWidth: '80%' }}>
                <p style={{ fontSize: 16, lineHeight: 1.65, color: 'var(--text)', margin: 0, whiteSpace: 'pre-wrap' }}>{msg.text}</p>
              </div>
            </div>
          )
        )}

        {researching && (
          <div style={{ ...COL, marginBottom: 16 }}>
            <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>🔍 その目標について調べています...</span>
            </div>
          </div>
        )}
        {loading && !researching && (
          <div style={{ ...COL, marginBottom: 28, display: 'flex', gap: 14, alignItems: 'flex-start' }}>
            <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: '#1C1205', flexShrink: 0 }}>{aiName}</div>
            <p style={{ fontSize: 16, color: 'var(--text-muted)', margin: 0 }}>…</p>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* input */}
      <div style={{ flexShrink: 0, padding: '12px 24px 24px' }}>
        <div style={{ ...COL }}>
          {/* 次へボタン — 条件が揃ったとき表示、loading 中は disabled */}
          {reachedValues && (
            <button
              onClick={handleNext}
              disabled={loading}
              style={{
                width: '100%',
                background: loading ? 'var(--border)' : 'var(--accent)',
                color: '#1C1205',
                borderRadius: 14,
                padding: '14px 0',
                fontSize: 15,
                fontWeight: 600,
                border: 'none',
                cursor: loading ? 'not-allowed' : 'pointer',
                marginBottom: 10,
                transition: 'background 0.15s',
              }}
            >
              目標の整理ができた — 次へ →
            </button>
          )}

          {/* 入力フォーム — 常に表示 */}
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
              placeholder={reachedValues ? `違う場合はここで修正を伝えて` : `${aiName}に話しかける...`}
              disabled={loading}
              rows={1}
              style={{ width: '100%', background: 'transparent', border: 'none', outline: 'none', resize: 'none', fontSize: 16, color: 'var(--text)', lineHeight: 1.6, fontFamily: 'inherit', display: 'block' }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
              <button
                onClick={handleSend}
                disabled={!input.trim() || loading}
                style={{ width: 34, height: 34, borderRadius: '50%', background: input.trim() && !loading ? 'var(--accent)' : 'var(--border)', border: 'none', color: '#1C1205', fontSize: 15, cursor: input.trim() && !loading ? 'pointer' : 'not-allowed', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'background 0.15s' }}
              >↑</button>
            </div>
          </div>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center', marginTop: 8 }}>Shift+Enter で改行</p>
          <button
            onClick={async () => {
              try {
                await fetch('/api/v1/onboarding/plan', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ action: 'complete' }),
                })
              } catch { /* 失敗してもナビゲーションは続行 */ }
              router.push('/soa')
            }}
            style={{ display: 'block', width: '100%', fontSize: 13, color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'center', marginTop: 8, padding: '4px 0' }}
          >
            とりあえずスキップして使ってみる →
          </button>
        </div>
      </div>
    </div>
  )
}
