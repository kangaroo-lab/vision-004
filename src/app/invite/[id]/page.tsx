'use client'
import { useState, useEffect } from 'react'
import { useParams, useRouter } from 'next/navigation'

type Inviter = { id: string; display_name: string | null; ai_name: string | null }

export default function InvitePage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const [inviter, setInviter] = useState<Inviter | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'connecting' | 'done' | 'already' | 'error'>('loading')

  useEffect(() => {
    fetch(`/api/v1/invite/${id}`)
      .then(r => r.json())
      .then(data => {
        if (data.error) { setStatus('error'); return }
        setInviter(data)
        setStatus('ready')
      })
      .catch(() => setStatus('error'))
  }, [id])

  const handleConnect = async () => {
    setStatus('connecting')
    const res = await fetch('/api/v1/connections', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target_id: id }),
    })
    const data = await res.json()
    if (data.already_connected) { setStatus('already'); return }
    if (data.ok) { setStatus('done'); return }
    // 未ログインの場合はオンボーディングへ（return_url付き）
    if (res.status === 401) {
      router.push(`/onboarding?return=/invite/${id}`)
      return
    }
    setStatus('error')
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div style={{ maxWidth: 360, width: '100%', textAlign: 'center' }}>

        {status === 'loading' && (
          <p style={{ color: 'var(--text-muted)', fontSize: 15 }}>読み込み中...</p>
        )}

        {status === 'error' && (
          <>
            <p style={{ fontSize: 32, marginBottom: 12 }}>🔗</p>
            <p style={{ fontSize: 16, color: 'var(--text)', marginBottom: 8 }}>招待リンクが無効です</p>
            <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>URLを確認してもう一度試してください</p>
          </>
        )}

        {(status === 'ready' || status === 'connecting') && inviter && (
          <>
            <div style={{ width: 72, height: 72, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, fontWeight: 700, color: '#1C1205', margin: '0 auto 20px' }}>
              {inviter.ai_name ?? '?'}
            </div>
            <p style={{ fontSize: 20, fontWeight: 700, color: 'var(--text)', marginBottom: 8 }}>
              {inviter.display_name ?? 'ユーザー'}さんからの招待
            </p>
            <p style={{ fontSize: 14, color: 'var(--text-muted)', marginBottom: 32, lineHeight: 1.7 }}>
              OTOMOで繋がると、お互いのAIが日程調整や
              コラボの相談を代わりにやってくれます。
            </p>
            <button
              onClick={handleConnect}
              disabled={status === 'connecting'}
              style={{ width: '100%', padding: '14px 0', background: status === 'connecting' ? 'var(--border)' : 'var(--accent)', border: 'none', borderRadius: 14, fontSize: 16, fontWeight: 700, color: '#1C1205', cursor: status === 'connecting' ? 'not-allowed' : 'pointer' }}
            >
              {status === 'connecting' ? '繋がっています...' : `${inviter.display_name ?? 'この人'}と繋がる`}
            </button>
          </>
        )}

        {status === 'already' && (
          <>
            <p style={{ fontSize: 32, marginBottom: 12 }}>✅</p>
            <p style={{ fontSize: 18, fontWeight: 700, color: 'var(--text)', marginBottom: 8 }}>すでに繋がっています</p>
            <button onClick={() => router.push('/soa')} style={{ marginTop: 20, padding: '12px 24px', background: 'var(--accent)', border: 'none', borderRadius: 12, fontSize: 15, fontWeight: 600, color: '#1C1205', cursor: 'pointer' }}>
              Soaに戻る
            </button>
          </>
        )}

        {status === 'done' && (
          <>
            <p style={{ fontSize: 32, marginBottom: 12 }}>🤝</p>
            <p style={{ fontSize: 18, fontWeight: 700, color: 'var(--text)', marginBottom: 8 }}>繋がりました！</p>
            <p style={{ fontSize: 14, color: 'var(--text-muted)', marginBottom: 24 }}>
              あとはSoaに話しかけるだけ。<br />日程調整もコラボ相談も代わりにやります。
            </p>
            <button onClick={() => router.push('/soa')} style={{ width: '100%', padding: '14px 0', background: 'var(--accent)', border: 'none', borderRadius: 14, fontSize: 16, fontWeight: 700, color: '#1C1205', cursor: 'pointer' }}>
              Soaと話す →
            </button>
          </>
        )}

      </div>
    </div>
  )
}
