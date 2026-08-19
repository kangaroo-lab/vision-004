import { redirect } from 'next/navigation'
import { createServerSupabaseClient, createAdminSupabaseClient } from '@/lib/supabase'

export default async function Home() {
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    redirect('/onboarding')
  }

  // onboarding_completed を確認してルーティング
  const admin = await createAdminSupabaseClient()
  const { data: userData } = await admin
    .from('users')
    .select('onboarding_completed')
    .eq('id', user.id)
    .maybeSingle()

  if (userData?.onboarding_completed) {
    redirect('/soa')
  } else {
    redirect('/onboarding')
  }
}
