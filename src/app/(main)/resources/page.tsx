'use client'
import { useState, useEffect } from 'react'

type Resource = { title: string; url: string; seen_at: string }

function getDomain(url: string) {
  try { return new URL(url).hostname.replace('www.', '') } catch { return url }
}

function resourceColor(url: string) {
  const palette = ['#F59E0B', '#FB923C', '#F472B6', '#4ADE80', '#60A5FA', '#A78BFA']
  let h = 0
  for (const c of url) h = (h * 31 + c.charCodeAt(0)) & 0xffff
  return palette[h % palette.length]
}

export default function ResourcesPage() {
  const [resources, setResources] = useState<Resource[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch('/api/v1/me/resources')
      .then(r => r.json())
      .then(d => setResources(d.resources ?? []))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  return (
    <div style={{ minHeight: '100%', background: 'var(--bg)' }}>

      {/* Header */}
      <div className="sticky-header" style={{ padding: '14px 20px 12px', borderBottom: '1px solid var(--border)' }}>
        <p style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)' }}>教材・サービス一覧</p>
        <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>Soaが推薦したアプリ・教材をまとめています</p>
      </div>

      <div style={{ padding: '16px 20px 40px', maxWidth: 640, margin: '0 auto' }}>

        {loading ? (
          <p style={{ fontSize: 13, color: 'var(--text-muted)', textAlign: 'center', paddingTop: 40 }}>読み込み中...</p>
        ) : resources.length === 0 ? (
          <div style={{ textAlign: 'center', paddingTop: 60 }}>
            <p style={{ fontSize: 32, marginBottom: 16 }}>📚</p>
            <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)', marginBottom: 8 }}>まだ推薦リストがありません</p>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.7 }}>
              Soaに「英語の勉強法を教えて」「節約アプリを教えて」など<br />
              具体的なアプリ・教材を聞くと、ここに自動でまとめられます
            </p>
          </div>
        ) : (
          <>
            <p style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 14 }}>{resources.length}件のリソース</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {resources.map((r, i) => {
                const color = resourceColor(r.url)
                return (
                  <a
                    key={i}
                    href={r.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ display: 'flex', alignItems: 'center', gap: 14, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: '14px 16px', textDecoration: 'none', cursor: 'pointer' }}
                  >
                    {/* Color icon */}
                    <div style={{ width: 40, height: 40, borderRadius: 10, background: color + '22', border: `1px solid ${color}44`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <span style={{ fontSize: 16 }}>🔗</span>
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {r.title}
                      </p>
                      <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: '3px 0 0' }}>
                        {getDomain(r.url)}
                      </p>
                    </div>

                    <span style={{ fontSize: 18, color: 'var(--text-muted)', flexShrink: 0 }}>↗</span>
                  </a>
                )
              })}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
