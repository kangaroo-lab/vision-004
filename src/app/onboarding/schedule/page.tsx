'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'

const COL = { maxWidth: 680, margin: '0 auto', padding: '0 20px' }

interface TimeBlock {
  start: string
  end: string
  label: string
}

interface DaySchedule {
  blocks: TimeBlock[]
  notes: string
}

interface WeeklySchedule {
  weekday: DaySchedule
  saturday: DaySchedule
  sunday: DaySchedule
}

const DEFAULT_SCHEDULE: WeeklySchedule = {
  weekday: {
    blocks: [
      { start: '23:00', end: '07:00', label: '睡眠' },
      { start: '07:00', end: '08:30', label: '起床・朝食・準備' },
      { start: '09:00', end: '18:00', label: '仕事' },
      { start: '18:30', end: '19:30', label: '夕食' },
    ],
    notes: '',
  },
  saturday: {
    blocks: [
      { start: '23:00', end: '08:00', label: '睡眠' },
      { start: '08:00', end: '09:00', label: '朝食' },
      { start: '12:00', end: '13:00', label: '昼食' },
      { start: '18:30', end: '19:30', label: '夕食' },
    ],
    notes: '',
  },
  sunday: {
    blocks: [
      { start: '23:00', end: '08:00', label: '睡眠' },
      { start: '08:00', end: '09:00', label: '朝食' },
      { start: '12:00', end: '13:00', label: '昼食' },
      { start: '18:30', end: '19:30', label: '夕食' },
    ],
    notes: '',
  },
}

const DAY_LABELS: Record<keyof WeeklySchedule, string> = {
  weekday: '平日（月〜金）',
  saturday: '土曜日',
  sunday: '日曜日',
}

export default function OnboardingSchedule() {
  const router = useRouter()
  const [schedule, setSchedule] = useState<WeeklySchedule>(DEFAULT_SCHEDULE)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const updateNotes = (day: keyof WeeklySchedule, notes: string) => {
    setSchedule(prev => ({ ...prev, [day]: { ...prev[day], notes } }))
  }

  const updateBlock = (day: keyof WeeklySchedule, idx: number, field: keyof TimeBlock, value: string) => {
    setSchedule(prev => {
      const blocks = [...prev[day].blocks]
      blocks[idx] = { ...blocks[idx], [field]: value }
      return { ...prev, [day]: { ...prev[day], blocks } }
    })
  }

  const addBlock = (day: keyof WeeklySchedule) => {
    setSchedule(prev => ({
      ...prev,
      [day]: {
        ...prev[day],
        blocks: [...prev[day].blocks, { start: '19:00', end: '21:00', label: '' }],
      },
    }))
  }

  const removeBlock = (day: keyof WeeklySchedule, idx: number) => {
    setSchedule(prev => ({
      ...prev,
      [day]: { ...prev[day], blocks: prev[day].blocks.filter((_, i) => i !== idx) },
    }))
  }

  const handleSave = async () => {
    setSaving(true)
    setError(null)
    try {
      const res = await fetch('/api/v1/onboarding/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ weekly_schedule: schedule }),
      })
      if (!res.ok) throw new Error('保存に失敗しました')
      router.push('/onboarding/plan')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'エラーが発生しました')
      setSaving(false)
    }
  }

  return (
    <div style={{ minHeight: '100svh', background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>

      {/* header */}
      <div style={{ flexShrink: 0, padding: '14px 20px', borderBottom: '1px solid var(--border)' }}>
        <div style={{ ...COL, display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>週のスケジュールを教えて</span>
          <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 4 }}>— AIが空き時間を考慮して計画を立てます</span>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', paddingTop: 24, paddingBottom: 32 }}>
        <div style={{ ...COL }}>

          <p style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.7, marginBottom: 24 }}>
            固定の予定（仕事・学校など）を入れてください。<br />
            備考欄に「週2〜3日在宅あり」などの柔軟な情報も書いておくとAIがより正確に計画を立てられます。
          </p>

          {(Object.keys(DAY_LABELS) as Array<keyof WeeklySchedule>).map(day => (
            <div key={day} style={{ marginBottom: 24, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, overflow: 'hidden' }}>
              {/* day header */}
              <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', background: 'var(--surface-elevated)' }}>
                <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', margin: 0 }}>{DAY_LABELS[day]}</p>
              </div>

              <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                {/* time blocks */}
                {schedule[day].blocks.map((block, idx) => (
                  <div key={idx} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <input
                      type="time"
                      value={block.start}
                      onChange={e => updateBlock(day, idx, 'start', e.target.value)}
                      style={{ background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 8, padding: '6px 8px', fontSize: 13, color: 'var(--text)', width: 90 }}
                    />
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>〜</span>
                    <input
                      type="time"
                      value={block.end}
                      onChange={e => updateBlock(day, idx, 'end', e.target.value)}
                      style={{ background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 8, padding: '6px 8px', fontSize: 13, color: 'var(--text)', width: 90 }}
                    />
                    {block.end < block.start && (
                      <span style={{ fontSize: 10, color: 'var(--accent)', background: 'rgba(255,200,80,0.12)', borderRadius: 4, padding: '2px 6px', flexShrink: 0 }}>翌日へ</span>
                    )}
                    <input
                      type="text"
                      value={block.label}
                      onChange={e => updateBlock(day, idx, 'label', e.target.value)}
                      placeholder="ラベル（仕事・学校など）"
                      style={{ flex: 1, background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 8, padding: '6px 10px', fontSize: 13, color: 'var(--text)', outline: 'none' }}
                    />
                    <button
                      onClick={() => removeBlock(day, idx)}
                      style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 18, cursor: 'pointer', lineHeight: 1, padding: '0 4px' }}
                    >×</button>
                  </div>
                ))}

                <button
                  onClick={() => addBlock(day)}
                  style={{ alignSelf: 'flex-start', background: 'none', border: '1px dashed var(--border)', borderRadius: 8, padding: '5px 12px', fontSize: 12, color: 'var(--text-muted)', cursor: 'pointer' }}
                >
                  + 予定を追加
                </button>

                {/* notes */}
                <div style={{ marginTop: 4 }}>
                  <p style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>備考（在宅の頻度・例外など）</p>
                  <textarea
                    value={schedule[day].notes}
                    onChange={e => updateNotes(day, e.target.value)}
                    placeholder="例: 週2〜3日在宅あり。在宅の日は昼12-13時も使える"
                    rows={3}
                    style={{ width: '100%', background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 8, padding: '8px 10px', fontSize: 13, color: 'var(--text)', outline: 'none', boxSizing: 'border-box', resize: 'vertical', lineHeight: 1.6, fontFamily: 'inherit' }}
                  />
                </div>
              </div>
            </div>
          ))}

          {error && <p style={{ fontSize: 13, color: '#ef4444', textAlign: 'center', marginBottom: 12 }}>{error}</p>}

          <button
            onClick={handleSave}
            disabled={saving}
            style={{ width: '100%', background: saving ? 'var(--border)' : 'var(--accent)', color: saving ? 'var(--text-muted)' : '#1C1205', borderRadius: 14, padding: '15px 0', fontSize: 15, fontWeight: 600, border: 'none', cursor: saving ? 'not-allowed' : 'pointer' }}
          >
            {saving ? '保存中...' : 'この設定で進む →'}
          </button>

          <button
            onClick={() => router.push('/onboarding/plan')}
            style={{ width: '100%', background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 13, padding: '10px 0', cursor: 'pointer', marginTop: 4 }}
          >
            スキップ（後で設定する）
          </button>
        </div>
      </div>
    </div>
  )
}
