import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'

export async function GET() {
  const { user, error } = await getUser()
  if (error) return error

  const supabase = await createAdminSupabaseClient()

  // sources を含むメッセージを最新50件取得
  const { data: msgs } = await supabase
    .from('messages')
    .select('metadata, created_at')
    .eq('role', 'assistant')
    .not('metadata->sources', 'is', null)
    .order('created_at', { ascending: false })
    .limit(50)

  if (!msgs?.length) {
    return NextResponse.json({ resources: [] })
  }

  // conversation_id 経由でユーザーフィルタが必要なため、conversations テーブルと JOIN
  const { data: convMsgs } = await supabase
    .from('messages')
    .select('metadata, created_at, conversations!inner(user_id)')
    .eq('role', 'assistant')
    .eq('conversations.user_id', user.id)
    .not('metadata->sources', 'is', null)
    .order('created_at', { ascending: false })
    .limit(50)

  // sources を集約・重複排除
  const seen = new Set<string>()
  const resources: { title: string; url: string; seen_at: string }[] = []

  for (const msg of (convMsgs ?? [])) {
    const sources = (msg.metadata as { sources?: { title: string; url: string }[] } | null)?.sources ?? []
    for (const s of sources) {
      if (!s.url || seen.has(s.url)) continue
      seen.add(s.url)
      resources.push({ title: s.title, url: s.url, seen_at: msg.created_at })
    }
  }

  return NextResponse.json({ resources })
}
