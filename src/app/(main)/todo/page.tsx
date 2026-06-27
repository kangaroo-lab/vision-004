'use client'
import { useState } from 'react'

type Todo = { id: number; text: string; done: boolean; tag: string; color: string }

const initialTodos: Todo[] = [
  { id: 1, text: 'VISION-004 モック作成', done: false, tag: '仕事', color: 'var(--accent)' },
  { id: 2, text: '金フレ 10語', done: false, tag: '英語', color: '#4ADE80' },
  { id: 3, text: 'なろう 4〜5話投稿', done: false, tag: '創作', color: '#F472B6' },
  { id: 4, text: '筋トレ → サウナ', done: false, tag: '健康', color: '#FB923C' },
  { id: 5, text: 'ホテル予約', done: false, tag: '生活', color: '#FACC15' },
]

export default function TodoPage() {
  const [todos, setTodos] = useState(initialTodos)
  const [input, setInput] = useState('')

  const toggle = (id: number) => setTodos(prev => prev.map(t => t.id === id ? { ...t, done: !t.done } : t))
  const add = () => {
    if (!input.trim()) return
    setTodos(prev => [...prev, { id: Date.now(), text: input, done: false, tag: 'その他', color: 'var(--text-muted)' }])
    setInput('')
  }

  const done = todos.filter(t => t.done)
  const undone = todos.filter(t => !t.done)

  return (
    <div style={{ minHeight: '100svh', background: 'var(--bg)' }}>

      {/* sticky header */}
      <div className="sticky-header" style={{ padding: '16px 16px 12px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <p style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: '0.1em' }}>2026年6月26日</p>
          <h1 style={{ fontSize: 22, fontWeight: 600, color: 'var(--text)', marginTop: 2 }}>ToDo</h1>
        </div>
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 20, padding: '4px 12px' }}>
          <span style={{ fontSize: 13, color: 'var(--accent-light)', fontWeight: 600 }}>{done.length}/{todos.length}</span>
        </div>
      </div>

      {/* content */}
      <div style={{ padding: '16px', paddingBottom: 120 }}>

        {/* progress bar */}
        <div style={{ height: 5, background: 'var(--surface-elevated)', borderRadius: 3, marginBottom: 20, overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${todos.length ? (done.length / todos.length) * 100 : 0}%`, background: 'var(--accent)', borderRadius: 3, transition: 'width 0.3s' }} />
        </div>

        {/* undone */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 24 }}>
          {undone.map(todo => (
            <div key={todo.id} onClick={() => toggle(todo.id)} style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: '14px', cursor: 'pointer' }}>
              <div style={{ width: 22, height: 22, borderRadius: '50%', border: `2px solid ${todo.color}`, flexShrink: 0 }} />
              <p style={{ flex: 1, fontSize: 14, color: 'var(--text)' }}>{todo.text}</p>
              <span style={{ fontSize: 10, color: todo.color, background: `${todo.color}20`, borderRadius: 10, padding: '2px 8px' }}>{todo.tag}</span>
            </div>
          ))}
        </div>

        {/* done */}
        {done.length > 0 && (
          <>
            <p style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: '0.1em', marginBottom: 8 }}>完了</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {done.map(todo => (
                <div key={todo.id} onClick={() => toggle(todo.id)} style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: '12px 14px', cursor: 'pointer', opacity: 0.5 }}>
                  <div style={{ width: 22, height: 22, borderRadius: '50%', background: todo.color, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: '#1C1205' }}>✓</div>
                  <p style={{ flex: 1, fontSize: 14, color: 'var(--text-muted)', textDecoration: 'line-through' }}>{todo.text}</p>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* fixed input */}
      <div style={{ position: 'fixed', bottom: 64, left: 0, right: 0, maxWidth: 390, margin: '0 auto', padding: '10px 12px', background: 'rgba(255,251,244,0.92)', backdropFilter: 'blur(14px)', borderTop: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <input value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} placeholder="タスクを追加..." style={{ flex: 1, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 24, padding: '10px 16px', fontSize: 14, color: 'var(--text)', outline: 'none' }} />
          <button onClick={add} style={{ width: 38, height: 38, borderRadius: '50%', background: 'var(--accent)', border: 'none', color: '#1C1205', fontSize: 18, fontWeight: 700, cursor: 'pointer' }}>+</button>
        </div>
      </div>

    </div>
  )
}
