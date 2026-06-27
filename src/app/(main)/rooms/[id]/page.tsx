'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import MarkdownMessage from '@/components/MarkdownMessage'

const roomData: Record<string, { name: string; domain: string; icon: string; color: string; messages: { role: string; text: string; time: string }[] }> = {
  finance: {
    name: '燈', domain: '家計', icon: '💰', color: '#FACC15',
    messages: [
      { role: 'user', text: '先月の家計どうだった？', time: '昨日' },
      {
        role: 'ai',
        text: `## 5月の家計レポート

| 項目 | 金額 |
|------|------|

- **収入** ¥380,000
- **支出** ¥298,500
- **貯蓄** ¥81,500 \`21.4%\`

---

### 注目ポイント

貯蓄率は目標の **20%** をクリア。ただし食費が予算オーバー。`,
        time: '昨日',
      },
      { role: 'user', text: '食費の内訳見せて', time: '昨日' },
      {
        role: 'ai',
        text: `### 食費内訳（5月）

- スーパー: **¥38,200**
- 外食: ¥22,800
- カフェ: ¥8,400

合計 \`¥69,400\` — 予算¥60,000に対して **+¥9,400（115%）**

カフェ代が前月比+¥3,200。外出が増えた週が原因。来月は \`¥6,000\` を上限にするといい。`,
        time: '昨日',
      },
    ],
  },
  fitness: {
    name: '颯', domain: 'フィットネス', icon: '💪', color: '#4ADE80',
    messages: [
      {
        role: 'ai',
        text: `## 今週のトレーニングログ

- 6/23（火） 背筋トレ ✅
- 6/24（水） 胸トレ ✅
- 6/26（金） **未実施**

週3回ペースで順調。このまま継続すれば月末の目標達成できる。`,
        time: '今日',
      },
      { role: 'user', text: '今日も筋トレ→サウナ行くつもり', time: '今日' },
      {
        role: 'ai',
        text: `完璧！今週3回目になるね。

### 今日のおすすめ

胸トレ2日後なので今日は **脚 or 肩** がいい。

1. スクワット 4×10
2. レッグプレス 3×12
3. カーフレイズ 3×15

---

サウナ後は **30分以内にプロテイン**。忘れずに。`,
        time: '今日',
      },
    ],
  },
}

export default function RoomPage({ params }: { params: { id: string } }) {
  const router = useRouter()
  const [input, setInput] = useState('')
  const room = roomData[params.id] || roomData.finance

  return (
    <div style={{ height: '100%', background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>

      {/* header */}
      <div className="sticky-header" style={{ padding: '14px 16px 12px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
        <button onClick={() => router.back()} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 22, cursor: 'pointer', padding: '0 2px', lineHeight: 1 }}>‹</button>
        <div style={{ width: 36, height: 36, borderRadius: '50%', background: `${room.color}25`, border: `2px solid ${room.color}60`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16 }}>{room.icon}</div>
        <div style={{ flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <p style={{ fontSize: 15, fontWeight: 600, color: 'var(--text)' }}>{room.name}</p>
            <span style={{ fontSize: 10, color: room.color, background: `${room.color}20`, borderRadius: 8, padding: '1px 7px' }}>{room.domain}</span>
          </div>
          <p style={{ fontSize: 11, color: '#4ADE80' }}>● オンライン</p>
        </div>
        <button
          onClick={() => router.push(`/rooms/${params.id}/domain`)}
          style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, padding: '6px 12px', fontSize: 12, color: 'var(--accent-light)', cursor: 'pointer', flexShrink: 0 }}
        >
          詳細 →
        </button>
      </div>

      {/* messages */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '24px 20px', display: 'flex', flexDirection: 'column', gap: 24, minHeight: 0 }}>
        {room.messages.map((msg, i) => (
          <div key={i}>
            {msg.role === 'ai' ? (
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <div style={{ width: 32, height: 32, borderRadius: '50%', background: `${room.color}25`, border: `1.5px solid ${room.color}60`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, flexShrink: 0 }}>{room.icon}</div>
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
      </div>

      {/* input */}
      <div style={{ flexShrink: 0, padding: '12px 16px', background: 'rgba(255,251,244,0.95)', backdropFilter: 'blur(14px)', borderTop: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end' }}>
          <input
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder={`${room.name}に話しかける...`}
            style={{ flex: 1, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 24, padding: '11px 18px', fontSize: 15, color: 'var(--text)', outline: 'none' }}
          />
          <button style={{ width: 40, height: 40, borderRadius: '50%', background: input ? room.color : 'var(--border)', border: 'none', color: '#1C1205', fontSize: 16, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transition: 'background 0.15s' }}>↑</button>
        </div>
      </div>
    </div>
  )
}
