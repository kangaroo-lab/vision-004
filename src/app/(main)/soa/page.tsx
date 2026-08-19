'use client'
import { useState, useRef, useEffect } from 'react'
import MarkdownMessage from '@/components/MarkdownMessage'

type MeetingEntry = { name: string; icon: string; content: string }
type SourceItem = { title: string; url: string }
type EvalResult = { confidence: 'medium' | 'low'; reason: string }
type Message = {
  role: 'ai' | 'user'
  text: string
  time: string
  meetingLog?: MeetingEntry[]
  suggestNewGoal?: string
  routingName?: string
  sources?: SourceItem[]
  eval?: EvalResult
}

function currentTime() {
  return new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })
}

function MeetingLogCard({ log }: { log: MeetingEntry[] }) {
  return (
    <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
      <p style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: '0.07em', marginBottom: 8 }}>会議ログ</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {log.map((entry, i) => (
          <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <div style={{ width: 24, height: 24, borderRadius: '50%', background: 'var(--surface-elevated)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, flexShrink: 0, marginTop: 1 }}>
              {entry.icon}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 3 }}>{entry.name}</p>
              <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '0 12px 12px 12px', padding: '8px 11px' }}>
                <p style={{ fontSize: 12, color: 'var(--text)', lineHeight: 1.65, margin: 0 }}>{entry.content}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function SoaPage() {
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [streaming, setStreaming] = useState(false)
  const [consultingTeam, setConsultingTeam] = useState(false)
  const [meetingStatus, setMeetingStatus] = useState('')
  const [aiName, setAiName] = useState('凪')
  const [idealSelf, setIdealSelf] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    // V4-UX-002: localStorage に変更（sessionStorage はタブを閉じると消えるため）
    const name = localStorage.getItem('ai_name') ?? '凪'
    const ideal = localStorage.getItem('ideal_self_statement') ?? ''
    setAiName(name)
    setIdealSelf(ideal)

    const today = new Date().toISOString().split('T')[0]
    const hour = new Date().getHours()

    const showBriefing = () => {
      // 保存済みconversation_idをクエリパラムとして渡す（ブリーフィングDB保存のため）
      const storedConvId = localStorage.getItem('vision_soa_conv')
      const convParam = storedConvId ? `?conv=${encodeURIComponent(storedConvId)}` : ''

      // 夜まとめ（20:00以降・当日未取得）
      const eveningDate = localStorage.getItem('vision_evening_date')
      if (hour >= 20 && eveningDate !== today) {
        setMessages([{ role: 'ai', text: '今日の振り返りをまとめてるよ...', time: currentTime() }])
        fetch(`/api/v1/batch/evening${convParam}`)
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
        fetch(`/api/v1/batch/morning${convParam}`)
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
    }

    // 新規エージェント着任（計画設定直後）の紹介メッセージ
    const newAgentRaw = sessionStorage.getItem('new_agent')
    if (newAgentRaw) {
      sessionStorage.removeItem('new_agent')
      try {
        const ag = JSON.parse(newAgentRaw) as { name: string; reading: string; goal_title: string; domain: string }
        const domainLabel: Record<string, string> = { fitness: 'フィットネス', finance: '家計・財務', study: '学習', custom: '目標管理' }
        const label = domainLabel[ag.domain] ?? '担当領域'
        setMessages([{
          role: 'ai',
          text: `ゴール「${ag.goal_title}」を設定したよ！\n\n私（Soa）に加えて、${label}の専門AI **${ag.name}**（${ag.reading}）がチームに加わりました。${ag.name}に相談したいことがあれば、自然に話しかけてみて。私が適切につないでいきます。\n\nまず、何から始めたい？`,
          time: currentTime(),
        }])
        return
      } catch { /* パース失敗なら通常フロー */ }
    }

    // V4-UX-001: 以前の会話履歴を復元
    const storedConvId = localStorage.getItem('vision_soa_conv')
    if (storedConvId) {
      setConversationId(storedConvId)
      fetch(`/api/v1/conversations/${storedConvId}`)
        .then(r => r.ok ? r.json() : null)
        .then(data => {
          if (data?.messages?.length) {
            const restored: Message[] = data.messages.map((m: { role: string; content: string; created_at: string; metadata?: { meeting_log?: MeetingEntry[] } }) => ({
              role: (m.role === 'assistant' ? 'ai' : 'user') as Message['role'],
              text: m.content,
              time: new Date(m.created_at).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }),
              meetingLog: m.metadata?.meeting_log ?? undefined,
            }))
            setMessages(restored)
          } else {
            showBriefing()
          }
        })
        .catch(() => showBriefing())
      return
    }

    showBriefing()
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
    let pendingSources: SourceItem[] | undefined
    let pendingEval: EvalResult | undefined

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
            if (event.type === 'searching' || event.type === 'meeting') {
              setConsultingTeam(true)
              if (event.type === 'meeting') setMeetingStatus(event.status ?? '')
            } else if (event.type === 'sources') {
              pendingSources = event.items
            } else if (event.type === 'eval') {
              pendingEval = { confidence: event.confidence, reason: event.reason }
            } else if (event.type === 'routing') {
              pendingRoutingName = event.target
            } else if (event.type === 'delta') {
              setConsultingTeam(false)
              setMeetingStatus('')
              aiText += event.content
              setMessages((prev) => {
                const next = [...prev]
                next[next.length - 1] = { role: 'ai', text: aiText, time: aiTime, routingName: pendingRoutingName }
                return next
              })
            } else if (event.type === 'done') {
              if (event.conversation_id) {
                setConversationId(event.conversation_id)
                localStorage.setItem('vision_soa_conv', event.conversation_id)
              }
              if (event.side_effects?.meeting_log) pendingMeetingLog = event.side_effects.meeting_log
              const suggestNewGoal = event.side_effects?.suggest_new_goal ? String(event.side_effects.suggest_new_goal) : ''
              setMessages((prev) => {
                const next = [...prev]
                next[next.length - 1] = {
                  role: 'ai',
                  text: aiText,
                  time: aiTime,
                  meetingLog: pendingMeetingLog,
                  suggestNewGoal,
                  routingName: pendingRoutingName,
                  sources: pendingSources,
                  eval: pendingEval,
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
        <p style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center', padding: '6px 0 0', maxWidth: 680, margin: '0 auto' }}>
          複数の目標について一緒に悩みたいときは「ジムとお金、両方不安」みたいに話しかけて
        </p>
      </div>

      {/* messages */}
      <div style={{ flex: 1, overflowY: 'auto', paddingTop: 32, minHeight: 0 }}>
        {messages.map((msg, i) =>
          msg.role === 'ai' ? (
            <div key={i} style={{ maxWidth: 680, margin: '0 auto 28px', padding: '0 24px', display: 'flex', gap: 14, alignItems: 'flex-start' }}>
              <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--surface-elevated)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: 'var(--accent-light)', flexShrink: 0, marginTop: 2 }}>{aiName}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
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
                {msg.sources && msg.sources.length > 0 && (
                  <div style={{ marginTop: 10, padding: '10px 12px', background: 'var(--surface-elevated)', borderRadius: 12, borderLeft: '2px solid var(--accent)' }}>
                    <p style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 6, letterSpacing: '0.06em' }}>参考リンク</p>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {msg.sources.map((s, si) => (
                        <a key={si} href={s.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: 'var(--accent-light)', textDecoration: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block' }}>
                          ↗ {s.title || s.url}
                        </a>
                      ))}
                    </div>
                  </div>
                )}
                {msg.suggestNewGoal && (
                  <div style={{ marginTop: 10 }}>
                    <a href={'/goals/new' + (msg.suggestNewGoal ? '?goal=' + encodeURIComponent(msg.suggestNewGoal) : '')} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'var(--accent)', color: '#1C1205', borderRadius: 10, padding: '7px 14px', fontSize: 13, fontWeight: 600, textDecoration: 'none' }}>
                      + 新しいゴールを追加 →
                    </a>
                  </div>
                )}
                {msg.eval && (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginTop: 8, background: msg.eval.confidence === 'low' ? '#F8717120' : '#FACC1520', border: `1px solid ${msg.eval.confidence === 'low' ? '#F8717160' : '#FACC1560'}`, borderRadius: 8, padding: '3px 9px' }}>
                    <span style={{ fontSize: 11 }}>{msg.eval.confidence === 'low' ? '🔴' : '🟡'}</span>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>要確認{msg.eval.reason ? `・${msg.eval.reason}` : ''}</span>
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
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--accent)', display: 'inline-block', animation: 'ai-pulse 1.4s ease-in-out infinite', flexShrink: 0 }} />
              <div>
                <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', margin: 0 }}>
                  {({ consulting: '専門家チームに相談中', facilitating: '意見を整理中', synthesizing: '回答を作成中', reviewing: '品質を審査中', revising: '回答を修正中' } as Record<string, string>)[meetingStatus] ?? '処理中'}..<span style={{ animation: 'blink 1s step-start infinite' }}>.</span>
                </p>
                <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0, marginTop: 2 }}>
                  {meetingStatus === 'reviewing' || meetingStatus === 'revising' ? '品質チェック中です' : 'より良い回答を作っています'}
                </p>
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
