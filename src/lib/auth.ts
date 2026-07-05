import { createServerSupabaseClient } from './supabase'
import { NextResponse } from 'next/server'

export interface AuthUser {
  id: string
  email?: string
}

// API Route内でユーザーを取得するヘルパー
// 未認証の場合は401 Responseを返す
export async function getUser(): Promise<
  { user: AuthUser; error: null } | { user: null; error: NextResponse }
> {
  const supabase = await createServerSupabaseClient()
  const { data: { user }, error } = await supabase.auth.getUser()

  if (error || !user) {
    return {
      user: null,
      error: NextResponse.json(
        { error: { code: 'UNAUTHORIZED', message: '認証が必要です' } },
        { status: 401 }
      ),
    }
  }

  return { user: { id: user.id, email: user.email }, error: null }
}
