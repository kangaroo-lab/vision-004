import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { createAdminSupabaseClient } from '@/lib/supabase'

export async function GET() {
  const { user, error } = await getUser()
  if (error) return error

  const supabase = await createAdminSupabaseClient()
  const { data } = await supabase
    .from('users')
    .select('weekly_schedule')
    .eq('id', user.id)
    .maybeSingle()

  return NextResponse.json({ weekly_schedule: data?.weekly_schedule ?? null })
}
