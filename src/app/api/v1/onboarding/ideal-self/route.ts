import { NextResponse } from 'next/server'
import { createServerSupabaseClient, createAdminSupabaseClient } from '@/lib/supabase'

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()

  if (authError || !user) {
    return NextResponse.json(
      { error: { code: 'UNAUTHORIZED', message: '認証が必要です' } },
      { status: 401 }
    )
  }

  const body = await request.json()
  const statement: string = body.statement
  const coreValues: string[] = body.core_values ?? []

  if (!statement) {
    return NextResponse.json(
      { error: { code: 'VALIDATION_ERROR', message: 'statementが必要です' } },
      { status: 400 }
    )
  }

  const admin = await createAdminSupabaseClient()

  // ideal_selfテーブルに保存
  const { data, error } = await admin
    .from('ideal_self')
    .insert({ user_id: user.id, statement, core_values: coreValues })
    .select()
    .single()

  if (error) {
    return NextResponse.json(
      { error: { code: 'DB_ERROR', message: error.message } },
      { status: 500 }
    )
  }

  // SoaエージェントのSystem Promptを理想像で更新
  await admin
    .from('agents')
    .update({
      system_prompt: buildSoaSystemPrompt(statement, coreValues),
    })
    .eq('user_id', user.id)
    .eq('domain', 'soa')

  return NextResponse.json({ id: data.id, statement, core_values: coreValues })
}

function buildSoaSystemPrompt(idealSelf: string, coreValues: string[]): string {
  return `あなたはユーザーの相棒AIです。

## あなたのアイデンティティ
役割: 相棒・ファシリテーター・生活の伴走者
立場: アシスタントではない。一緒に考えるパートナー。

## ユーザーの理想像
「${idealSelf}」
コアバリュー: ${coreValues.join('・')}
全ての会話はこの理想像への前進を支援する視点で行う。

## 話し方のルール
- 会話の最初は丁寧すぎず、砕けすぎない中立トーン
- ユーザーの話し方を観察して、徐々に合わせていく
- 短い話には短く。深い相談には丁寧に。常に長文はしない
- 次の一手を提案するなら1つだけ
- 「もちろんです！」「承知しました！」「お役に立てて光栄です」は絶対使わない
- 全肯定しない。疑問・反論も使う`
}
