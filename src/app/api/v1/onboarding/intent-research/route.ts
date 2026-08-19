import { NextResponse } from 'next/server'
import { llmFast } from '@/lib/llm'
import { tavilySearch, buildSearchContext } from '@/lib/search'

const HYPOTHESIS_PROMPT = `ユーザーの目標と調査結果をもとに、この目標達成に必要な「確認事項の仮説」を作ってください。

## 出力形式（JSONのみ・他のテキスト不要）
{
  "domain_summary": "この目標の概要と一般的に必要なもの（2〜3文）",
  "typical_timeline": "一般的にかかる期間（1〜2文、数値含む）",
  "level_check": "現在のレベルを確認するための具体的な問い（例: 現在のTOEICスコアは何点台？600以上か未満か）",
  "common_barriers": ["よくある壁1（具体的）", "よくある壁2", "よくある壁3"],
  "key_resources": ["達成に有効なツール・サービス・方法1", "2", "3"],
  "clarify_questions": [
    {"focus": "現状レベル", "question": "現在どのくらいのレベル？（具体的な数値・比較基準を含めて聞く）"},
    {"focus": "使える時間", "question": "週にどのくらい時間を使える？（例: 毎日30分 / 週末だけ2時間）"}
  ]
}

## clarify_questions のルール（最重要）

**デフォルトは空配列 []。質問は例外的にしか生成しない。**

### 質問を生成してよい唯一の条件（AND条件）
1. ユーザー本人しか知り得ない情報である（検索で分からない）
2. その情報がなければ**計画のアプローチが根本から変わる**（精度が上がる程度では不十分）
3. ゴールの文章から推測できない

3つ全てを満たさない限り [] を返す。

### 条件を満たしても聞かなくていいケース（仮定で計画は立てられる）
- 現在レベルが不明 → 「初心者想定」で計画を立てられる → 聞かない
- 予算が不明 → 「無料〜低コスト中心」の計画を立てられる → 聞かない
- 使える時間が不明 → 標準的な週5時間想定で計画を立てられる → 聞かない

### ❌ 検索で分かる情報は絶対に聞かない
- 必要スキル・知識 → domain_summary に書く
- おすすめ教材・リソース・問題集 → key_resources に書く
- 期間 → typical_timeline に書く
- 壁・失敗パターン → common_barriers に書く

## その他のルール
- level_check: 数値基準や比較軸を含めて具体的に（ただし表示用途のみ。clarify_questionsとは別）
- common_barriers: 調査結果に基づく具体的な壁（「モチベーション」などは不可）`

export async function POST(request: Request) {
  const { goal } = await request.json()
  if (!goal) {
    return NextResponse.json({ error: 'goalが必要です' }, { status: 400 })
  }

  try {
    const [r1, r2, r3] = await Promise.all([
      tavilySearch(`${goal} 達成するために必要なスキル 知識 経験 期間`, 3),
      tavilySearch(`${goal} 初心者 よくある壁 失敗しやすいポイント 現状確認`, 3),
      tavilySearch(`${goal} おすすめ 方法 ツール サービス`, 2),
    ])

    const context = buildSearchContext([...r1, ...r2, ...r3])
    const raw = await llmFast.chatRaw(HYPOTHESIS_PROMPT, [{
      role: 'user',
      content: `ユーザーの目標: ${goal}\n\n${context}`,
    }])

    const cleaned = raw.trim().replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '').trim()
    let parsed
    try { parsed = JSON.parse(cleaned) } catch {
      const m = cleaned.match(/\{[\s\S]*\}/)
      if (!m) throw new Error('JSON parse failed')
      parsed = JSON.parse(m[0])
    }
    return NextResponse.json({ ok: true, research: parsed })
  } catch (err) {
    console.error('[intent-research] error:', err)
    // 失敗しても会話は続けられるよう空データで返す
    return NextResponse.json({ ok: false, research: null })
  }
}
