'use client'
import { useState, useEffect } from 'react'

type Todo = { id: string; title: string; completed: boolean; due_date: string | null; created_by: string }

function formatDue(due: string | null) {
  if (!due) return ''
  const d = new Date(due)
  const today = new Date(); today.setHours(0,0,0,0)
  const diff = Math.ceil((d.getTime() - today.getTime()) / 86400000)
  if (diff < 0) return '期限切れ'
  if (diff === 0) return '今日まで'
  if (diff === 1) return '明日まで'
  return `${d.getMonth()+1}/${d.getDate()}まで`
}

export default function TodoPage() {
  const [todos, setTodos] = useState<Todo[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => { fetchTodos() }, [])

  const fetchTodos = async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/v1/todos')
      if (!res.ok) return
      const data = await res.json()
      setTodos(data.todos ?? [])
    } finally {
      setLoading(false)
    }
  }

  const toggle = async (id: string, completed: boolean) => {
    setTodos(prev => prev.map(t => t.id === id ? { ...t, completed: !completed } : t))
    await fetch(`/api/v1/todos/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ completed: !completed }),
    })
  }

  const add = async () => {
    const title = input.trim()
    if (!title) return
    setInput('')
    const res = await fetch('/api/v1/todos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    })
    if (res.ok) {
      const data = await res.json()
      setTodos(prev => [...prev, data.todo])
    }
  }

  const undone = todos.filter(t => !t.completed)
  const done = todos.filter(t => t.completed)
  const today = new Date().toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' })

  return (
    <div style={{ minHeight: '100svh', background: 'var(--bg)' }}>

      <div className="sticky-header" style={{ padding: '16px 16px 12px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <p style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: '0.1em' }}>{today}</p>
          <h1 style={{ fontSize: 22, fontWeight: 600, color: 'var(--text)', marginTop: 2 }}>ToDo</h1>
        </div>
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 20, padding: '4px 12px' }}>
          <span style={{ fontSize: 13, color: 'var(--accent-light)', fontWeight: 600 }}>
            {done.length}/{todos.length}
          </span>
        </div>
      </div>

      <div style={{ padding: '16px', paddingBottom: 120 }}>

        <div style={{ height: 5, background: 'var(--surface-elevated)', borderRadius: 3, marginBottom: 20, overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${todos.length ? (done.length / todos.length) * 100 : 0}%`, background: 'var(--accent)', borderRadius: 3, transition: 'width 0.3s' }} />
        </div>

        {loading ? (
          <p style={{ fontSize: 14, color: 'var(--text-muted)', textAlign: 'center', marginTop: 40 }}>読み込み中...</p>
        ) : undone.length === 0 && done.length === 0 ? (
          <p style={{ fontSize: 14, color: 'var(--text-muted)', textAlign: 'center', marginTop: 40 }}>タスクはまだないよ。追加してみて！</p>
        ) : (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 24 }}>
              {undone.map(todo => (
                <div key={todo.id} onClick={() => toggle(todo.id, todo.completed)}
                  style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: '14px', cursor: 'pointer' }}>
                  <div style={{ width: 22, height: 22, borderRadius: '50%', border: `2px solid ${todo.created_by === 'ai' ? 'var(--accent)' : 'var(--border)'}`, flexShrink: 0 }} />
                  <div style={{ flex: 1 }}>
                    <p style={{ fontSize: 14, color: 'var(--text)', margin: 0 }}>{todo.title}</p>
                    {todo.due_date && <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{formatDue(todo.due_date)}</p>}
                  </div>
                  {todo.created_by === 'ai' && (
                    <span style={{ fontSize: 10, color: 'var(--accent-light)', background: 'var(--surface-elevated)', borderRadius: 8, padding: '2px 7px' }}>AI</span>
                  )}
                </div>
              ))}
            </div>

            {done.length > 0 && (
              <>
                <p style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: '0.1em', marginBottom: 8 }}>完了</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {done.map(todo => (
                    <div key={todo.id} onClick={() => toggle(todo.id, todo.completed)}
                      style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: '12px 14px', cursor: 'pointer', opacity: 0.5 }}>
                      <div style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--accent)', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: '#1C1205' }}>✓</div>
                      <p style={{ flex: 1, fontSize: 14, color: 'var(--text-muted)', textDecoration: 'line-through', margin: 0 }}>{todo.title}</p>
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </div>

      <div style={{ position: 'fixed', bottom: 64, left: 0, right: 0, maxWidth: 390, margin: '0 auto', padding: '10px 12px', background: 'rgba(255,251,244,0.92)', backdropFilter: 'blur(14px)', borderTop: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <input value={input} onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !e.nativeEvent.isComposing && add()}
            placeholder="タスクを追加..."
            style={{ flex: 1, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 24, padding: '10px 16px', fontSize: 14, color: 'var(--text)', outline: 'none' }} />
          <button onClick={add} style={{ width: 38, height: 38, borderRadius: '50%', background: 'var(--accent)', border: 'none', color: '#1C1205', fontSize: 18, fontWeight: 700, cursor: 'pointer' }}>+</button>
        </div>
      </div>
    </div>
  )
}
