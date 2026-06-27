'use client'
import { useRouter } from 'next/navigation'

export default function OnboardingIdeal() {
  const router = useRouter()

  return (
    <div style={{ minHeight: '100svh', background: 'var(--bg)', display: 'flex', flexDirection: 'column', padding: '40px 24px 40px' }}>
      <div style={{ flex: 1 }}>
        {/* label */}
        <p style={{ color: 'var(--text-muted)', fontSize: 11, letterSpacing: '0.15em', textTransform: 'uppercase', marginBottom: 12 }}>あなたの理想像</p>
        <p style={{ color: 'var(--text)', fontSize: 13, lineHeight: 1.6, marginBottom: 32 }}>
          会話から見えてきたあなたの「北極星」です。<br />
          これが全ての推薦のベースになります。
        </p>

        {/* ideal statement card */}
        <div style={{ background: 'var(--surface)', border: '1px solid var(--accent)', borderRadius: 20, padding: '24px 20px', marginBottom: 24 }}>
          <div style={{ fontSize: 11, color: 'var(--accent-light)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 12 }}>理想像</div>
          <p style={{ fontSize: 18, fontWeight: 400, color: 'var(--text)', lineHeight: 1.7 }}>
            「誰の助けも借りず、<br />
            自分の力で世界と<br />
            つながれる自分」
          </p>
        </div>

        {/* core values */}
        <div style={{ marginBottom: 32 }}>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 10 }}>抽出された価値観</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {['自律', 'つながり', '挑戦', '自己成長'].map(v => (
              <span key={v} style={{ background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 20, padding: '6px 14px', fontSize: 13, color: 'var(--text)' }}>{v}</span>
            ))}
          </div>
        </div>

        {/* edit hint */}
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: '14px 16px' }}>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.6 }}>
            💡 この理想像は後からいつでも編集できます。<br />
            まずこれで始めてみましょう。
          </p>
        </div>
      </div>

      {/* CTA */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <button
          onClick={() => router.push('/soa')}
          style={{ width: '100%', background: 'var(--accent)', color: '#1C1205', borderRadius: 16, padding: '16px 0', fontSize: 15, fontWeight: 600, border: 'none', cursor: 'pointer' }}
        >
          この理想像で始める
        </button>
        <button
          style={{ width: '100%', background: 'transparent', color: 'var(--text-muted)', borderRadius: 16, padding: '12px 0', fontSize: 13, border: '1px solid var(--border)', cursor: 'pointer' }}
        >
          編集する
        </button>
      </div>
    </div>
  )
}
