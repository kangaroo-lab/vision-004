import { createBrowserClient } from '@supabase/ssr'

// クライアントサイド用（Client Component内で使用）
export function createBrowserSupabaseClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )
}
