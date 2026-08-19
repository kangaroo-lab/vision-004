import React from 'react'

/* ── inline: **bold**, *italic*, `code` ── */
function renderInline(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/)
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**'))
      return <strong key={i} style={{ fontWeight: 700, color: 'var(--text)' }}>{part.slice(2, -2)}</strong>
    if (part.startsWith('*') && part.endsWith('*'))
      return <em key={i}>{part.slice(1, -1)}</em>
    if (part.startsWith('`') && part.endsWith('`'))
      return (
        <code key={i} style={{ background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 5, padding: '1px 6px', fontSize: '0.88em', fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace', color: 'var(--accent-light)' }}>
          {part.slice(1, -1)}
        </code>
      )
    return part
  })
}

type Token =
  | { type: 'h1' | 'h2' | 'h3'; text: string }
  | { type: 'hr' }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'code'; lang: string; text: string }
  | { type: 'p'; text: string }
  | { type: 'blank' }

function tokenize(raw: string): Token[] {
  const lines = raw.split('\n')
  const tokens: Token[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]

    // fenced code block
    if (line.startsWith('```')) {
      const lang = line.slice(3).trim()
      const code: string[] = []
      i++
      while (i < lines.length && !lines[i].startsWith('```')) { code.push(lines[i]); i++ }
      tokens.push({ type: 'code', lang, text: code.join('\n') })
      i++; continue
    }
    if (line.startsWith('### ')) { tokens.push({ type: 'h3', text: line.slice(4) }); i++; continue }
    if (line.startsWith('## '))  { tokens.push({ type: 'h2', text: line.slice(3) }); i++; continue }
    if (line.startsWith('# '))   { tokens.push({ type: 'h1', text: line.slice(2) }); i++; continue }
    if (/^[-─]{3,}$/.test(line)) { tokens.push({ type: 'hr' }); i++; continue }

    // unordered list
    if (/^[-*] /.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^[-*] /.test(lines[i])) { items.push(lines[i].slice(2)); i++ }
      tokens.push({ type: 'ul', items }); continue
    }
    // ordered list
    if (/^\d+\. /.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\d+\. /.test(lines[i])) { items.push(lines[i].replace(/^\d+\. /, '')); i++ }
      tokens.push({ type: 'ol', items }); continue
    }
    if (line.trim() === '') { tokens.push({ type: 'blank' }); i++; continue }
    tokens.push({ type: 'p', text: line }); i++
  }
  return tokens
}

export default function MarkdownMessage({ text }: { text: string }) {
  const tokens = tokenize(text)

  return (
    <div style={{ fontSize: 15, lineHeight: 1.75, color: 'var(--text)', overflowWrap: 'break-word', wordBreak: 'break-word', minWidth: 0 }}>
      {tokens.map((tok, idx) => {
        switch (tok.type) {
          case 'h1':
            return (
              <h1 key={idx} style={{ fontSize: 20, fontWeight: 700, color: 'var(--text)', margin: '16px 0 6px', paddingBottom: 6, borderBottom: '1px solid var(--border)' }}>
                {renderInline(tok.text)}
              </h1>
            )
          case 'h2':
            return (
              <h2 key={idx} style={{ fontSize: 17, fontWeight: 700, color: 'var(--text)', margin: '14px 0 4px' }}>
                {renderInline(tok.text)}
              </h2>
            )
          case 'h3':
            return (
              <h3 key={idx} style={{ fontSize: 15, fontWeight: 600, color: 'var(--accent-light)', margin: '12px 0 3px' }}>
                {renderInline(tok.text)}
              </h3>
            )
          case 'hr':
            return <hr key={idx} style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '12px 0' }} />
          case 'ul':
            return (
              <ul key={idx} style={{ paddingLeft: 0, margin: '6px 0', listStyle: 'none' }}>
                {tok.items.map((item, j) => (
                  <li key={j} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '2px 0' }}>
                    <span style={{ color: 'var(--accent)', fontSize: 16, lineHeight: 1.7, flexShrink: 0 }}>•</span>
                    <span>{renderInline(item)}</span>
                  </li>
                ))}
              </ul>
            )
          case 'ol':
            return (
              <ol key={idx} style={{ paddingLeft: 0, margin: '6px 0', listStyle: 'none', counterReset: 'ol-counter' }}>
                {tok.items.map((item, j) => (
                  <li key={j} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '2px 0' }}>
                    <span style={{ color: 'var(--accent-light)', fontSize: 13, fontWeight: 600, lineHeight: 1.9, flexShrink: 0, minWidth: 18 }}>{j + 1}.</span>
                    <span>{renderInline(item)}</span>
                  </li>
                ))}
              </ol>
            )
          case 'code':
            return (
              <pre key={idx} style={{ background: '#1C1205', borderRadius: 10, padding: '12px 14px', margin: '8px 0', overflowX: 'auto' }}>
                {tok.lang && (
                  <div style={{ fontSize: 11, color: 'var(--accent)', marginBottom: 6, fontFamily: 'ui-monospace, monospace', opacity: 0.7 }}>{tok.lang}</div>
                )}
                <code style={{ fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace', fontSize: 13, color: '#FEF3DC', lineHeight: 1.6, whiteSpace: 'pre' }}>
                  {tok.text}
                </code>
              </pre>
            )
          case 'p':
            return (
              <p key={idx} style={{ margin: '0 0 4px' }}>
                {renderInline(tok.text)}
              </p>
            )
          case 'blank':
            return <div key={idx} style={{ height: 8 }} />
          default:
            return null
        }
      })}
    </div>
  )
}
