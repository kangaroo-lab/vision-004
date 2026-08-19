import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'

const CATEGORY_COLORS: Record<string, string> = {
  家賃: '#818CF8', 食費: '#FACC15', 交通: '#4ADE80', 娯楽: '#F472B6',
  医療: '#60A5FA', 光熱費: '#FB923C', 通信: '#A78BFA', その他: '#94A3B8',
}

const MUSCLE_COLORS = ['#4ADE80', '#60A5FA', '#FB923C', '#F472B6', '#FACC15', '#A78BFA', '#F87171']

function monthLabel(dateStr: string) {
  const d = new Date(dateStr)
  return `${d.getMonth() + 1}月`
}

function weekLabel(dateStr: string) {
  const d = new Date(dateStr)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

function startOfWeek(date: Date): Date {
  const d = new Date(date)
  d.setDate(d.getDate() - d.getDay())
  d.setHours(0, 0, 0, 0)
  return d
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ domain: string }> }
) {
  const { user, error } = await getUser()
  if (error) return error

  const { domain } = await params
  const supabase = await createAdminSupabaseClient()
  const now = new Date()

  // ── FINANCE ──────────────────────────────────────────
  if (domain === 'finance') {
    const year = now.getFullYear()
    const month = now.getMonth()
    const monthStr = `${year}-${String(month + 1).padStart(2, '0')}`
    const monthStart = `${monthStr}-01`
    const monthEnd = `${monthStr}-${String(new Date(year, month + 1, 0).getDate()).padStart(2, '0')}`

    // History start: 5 months ago
    const histStart = new Date(year, month - 5, 1).toISOString().split('T')[0]

    const [{ data: curTx }, { data: histTx }, { data: budgets }] = await Promise.all([
      supabase
        .from('transactions')
        .select('type, amount, category')
        .eq('user_id', user.id)
        .gte('date', monthStart)
        .lte('date', monthEnd),
      supabase
        .from('transactions')
        .select('type, amount, date')
        .eq('user_id', user.id)
        .gte('date', histStart)
        .order('date', { ascending: true }),
      supabase
        .from('budgets')
        .select('category, monthly_limit')
        .eq('user_id', user.id)
        .eq('month', monthStr),
    ])

    // Current month summary
    const income = (curTx ?? []).filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
    const expense = (curTx ?? []).filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0)
    const savingsRate = income > 0 ? +((((income - expense) / income) * 100).toFixed(1)) : 0

    // Monthly history (last 6 months)
    const monthMap: Record<string, { income: number; expense: number }> = {}
    for (let i = 5; i >= 0; i--) {
      const d = new Date(year, month - i, 1)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      monthMap[key] = { income: 0, expense: 0 }
    }
    for (const tx of histTx ?? []) {
      const key = tx.date.slice(0, 7)
      if (monthMap[key]) {
        if (tx.type === 'income') monthMap[key].income += tx.amount
        else monthMap[key].expense += tx.amount
      }
    }
    const monthly = Object.entries(monthMap).map(([key, v]) => ({
      month: monthLabel(key + '-01'),
      income: v.income,
      expense: v.expense,
    }))

    // Category breakdown
    const budgetMap: Record<string, number> = {}
    for (const b of budgets ?? []) budgetMap[b.category] = b.monthly_limit

    const catMap: Record<string, number> = {}
    for (const tx of (curTx ?? []).filter(t => t.type === 'expense')) {
      catMap[tx.category] = (catMap[tx.category] ?? 0) + tx.amount
    }
    const categories = Object.entries(catMap).map(([name, actual], i) => ({
      name,
      budget: budgetMap[name] ?? 0,
      actual,
      color: CATEGORY_COLORS[name] ?? MUSCLE_COLORS[i % MUSCLE_COLORS.length],
    }))

    return NextResponse.json({
      domain: 'finance',
      current: { income, expense, savings_rate: savingsRate },
      monthly,
      categories,
    })
  }

  // ── FITNESS ──────────────────────────────────────────
  if (domain === 'fitness') {
    const ninetyDaysAgo = new Date(now)
    ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90)

    const { data: records } = await supabase
      .from('records')
      .select('data, created_at')
      .eq('user_id', user.id)
      .eq('domain', 'fitness')
      .gte('created_at', ninetyDaysAgo.toISOString())
      .order('created_at', { ascending: false })

    if (!records?.length) {
      return NextResponse.json({
        domain: 'fitness',
        summary: { this_week: 0, week_goal: 3, streak: 0, this_month: 0, month_goal: 12 },
        weekly: [],
        categories: [],
        recent_logs: [],
      })
    }

    const todayStr = now.toISOString().split('T')[0]
    const thisWeekStart = startOfWeek(now)
    const thisMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`

    // Unique training dates (each day = 1 session regardless of records)
    const dateSet = new Set<string>()
    const categoryCount: Record<string, number> = {}

    for (const rec of records) {
      const data = rec.data as { date?: string; category?: string; exercises?: unknown[] }
      const dateStr = data.date ?? rec.created_at.slice(0, 10)
      dateSet.add(dateStr)
      if (data.category) categoryCount[data.category] = (categoryCount[data.category] ?? 0) + 1
    }

    const sortedDates = [...dateSet].sort()

    // This week & this month
    const thisWeekDates = sortedDates.filter(d => new Date(d) >= thisWeekStart)
    const thisMonthDates = sortedDates.filter(d => d.startsWith(thisMonthStr))

    // Streak (consecutive days up to today)
    let streak = 0
    const checkDate = new Date(todayStr)
    while (true) {
      const ds = checkDate.toISOString().split('T')[0]
      if (dateSet.has(ds)) {
        streak++
        checkDate.setDate(checkDate.getDate() - 1)
      } else {
        break
      }
    }

    // Weekly breakdown (last 6 weeks)
    const WEEK_GOAL = 3
    const weekly = []
    for (let i = 5; i >= 0; i--) {
      const wStart = startOfWeek(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i * 7))
      const wEnd = new Date(wStart)
      wEnd.setDate(wEnd.getDate() + 6)
      const count = sortedDates.filter(d => {
        const dt = new Date(d)
        return dt >= wStart && dt <= wEnd
      }).length
      weekly.push({ week: weekLabel(wStart.toISOString()), count, goal: WEEK_GOAL })
    }

    // Category breakdown
    const categories = Object.entries(categoryCount)
      .sort((a, b) => b[1] - a[1])
      .map(([name, sessions], i) => ({
        name,
        sessions,
        color: MUSCLE_COLORS[i % MUSCLE_COLORS.length],
      }))

    // Recent logs (last 5)
    const DOW = ['日', '月', '火', '水', '木', '金', '土']
    const recentLogs = sortedDates.slice(-5).reverse().map(d => {
      const dt = new Date(d)
      const recs = records.filter(r => {
        const rd = (r.data as { date?: string }).date ?? r.created_at.slice(0, 10)
        return rd === d
      })
      const cats = [...new Set(recs.map(r => (r.data as { category?: string }).category).filter(Boolean))]
      const totalVolume = recs.reduce((sum, r) => {
        const exercises = (r.data as { exercises?: Array<{ sets?: Array<{ weight?: number; reps?: number }> }> }).exercises ?? []
        return sum + exercises.reduce((es, ex) => {
          return es + (ex.sets ?? []).reduce((ss, s) => ss + (s.weight ?? 0) * (s.reps ?? 0), 0)
        }, 0)
      }, 0)
      return {
        date: `${dt.getMonth() + 1}/${dt.getDate()}（${DOW[dt.getDay()]}）`,
        menu: cats.join('・') || 'トレーニング',
        volume: totalVolume > 0 ? `総ボリューム ${totalVolume.toLocaleString()}kg` : '',
      }
    })

    return NextResponse.json({
      domain: 'fitness',
      summary: {
        this_week: thisWeekDates.length,
        week_goal: WEEK_GOAL,
        streak,
        this_month: thisMonthDates.length,
        month_goal: 12,
      },
      weekly,
      categories,
      recent_logs: recentLogs,
    })
  }

  // ── STUDY / CUSTOM ───────────────────────────────────────
  if (domain === 'study' || domain === 'custom') {
    // 対象ゴールを取得
    const { data: goals } = await supabase
      .from('goals')
      .select('id, title')
      .eq('user_id', user.id)
      .eq('domain', domain)
      .order('created_at', { ascending: false })

    const goalIds = (goals ?? []).map(g => g.id)
    const primaryGoal = goals?.[0]

    // todos（学習タスク）
    const { data: todos } = goalIds.length
      ? await supabase
          .from('todos')
          .select('id, title, completed, due_date, created_at')
          .eq('user_id', user.id)
          .in('goal_id', goalIds)
          .order('due_date', { ascending: true })
          .limit(20)
      : { data: [] }

    const allTodos = todos ?? []
    const completedCount = allTodos.filter(t => t.completed).length
    const pendingCount = allTodos.filter(t => !t.completed).length

    // 直近のカレンダー予定
    const today = now.toISOString().split('T')[0]
    const { data: events } = goalIds.length
      ? await supabase
          .from('calendar_events')
          .select('id, title, date, start_time, end_time')
          .eq('user_id', user.id)
          .in('goal_id', goalIds)
          .gte('date', today)
          .order('date', { ascending: true })
          .limit(10)
      : { data: [] }

    return NextResponse.json({
      domain,
      goal_title: primaryGoal?.title ?? '',
      summary: {
        total_todos: allTodos.length,
        completed: completedCount,
        pending: pendingCount,
        completion_rate: allTodos.length > 0 ? Math.round((completedCount / allTodos.length) * 100) : 0,
      },
      todos: allTodos.map(t => ({
        id: t.id,
        title: t.title,
        completed: t.completed,
        due_date: t.due_date,
      })),
      upcoming_events: (events ?? []).map(e => ({
        id: e.id,
        title: e.title,
        date: e.date,
        start_time: e.start_time,
        end_time: e.end_time,
      })),
    })
  }

  return NextResponse.json({ error: { code: 'NOT_FOUND', message: 'ドメインが見つかりません' } }, { status: 404 })
}
