'use client'
import { useRouter } from 'next/navigation'

export default function OnboardingNaming() {
  const router = useRouter()

  return (
    <div style={{ minHeight: '100svh', background: 'var(--bg)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '0 24px', position: 'relative', overflow: 'hidden' }}>
      {/* glow */}
      <div style={{ position: 'absolute', top: '30%', left: '50%', transform: 'translate(-50%,-50%)', width: 300, height: 300, background: 'var(--accent)', borderRadius: '50%', opacity: 0.06, filter: 'blur(80px)', pointerEvents: 'none' }} />

      {/* label */}
      <p style={{ color: 'var(--text-muted)', fontSize: 11, letterSpacing: '0.2em', textTransform: 'uppercase', marginBottom: 24 }}>あなたの相棒</p>

      {/* AI name */}
      <div style={{ textAlign: 'center', marginBottom: 40 }}>
        <h1 style={{ fontSize: 96, fontWeight: 200, color: 'var(--text)', lineHeight: 1 }}>凪</h1>
        <p style={{ color: 'var(--accent-light)', fontSize: 16, letterSpacing: '0.25em', marginTop: 8 }}>Nagi</p>
      </div>

      {/* message card */}
      <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 20, padding: '20px 24px', marginBottom: 40, textAlign: 'center', width: '100%' }}>
        <p style={{ color: 'var(--text)', fontSize: 15, lineHeight: 1.8 }}>
          はじめまして。私は<span style={{ color: 'var(--accent-light)' }}>凪</span>です。<br />
          あなたのことをもっと知りたいです。<br />
          一緒に始めましょう。
        </p>
      </div>

      {/* CTA */}
      <button
        onClick={() => router.push('/onboarding/why')}
        style={{ width: '100%', background: 'var(--accent)', color: '#1C1205', borderRadius: 16, padding: '16px 0', fontSize: 15, fontWeight: 600, border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
      >
        凪とはじめる <span style={{ fontSize: 18 }}>→</span>
      </button>
    </div>
  )
}
