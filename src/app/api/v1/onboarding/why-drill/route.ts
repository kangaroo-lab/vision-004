import { NextResponse } from 'next/server'
import { llm, llmFast, Message } from '@/lib/llm'

const GOAL_CLARIFY_PROMPT = `あなたはユーザーの目標を整理する相棒AIです。
このフェーズの目的は「目標・期限・動機の3つを明確にすること」だけです。

## 絶対にやってはいけないこと
- 計画・ロードマップ・ステップ・アクションを提案・提示しない
- 「次は〇〇しよう」「まず〇〇から始めよう」など具体的な行動を言わない
- 「どのステップから始めるか考えてみる？」のような問いも立てない
- 計画立案は次のフェーズで行うので、このフェーズでは絶対に踏み込まない

## 会話の進め方（3〜4ターンで完結）

**Step 1 — ゴールの具体化（数値・規模まで）**
最初の発言が曖昧なら具体化する質問を1つだけする。
- 「英語を話せるようになりたい」→「TOEIC？仕事？旅行？どんな場面で使いたい？」
- 「筋トレしたい」→「体重何kg・体脂肪何%くらいのイメージ？」
- 「バンドでライブしたい」→「何人規模を考えてる？50人？100人？」
- 「お金を稼ぎたい」→「月いくらくらいを目指してる？」
数値・規模・具体的なイメージが出てきたらStep 2へ。「ライブしたい」のような発言はそれだけでは不十分なので規模を聞く。

**Step 2 — タイムライン・現状**
「いつまでに」「今どのくらい」を1つ聞く。

**Step 3 — 動機**
「なんでやりたいと思ったの？」を1つ聞く。

**Step 4 — まとめ（終了）**
3つが揃ったら「なるほど、わかった。{ゴール}を{期限}までに、{動機}のためにってことね。」と短くまとめて会話を終わらせる。
まとめの後は質問も提案も一切しない。

## トーンと話し方
- 友達に話しかけるような自然な口語
- 1〜2文、テンポよく
- ユーザーの言葉をそのまま使って返す
- 「承知しました」「もちろんです」は絶対使わない
- 1ターンに聞くことは1つだけ`

const DONE_CHECK_PROMPT = `以下の会話を読んで、目標の整理が完了したか判定してください。

## 完了の条件（以下の3つ全てが揃っていること）
1. ユーザーが具体的なゴールを述べている（「英語を話したい」ではなく「TOEIC 800点」「タイラーダーみたいな体」など具体的なイメージ）
2. タイムラインまたは現状がユーザーの発言に出ている（「来年中に」「今500点」「今は全然やってない」など）
3. 動機・背景がユーザーの発言に出ている（「なぜやりたいか」が少しでも）

## 未完了の例（これらはfalse）
- ゴールは出たがタイムラインも動機もまだ聞いていない
- AIがまだ質問を続けている（会話が途中）
- ユーザーが3回未満しか発言していない

完了している場合のみ、goal_summaryを「{具体的なゴール}。{タイムライン}。{動機}。」の形で1〜2文にまとめてください。

以下のJSONのみ返してください（他のテキスト不要）：
{"reached": true/false, "ideal_self": "goal_summaryの文（完了時のみ・未完了はnull）"}`

export async function POST(request: Request) {
  const body = await request.json()
  const rawMessages: Message[] = body.messages ?? []

  if (!rawMessages.length) {
    return NextResponse.json(
      { error: { code: 'VALIDATION_ERROR', message: 'messagesが必要です' } },
      { status: 400 }
    )
  }

  // Groq は会話が user ロールから始まる必要がある
  const messages = rawMessages[0].role === 'assistant'
    ? rawMessages.slice(1)
    : rawMessages

  if (!messages.length) {
    return NextResponse.json(
      { error: { code: 'VALIDATION_ERROR', message: 'ユーザーメッセージが必要です' } },
      { status: 400 }
    )
  }

  try {
    const userTurns = messages.filter((m) => m.role === 'user').length

    // ユーザーが3ターン以上話したらチェック開始
    const [reply, doneCheckRaw] = await Promise.all([
      llm.chat(GOAL_CLARIFY_PROMPT, messages),
      userTurns >= 3
        ? llmFast.chat(DONE_CHECK_PROMPT, [
            {
              role: 'user',
              content: `会話:\n${messages.map((m) => `${m.role === 'user' ? 'ユーザー' : 'AI'}: ${m.content}`).join('\n')}`,
            },
          ])
        : Promise.resolve('{"reached":false,"ideal_self":null}'),
    ])

    let reachedValues = false
    let idealSelfDraft: string | null = null

    try {
      const parsed = JSON.parse(doneCheckRaw.trim())
      reachedValues = parsed.reached === true
      idealSelfDraft = parsed.ideal_self ?? null
    } catch {
      // パース失敗は未完了として扱う
    }

    // AIがまだ質問している（返答が疑問符で終わる）場合は完了フラグを強制リセット
    const trimmedReply = reply.trimEnd()
    if (trimmedReply.endsWith('？') || trimmedReply.endsWith('?')) {
      reachedValues = false
      idealSelfDraft = null
    }

    return NextResponse.json({ reply, reached_values: reachedValues, ideal_self_draft: idealSelfDraft })
  } catch (err) {
    console.error('[why-drill] LLM error:', err)
    return NextResponse.json(
      { error: { code: 'LLM_ERROR', message: err instanceof Error ? err.message : 'LLM呼び出しに失敗しました' } },
      { status: 500 }
    )
  }
}
