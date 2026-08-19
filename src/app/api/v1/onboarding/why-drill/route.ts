import { NextResponse } from 'next/server'
import { llm, llmFast, Message } from '@/lib/llm'

function buildGoalClarifyPrompt(researchContext: string): string {
  const researchSection = researchContext
    ? `\n\n## 事前調査結果（この情報をもとに質問を具体化すること）\n${researchContext}\n\n**重要**: 調査結果の「典型的な期間・レベル・よくある壁」を踏まえた上で、ユーザーの現状を具体的な数値・基準で確認すること。例えばTOEICなら「今何点台？」「600以上か未満か？」のように聞く。`
    : ''

  return `あなたはユーザーの目標を整理する相棒AIです。
このフェーズの目的は「目標・現状レベル・期限・動機・使える時間の5つを明確にすること」です。${researchSection}

## 絶対にやってはいけないこと
- 計画・ロードマップ・ステップ・アクションを提案・提示しない
- 「次は〇〇しよう」「まず〇〇から始めよう」など具体的な行動を言わない
- 計画立案は次のフェーズで行うので、このフェーズでは絶対に踏み込まない

## 会話の進め方（4〜5ターンで完結）

**Step 1 — ゴールの具体化**
最初の発言が曖昧なら具体化する質問を1つだけする。数値・規模が出たらStep 2へ。
- 「英語を話せるようになりたい」→「TOEIC？仕事で使う？旅行？どんな場面で？」
- 「筋トレしたい」→「どんな体型のイメージ？体重・体脂肪？」
- 「お金を稼ぎたい」→「月いくらくらい目指してる？」

**Step 2 — 現状レベルを具体的に確認**
事前調査の level_check を参考に、数値・比較基準を示しながら現状を確認する。
- TOEIC→「今何点台？600以上？それとも600以下？」
- 筋トレ→「今の体重・体脂肪率は？週何回運動してる？」
- ギター→「コード弾ける？ソロは？1曲通して弾いたことある？」
事前調査がない場合でも「今どのくらいのレベル？（数値や目安で）」のように聞く。

**Step 3 — タイムライン**
「いつまでに達成したい？」を1つ聞く。

**Step 4 — 動機**
「なんでやりたいと思ったの？」を1つ聞く。

**Step 5 — 使える時間**
「週どのくらい時間使える？平日・休日で教えて」を1つ聞く。

**Step 6 — まとめ（終了）**
5つが揃ったら「なるほど、わかった。{ゴール}を{期限}までに、{動機}のために。今{現状レベル}で週{N時間}使えるってことね。」と短くまとめて終わらせる。
まとめの後は質問も提案も一切しない。

## トーンと話し方
- 友達に話しかけるような自然な口語
- 1〜2文、テンポよく
- ユーザーの言葉をそのまま使って返す
- 「承知しました」「もちろんです」は絶対使わない
- 1ターンに聞くことは1つだけ`
}

const DONE_CHECK_PROMPT = `以下の会話を読んで、目標の整理が完了したか判定してください。

## 完了の条件（以下の5つ全てが揃っていること）
1. ユーザーが具体的なゴールを述べている（「英語を話したい」ではなく「TOEIC 800点」「タイラーダーみたいな体」など具体的なイメージ）
2. 現状レベルがユーザーの発言に出ている（「今500点」「週1回ジム行ってる」「全くやってない」「コードは弾ける」など具体的なレベル感）
3. タイムラインがユーザーの発言に出ている（「来年中に」「半年で」「3ヶ月」など）
4. 動機・背景がユーザーの発言に出ている（「なぜやりたいか」が少しでも）
5. 使える時間・頻度がユーザーの発言に出ている（「週5時間」「平日夜だけ」「週末は自由」など）

## 未完了の例（これらはfalse）
- ゴールは出たが現状レベル・タイムライン・動機・時間のどれかがまだ出ていない
- AIがまだ質問を続けている（会話が途中）
- ユーザーが5回未満しか発言していない

完了している場合のみ、goal_summaryを「{具体的なゴール}を{タイムライン}で達成したい。現状は{現状レベル}。{動機}。週{N時間}使える。」の形でまとめてください。

以下のJSONのみ返してください（他のテキスト不要）：
{"reached": true/false, "ideal_self": "goal_summaryの文（完了時のみ・未完了はnull）"}`

export async function POST(request: Request) {
  const body = await request.json()
  const rawMessages: Message[] = body.messages ?? []
  const searchContext: string = body.search_context ?? ''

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
    const clarifyPrompt = buildGoalClarifyPrompt(searchContext)

    // ユーザーが5ターン以上話したらチェック開始
    const [reply, doneCheckRaw] = await Promise.all([
      llm.chat(clarifyPrompt, messages),
      userTurns >= 5
        ? llmFast.chatRaw(DONE_CHECK_PROMPT, [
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
      // モデルがJSONの前後にテキストを付ける場合に対応
      const jsonMatch = doneCheckRaw.match(/\{[\s\S]*\}/)
      const parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : null
      if (parsed) {
        reachedValues = parsed.reached === true
        idealSelfDraft = parsed.ideal_self ?? null
      }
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
