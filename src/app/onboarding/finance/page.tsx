'use client'
import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'

type Step = 'checking' | 'intro' | 'income' | 'categories' | 'savings' | 'summary' | 'setting_up'

interface CategoryBudget { category: string; label: string; checked: boolean; monthly_limit: string }

const DEFAULT_CATEGORIES: CategoryBudget[] = [
  { category: '家賃', label: '家賃・住居費', checked: true, monthly_limit: '' },
  { category: '食費', label: '食費', checked: true, monthly_limit: '' },
  { category: '光熱費', label: '光熱費', checked: false, monthly_limit: '' },
  { category: '通信', label: '通信費', checked: false, monthly_limit: '' },
  { category: '交通', label: '交通費', checked: false, monthly_limit: '' },
  { category: '娯楽', label: '娯楽・趣味', checked: false, monthly_limit: '' },
]

const COL = { maxWidth: 480, margin: '0 auto', padding: '0 24px' }

export default function FinanceOnboarding() {
  const router = useRouter()
  const [step, setStep] = useState<Step>('checking')
  const [income, setIncome] = useState('')
  const [categories, setCategories] = useState<CategoryBudget[]>(DEFAULT_CATEGORIES)
  const [savingsGoal, setSavingsGoal] = useState('')
  const [currentSavings, setCurrentSavings] = useState('')

  // finance ゴールが既存かチェック
  useEffect(() => {
    fetch('/api/v1/rooms')
      .then(r => r.json())
      .then(d => {
        const hasFinance = (d.rooms ?? []).some((r: { domain: string }) => r.domain === 'finance')
        if (hasFinance) router.replace('/soa')
        else setStep('intro')
      })
      .catch(() => setStep('intro'))
  }, [router])

  const incomeNum = parseFloat(income) || 0
  const fixedTotal = categories
    .filter(c => c.checked)
    .reduce((s, c) => s + (parseFloat(c.monthly_limit) || 0), 0)
  const savingsNum = parseFloat(savingsGoal) || 0
  const goalBudget = incomeNum - fixedTotal - savingsNum

  const handleSetup = async () => {
    setStep('setting_up')
    try {
      const payload = {
        monthly_income: incomeNum,
        savings_goal: savingsNum,
        current_savings: parseFloat(currentSavings) || 0,
        category_budgets: categories
          .filter(c => c.checked && parseFloat(c.monthly_limit) > 0)
          .map(c => ({ category: c.category, monthly_limit: parseFloat(c.monthly_limit) })),
      }
      const res = await fetch('/api/v1/onboarding/finance-setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (data.agent_name) {
        sessionStorage.setItem('new_agent', JSON.stringify({
          name: data.agent_name,
          reading: data.agent_reading ?? '',
          goal_title: data.goal_title ?? '',
          domain: data.goal_domain ?? '',
        }))
      }
    } catch { /* silent fail → still navigate */ }
    router.push('/soa')
  }

  const toggleCategory = (i: number) => {
    setCategories(prev => prev.map((c, idx) => idx === i ? { ...c, checked: !c.checked } : c))
  }

  const updateCategoryAmount = (i: number, val: string) => {
    setCategories(prev => prev.map((c, idx) => idx === i ? { ...c, monthly_limit: val } : c))
  }

  const inputStyle: React.CSSProperties = {
    background: 'var(--surface)',
    border: '1px solid var(--border)',
    borderRadius: 12,
    padding: '14px 16px',
    fontSize: 16,
    color: 'var(--text)',
    width: '100%',
    outline: 'none',
    fontFamily: 'inherit',
  }

  const primaryBtn = (disabled = false): React.CSSProperties => ({
    width: '100%',
    background: disabled ? 'var(--border)' : 'var(--accent)',
    color: '#1C1205',
    borderRadius: 14,
    padding: '15px 0',
    fontSize: 15,
    fontWeight: 600,
    border: 'none',
    cursor: disabled ? 'not-allowed' : 'pointer',
  })

  const ghostBtn: React.CSSProperties = {
    width: '100%',
    background: 'none',
    border: 'none',
    color: 'var(--text-muted)',
    fontSize: 13,
    cursor: 'pointer',
    padding: '10px 0',
  }

  if (step === 'checking' || step === 'setting_up') {
    return (
      <div style={{ minHeight: '100svh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ fontSize: 14, color: 'var(--text-muted)' }}>
          {step === 'setting_up' ? '💰 財務AIを準備中...' : '確認中...'}
        </p>
      </div>
    )
  }

  return (
    <div style={{ minHeight: '100svh', background: 'var(--bg)', display: 'flex', flexDirection: 'column', paddingTop: 48, paddingBottom: 40 }}>

      {/* ステップインジケーター */}
      {step !== 'intro' && (
        <div style={{ ...COL, marginBottom: 32 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            {(['income', 'categories', 'savings', 'summary'] as Step[]).map((s, i) => (
              <div key={s} style={{ flex: 1, height: 3, borderRadius: 2, background: ['income', 'categories', 'savings', 'summary'].indexOf(step) >= i ? 'var(--accent)' : 'var(--border)' }} />
            ))}
          </div>
        </div>
      )}

      <div style={{ flex: 1, ...COL }}>

        {/* ── INTRO ── */}
        {step === 'intro' && (
          <>
            <div style={{ textAlign: 'center', marginBottom: 40 }}>
              <div style={{ fontSize: 56, marginBottom: 20 }}>💰</div>
              <h1 style={{ fontSize: 22, fontWeight: 700, color: 'var(--text)', marginBottom: 12, lineHeight: 1.4 }}>
                家計・財務の管理も<br />始めよう
              </h1>
              <p style={{ fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.8 }}>
                お金の流れを把握して、<br />
                学習費・資格費用・趣味への投資判断を<br />
                AIが一緒にサポートします。
              </p>
            </div>

            <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: '16px 18px', marginBottom: 32 }}>
              <p style={{ fontSize: 13, color: 'var(--text)', lineHeight: 1.8 }}>
                🎯 <strong>例えば</strong><br />
                「TOEIC受験料って今月出せる？」と聞くと、<br />
                あなたの予算を見て即座に答えます。
              </p>
            </div>

            <button onClick={() => setStep('income')} style={primaryBtn()}>
              セットアップを始める →
            </button>
            <button onClick={() => router.push('/soa')} style={ghostBtn}>
              今は後でいいや
            </button>
          </>
        )}

        {/* ── STEP 1: 月収 ── */}
        {step === 'income' && (
          <>
            <p style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, letterSpacing: '0.1em', marginBottom: 12 }}>STEP 1</p>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: 'var(--text)', marginBottom: 8 }}>
              手取り月収は？
            </h2>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 28, lineHeight: 1.6 }}>
              税引き後の実際に受け取る金額。わからなければ大体でOK。
            </p>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 32 }}>
              <input
                type="number"
                value={income}
                onChange={e => setIncome(e.target.value)}
                placeholder="30"
                style={{ ...inputStyle, textAlign: 'right', flex: 1 }}
                autoFocus
              />
              <span style={{ fontSize: 16, color: 'var(--text)', flexShrink: 0 }}>万円 / 月</span>
            </div>

            <button onClick={() => setStep('categories')} style={primaryBtn()}>
              次へ →
            </button>
            <button onClick={() => setStep('intro')} style={ghostBtn}>← 戻る</button>
          </>
        )}

        {/* ── STEP 2: カテゴリ別予算 ── */}
        {step === 'categories' && (
          <>
            <p style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, letterSpacing: '0.1em', marginBottom: 12 }}>STEP 2</p>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: 'var(--text)', marginBottom: 8 }}>
              主な支出の目安は？
            </h2>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 24, lineHeight: 1.6 }}>
              管理したいカテゴリにチェックして、月の予算を入力。後からでも変更できます。
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 32 }}>
              {categories.map((cat, i) => (
                <div
                  key={cat.category}
                  style={{ background: 'var(--surface)', border: `1px solid ${cat.checked ? 'var(--accent)' : 'var(--border)'}`, borderRadius: 14, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 12 }}
                >
                  <button
                    onClick={() => toggleCategory(i)}
                    style={{ width: 22, height: 22, borderRadius: 6, border: `2px solid ${cat.checked ? 'var(--accent)' : 'var(--border)'}`, background: cat.checked ? 'var(--accent)' : 'transparent', color: '#1C1205', fontSize: 12, cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}
                  >
                    {cat.checked ? '✓' : ''}
                  </button>
                  <span style={{ fontSize: 14, color: 'var(--text)', flex: 1 }}>{cat.label}</span>
                  {cat.checked && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <input
                        type="number"
                        value={cat.monthly_limit}
                        onChange={e => updateCategoryAmount(i, e.target.value)}
                        placeholder="0"
                        style={{ width: 60, background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 8, padding: '6px 8px', fontSize: 14, color: 'var(--text)', textAlign: 'right', outline: 'none', fontFamily: 'inherit' }}
                      />
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>万</span>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <button onClick={() => setStep('savings')} style={primaryBtn()}>
              次へ →
            </button>
            <button onClick={() => setStep('income')} style={ghostBtn}>← 戻る</button>
          </>
        )}

        {/* ── STEP 3: 貯蓄 ── */}
        {step === 'savings' && (
          <>
            <p style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, letterSpacing: '0.1em', marginBottom: 12 }}>STEP 3</p>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: 'var(--text)', marginBottom: 8 }}>
              貯蓄の目標は？
            </h2>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 28, lineHeight: 1.6 }}>
              毎月確実に貯めたい金額。0でもOK。
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginBottom: 32 }}>
              <div>
                <p style={{ fontSize: 13, color: 'var(--text)', fontWeight: 500, marginBottom: 8 }}>月の貯蓄目標</p>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <input
                    type="number"
                    value={savingsGoal}
                    onChange={e => setSavingsGoal(e.target.value)}
                    placeholder="5"
                    style={{ ...inputStyle, textAlign: 'right', flex: 1 }}
                    autoFocus
                  />
                  <span style={{ fontSize: 16, color: 'var(--text)', flexShrink: 0 }}>万円 / 月</span>
                </div>
              </div>

              <div>
                <p style={{ fontSize: 13, color: 'var(--text)', fontWeight: 500, marginBottom: 8 }}>
                  今の貯金・資産の合計 <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 400 }}>（任意）</span>
                </p>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <input
                    type="number"
                    value={currentSavings}
                    onChange={e => setCurrentSavings(e.target.value)}
                    placeholder="0"
                    style={{ ...inputStyle, textAlign: 'right', flex: 1 }}
                  />
                  <span style={{ fontSize: 16, color: 'var(--text)', flexShrink: 0 }}>万円</span>
                </div>
              </div>
            </div>

            <button onClick={() => setStep('summary')} style={primaryBtn()}>
              確認する →
            </button>
            <button onClick={() => setStep('categories')} style={ghostBtn}>← 戻る</button>
          </>
        )}

        {/* ── STEP 4: サマリー ── */}
        {step === 'summary' && (
          <>
            <p style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, letterSpacing: '0.1em', marginBottom: 12 }}>確認</p>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: 'var(--text)', marginBottom: 24 }}>
              あなたの財務プロフィール
            </h2>

            {/* 収支内訳 */}
            <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: '18px 20px', marginBottom: 16 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 14, color: 'var(--text-muted)' }}>手取り月収</span>
                  <span style={{ fontSize: 14, fontWeight: 600, color: '#4ADE80' }}>{incomeNum > 0 ? `${incomeNum}万円` : '未入力'}</span>
                </div>
                {categories.filter(c => c.checked && parseFloat(c.monthly_limit) > 0).map(cat => (
                  <div key={cat.category} style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 13, color: 'var(--text-muted)', paddingLeft: 8 }}>{cat.label}</span>
                    <span style={{ fontSize: 13, color: 'var(--text)' }}>−{cat.monthly_limit}万円</span>
                  </div>
                ))}
                {savingsNum > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 13, color: 'var(--text-muted)', paddingLeft: 8 }}>貯蓄</span>
                    <span style={{ fontSize: 13, color: 'var(--text)' }}>−{savingsNum}万円</span>
                  </div>
                )}
                <div style={{ height: 1, background: 'var(--border)', margin: '4px 0' }} />
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--text)' }}>ゴール投資可能額</span>
                  <span style={{ fontSize: 15, fontWeight: 700, color: goalBudget >= 0 ? 'var(--accent-light)' : '#F87171' }}>
                    約{goalBudget}万円 / 月
                  </span>
                </div>
              </div>
            </div>

            {goalBudget > 0 && (
              <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: '14px 16px', marginBottom: 28 }}>
                <p style={{ fontSize: 13, color: 'var(--text)', lineHeight: 1.8 }}>
                  💡 TOEIC受験料（7,810円）・教材費・ジム月謝など、<br />
                  この <strong>{goalBudget}万円</strong> の中でAIと一緒に計算できます。
                </p>
              </div>
            )}
            {goalBudget < 0 && (
              <div style={{ background: '#F8717118', border: '1px solid #F87171', borderRadius: 14, padding: '14px 16px', marginBottom: 28 }}>
                <p style={{ fontSize: 13, color: '#F87171', lineHeight: 1.8 }}>
                  ⚠️ 現在の設定では支出が収入を超えています。<br />
                  数字を見直すか、AIと一緒に改善策を考えましょう。
                </p>
              </div>
            )}

            <button onClick={handleSetup} style={primaryBtn()}>
              この内容で始める →
            </button>
            <button onClick={() => setStep('savings')} style={ghostBtn}>← 戻る</button>
            <button onClick={() => router.push('/soa')} style={{ ...ghostBtn, marginTop: 4, fontSize: 12 }}>
              スキップして後で設定する
            </button>
          </>
        )}

      </div>
    </div>
  )
}
