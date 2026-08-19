'use client'
import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'

export default function OnboardingIdeal() {
  const router = useRouter()
  const [statement, setStatement] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const draft = sessionStorage.getItem('ideal_self_draft')
    if (draft) setStatement(draft)
  }, [])

  const handleConfirm = async () => {
    if (!statement.trim() || loading) return
    setLoading(true)
    setError(null)

    try {
      const res = await fetch('/api/v1/onboarding/ideal-self', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ statement: statement.trim(), core_values: [] }),
      })
      if (!res.ok) throw new Error('保存に失敗しました')

      const s = statement.trim()
      localStorage.setItem('ideal_self_statement', s)
      sessionStorage.setItem('ideal_self_statement', s)
      router.push('/onboarding/schedule')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'エラーが発生しました')
      setLoading(false)
    }
  }

  return (
    <div style={{ minHeight: '100svh', background: 'var(--bg)', display: 'flex', flexDirection: 'column', padding: '40px 24px 40px' }}>
      <div style={{ flex: 1 }}>
        {/* label */}
        <p style={{ color: 'var(--text-muted)', fontSize: 11, letterSpacing: '0.15em', textTransform: 'uppercase', marginBottom: 12 }}>あなたの理想像</p>
        <p style={{ color: 'var(--text)', fontSize: 13, lineHeight: 1.6, marginBottom: 32 }}>
          会話から見えてきたあなたの「北極星」です。<br />
          これが全ての推薦のベースになります。
        </p>

        {/* ideal statement card (editable) */}
        <div style={{ background: 'var(--surface)', border: '1px solid var(--accent)', borderRadius: 20, padding: '24px 20px', marginBottom: 24 }}>
          <div style={{ fontSize: 11, color: 'var(--accent-light)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 12 }}>理想像</div>
          <textarea
            value={statement}
            onChange={(e) => setStatement(e.target.value)}
            placeholder="会話が完了すると、ここに理想像が表示されます"
            rows={4}
            style={{
              width: '100%',
              background: 'transparent',
              border: 'none',
              outline: 'none',
              fontSize: 18,
              fontWeight: 400,
              color: 'var(--text)',
              lineHeight: 1.7,
              resize: 'none',
              fontFamily: 'inherit',
            }}
          />
        </div>

        {/* edit hint */}
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: '14px 16px', marginBottom: 24 }}>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.6 }}>
            💡 この理想像は後からいつでも編集できます。<br />
            まずこれで始めてみましょう。
          </p>
        </div>

        {error && (
          <p style={{ color: '#ef4444', fontSize: 13, marginBottom: 16, textAlign: 'center' }}>{error}</p>
        )}
      </div>

      {/* CTA */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <button
          onClick={handleConfirm}
          disabled={!statement.trim() || loading}
          style={{ width: '100%', background: statement.trim() && !loading ? 'var(--accent)' : 'var(--border)', color: '#1C1205', borderRadius: 16, padding: '16px 0', fontSize: 15, fontWeight: 600, border: 'none', cursor: statement.trim() && !loading ? 'pointer' : 'not-allowed' }}
        >
          {loading ? '保存中...' : 'この理想像で始める'}
        </button>
      </div>
    </div>
  )
}
