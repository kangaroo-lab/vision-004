'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createBrowserSupabaseClient } from '@/lib/supabase-client'

type State = 'idle' | 'loading' | 'ready'

export default function OnboardingNaming() {
  const router = useRouter()
  const [state, setState] = useState<State>('idle')
  const [aiName, setAiName] = useState<string | null>(null)
  const [aiReading, setAiReading] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const handleStart = async () => {
    if (state === 'ready' && aiName) {
      router.push('/onboarding/why')
      return
    }
    setState('loading')
    setError(null)

    try {
      const supabase = createBrowserSupabaseClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        const { error: signUpError } = await supabase.auth.signInAnonymously()
        if (signUpError) throw signUpError
      }

      const minWait = 3000 + Math.random() * 2000
      const [res] = await Promise.all([
        fetch('/api/v1/auth/profile', { method: 'POST' }),
        new Promise(resolve => setTimeout(resolve, minWait)),
      ])
      if (!res.ok) throw new Error('プロフィール初期化に失敗しました')

      const data = await res.json()
      setAiName(data.ai_name)
      setAiReading(data.ai_reading)
      sessionStorage.setItem('ai_name', data.ai_name)
      sessionStorage.setItem('ai_reading', data.ai_reading)
      setState('ready')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'エラーが発生しました')
      setState('idle')
    }
  }

  return (
    <div style={{
      minHeight: '100svh',
      background: 'var(--bg)',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '56px 32px 48px',
      position: 'relative',
      overflow: 'hidden',
    }}>

      {/* Background radial glow */}
      <div style={{
        position: 'absolute',
        top: '38%', left: '50%',
        transform: 'translate(-50%, -50%)',
        width: 560, height: 560,
        background: 'radial-gradient(circle, rgba(245,158,11,0.12) 0%, transparent 68%)',
        borderRadius: '50%',
        pointerEvents: 'none',
        transition: 'opacity 0.6s',
        opacity: state === 'ready' ? 1.5 : 1,
      }} />

      {/* Wordmark */}
      <p style={{
        fontSize: 11, fontWeight: 700,
        letterSpacing: '0.35em',
        color: 'var(--accent-light)',
        textTransform: 'uppercase',
        zIndex: 1,
      }}>VISION</p>

      {/* Center: orb + copy */}
      <div style={{
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', gap: 36,
        flex: 1, justifyContent: 'center', zIndex: 1,
      }}>

        {/* Orb with concentric rings */}
        <div style={{ position: 'relative', width: 160, height: 160, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>

          {/* Outer ring */}
          <div
            className={state !== 'idle' ? 'ring-pulse' : ''}
            style={{
    position: 'absolute',
              width: 160, height: 160,
              borderRadius: '50%',
              border: '1px solid rgba(245,158,11,0.22)',
              transition: 'opacity 0.5s',
            }}
          />
          {/* Middle ring */}
          <div
            className={state !== 'idle' ? 'ring-pulse-inner' : ''}
            style={{
              position: 'absolute',
              width: 120, height: 120,
              borderRadius: '50%',
              border: '1px solid rgba(245,158,11,0.32)',
              transition: 'opacity 0.5s',
            }}
          />

          {/* Inner orb */}
          <div style={{
            width: 88, height: 88,
            borderRadius: '50%',
            background: state === 'ready'
              ? 'linear-gradient(135deg, #F59E0B 0%, #D97706 100%)'
              : 'var(--surface-elevated)',
            border: `1px solid ${state === 'ready' ? 'transparent' : 'rgba(245,158,11,0.35)'}`,
            boxShadow: state === 'ready'
              ? '0 0 48px rgba(245,158,11,0.45), 0 6px 24px rgba(200,146,42,0.3)'
              : '0 4px 24px rgba(0,0,0,0.06)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            transition: 'all 0.7s cubic-bezier(0.34, 1.56, 0.64, 1)',
          }}>
            {state === 'ready' && aiName ? (
              <span style={{ fontSize: 34, fontWeight: 300, color: '#fff', lineHeight: 1 }}>{aiName}</span>
            ) : (
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none">
                <path
                  d="M12 2l1.8 7.2L21 12l-7.2 1.8L12 22l-1.8-7.2L3 12l7.2-1.8z"
                  stroke="rgba(245,158,11,0.55)"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
              </svg>
            )}
          </div>
        </div>

        {/* Copy block */}
        <div style={{ textAlign: 'center', minHeight: 90 }}>
          {state === 'ready' && aiName ? (
            <>
              <p style={{ fontSize: 13, color: 'var(--accent-light)', letterSpacing: '0.12em', marginBottom: 10, fontWeight: 500 }}>{aiReading}</p>
              <h1 style={{ fontSize: 26, fontWeight: 700, color: 'var(--text)', lineHeight: 1.35, letterSpacing: '-0.02em', marginBottom: 12 }}>
                はじめまして。<br />
                <span style={{ color: 'var(--accent-light)' }}>{aiName}</span>です。
              </h1>
              <p style={{ fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.85 }}>
                あなたの目標達成を一緒に<br />考えていきましょう。
              </p>
            </>
          ) : state === 'loading' ? (
            <>
              <h1 style={{ fontSize: 20, fontWeight: 600, color: 'var(--text)', letterSpacing: '-0.01em', marginBottom: 10 }}>
                コンシェルジュをアサイン中...
              </h1>
              <p style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.8 }}>
                あなただけの名前を生成しています
              </p>
            </>
          ) : (
            <>
              <h1 style={{ fontSize: 32, fontWeight: 700, color: 'var(--text)', lineHeight: 1.2, letterSpacing: '-0.03em', marginBottom: 14 }}>
                目標を、<br />現実に。
              </h1>
              <p style={{ fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.85 }}>
                AIコンシェルジュがあなたの目標を整理し、<br />
                毎日の行動に落とし込みます。
              </p>
            </>
          )}
        </div>
      </div>

      {/* CTA */}
      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, zIndex: 1 }}>
        {error && (
          <p style={{ color: '#ef4444', fontSize: 13, textAlign: 'center', marginBottom: 4 }}>{error}</p>
        )}
        <button
          onClick={handleStart}
          disabled={state === 'loading'}
          style={{
            width: '100%',
            maxWidth: 340,
            background: state === 'loading' ? 'var(--border)' : 'var(--accent)',
            color: state === 'loading' ? 'var(--text-muted)' : '#1C1205',
            borderRadius: 14,
            padding: '15px 0',
            fontSize: 15,
            fontWeight: 600,
            border: 'none',
            cursor: state === 'loading' ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            transition: 'background 0.2s, color 0.2s',
          }}
        >
          {state === 'loading'
            ? '準備中...'
            : state === 'ready' && aiName
            ? `${aiName}とはじめる →`
            : 'はじめる →'}
        </button>
        {state === 'idle' && (
          <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>無料・登録不要</p>
        )}
      </div>

    </div>
  )
}
