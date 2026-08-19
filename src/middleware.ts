import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { createServerClient } from '@supabase/ssr'

export async function middleware(request: NextRequest) {
  const response = NextResponse.next({
    request: { headers: request.headers },
  })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // セッションのリフレッシュ（重要: getUser()を呼ぶことでcookieが更新される）
  const { data: { user } } = await supabase.auth.getUser()

  const { pathname } = request.nextUrl

  // 認証不要のパス
  const publicPaths = [
    '/onboarding',
    '/api/v1/auth',
    '/api/v1/onboarding',
  ]
  const isPublic = publicPaths.some((p) => pathname.startsWith(p))

  // 未認証 + 認証必須パス → オンボーディングへリダイレクト
  if (!user && !isPublic) {
    const redirectUrl = request.nextUrl.clone()
    redirectUrl.pathname = '/onboarding'
    return NextResponse.redirect(redirectUrl)
  }

  // 認証済みユーザーがオンボーディングページにアクセス → 完了済みなら /soa へ
  if (user && pathname.startsWith('/onboarding') && !pathname.startsWith('/api/')) {
    const { data: userData } = await supabase
      .from('users')
      .select('onboarding_completed')
      .eq('id', user.id)
      .maybeSingle()

    if (userData?.onboarding_completed === true) {
      const redirectUrl = request.nextUrl.clone()
      redirectUrl.pathname = '/soa'
      return NextResponse.redirect(redirectUrl)
    }
  }

  return response
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
