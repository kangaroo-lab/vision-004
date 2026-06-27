'use client'
import { useRouter } from 'next/navigation'

const messages = [
  { role: 'ai', text: '最近、達成したいことや気になっていることはありますか？' },
  { role: 'user', text: '英語をちゃんと話せるようになりたいんだよね' },
  { role: 'ai', text: 'いいですね。英語を話せるようになりたい——なぜそう思うようになったんですか？' },
  { role: 'user', text: '外国人の友達と、普通に会話できるようになりたくて' },
  { role: 'ai', text: 'その「普通に会話できる」状態になったとき、どんな気持ちになれそうですか？' },
  { role: 'user', text: '誰かに頼らず、自分の力で世界と繋がれる感覚かな' },
  { role: 'ai', text: 'なるほど。「自律して世界と繋がれる自分」——それがあなたの理想像ですね。確認させてください。', highlight: true },
]

export default function OnboardingWhy() {
  const router = useRouter()

  return (
    <div style={{ minHeight: '100svh', background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>
      {/* header */}
      <div style={{ padding: '20px 20px 12px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, color: '#1C1205' }}>凪</div>
        <div>
          <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>凪</p>
          <p style={{ fontSize: 11, color: 'var(--text-muted)' }}>あなたを知りたい</p>
        </div>
      </div>

      {/* chat */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '20px 16px', display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 100 }}>
        {messages.map((msg, i) => (
          <div key={i} style={{ display: 'flex', justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start' }}>
            {msg.role === 'ai' && (
              <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: '#1C1205', marginRight: 8, flexShrink: 0, alignSelf: 'flex-end' }}>凪</div>
            )}
            <div style={{
              maxWidth: '75%',
              background: msg.role === 'user' ? 'var(--accent)' : msg.highlight ? 'var(--surface-elevated)' : 'var(--surface)',
              border: msg.highlight ? '1px solid var(--accent)' : '1px solid var(--border)',
              borderRadius: msg.role === 'user' ? '18px 18px 4px 18px' : '4px 18px 18px 18px',
              padding: '10px 14px',
              fontSize: 14,
              lineHeight: 1.6,
              color: 'var(--text)',
            }}>
              {msg.text}
            </div>
          </div>
        ))}
      </div>

      {/* bottom */}
      <div style={{ position: 'fixed', bottom: 0, left: 0, right: 0, maxWidth: 390, margin: '0 auto', padding: '12px 16px 28px', background: 'var(--bg)', borderTop: '1px solid var(--border)' }}>
        <button
          onClick={() => router.push('/onboarding/ideal')}
          style={{ width: '100%', background: 'var(--accent)', color: '#1C1205', borderRadius: 14, padding: '14px 0', fontSize: 14, fontWeight: 500, border: 'none', cursor: 'pointer' }}
        >
          理想像を確認する →
        </button>
      </div>
    </div>
  )
}
