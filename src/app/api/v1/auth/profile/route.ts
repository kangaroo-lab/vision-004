import { NextResponse } from 'next/server'
import { createServerSupabaseClient, createAdminSupabaseClient } from '@/lib/supabase'
import { llmFast } from '@/lib/llm'

const AI_NAME_PROMPT = `あなたはランダムなAI名を生成するシステムです。
日本語の漢字一文字の名前と、そのローマ字読みをJSONで返してください。
読みはCamelCaseで。例：{"name":"凪","reading":"Nagi"}
他のテキストは一切不要。JSONのみ返す。
自然の現象や天気・感情・季節に関連する漢字を使用してください。
毎回必ずランダムに選んでください。`

export async function POST() {
  const supabase = await createServerSupabaseClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()

  if (authError || !user) {
    return NextResponse.json(
      { error: { code: 'UNAUTHORIZED', message: '認証が必要です' } },
      { status: 401 }
    )
  }

  // 既存ユーザーチェック
  const admin = await createAdminSupabaseClient()
  const { data: existing } = await admin
    .from('users')
    .select('ai_name, ai_reading')
    .eq('id', user.id)
    .single()

  if (existing) {
    return NextResponse.json({
      user_id: user.id,
      ai_name: existing.ai_name,
      ai_reading: existing.ai_reading,
    })
  }

  // LLMでAI名を生成
  let aiName = '凪'
  let aiReading = 'Nagi'
  try {
    const raw = await llmFast.chat(AI_NAME_PROMPT, [
      { role: 'user', content: 'AI名を生成してください' },
    ])
    const parsed = JSON.parse(raw.trim())
    if (parsed.name && parsed.reading) {
      aiName = parsed.name
      aiReading = parsed.reading
    }
  } catch {
    // パース失敗時はデフォルト値を使用
  }

  // usersテーブルに保存
  const { error: upsertError } = await admin.from('users').upsert({
    id: user.id,
    ai_name: aiName,
    ai_reading: aiReading,
    display_name: user.email?.split('@')[0] ?? 'User',
  })

  if (upsertError) {
    return NextResponse.json(
      { error: { code: 'DB_ERROR', message: upsertError.message } },
      { status: 500 }
    )
  }

  // Soaエージェント（メインAI）を自動作成
  await admin.from('agents').insert({
    user_id: user.id,
    name: aiName,
    reading: aiReading,
    domain: 'soa',
    icon: '✨',
    color: '#F59E0B',
    system_prompt: null, // ideal_self確定後に更新
    goal_title: 'メインナビゲーター',
  })

  return NextResponse.json({
    user_id: user.id,
    ai_name: aiName,
    ai_reading: aiReading,
  })
}
