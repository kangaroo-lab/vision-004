'use client'
import { useState } from 'react'
import MarkdownMessage from '@/components/MarkdownMessage'

type Message = { role: 'ai' | 'user'; text: string; time: string }

const initialMessages: Message[] = [
  { role: 'ai', text: 'おはよう。今日はどんな日にしたい？', time: '07:02' },
  { role: 'user', text: '有給取ったからゆっくりしながら作業したい', time: '07:10' },
  { role: 'ai', text: 'いいね。「**自分の力で進む日**」にできそう。\n今日やりたいことを3つ挙げてみよう。', time: '07:10' },
  { role: 'user', text: 'VISION-004のモック、英語の勉強、買い物', time: '07:12' },
  {
    role: 'ai',
    text: `完璧なバランス。今日の優先順位をまとめるね。

## 今日のフォーカス

- **VISION-004モック** — 午前中に集中。デザイン確認まで
- **英語学習** — Karpathyの動画1本（英語音声で）
- **買い物** — 夕方でOK

---

### 燈からの補足

TOEIC受験費用 \`¥7,810\` は今月中に確保推奨。7月末受験なら今週動いておくといい。`,
    time: '07:12',
  },
]

export default function SoaPage() {
  const [input, setInput] = useState('')
  const [messages] = useState<Message[]>(initialMessages)

  return (
    <div style={{ height: '100%', background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>

      {/* header */}
      <div className="sticky-header" style={{ padding: '14px 20px 12px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 700, color: '#1C1205' }}>凪</div>
            <div>
              <p style={{ fontSize: 15, fontWeight: 600, color: 'var(--text)' }}>凪</p>
              <p style={{ fontSize: 11, color: '#4ADE80' }}>● オンライン</p>
            </div>
          </div>
          <div style={{ background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 20, padding: '4px 12px', display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 10, color: 'var(--accent-light)', fontWeight: 600 }}>✦</span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>自分の力で世界とつながれる自分</span>
          </div>
        </div>
      </div>

      {/* messages */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 24, minHeight: 0 }}>
        {messages.map((msg, i) => (
          <div key={i}>
            {msg.role === 'ai' ? (
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--surface-elevated)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: 'var(--accent-light)', flexShrink: 0 }}>凪</div>
                <div style={{ flex: 1, paddingTop: 6 }}>
                  <MarkdownMessage text={msg.text} />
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

        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <div style={{ width: 32, height: 32, flexShrink: 0 }} />
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '10px 14px' }}>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>颯 × 燈 から提案</p>
            <p style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--text)' }}>英語学習とフィジカルを連動させるなら、Karpathyの動画を英語で観ながらルームランナーが最短ルート。</p>
          </div>
        </div>
      </div>

      {/* input */}
      <div style={{ flexShrink: 0, padding: '12px 16px', background: 'rgba(255,251,244,0.95)', backdropFilter: 'blur(14px)', borderTop: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end' }}>
          <input
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder="凪に話しかける..."
            style={{ flex: 1, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 24, padding: '11px 18px', fontSize: 15, color: 'var(--text)', outline: 'none' }}
          />
          <button style={{ width: 40, height: 40, borderRadius: '50%', background: input ? 'var(--accent)' : 'var(--border)', border: 'none', color: '#1C1205', fontSize: 16, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transition: 'background 0.15s' }}>↑</button>
        </div>
      </div>
    </div>
  )
}
