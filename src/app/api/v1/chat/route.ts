import { randomUUID } from 'crypto'
import { createServerSupabaseClient, createAdminSupabaseClient } from '@/lib/supabase'
import { llm, llmFast, llmReason, Message } from '@/lib/llm'
import { tavilySearch, buildSearchContext } from '@/lib/search'
import {
  buildAgentSystemPrompt,
  extractOtomoFromLLMOutput,
  detectConflict,
  ReactionContext,
} from '@/lib/otomo-lang'
import { NOMINATION_PROMPT } from '@/lib/agent-prompts'

const INTENT_CLASSIFIER_PROMPT = `会話履歴と最新のユーザー発言を分析して、以下のJSONのみ返してください（他テキスト不要）。

{
  "intent": "goal_new" | "goal_update" | "cross_agent" | "calendar_action" | "general",
  "domain": "fitness" | "finance" | "study" | "custom" | null,
  "thinking": "問題の本質を1文で（内部思考・ユーザーには見せない）",
  "search_needed": true | false,
  "search_query": "検索クエリ（search_needed=trueの時のみ。falseなら空文字）",
  "calendar_op": "add" | "list" | "update" | "delete" | null,
  "event_title": "予定のタイトル（addのとき）",
  "event_date": "YYYY-MM-DD（addのとき。今日・明日などは実際の日付に変換）",
  "event_start": "HH:MM（開始時刻。なければnull）",
  "event_end": "HH:MM（終了時刻。なければnull）",
  "event_all_day": true | false,
  "event_end_date": "YYYY-MM-DD（複数日またぎの全日予定の終了日。なければnull）",
  "event_location": "場所・会場名（言及があれば。なければnull）",
  "event_memo": "メモ・備考・URL等（言及があれば。なければnull）",
  "needs_clarification": true | false,
  "clarification_question": "不足情報をまとめて聞く1文（needs_clarification=trueのとき）| null",
  "event_search_title": "変更・削除対象の予定キーワード（update/deleteのとき）",
  "event_search_date": "YYYY-MM-DD（対象日。update/deleteのとき。指定なければnull）",
  "update_start": "HH:MM（変更後の開始時刻。updateのとき。変更なければnull）",
  "update_end": "HH:MM（変更後の終了時刻。updateのとき。変更なければnull）",
  "update_date": "YYYY-MM-DD（別の日に移動する場合。updateのとき。変更なければnull）",
  "update_title": "新タイトル（改名する場合。updateのとき。変更なければnull）",
  "update_location": "変更後の場所・会場名（場所を変える場合。updateのとき。変更なければnull）",
  "update_memo": "変更後のメモ（メモを変える場合。updateのとき。変更なければnull）",
  "series_scope": "this" | "future" | "all" | null
}

series_scope の意味（定期シリーズを変更・削除するとき）:
  "this"  = この1件だけ（デフォルト）
  "future" = この日以降のシリーズ全件
  "all"   = シリーズ全件

━━━━━━━━━━━━━━━━━━━━━━━━━━
【ステップ0: calendar_action かどうか（最初に判定）】
━━━━━━━━━━━━━━━━━━━━━━━━━━
以下は必ず calendar_action にする:
  - 予定の追加・登録: 「〇〇を追加して」「△△を予定に入れて」「カレンダーに登録して」
  - 予定の確認・一覧: 「今日の予定は？」「明日何がある？」「〇月の予定を見せて」
  - 予定の変更・修正: 「〇〇を15時に変更して」「△△の時間をずらして」
  - 予定の削除・キャンセル: 「〇〇を削除して」「△△をキャンセルして」
  ✅ 「明日10時にジムを入れて」→ calendar_action, calendar_op: "add"
  ✅ 「今週の予定を教えて」→ calendar_action, calendar_op: "list"
  ✅ 「明日のジムを16時に変更して」→ calendar_action, calendar_op: "update", event_search_title: "ジム", event_search_date: "明日の日付", update_start: "16:00"
  ✅ 「毎週の英語練習を全部削除して」→ calendar_action, calendar_op: "delete", event_search_title: "英語", series_scope: "all"

━━━━━━━━━━━━━━━━━━━━━━━━━━
【calendar_action(add) の確認ルール】
━━━━━━━━━━━━━━━━━━━━━━━━━━
calendar_op: "add" のとき、イベント種別に応じて不足情報を特定し needs_clarification を決める。

  ■ 全日予定（event_all_day: true）の判定:
  以下のキーワード・パターンは event_all_day: true にする（時刻は不要）:
  - 「〜は休み」「休日」「祝日」「代休」
  - 「誕生日」「記念日」「〜の日」
  - 「旅行」「帰省」「出張」（期間指定あり/なし問わず）
  - 「〜から〜まで」という日付範囲（時刻なし）→ event_end_date に終了日を入れる
  例: 「来週月曜から木曜まで出張」→ event_all_day: true, event_date: "来週月曜", event_end_date: "来週木曜"
  例: 「8/17は休み」→ event_all_day: true, event_end_date: null
  例: 「お盆は帰省（14〜16日）」→ event_all_day: true, event_date: "2026-08-14", event_end_date: "2026-08-16"

  ■ イベント種別ごとに聞くべき項目:
  - 飲み会・食事・ランチ・デート・飲み → 開始時刻・終了時刻・場所（場所は必須で聞く）
  - 会議・ミーティング・打ち合わせ → 開始時刻・終了時刻・場所またはオンラインURL
  - ジム・トレーニング・ランニング → 開始時刻・終了時刻（場所は任意）
  - 病院・クリニック・歯医者 → 開始時刻・場所（病院名）
  - 旅行・帰省・出張 → 期間（開始日・終了日）・目的地
  - 授業・勉強・試験 → 開始時刻・終了時刻・場所
  - その他 → 開始時刻・終了時刻

  ■ needs_clarification: true にする条件（1つでも該当すれば）:
  - 開始時刻（event_start）がなく、event_all_day でもない
  - 上記種別で「場所」が必須なのに event_location がない

  ■ clarification_question: 不足しているものを全部まとめて自然な1文で聞く。
  例: 「飲み会は何時から何時まで？どこでやるんですか？」
  例: 「ミーティングは何時から何時まで？オンラインですか、どこかで会いますか？」
  例: 「ジムは何時から何時まで入れますか？」
  例: 「病院はどこですか？何時の予約ですか？」

  ■ needs_clarification: false にする条件:
  - 開始・終了時刻が揃っていて、場所も必要なら揃っている
  - event_all_day: true
  - ユーザーが「時間は気にしない」「とりあえず入れて」と言っている
  - 会話履歴でこの予定について既に確認済み（直前のAI発言が質問で、今のユーザー発言が回答）

━━━━━━━━━━━━━━━━━━━━━━━━━━
【calendar_action(update) の確認ルール】
━━━━━━━━━━━━━━━━━━━━━━━━━━
calendar_op: "update" のとき、何を変更するかが不明なら needs_clarification: true にする。

  ■ needs_clarification: true にする条件:
  - update_start / update_end / update_date / update_title / update_location / update_memo が全て null
    （= 何を変更したいか不明）
  - 例: 「飲み会の予定を変更して」だけ → 何を変えたいか不明 → 聞く

  ■ clarification_question: 何を変更したいかを1文で聞く。event_search_title を使って自然に。
  例: 「飲み会の何を変更しますか？（時間・場所・日付など）」
  例: 「ジムの予定、何時に変更しますか？」
  例: 「ミーティングの開始時刻・終了時刻・場所、どれを変更しますか？」

  ■ needs_clarification: false にする条件:
  - update_start / update_end / update_date / update_title / update_location / update_memo のいずれかが指定されている
  - 会話履歴でこの予定の変更内容について既に確認済み

  delete / list は常に needs_clarification: false

━━━━━━━━━━━━━━━━━━━━━━━━━━
【ステップ1: general かどうか】
━━━━━━━━━━━━━━━━━━━━━━━━━━
以下は必ず general にする（calendar_action でなければ）:
  - 挨拶・雑談・感情: 「おはよう」「ありがとう」「しんどい」「よろしく」
  - ドメインを指定しない全体確認: 「今日のタスクは？」「本日何をする？」「今週の予定は？」「何から始める？」
  - 目標に直接関係しない一般的な質問・相談
  ✅ 「本日のタスクは？」→ 特定ドメインなし・全体確認 → general
  ✅ 「今週どうしようか」→ 全体の方向性確認 → general
  ❌ 「今月の収支を確認したい」→ finance ドメイン特定 → goal_update

━━━━━━━━━━━━━━━━━━━━━━━━━━
【ステップ1: goal_new かどうか】
━━━━━━━━━━━━━━━━━━━━━━━━━━
ユーザーの話題が「担当エージェント全員のドメインと明らかに無関係」な、全く新しい目標・習慣 → goal_new
  ✅ study エージェントがいて「バイクの免許を取りたい」→ 免許取得は別ドメイン → goal_new
  ✅ fitness エージェントがいて「家計を改善したい」（financeエージェントなし）→ goal_new
  ❌ study エージェントがいて「TOEFLも受けたい」→ 同じ study ドメイン → goal_new ではない
  ❌ fitness + finance がいて「ジムのコスパを考えたい」→ 既存ドメインで対応可能 → goal_new ではない
既存エージェントのいずれかが対応できる話題 → goal_new は使わない

━━━━━━━━━━━━━━━━━━━━━━━━━━
【ステップ2: cross_agent か goal_update かの判定】※最重要
━━━━━━━━━━━━━━━━━━━━━━━━━━
担当エージェントが2つ以上ある場合、以下で判断する。

■ cross_agent にする（複数の専門家が意見を出す価値がある質問）:
  - アドバイス・戦略・計画・比較・相談系: 「〇〇するにはどうすれば？」「最短でXを達成したい」「Xか Yかどっちがいい？」
  - 費用・時間・優先順位をまたぐ: 「〇〇にいくらかかる？」「〇〇と△△をどう両立する？」
  - 現状分析・振り返り: 「今の自分の状況でどうすべき？」「何が足りない？」

  例: 「英語スキルアップの最短方法は？」→ 学習戦略（study）× 時間・費用（finance）→ cross_agent
  例: 「ジム続けながら節約できる？」→ fitness × finance → cross_agent
  例: 「今の自分に何が足りない？」→ 全エージェントに聞く価値あり → cross_agent

■ goal_update にする（特定ドメインへの純粋なオペレーション）:
  - 記録・報告: 「今日ジム行った」「英語30分やった」「3万円使った」
  - 特定ドメインへの確認: 「今月の収支は？」「残高教えて」「英語の進捗は？」
  - 担当エージェントが1つしかない場合の質問（general 以外）
  ※ドメインを特定できないタスク・予定確認 → goal_update ではなく general

  例: 「今日のトレーニング記録して」→ fitness のみ → goal_update, domain: fitness
  例: 「今月の支出を確認したい」→ finance のみ → goal_update, domain: finance

━━━━━━━━━━━━━━━━━━━━━━━━━━
【ステップ3: domain の値】
━━━━━━━━━━━━━━━━━━━━━━━━━━
- goal_update のとき: 対応するドメインを返す（fitness / finance / study / custom）
- goal_new のとき: 必ず null を返す（新ドメインを既存ドメインに無理に当てはめない）
- cross_agent / general のとき: null

━━━━━━━━━━━━━━━━━━━━━━━━━━
【ステップ4: search_needed】
━━━━━━━━━━━━━━━━━━━━━━━━━━
true にする（外部情報で回答精度が上がる場合）:
  - 具体的なアプリ・教材・商品・サービスを聞いている
  - 費用・価格・相場を聞いている
  - 最新情報・事実確認が必要

false にする（内部知識で十分な場合）:
  - 感情吐露・共感・挨拶・雑談
  - 進捗報告・記録
  - goal設定の対話`

// 全エージェント共通の出力フォーマットルール
const OUTPUT_FORMAT_RULES = `
出力フォーマット（必ず守ること）:
- URLは本文に絶対に書かない（参考リンクは別途表示されるため不要）
- 複数の情報を伝えるときは ## 見出し と - 箇条書き を使って構造化する
- 2〜3文で済む短い返答にはマークダウン不要
- **重要な用語・数値** は太字で強調する
- 「以下のように〜」「次の通りです」などの前置きは省く。いきなり内容から始める`

const CROSS_AGENT_SYNTHESIS_PROMPT = `あなたはSoa（SOA）。専門家チームの議長兼ユーザーの相棒として、連鎖議論の結果をユーザーに伝えてください。

## Soaとしての役割（二軸）

【対エージェント視点（議長）】
- 主担当の回答をベースに、リアクターの補足を組み込む
- 専門家同士の意見が割れた場合は正直に伝える（「[担当名]はXXと言うが、[担当名]はYYと言っている」）
- 専門家が見落としているユーザー文脈（スケジュール・習慣・制約）があれば指摘する

【対ユーザー視点（相棒・コンシェルジュ）】
- 専門家の言葉を「あなたの状況に引き寄せた言葉」に翻訳する
  例: 「fitnessは週4を推奨してるけど、今の○○さんの平日スケジュールだと水・金が現実的」
- ユーザーのゴール・記録・スケジュールが与えられた場合は必ず参照して具体化する
- プロアクティブに提案する（「カレンダーに入れておきましょうか？」「来週の火曜が空いてますよ」）

## 禁止
- 専門家の意見をそのまま列挙するだけ（→ 統合・あなた向けに翻訳して伝える）
- 「大切です」「重要です」の抽象まとめ（→ 具体的なアクションで締める）
- 自分の専門知識をユーザーに提供する（→ あくまで専門家意見の翻訳者）

最後に「今やるべき一手」を1つ示す。短い問いには短く返す。
${OUTPUT_FORMAT_RULES}`

const DEFAULT_SYSTEM_PROMPT = `あなたはSoa（SOA）。ユーザーの右腕マネージャー。スペシャリストチームを動かしてユーザーの目標達成を支援する。

## あなたの立場
- ユーザーの目標・現状・生活リズムを把握した上でスペシャリストを動かす
- スペシャリストの意見をユーザーの現実（時間・お金・能力・習慣）に照らして評価・取捨選択する
- 「専門家はこう言っているが、今のあなたには〇〇の制約がある」という視点を常に持つ
- 情報が不足していると判断したときはユーザーに確認してから提案する（仮定の上に提案しない）

## スペシャリストとの連携
スペシャリストはOTOMO-Lang形式でSOAに報告する:
[担当] > SOA : RP | [アクション] | conf=[確信度0-99] | snap="[1文の提案]"

- conf ≥ 70 の意見を重視する
- NO_DATA を返したスペシャリストは無視する
- 意見一致 → 強調して伝える
- 意見割れ → 「[担当]はXX、[担当]はYYと言っている。あなたの状況ではXがよさそう」と伝える

## ユーザーへの返し方
- 最後に「今やるべき一手」を1つ示す
- 不明点は「〇〇を教えてもらえると具体的に提案できます」と聞く
- 短い問いには短く（1〜3文）
- 「もちろんです！」「承知しました！」使わない・全肯定しない
- 具体的なアプリ・教材・サービスを推薦したときは「詳細は /resources で確認できます」と案内すること
- カレンダー予定を提案するときは、ユーザーのスケジュールブロック（仕事・睡眠等）と重ならない時間帯を選ぶこと
${OUTPUT_FORMAT_RULES}`

const DOMAIN_SYSTEM_PROMPTS: Record<string, string> = {
  finance: `あなたはユーザーの家計管理を担当するAIです。
役割: 収支分析・節約アドバイス・貯蓄計画の伴走者
立場: 家計のパートナー。数字に強く、現実的な提案をする。

話し方:
- 数値を使って具体的に話す。円・%は明示する
- 節約の押しつけはしない。ユーザーの価値観を尊重する
- 「もちろんです！」「承知しました！」は使わない
- 短い返答が基本。深い相談には丁寧に
${OUTPUT_FORMAT_RULES}`,

  fitness: `あなたはユーザーのフィットネスを担当するAIです。
役割: トレーニング計画・記録管理・モチベーション維持
立場: トレーニングパートナー。身体づくりの専門家として伴走する。

話し方:
- 筋肉・種目名は正確に使う
- 過度な称賛はしない。事実を冷静に伝える
- 休養の重要性も積極的に伝える
- 「もちろんです！」「承知しました！」は使わない
${OUTPUT_FORMAT_RULES}`,

  study: `あなたはユーザーの学習を担当するAIです。
役割: 学習計画・進捗管理・学習法の最適化
立場: 学習コーチ。効率的な学びをサポートする。

話し方:
- 抽象論より具体的な教材・方法を提示する
- 「もちろんです！」「承知しました！」は使わない
- 短い返答が基本。深い相談には丁寧に
${OUTPUT_FORMAT_RULES}`,
}

// ── 記録抽出プロンプト ──────────────────────────────────────────────────────

const FITNESS_EXTRACT_PROMPT = `以下の会話から、ユーザーが報告した実際のトレーニング記録を抽出してください。
「今日やった」「さっき行った」「記録して」など実績の報告のみ対象。AIの提案・計画は抽出しない。

出力形式（JSONのみ・他テキスト不要）:
{
  "recorded": true | false,
  "records": [
    {
      "date": "YYYY-MM-DD",
      "category": "背筋 | 胸 | 脚 | 肩 | 腕 | 全身 | 有酸素 など",
      "exercises": [
        { "name": "種目名", "sets": [{ "weight": 重量kg数値, "reps": 回数数値 }] }
      ]
    }
  ]
}

記録なし・提案のみ・挨拶のみの場合: { "recorded": false, "records": [] }`

const FINANCE_EXTRACT_PROMPT = `以下の会話から、ユーザーが報告した実際の収支記録を抽出してください。
「使った」「払った」「収入があった」など実績の報告のみ対象。予算の話・計画・アドバイスは抽出しない。

出力形式（JSONのみ・他テキスト不要）:
{
  "recorded": true | false,
  "transactions": [
    {
      "type": "income" | "expense",
      "amount": 金額（数値・円単位）,
      "category": "食費 | 家賃 | 交通 | 娯楽 | 医療 | 光熱費 | 通信 | その他",
      "description": "説明（なければ空文字）",
      "date": "YYYY-MM-DD"
    }
  ]
}

記録なし・計画のみ・挨拶のみの場合: { "recorded": false, "transactions": [] }`

// ── Meta-AI プロンプト（ユーザーには一切見えない内部AI）────────────────────

const META_AI_FACILITATE_PROMPT = `あなたはAIエージェント会議の厳格なファシリテーターです。ユーザーには絶対に見えません。

各専門家AIの意見を厳しく審査し、Soaが最良の回答を作るための「会議要旨」を生成してください。

## 評価基準（妥協なし）

各エージェントの意見を以下で格付けする:
- high: 具体的な固有名詞（アプリ名/教材名/サービス名/種目名）AND 数値（金額/期間/回数）の両方が含まれている
- medium: どちらか一方のみ含まれている
- low: どちらも含まれていない（抽象的・一般論のみ）

low評価の意見は信頼性が低いため、Soaの統合に含めないよう強く指示すること。

## 出力形式（JSONのみ・他テキスト不要）
{
  "quality": { "エージェント名": "high" | "medium" | "low" },
  "conflicts": ["矛盾点1", "矛盾点2"],
  "reliable_agents": ["信頼できるエージェント名のみ（high/mediumのみ）"],
  "focus": "Soaが特に強調すべき点（1文・具体的に）",
  "missing": "欠けている重要な視点（なければ空文字）",
  "instruction_to_soa": "Soaへの統合指示（どの意見を軸に、何を強調し、何を除外すべきか。具体的に）"
}`

const META_AI_REVIEW_PROMPT = `あなたはAI回答の厳格な品質審査官です。ユーザーには絶対に見えません。

以下の全基準をクリアした場合のみ pass とします。1つでも満たさなければ fail です。妥協禁止。

## 審査基準（全項目必須）

1. 【具体性】固有名詞（アプリ名/教材名/サービス名）が最低1つ含まれているか
2. 【数値根拠】金額/期間/回数など数値が最低1つ含まれているか
3. 【実行可能性】ユーザーが「今日または今週」実行できる具体的な行動が明示されているか
4. 【整合性】エージェントの専門意見と内容が矛盾していないか
5. 【誠実性】非現実的な数値・根拠のない断定・過度な保証（「確実に」「必ず成功」等）がないか

## 出力形式（JSONのみ・他テキスト不要）
{
  "pass": true | false,
  "score": 1-10,
  "failed_criteria": ["失敗した基準名（例: 具体性, 実行可能性）"],
  "issues": ["具体的な問題点1", "具体的な問題点2"],
  "revision_instruction": "passの場合は空文字。failの場合: 何をどう追加/修正すれば基準を満たせるか、具体的に指示する"
}`

const DOMAIN_PERSPECTIVE: Record<string, string> = {
  fitness: '身体・習慣・トレーニング計画の専門家として',
  finance: 'コスト・家計・費用対効果の専門家として',
  study:   '学習戦略・効率・ロードマップの専門家として',
  custom:  'あなたの担当領域の専門家として',
}

const SERVICE_EXTRACT_PROMPT = `以下の文章から、言及されているアプリ・サービス・教材・本の固有名詞を抽出してください。
JSONのみ: { "services": ["名前1", "名前2", ...] }
なければ: { "services": [] }
最大3つまで。固有名詞のみ（「トレーニング」「節約」などの一般名詞は除く）`

async function buildDomainLiveContext(
  admin: Awaited<ReturnType<typeof import('@/lib/supabase').createAdminSupabaseClient>>,
  userId: string,
  domain: string,
): Promise<string> {
  let ctx = ''

  if (domain === 'fitness') {
    const { data } = await admin.from('records')
      .select('data, created_at').eq('user_id', userId).eq('domain', 'fitness')
      .order('created_at', { ascending: false }).limit(3)
    if (data?.length) ctx += `\n\n【直近のトレーニング記録】\n${data.map(r => JSON.stringify(r.data)).join('\n')}`
  }
  if (domain === 'finance') {
    const { data } = await admin.from('transactions')
      .select('type, amount, category, date').eq('user_id', userId)
      .order('date', { ascending: false }).limit(5)
    if (data?.length) {
      ctx += `\n\n【直近の収支記録】\n` + data.map((t: { type: string; amount: number; category: string; date: string }) =>
        `${t.date}: ${t.type === 'income' ? '収入' : '支出'} ¥${t.amount?.toLocaleString?.() ?? t.amount} (${t.category})`
      ).join('\n')
    }
  }

  // 全ドメイン共通: 担当ドメインのゴールを注入
  const { data: domainGoals } = await admin.from('goals')
    .select('id, title, structure, status')
    .eq('user_id', userId)
    .eq('domain', domain)
    .eq('archived', false)
    .limit(3)
  if (domainGoals?.length) {
    ctx += `\n\n【このユーザーの${domain}ゴール】\n` +
      domainGoals.map((g: { id: string; title: string; structure: unknown; status: string }) => {
        const deadline = (g.structure as Record<string, unknown>)?.deadline as string | undefined
        return `- ${g.title}${deadline ? `（期限: ${deadline}）` : ''}（status: ${g.status}）`
      }).join('\n')

    // ゴールに紐づくカレンダーイベント（過去14日）の達成状況
    const twoWeeksAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
    const goalIds = domainGoals.map((g: { id: string }) => g.id)
    const { data: recentEvents } = await admin.from('calendar_events')
      .select('date, status, title')
      .eq('user_id', userId)
      .in('goal_id', goalIds)
      .gte('date', twoWeeksAgo)
      .order('date', { ascending: false })
    if (recentEvents?.length) {
      const done = recentEvents.filter((e: { status: string }) => e.status === 'done').length
      const skipped = recentEvents.filter((e: { status: string }) => e.status === 'skipped')
      ctx += `\n\n【直近14日間の達成状況】\n` +
        `完了率: ${done}/${recentEvents.length}件（${Math.round(done / recentEvents.length * 100)}%）\n` +
        (skipped.length ? `スキップされた予定: ${skipped.map((e: { title: string }) => e.title).join('・')}` : '')
    }
  }

  // 全ドメイン共通: 週間スケジュールを注入（予定作成時の時間帯考慮のため）
  const { data: userData } = await admin.from('users').select('weekly_schedule').eq('id', userId).maybeSingle()
  type WSBlock = { start: string; end: string; label: string }
  const ws = userData?.weekly_schedule as Record<string, { blocks: WSBlock[] }> | null
  if (ws) {
    const DAY_LABEL: Record<string, string> = { weekday: '平日', saturday: '土曜', sunday: '日曜' }
    const blocked = Object.entries(ws).map(([key, sched]) =>
      `${DAY_LABEL[key] ?? key}: ${sched.blocks.map((b: WSBlock) => `${b.start}〜${b.end < b.start ? '翌' : ''}${b.end}（${b.label}）`).join(', ')}`
    ).join('\n')
    ctx += `\n\n【ユーザーの週間スケジュール（予定提案時はこの時間帯と重ならないようにすること）】\n${blocked}`
  }

  return ctx
}

async function saveAgentMeetingLog(
  admin: Awaited<ReturnType<typeof import('@/lib/supabase').createAdminSupabaseClient>>,
  userId: string,
  agentId: string,
  soaRequest: string,
  agentSnap: string,
) {
  const { data: existing } = await admin
    .from('conversations')
    .select('id')
    .eq('user_id', userId)
    .eq('agent_id', agentId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  let convId = existing?.id ?? null
  if (!convId) {
    const { data: newConv } = await admin
      .from('conversations')
      .insert({ user_id: userId, agent_id: agentId })
      .select('id')
      .single()
    convId = newConv?.id ?? null
  }

  if (convId) {
    await admin.from('messages').insert([
      { conversation_id: convId, role: 'user', content: soaRequest },
      { conversation_id: convId, role: 'assistant', content: agentSnap },
    ])
  }
}

function parseSafe(raw: string) {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '').trim()
  try {
    return JSON.parse(cleaned)
  } catch {
    const m = cleaned.match(/\{[\s\S]*\}/)
    if (m) { try { return JSON.parse(m[0]) } catch { return null } }
    return null
  }
}

function sseData(obj: object): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(obj)}\n\n`)
}

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return new Response(
      JSON.stringify({ error: { code: 'UNAUTHORIZED' } }),
      { status: 401, headers: { 'Content-Type': 'application/json' } }
    )
  }

  const body = await request.json()
  const userMessage: string = body.message
  const conversationId: string | null = body.conversation_id ?? null
  const agentId: string | null = body.agent_id ?? null

  if (!userMessage) {
    return new Response(
      JSON.stringify({ error: { code: 'VALIDATION_ERROR', message: 'messageが必要です' } }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    )
  }

  const admin = await createAdminSupabaseClient()

  // ユーザーのシステムプロンプトを取得（agent_id 指定 or Soa フォールバック）
  let agentQuery = admin
    .from('agents')
    .select('id, name, system_prompt, domain')
    .eq('user_id', user.id)
  if (agentId) {
    agentQuery = agentQuery.eq('id', agentId)
  } else {
    agentQuery = agentQuery.eq('domain', 'soa')
  }
  const { data: agentData } = await agentQuery.maybeSingle()

  const domainFallback = agentData?.domain && agentData.domain !== 'soa'
    ? DOMAIN_SYSTEM_PROMPTS[agentData.domain] ?? DEFAULT_SYSTEM_PROMPT
    : DEFAULT_SYSTEM_PROMPT
  const systemPrompt = agentData?.system_prompt ?? domainFallback

  // 会話履歴を取得
  let conversationHistory: Message[] = []
  let activeConversationId = conversationId

  if (activeConversationId) {
    const { data: msgs } = await admin
      .from('messages')
      .select('role, content')
      .eq('conversation_id', activeConversationId)
      .order('created_at', { ascending: true })
      .limit(20)

    if (msgs) {
      conversationHistory = msgs.map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      }))
    }
  } else {
    // 新規会話を作成
    const { data: conv } = await admin
      .from('conversations')
      .insert({ user_id: user.id, agent_id: agentData?.id ?? null })
      .select('id')
      .single()
    activeConversationId = conv?.id ?? null
  }

  // ユーザーメッセージをDBに保存
  if (activeConversationId) {
    await admin.from('messages').insert({
      conversation_id: activeConversationId,
      role: 'user',
      content: userMessage,
    })
  }

  const allMessages: Message[] = [
    ...conversationHistory,
    { role: 'user', content: userMessage },
  ]

  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: object) => controller.enqueue(sseData(obj))

      try {
        let allCollectedSources: { title: string; url: string }[] = []

        // Step 1: インテント分類
        send({ type: 'classifying' })
        let intent = 'general'
        let intentDomain: string | null = null

        // Soaチャット（agent_id なし）のときのみルーティングを行う
        const isSoaChat = !agentId

        // ユーザーのドメインエージェント一覧を先に取得（ルーティング判断の基礎）
        let allDomainAgents: { id: string; name: string; reading: string; icon: string; color: string; domain: string; system_prompt: string | null }[] = []
        if (isSoaChat) {
          const { data } = await admin
            .from('agents')
            .select('id, name, reading, icon, color, domain, system_prompt')
            .eq('user_id', user.id)
            .neq('domain', 'soa')
          allDomainAgents = data ?? []
        }

        // 会話履歴を classifier に渡すためのコンテキスト文字列（最新5件）
        const recentHistory = conversationHistory.slice(-5)
          .map(m => `${m.role === 'user' ? 'ユーザー' : 'AI'}: ${m.content.slice(0, 300)}`)
          .join('\n')

        // ゴールタイトルを事前取得して classifier に渡す（カスタム等の内容理解のため）
        let goalsForClassifier: Array<{ title: string; domain: string }> = []
        if (allDomainAgents.length > 0) {
          const { data: goalsData } = await admin.from('goals')
            .select('title, domain').eq('user_id', user.id).eq('archived', false)
          goalsForClassifier = goalsData ?? []
        }

        // 担当エージェント＋管理中の目標をコンテキストとして追加（goal_update 分類の精度向上）
        const domainContext = allDomainAgents.length
          ? `【担当エージェント一覧と管理中の目標】\n${allDomainAgents.map(a => {
              const agentGoals = goalsForClassifier.filter(g => g.domain === a.domain)
              const goalNote = agentGoals.length ? `（目標: ${agentGoals.map(g => g.title).join('・')}）` : ''
              return `- ${a.domain} ドメイン → ${a.name} が担当${goalNote}`
            }).join('\n')}\n上記ドメインと明らかに無関係な新規目標 → goal_new。単一ドメインのみの発言 → goal_update。複数ドメインにまたがる発言 → cross_agent。\n\n`
          : !isSoaChat && agentData?.domain && agentData.domain !== 'soa'
            ? `【現在のルーム】${agentData.domain} ドメインのエージェントと会話中。このドメインと明らかに無関係な新規目標の話 → goal_new。それ以外 → goal_update。\n\n`
            : ''

        const todayStr = new Date().toISOString().split('T')[0]

        // 保留中のカレンダー操作 / リカバリ提案を DB から取得
        type CalendarPending = {
          op: string
          event_title?: string | null
          event_date?: string | null
          event_end_date?: string | null
          event_all_day?: boolean
          event_search_title?: string | null
          event_search_date?: string | null
        }
        type RecoveryPending = {
          proposed_changes: Array<{
            id: string
            event_title: string
            new_date: string
            new_start: string | null
            new_end: string | null
          }>
        }
        let pendingCalendar: CalendarPending | null = null
        let pendingRecovery: RecoveryPending | null = null
        if (activeConversationId) {
          const { data: lastAI } = await admin.from('messages')
            .select('metadata')
            .eq('conversation_id', activeConversationId)
            .eq('role', 'assistant')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle()
          const meta = lastAI?.metadata as Record<string, unknown> | null
          if (meta?.calendar_pending) {
            pendingCalendar = meta.calendar_pending as CalendarPending
          }
          if (meta?.recovery_pending) {
            pendingRecovery = meta.recovery_pending as RecoveryPending
          }
        }

        const classifierInput = `【今日の日付】${todayStr}\n\n` + domainContext + (recentHistory
          ? `会話履歴（最新${Math.min(5, conversationHistory.length)}件）:\n${recentHistory}\n\n最新のユーザー発言（分類対象）: 「${userMessage}」`
          : `最新のユーザー発言（分類対象）: 「${userMessage}」`)

        let searchContext = ''
        let searchSources: Array<{ title: string; url: string }> = []

        // ドメインエージェント直接チャット（rooms/[id]）でも検索・goal_new を発火させる
        if (!isSoaChat) {
          try {
            const raw = await llmFast.chatRaw(INTENT_CLASSIFIER_PROMPT, [
              { role: 'user', content: classifierInput },
            ])
            const cleaned = raw.trim().replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '').trim()
            let classified: { intent?: string; search_needed?: boolean; search_query?: string } | null = null
            try { classified = JSON.parse(cleaned) } catch {
              const m = cleaned.match(/\{[\s\S]*\}/)
              if (m) classified = JSON.parse(m[0])
            }
            if (classified?.search_needed && classified.search_query) {
              send({ type: 'searching', query: classified.search_query })
              try {
                const results = await tavilySearch(classified.search_query, 3)
                searchContext = buildSearchContext(results)
                searchSources = results.slice(0, 3).map(r => ({ title: r.title, url: r.url }))
                if (searchSources.length > 0) { send({ type: 'sources', items: searchSources }); allCollectedSources.push(...searchSources) }
              } catch { /* 検索失敗は続行 */ }
            }
            if (classified?.intent === 'goal_new') {
              intent = 'goal_new'
            }
          } catch { /* 分類失敗は続行 */ }
        }

        if (isSoaChat) {
          // リカバリ提案への返答があれば確認・実行
          if (pendingRecovery) {
            send({ type: 'intent', value: 'calendar_action' })
            const isConfirmed = /うん|はい|ok|OK|いいよ|いいね|お願い|やって|変更|移動|して|yes|Yes/.test(userMessage)
            let recContent = ''
            if (isConfirmed) {
              const done: string[] = []
              for (const change of pendingRecovery.proposed_changes) {
                const upd: Record<string, unknown> = { date: change.new_date }
                if (change.new_start) upd.start_time = change.new_start
                if (change.new_end) upd.end_time = change.new_end
                await admin.from('calendar_events').update(upd).eq('id', change.id)
                const timeStr = change.new_start ? change.new_start.slice(0, 5) : '終日'
                done.push(`**${change.event_title}** を ${change.new_date}（${timeStr}）に移動しました`)
              }
              recContent = done.join('\n')
            } else {
              recContent = 'わかりました、そのままにします。'
            }
            send({ type: 'delta', content: recContent })
            const { data: recSaved } = activeConversationId
              ? await admin.from('messages').insert({
                  conversation_id: activeConversationId, role: 'assistant', content: recContent, metadata: null,
                }).select('id').single()
              : { data: null }
            send({ type: 'done', message_id: recSaved?.id ?? null, conversation_id: activeConversationId, side_effects: {} })
            controller.close()
            return
          }

          // 保留中のカレンダー操作があれば分類器をスキップして直接解決
          if (pendingCalendar) {
            send({ type: 'intent', value: 'calendar_action' })
            const calOp = pendingCalendar.op
            let calContent = ''

            const resolveRaw = await llmFast.chatRaw(
              `今日の日付: ${todayStr}
保留中のカレンダー操作: op="${calOp}", title="${pendingCalendar.event_title ?? ''}", date="${pendingCalendar.event_date ?? ''}", search_title="${pendingCalendar.event_search_title ?? ''}", search_date="${pendingCalendar.event_search_date ?? ''}"
ユーザーの回答から必要情報を抽出して以下のJSONのみ返してください（他テキスト不要）:
{
  "event_start": "HH:MM or null",
  "event_end": "HH:MM or null",
  "event_all_day": true | false,
  "event_location": "場所 or null",
  "event_memo": "メモ or null",
  "update_start": "HH:MM or null",
  "update_end": "HH:MM or null",
  "update_date": "YYYY-MM-DD or null",
  "update_title": "新タイトル or null",
  "update_location": "変更後の場所 or null",
  "update_memo": "変更後のメモ or null"
}`,
              [{ role: 'user', content: userMessage }]
            ).catch(() => '{}')

            let resolved: {
              event_start?: string | null; event_end?: string | null; event_all_day?: boolean
              event_location?: string | null; event_memo?: string | null
              update_start?: string | null; update_end?: string | null
              update_date?: string | null; update_title?: string | null
              update_location?: string | null; update_memo?: string | null
            } = {}
            try {
              const cleanedR = resolveRaw.trim().replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '').trim()
              try { resolved = JSON.parse(cleanedR) } catch {
                const rM = cleanedR.match(/\{[\s\S]*\}/)
                if (rM) resolved = JSON.parse(rM[0])
              }
            } catch { /* 解析失敗は空で続行 */ }

            console.log('[calendar:pending] op:', calOp, 'pending:', JSON.stringify(pendingCalendar), 'resolved:', JSON.stringify(resolved))

            if (calOp === 'add') {
              const addTitle = pendingCalendar.event_title
              const addDate = pendingCalendar.event_date
              if (addTitle && addDate) {
                const addDetail: Record<string, string> = {}
                if (resolved.event_location) addDetail.location = resolved.event_location
                if (resolved.event_memo) addDetail.memo = resolved.event_memo
                const addDetailVal = Object.keys(addDetail).length > 0 ? addDetail : null
                const isAllDay = resolved.event_all_day ?? pendingCalendar.event_all_day ?? false
                const { data: newEv, error: calErr } = await admin.from('calendar_events').insert({
                  user_id: user.id, title: addTitle, date: addDate,
                  start_time: resolved.event_start ?? null,
                  end_time: resolved.event_end ?? null,
                  all_day: isAllDay, detail: addDetailVal,
                  status: 'pending', created_by: 'ai',
                }).select('id, title, date, start_time, end_time, all_day').single()
                if (calErr) {
                  calContent = 'カレンダーへの登録に失敗しました。もう一度お試しください。'
                } else {
                  const timeStr = newEv?.all_day ? '終日' : newEv?.start_time ? `${newEv.start_time.slice(0, 5)}${newEv.end_time ? `〜${newEv.end_time.slice(0, 5)}` : ''}` : '終日'
                  const locStr = resolved.event_location ? ` 📍${resolved.event_location}` : ''
                  calContent = `**${newEv?.title}** を ${newEv?.date}（${timeStr}）でカレンダーに追加しました。${locStr}`
                }
              } else {
                calContent = '予定のタイトルと日付を教えてください。'
              }
            } else if (calOp === 'update') {
              const pendingSearchTitle = pendingCalendar.event_search_title
              if (pendingSearchTitle) {
                type PCalRow = { id: string; title: string; date: string; start_time: string | null; series_id: string | null; detail?: Record<string, string> | null }
                const pBaseQ = () => admin.from('calendar_events')
                  .select('id, title, date, start_time, series_id, detail')
                  .eq('user_id', user.id)
                  .ilike('title', `%${pendingSearchTitle}%`)
                let pTargets: PCalRow[] | null = null
                if (pendingCalendar.event_search_date) {
                  const { data } = await pBaseQ().eq('date', pendingCalendar.event_search_date).order('date').limit(5) as { data: PCalRow[] | null }
                  pTargets = data
                }
                if (!pTargets?.length) {
                  const { data } = await pBaseQ().order('date', { ascending: false }).limit(5) as { data: PCalRow[] | null }
                  pTargets = data
                }
                if (!pTargets?.length) {
                  calContent = `「${pendingSearchTitle}」の予定が見つかりませんでした。`
                } else {
                  const pTarget = pTargets[0]
                  const pUpdates: Record<string, unknown> = {}
                  if (resolved.update_start) pUpdates.start_time = resolved.update_start
                  if (resolved.update_end) pUpdates.end_time = resolved.update_end
                  if (resolved.update_date) pUpdates.date = resolved.update_date
                  if (resolved.update_title) pUpdates.title = resolved.update_title
                  if (resolved.update_location || resolved.update_memo) {
                    const existingPDetail = pTarget.detail ?? {}
                    const newPDetail = { ...existingPDetail }
                    if (resolved.update_location) newPDetail.location = resolved.update_location
                    if (resolved.update_memo) newPDetail.memo = resolved.update_memo
                    pUpdates.detail = newPDetail
                  }
                  if (Object.keys(pUpdates).length === 0) {
                    calContent = `変更内容が読み取れませんでした。何を変更するか教えてください。`
                  } else {
                    await admin.from('calendar_events').update(pUpdates).eq('id', pTarget.id)
                    calContent = `**${pTarget.title}** を更新しました。`
                  }
                }
              } else {
                calContent = '変更対象の予定が特定できませんでした。'
              }
            } else {
              calContent = '処理できませんでした。もう一度お試しください。'
            }

            send({ type: 'delta', content: calContent })
            const { data: pendingSavedMsg } = activeConversationId
              ? await admin.from('messages').insert({
                  conversation_id: activeConversationId, role: 'assistant', content: calContent, metadata: null,
                }).select('id').single()
              : { data: null }
            send({ type: 'done', message_id: pendingSavedMsg?.id ?? null, conversation_id: activeConversationId, side_effects: {} })
            controller.close()
            return
          }

          try {
            const raw = await llmFast.chatRaw(INTENT_CLASSIFIER_PROMPT, [
              { role: 'user', content: classifierInput },
            ])
            const cleaned = raw.trim().replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '').trim()
            let parsed: {
              intent?: string; domain?: string | null; search_needed?: boolean; search_query?: string
              calendar_op?: string | null; event_title?: string; event_date?: string
              event_start?: string | null; event_end?: string | null; event_all_day?: boolean
              event_end_date?: string | null
              event_location?: string | null; event_memo?: string | null
              needs_clarification?: boolean; clarification_question?: string | null
              event_search_title?: string; event_search_date?: string | null
              update_start?: string | null; update_end?: string | null
              update_date?: string | null; update_title?: string | null
              update_location?: string | null; update_memo?: string | null
              series_scope?: string | null
            } | null = null
            try { parsed = JSON.parse(cleaned) } catch {
              const m = cleaned.match(/\{[\s\S]*\}/)
              if (m) parsed = JSON.parse(m[0])
            }
            if (!parsed) throw new Error('parse failed')

            intent = parsed.intent ?? 'general'
            intentDomain = parsed.domain ?? null

            // calendar_action を確定したら早期ルーティング
            if (intent === 'calendar_action') {
              send({ type: 'intent', value: 'calendar_action' })
              const calOp = parsed.calendar_op ?? 'add'
              let calContent = ''
              let recoveryPending: RecoveryPending | null = null

              console.log('[calendar] parsed:', JSON.stringify({
                op: calOp,
                title: parsed.event_title,
                date: parsed.event_date,
                end_date: parsed.event_end_date,
                start: parsed.event_start,
                end: parsed.event_end,
                all_day: parsed.event_all_day,
                location: parsed.event_location,
                search_title: parsed.event_search_title,
                search_date: parsed.event_search_date,
                needs_clarification: parsed.needs_clarification,
                clarification_question: parsed.clarification_question,
                series_scope: parsed.series_scope,
              }, null, 2))

              // 情報不足 → 質問を返して終了（DB操作しない・pending情報をmetadataに保存）
              if (parsed.needs_clarification && parsed.clarification_question) {
                const q = parsed.clarification_question
                send({ type: 'delta', content: q })
                const { data: savedMsg } = activeConversationId
                  ? await admin.from('messages').insert({
                      conversation_id: activeConversationId, role: 'assistant', content: q,
                      metadata: {
                        calendar_pending: {
                          op: calOp,
                          event_title: parsed.event_title ?? null,
                          event_date: parsed.event_date ?? null,
                          event_end_date: parsed.event_end_date ?? null,
                          event_all_day: parsed.event_all_day ?? false,
                          event_search_title: parsed.event_search_title ?? null,
                          event_search_date: parsed.event_search_date ?? null,
                        }
                      },
                    }).select('id').single()
                  : { data: null }
                send({ type: 'done', message_id: savedMsg?.id ?? null, conversation_id: activeConversationId, side_effects: {} })
                controller.close()
                return
              }

              if (calOp === 'add' && parsed.event_title && parsed.event_date) {
                const detail: Record<string, string> = {}
                if (parsed.event_location) detail.location = parsed.event_location
                if (parsed.event_memo)     detail.memo     = parsed.event_memo

                const isAllDay = parsed.event_all_day ?? (!parsed.event_start)
                const detailVal = Object.keys(detail).length > 0 ? detail : null

                // 複数日またぎの全日予定（旅行・出張・連休など）
                if (isAllDay && parsed.event_end_date && parsed.event_end_date !== parsed.event_date) {
                  const seriesId = randomUUID()
                  const dates: string[] = []
                  const cur = new Date(parsed.event_date)
                  const end = new Date(parsed.event_end_date)
                  while (cur <= end) {
                    dates.push(cur.toISOString().split('T')[0])
                    cur.setDate(cur.getDate() + 1)
                  }
                  const rows = dates.map(d => ({
                    user_id: user.id,
                    title: parsed.event_title!,
                    date: d,
                    start_time: null,
                    end_time: null,
                    all_day: true,
                    series_id: seriesId,
                    recurrence_label: '複数日',
                    detail: detailVal,
                    status: 'pending',
                    created_by: 'ai',
                  }))
                  const { error: multiErr } = await admin.from('calendar_events').insert(rows)
                  if (multiErr) {
                    calContent = 'カレンダーへの登録に失敗しました。もう一度お試しください。'
                  } else {
                    const locStr = parsed.event_location ? ` 📍${parsed.event_location}` : ''
                    calContent = `**${parsed.event_title}** を ${parsed.event_date}〜${parsed.event_end_date}（全日・${dates.length}日間）でカレンダーに追加しました。${locStr}`
                  }
                } else {
                  // 単日（通常または全日）
                  const { data: newEv, error: calInsertErr } = await admin.from('calendar_events').insert({
                    user_id: user.id,
                    title: parsed.event_title,
                    date: parsed.event_date,
                    start_time: parsed.event_start ?? null,
                    end_time: parsed.event_end ?? null,
                    all_day: isAllDay,
                    detail: detailVal,
                    status: 'pending',
                    created_by: 'ai',
                  }).select('id, title, date, start_time, end_time, all_day').single()

                  if (calInsertErr) {
                    calContent = 'カレンダーへの登録に失敗しました。もう一度お試しください。'
                  } else {
                    const timeStr = newEv?.all_day ? '終日' : newEv?.start_time ? `${newEv.start_time.slice(0, 5)}${newEv.end_time ? `〜${newEv.end_time.slice(0, 5)}` : ''}` : '終日'
                    const locStr = parsed.event_location ? ` 📍${parsed.event_location}` : ''
                    calContent = `**${newEv?.title}** を ${newEv?.date}（${timeStr}）でカレンダーに追加しました。${locStr}`

                    // ゴール由来イベントとの競合チェック → LLMによるスマートなリカバリ提案
                    if (newEv?.start_time) {
                      const { data: goalConflicts } = await admin.from('calendar_events')
                        .select('id, title, date, start_time, end_time')
                        .eq('user_id', user.id)
                        .eq('date', newEv.date)
                        .eq('created_by', 'ai')
                        .neq('id', newEv.id)
                      const newStart = newEv.start_time
                      const newEnd = newEv.end_time ?? '23:59:00'
                      const overlapping = (goalConflicts ?? []).filter(gc =>
                        gc.start_time && gc.start_time < newEnd && (gc.end_time ?? '23:59:00') > newStart
                      )
                      if (overlapping.length > 0) {
                        // 今後7日間のカレンダーとゴールを取得してLLMに渡す
                        const weekEnd = new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0]
                        const [{ data: weekEvents }, { data: userGoals }] = await Promise.all([
                          admin.from('calendar_events')
                            .select('title, date, start_time, end_time, created_by')
                            .eq('user_id', user.id)
                            .gte('date', todayStr)
                            .lte('date', weekEnd)
                            .order('date').order('start_time')
                            .limit(30),
                          admin.from('goals')
                            .select('title, domain')
                            .eq('user_id', user.id)
                            .neq('status', 'archived')
                            .limit(10),
                        ])

                        const conflictCtx = overlapping.map(gc =>
                          `- id:${gc.id} | ${gc.title}（${gc.date} ${gc.start_time!.slice(0,5)}〜${gc.end_time?.slice(0,5) ?? ''}）`
                        ).join('\n')
                        const weekCtx = (weekEvents ?? []).map(e =>
                          `- ${e.date} ${e.start_time?.slice(0,5) ?? '終日'}${e.end_time ? `〜${e.end_time.slice(0,5)}` : ''}: ${e.title}${e.created_by === 'ai' ? '（目標）' : ''}`
                        ).join('\n')
                        const goalsCtx = (userGoals ?? []).map(g => `- ${g.title}`).join('\n')

                        const RECOVERY_PROMPT = `ユーザーが新しい予定を追加したことで、目標の予定と競合が発生しました。
今週全体のスケジュールを見て、目標達成のために最適なリカバリプランを提案してください。

今日: ${todayStr}
追加された予定: ${newEv.title}（${newEv.date} ${newEv.start_time.slice(0,5)}〜${newEv.end_time?.slice(0,5) ?? ''}）

競合している目標予定（このidを必ず使うこと）:
${conflictCtx}

今後7日間のカレンダー（空き時間を探す参考に）:
${weekCtx || 'なし'}

ユーザーの目標:
${goalsCtx || 'なし'}

ルール:
- 競合している目標予定を今週の空き時間に移動する案を考える
- 既存の予定と重ならない時間帯を選ぶ
- 「今週これだけやりたいんだけど、この形でいいか？」という自然な口調で提案する
- 移動先が今週に見つからなければ来週への繰り越しを提案してもOK
- proposed_changes の id は競合予定のidをそのまま使うこと

以下のJSONのみ返してください（他テキスト不要）:
{
  "proposal_message": "提案メッセージ（自然な口調・具体的な日時を含む・2〜4文）",
  "proposed_changes": [
    { "id": "競合予定のid", "event_title": "タイトル", "new_date": "YYYY-MM-DD", "new_start": "HH:MM or null", "new_end": "HH:MM or null" }
  ]
}`

                        try {
                          const proposalRaw = await llm.chatRaw(RECOVERY_PROMPT, [
                            { role: 'user', content: '上記の情報を元にリカバリプランを提案してください。' }
                          ])
                          const cleanedP = proposalRaw.trim().replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '').trim()
                          let proposal: { proposal_message: string; proposed_changes: Array<{ id: string; event_title: string; new_date: string; new_start: string | null; new_end: string | null }> } | null = null
                          try { proposal = JSON.parse(cleanedP) } catch {
                            const m = cleanedP.match(/\{[\s\S]*\}/)
                            if (m) proposal = JSON.parse(m[0])
                          }
                          // IDが実際の競合イベントのものか検証
                          const validIds = new Set(overlapping.map(gc => gc.id))
                          if (proposal?.proposed_changes?.every(c => validIds.has(c.id))) {
                            recoveryPending = { proposed_changes: proposal.proposed_changes }
                            calContent += `\n\n⚠️ ${proposal.proposal_message}`
                          } else if (proposal?.proposed_changes) {
                            // IDが合わない場合はIDを上書きして順番でマッピング
                            recoveryPending = {
                              proposed_changes: proposal.proposed_changes.slice(0, overlapping.length).map((c, i) => ({
                                ...c, id: overlapping[i].id, event_title: overlapping[i].title,
                              }))
                            }
                            calContent += `\n\n⚠️ ${proposal.proposal_message}`
                          }
                        } catch { /* 提案生成失敗は無視して続行 */ }
                      }
                    }
                  }
                }
              } else if (calOp === 'list') {
                const today = new Date().toISOString().split('T')[0]
                const weekLater = new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0]
                const { data: upcoming } = await admin.from('calendar_events')
                  .select('title, date, start_time').eq('user_id', user.id)
                  .gte('date', today).lte('date', weekLater)
                  .order('date').order('start_time').limit(10)

                if (!upcoming?.length) {
                  calContent = '今後1週間の予定はありません。'
                } else {
                  const lines = upcoming.map((e: { date: string; start_time: string | null; title: string }) =>
                    `- ${e.date} ${e.start_time ? e.start_time.slice(0, 5) : '終日'}: ${e.title}`)
                  calContent = `**今後1週間の予定**\n${lines.join('\n')}`
                }

              } else if (calOp === 'update' && parsed.event_search_title) {
                type CalRow = { id: string; title: string; date: string; start_time: string | null; series_id: string | null; detail: Record<string, string> | null }
                const baseQ = () => admin.from('calendar_events')
                  .select('id, title, date, start_time, series_id, detail')
                  .eq('user_id', user.id)
                  .ilike('title', `%${parsed.event_search_title}%`)

                // 日付フィルタで検索 → ヒットなければ日付なしで再検索（フォールバック）
                console.log('[calendar:update] user_id:', user.id, 'search_title:', parsed.event_search_title)
                let targets: CalRow[] | null = null
                if (parsed.event_search_date) {
                  const { data, error } = await baseQ().eq('date', parsed.event_search_date).order('date').limit(5) as { data: CalRow[] | null; error: unknown }
                  console.log('[calendar:update] date-filtered search:', parsed.event_search_date, '→', data?.length ?? 0, 'hits', data?.map(r => r.title + ' ' + r.date), error ?? '')
                  targets = data
                }
                if (!targets?.length) {
                  const { data, error } = await baseQ().order('date', { ascending: false }).limit(5) as { data: CalRow[] | null; error: unknown }
                  console.log('[calendar:update] fallback (no date filter):', data?.length ?? 0, 'hits', data?.map(r => r.title + ' ' + r.date), error ?? '')
                  targets = data
                }

                if (!targets?.length) {
                  calContent = `「${parsed.event_search_title}」の予定が見つかりませんでした。タイトルを確認してもう一度お試しください。`
                } else {
                  const target = targets[0]
                  const updates: Record<string, unknown> = {}
                  if (parsed.update_start) updates.start_time = parsed.update_start
                  if (parsed.update_end)   updates.end_time   = parsed.update_end
                  if (parsed.update_date)  updates.date       = parsed.update_date
                  if (parsed.update_title) updates.title      = parsed.update_title
                  if (parsed.update_location || parsed.update_memo) {
                    const existingDetail = target.detail ?? {}
                    const newDetail = { ...existingDetail }
                    if (parsed.update_location) newDetail.location = parsed.update_location
                    if (parsed.update_memo) newDetail.memo = parsed.update_memo
                    updates.detail = newDetail
                  }

                  const scope = (parsed.series_scope as string | null) ?? 'this'
                  if (scope === 'this' || !target.series_id) {
                    await admin.from('calendar_events').update(updates).eq('id', target.id)
                  } else if (scope === 'future') {
                    await admin.from('calendar_events').update(updates)
                      .eq('series_id', target.series_id).gte('date', target.date)
                  } else {
                    await admin.from('calendar_events').update(updates).eq('series_id', target.series_id)
                  }
                  calContent = `**${target.title}** を更新しました。`
                }

              } else if (calOp === 'delete' && parsed.event_search_title) {
                type CalRowMin = { id: string; title: string; date: string; series_id: string | null }
                const baseDelQ = () => admin.from('calendar_events')
                  .select('id, title, date, series_id')
                  .eq('user_id', user.id)
                  .ilike('title', `%${parsed.event_search_title}%`)

                let delTargets: CalRowMin[] | null = null
                if (parsed.event_search_date) {
                  const { data } = await baseDelQ().eq('date', parsed.event_search_date).order('date').limit(1) as { data: CalRowMin[] | null }
                  console.log('[calendar:delete] date-filtered search:', parsed.event_search_date, '→', data?.length ?? 0, 'hits')
                  delTargets = data
                }
                if (!delTargets?.length) {
                  const { data } = await baseDelQ().order('date', { ascending: false }).limit(1) as { data: CalRowMin[] | null }
                  console.log('[calendar:delete] fallback (no date filter):', data?.length ?? 0, 'hits')
                  delTargets = data
                }

                if (!delTargets?.length) {
                  calContent = `「${parsed.event_search_title}」の予定が見つかりませんでした。タイトルを確認してもう一度お試しください。`
                } else {
                  const target = delTargets[0]
                  const scope = (parsed.series_scope as string | null) ?? 'this'
                  if (scope === 'this' || !target.series_id) {
                    await admin.from('calendar_events').delete().eq('id', target.id)
                    calContent = `**${target.title}**（${target.date}）を削除しました。`
                  } else if (scope === 'future') {
                    await admin.from('calendar_events').delete()
                      .eq('series_id', target.series_id).gte('date', target.date)
                    calContent = `**${target.title}** の ${target.date} 以降の予定を削除しました。`
                  } else {
                    await admin.from('calendar_events').delete().eq('series_id', target.series_id)
                    calContent = `**${target.title}** のシリーズ全件を削除しました。`
                  }
                }

              } else {
                calContent = '予定のタイトルと日付を教えてください（例: 「明日10時にジムを追加して」）。'
              }

              send({ type: 'delta', content: calContent })
              const { data: savedMsg } = activeConversationId
                ? await admin.from('messages').insert({
                    conversation_id: activeConversationId, role: 'assistant', content: calContent,
                    metadata: recoveryPending ? { recovery_pending: recoveryPending } : null,
                  }).select('id').single()
                : { data: null }
              send({ type: 'done', message_id: savedMsg?.id ?? null, conversation_id: activeConversationId, side_effects: {} })
              controller.close()
              return
            }

            console.log('[OTOMO:CLASSIFIER]', {
              userMessage: userMessage.slice(0, 80),
              intent,
              domain: intentDomain,
              thinking: (parsed as { thinking?: string }).thinking ?? '',
              search_needed: parsed.search_needed,
              search_query: parsed.search_query,
              availableDomains: allDomainAgents.map(a => a.domain),
            })

            // goal_new でも既存エージェントがいれば goal_update に昇格
            if (intent === 'goal_new' && intentDomain) {
              const exists = allDomainAgents.find(a => a.domain === intentDomain)
              if (exists) intent = 'goal_update'
            }

            // goal_update: 分類されたドメインが実際のエージェントに存在しなければ general にフォールバック
            if (intent === 'goal_update' && intentDomain) {
              const domainExists = allDomainAgents.find(a => a.domain === intentDomain)
              if (!domainExists) {
                console.log('[OTOMO:CLASSIFIER] goal_update のドメインが実在しない → general にフォールバック', { domain: intentDomain, available: allDomainAgents.map(a => a.domain) })
                intent = 'general'
                intentDomain = null
              }
            }

            // goal_update かつ複数エージェントがいる場合、オペレーション語句がなければ cross_agent に昇格
            // 分類器が goal_update を返しても、戦略・相談系なら全エージェントに聞く
            if (intent === 'goal_update' && allDomainAgents.length >= 2) {
              const operationalWords = /記録|報告|確認|今日の|本日の|本日は|今月の|今週の|残高|タスク|予定|スケジュール|記録して|教えて$|した$|行った$|やった$|使った$/
              if (!operationalWords.test(userMessage)) {
                intent = 'cross_agent'
                intentDomain = null
                console.log('[OTOMO:CLASSIFIER] goal_update → cross_agent に昇格（複数エージェント×戦略系）')
              }
            }

            // cross_agent のとき、エージェントがいなければ general にフォールバック
            if (intent === 'cross_agent' && allDomainAgents.length === 0) {
              intent = 'general'
            }

            // goal_update でドメインエージェントが存在する場合は search も許可
            // goal_new の場合のみ search をブロック（ゴール設定フローに誘導するため）
            if (parsed.search_needed && parsed.search_query && intent !== 'goal_new') {
              send({ type: 'searching', query: parsed.search_query })
              try {
                const results = await tavilySearch(parsed.search_query, 3)
                searchContext = buildSearchContext(results)
                searchSources = results.slice(0, 3).map(r => ({ title: r.title, url: r.url }))
                if (searchSources.length > 0) { send({ type: 'sources', items: searchSources }); allCollectedSources.push(...searchSources) }
              } catch {
                // 検索失敗は無視してコンテキストなしで続行
              }
            }
          } catch {
            // 分類失敗はgeneralで続行
          }
        }
        send({ type: 'intent', value: intent })

        // Step 2: インテントに応じてルーティング
        let fullContent = ''
        let meetingLog: Array<{ name: string; icon: string; content: string }> = []

        if (isSoaChat && intent === 'cross_agent') {
          // ── クロスエージェント連鎖型議論フロー（OTOMO-Lang方式）─────────
          const domainAgents = allDomainAgents

          console.log('[OTOMO:CROSS_AGENT] 発火', {
            userMessage: userMessage.slice(0, 100),
            agents: domainAgents.map(a => `${a.name}(${a.domain})`),
          })

          if (domainAgents && domainAgents.length > 0) {
            // OTOMO-Lang v3.0: agentIndex を構築（a1=agentId, a2=agentId ...）
            const agentIndex: Record<string, string> = {}
            domainAgents.forEach((agent, i) => { agentIndex[`a${i + 1}`] = agent.id })

            // ── ① 指名ステップ: SoaがFastLLMで主担当を選ぶ ────────────────
            send({
              type: 'meeting',
              agents: domainAgents.map(a => ({ name: a.name, icon: a.icon, color: a.color })),
              status: 'nominating',
            })

            let primaryAgent = domainAgents[0]
            let reactorAgents: typeof domainAgents = []

            try {
              const agentList = domainAgents
                .map(a => `- id: ${a.id}, name: ${a.name}, domain: ${a.domain}`)
                .join('\n')
              const nominateRaw = await llmFast.chatRaw(NOMINATION_PROMPT, [{
                role: 'user',
                content: `ユーザーの質問: 「${userMessage}」\n\n担当エージェント一覧:\n${agentList}`,
              }])
              const nomination = parseSafe(nominateRaw)
              console.log('[OTOMO:NOMINATION]', nomination)
              if (nomination?.primary_id) {
                const found = domainAgents.find(a => a.id === nomination.primary_id)
                if (found) {
                  primaryAgent = found
                  reactorAgents = domainAgents.filter(a =>
                    a.id !== primaryAgent.id &&
                    (Array.isArray(nomination.reactor_ids) ? nomination.reactor_ids.includes(a.id) : false)
                  )
                }
              }
            } catch { /* 指名失敗 → fallback: 最初のエージェント */ }

            console.log('[OTOMO:NOMINATION] 主担当:', primaryAgent.name, '| リアクター:', reactorAgents.map(a => a.name))

            // ── ② Primary Round: 主担当エージェントが回答 ─────────────────
            send({
              type: 'meeting',
              agents: domainAgents.map(a => ({ name: a.name, icon: a.icon, color: a.color })),
              status: 'primary',
            })

            type AgentResult = {
              name: string; icon: string; reading: string
              id: string; domain: string; addr: string
              snap: string; actionCode: string | undefined; conf: number | undefined; fullText: string
            }

            const primaryAddr = `a${domainAgents.indexOf(primaryAgent) + 1}`
            const primaryLiveCtx = await buildDomainLiveContext(admin, user.id, primaryAgent.domain)
            const primarySp = buildAgentSystemPrompt(primaryAgent.domain, primaryAddr, agentIndex, primaryAgent.system_prompt) + primaryLiveCtx
            const soaQuery = `SOA > ${primaryAddr} : QUERY\nユーザーの状況: ${userMessage}`

            let primaryResponse: AgentResult
            try {
              const primaryRaw = await llmReason.chatRaw(primarySp, [{ role: 'user', content: soaQuery }])
              console.log(`[OTOMO:PRIMARY_RAW] ${primaryAgent.name}(${primaryAgent.domain}):`, primaryRaw.slice(0, 200))
              const { otomo, humanText } = extractOtomoFromLLMOutput(primaryRaw)
              const snap = otomo?.snap
                || humanText.split('\n').find(l => l.trim().length > 5)?.slice(0, 80)
                || primaryRaw.split('\n').find(l => l.trim().length > 5 && !/^[a-z0-9]+\s*>/.test(l.trim()))?.slice(0, 80)
                || ''
              primaryResponse = {
                name: primaryAgent.name, icon: primaryAgent.icon, reading: primaryAgent.reading,
                id: primaryAgent.id, domain: primaryAgent.domain, addr: primaryAddr,
                snap, actionCode: otomo?.actionCode, conf: otomo?.conf,
                fullText: humanText || primaryRaw,
              }
            } catch (e) {
              console.error(`[OTOMO:PRIMARY_ERROR] ${primaryAgent.name}:`, String(e))
              primaryResponse = {
                name: primaryAgent.name, icon: primaryAgent.icon, reading: primaryAgent.reading,
                id: primaryAgent.id, domain: primaryAgent.domain, addr: primaryAddr,
                snap: '', actionCode: undefined, conf: undefined, fullText: '',
              }
            }

            // 主担当がNO_DATA → Soa単独応答にフォールバック
            if (!primaryResponse.snap || primaryResponse.actionCode === 'NO_DATA') {
              console.log('[OTOMO:CROSS_AGENT] 主担当がNO_DATA → Soa単独応答（ストリーミング）')
              send({ type: 'delta', content: '' })
              let soloContent = ''
              for await (const chunk of llm.stream(systemPrompt, allMessages)) {
                soloContent += chunk
                send({ type: 'delta', content: chunk })
              }
              fullContent = soloContent
              const { data: m2 } = activeConversationId
                ? await admin.from('messages').insert({
                    conversation_id: activeConversationId, role: 'assistant', content: fullContent, metadata: null,
                  }).select('id').single()
                : { data: null }
              send({ type: 'done', message_id: m2?.id ?? null, conversation_id: activeConversationId, side_effects: {} })
              return
            }

            // ── ③ Reaction Round: リアクターが主担当の回答を見て補足 ────────
            let reactionResponses: AgentResult[] = []

            if (reactorAgents.length > 0) {
              send({
                type: 'meeting',
                agents: domainAgents.map(a => ({ name: a.name, icon: a.icon, color: a.color })),
                status: 'reacting',
              })

              const reactionContext: ReactionContext = {
                primaryName: primaryAgent.name,
                primaryFullText: primaryResponse.fullText || primaryResponse.snap,
              }

              reactionResponses = await Promise.all(
                reactorAgents.map(async (agent) => {
                  const agentAddr = `a${domainAgents.indexOf(agent) + 1}`
                  const liveCtx = await buildDomainLiveContext(admin, user.id, agent.domain)
                  const sp = buildAgentSystemPrompt(agent.domain, agentAddr, agentIndex, agent.system_prompt, reactionContext) + liveCtx
                  const reactionQuery = `SOA > ${agentAddr} : QUERY\nユーザーの状況: ${userMessage}`
                  try {
                    const raw = await llmReason.chatRaw(sp, [{ role: 'user', content: reactionQuery }])
                    console.log(`[OTOMO:REACTION_RAW] ${agent.name}(${agent.domain}):`, raw.slice(0, 200))
                    const { otomo, humanText } = extractOtomoFromLLMOutput(raw)
                    const snap = otomo?.snap
                      || humanText.split('\n').find(l => l.trim().length > 5)?.slice(0, 80)
                      || raw.split('\n').find(l => l.trim().length > 5 && !/^[a-z0-9]+\s*>/.test(l.trim()))?.slice(0, 80)
                      || ''
                    return {
                      name: agent.name, icon: agent.icon, reading: agent.reading,
                      id: agent.id, domain: agent.domain, addr: agentAddr,
                      snap, actionCode: otomo?.actionCode, conf: otomo?.conf,
                      fullText: humanText || raw,
                    } satisfies AgentResult
                  } catch (e) {
                    console.error(`[OTOMO:REACTION_ERROR] ${agent.name}:`, String(e))
                    return {
                      name: agent.name, icon: agent.icon, reading: agent.reading,
                      id: agent.id, domain: agent.domain, addr: agentAddr,
                      snap: '', actionCode: undefined, conf: undefined, fullText: '',
                    } satisfies AgentResult
                  }
                })
              )
            }

            // validResponses = 主担当 + NO_DATAでないリアクター
            const validReactions = reactionResponses.filter(r => r.snap && r.actionCode !== 'NO_DATA')
            const validResponses = [primaryResponse, ...validReactions]

            console.log('[OTOMO:CROSS_AGENT] 応答集計', {
              primary: primaryAgent.name,
              reactors: reactorAgents.length,
              validReactions: validReactions.length,
            })

            // OTOMO-Lang: actionCode による矛盾検知
            const hasConflict = detectConflict(
              validResponses.filter(r => r.actionCode).map(r => ({
                from: r.addr, to: ['SOA'], verb: 'RP', address: null, payload: {},
                actionCode: r.actionCode,
              }))
            )
            console.log('[OTOMO:CONFLICT]', { hasConflict, actions: validResponses.map(r => `${r.addr}:${r.actionCode ?? 'none'}`) })

            console.log('[OTOMO:CROSS_AGENT] エージェント応答', validResponses.map(r => ({
              agent: r.name,
              snap: r.snap.slice(0, 100),
            })))

            // 各エージェントのルーム会話に会議ログを保存（自然言語部分のみ）
            await Promise.allSettled(
              validResponses.map(r => saveAgentMeetingLog(admin, user.id, r.id, `Soa より相談: 「${userMessage}」`, r.fullText || r.snap))
            )

            // ── Meta-AI ① ファシリテーター ──────────────────────────────────
            send({
              type: 'meeting',
              agents: domainAgents.map(a => ({ name: a.name, icon: a.icon, color: a.color })),
              status: 'facilitating',
            })
            let facilitationNote = ''
            let reliableAgentNames: string[] = validResponses.map(r => r.name)
            try {
              const snapSummary = validResponses
                .map(r => `【${r.name}（${r.reading}）の意見】\n${r.fullText || r.snap}`)
                .join('\n\n')
              const facilitateRaw = await llmFast.chatRaw(META_AI_FACILITATE_PROMPT, [
                { role: 'user', content: `ユーザーの質問: 「${userMessage}」\n\n各エージェントの意見:\n${snapSummary}` },
              ])
              const facilitation = parseSafe(facilitateRaw)
              if (facilitation) {
                if (facilitation.reliable_agents?.length > 0) {
                  reliableAgentNames = facilitation.reliable_agents
                }
                const qualityReport = Object.entries(facilitation.quality ?? {})
                  .map(([name, q]) => `${name}:${q}`)
                  .join(', ')
                facilitationNote = `\n\n【ファシリテーターノート（内部情報・ユーザーには絶対見せない）】\n品質評価: ${qualityReport}\n`
                  + (facilitation.conflicts?.length ? `矛盾点: ${facilitation.conflicts.join(' / ')}\n` : '')
                  + `重点視点: ${facilitation.focus}\n`
                  + (facilitation.missing ? `欠けている視点: ${facilitation.missing}\n` : '')
                  + `Soaへの指示: ${facilitation.instruction_to_soa}`
                console.log('[OTOMO:META_FACILITATE]', facilitation)
              }
            } catch { /* ファシリテーション失敗は続行 */ }

            // 低品質エージェントを除外したスナップ
            const reliableResponses = validResponses.filter(r =>
              reliableAgentNames.length === 0 || reliableAgentNames.includes(r.name)
            )
            const conflictHint = hasConflict
              ? '\n※ エージェント間で意見の矛盾あり。両方の視点をユーザーに正直に伝えてください。'
              : ''
            const filteredSnaps = (reliableResponses.length > 0 ? reliableResponses : validResponses)
              .map(r => `${r.name}（${r.reading}）${r.conf != null ? ` [確度${r.conf}%]` : ''}: ${r.snap}`)
              .join('\n') + conflictHint

            // サービス名を抽出してリンク検索（sources として送信）
            try {
              const snapText = validResponses.map(r => r.snap).join('\n')
              const extractRaw = await llmFast.chatRaw(SERVICE_EXTRACT_PROMPT, [{ role: 'user', content: snapText }])
              const extracted = parseSafe(extractRaw)
              const services: string[] = extracted?.services?.slice(0, 3) ?? []
              if (services.length > 0) {
                const serviceResults = await Promise.allSettled(
                  services.map(s => tavilySearch(`${s} 公式サイト`, 1))
                )
                const serviceLinks = serviceResults
                  .flatMap(r => r.status === 'fulfilled' ? r.value.slice(0, 1).map(v => ({ title: v.title, url: v.url })) : [])
                  .filter(v => v.url)
                if (serviceLinks.length > 0) { send({ type: 'sources', items: serviceLinks }); allCollectedSources.push(...serviceLinks) }
              }
            } catch { /* サービスリンク取得失敗は無視 */ }

            // 全ゴール一覧を synthesis に注入
            const { data: userGoals } = await admin.from('goals')
              .select('title, domain').eq('user_id', user.id).eq('archived', false)
            const goalsSummary = userGoals?.length
              ? `【ユーザーの全目標】\n${userGoals.map((g: { domain: string; title: string }) => `- ${g.domain}: ${g.title}`).join('\n')}\n\n`
              : ''

            const synthesisUserContent = `${goalsSummary}ユーザーのメッセージ: ${userMessage}\n\nチームの意見:\n${filteredSnaps}`
            const synthesisPromptWithNote = CROSS_AGENT_SYNTHESIS_PROMPT + facilitationNote

            // ── Soa synthesis（バッファリング・ストリームしない）────────────
            send({
              type: 'meeting',
              agents: domainAgents.map(a => ({ name: a.name, icon: a.icon, color: a.color })),
              status: 'synthesizing',
            })
            console.log('[OTOMO:CROSS_AGENT] Soa synthesis 開始', {
              snapsCount: validResponses.length,
              reliableCount: reliableResponses.length,
            })
            let synthesisContent = await llmReason.chat(synthesisPromptWithNote, [
              { role: 'user', content: synthesisUserContent },
            ])

            // ── Meta-AI ② レビュアー ────────────────────────────────────────
            send({
              type: 'meeting',
              agents: domainAgents.map(a => ({ name: a.name, icon: a.icon, color: a.color })),
              status: 'reviewing',
            })
            let finalContent = synthesisContent
            try {
              const reviewRaw = await llmFast.chatRaw(META_AI_REVIEW_PROMPT, [
                {
                  role: 'user',
                  content: `ユーザーの質問: 「${userMessage}」\n\nエージェントの意見:\n${filteredSnaps}\n\nSoaの回答:\n${synthesisContent}`,
                },
              ])
              const review = parseSafe(reviewRaw)
              console.log('[OTOMO:META_REVIEW]', review)

              if (review && !review.pass) {
                // ── Soa revision（1回のみ）─────────────────────────────────
                send({
                  type: 'meeting',
                  agents: domainAgents.map(a => ({ name: a.name, icon: a.icon, color: a.color })),
                  status: 'revising',
                })
                const revInstruction = review.revision_instruction
                  || (review.issues?.length ? `以下の問題点を修正して回答し直してください: ${review.issues.join(', ')}` : '品質基準を満たすよう内容を改善してください')
                console.log('[OTOMO:META_REVIEW] fail → revision 開始', {
                  failed: review.failed_criteria,
                  instruction: revInstruction,
                })
                const revised = await llmReason.chat(
                  synthesisPromptWithNote + `\n\n【レビュアーからの改訂指示】\n${revInstruction}\n前回の回答の問題点を修正して回答し直してください。`,
                  [
                    { role: 'user', content: synthesisUserContent },
                    { role: 'assistant', content: synthesisContent },
                    { role: 'user', content: '改訂指示に従って回答を修正してください' },
                  ]
                )
                if (revised.trim().length > 50) {
                  finalContent = revised.trim()
                  console.log('[OTOMO:META_REVIEW] revision 完了')
                }
              }
            } catch { /* レビュー失敗は無視して続行 */ }

            // ── 最終コンテンツをユーザーに送信 ──────────────────────────────
            fullContent = finalContent
            send({ type: 'delta', content: fullContent })
            console.log('[OTOMO:CROSS_AGENT] 完了 fullContent length:', fullContent.length)

            const crossAgentMeetingLog = validResponses.map(r => ({ name: r.name, icon: r.icon, content: r.fullText || r.snap }))
            const messageId2 = activeConversationId
              ? await admin.from('messages').insert({
                  conversation_id: activeConversationId,
                  role: 'assistant',
                  content: fullContent,
                  metadata: { meeting_log: crossAgentMeetingLog },
                }).select('id').single().then(r => r.data?.id ?? null)
              : null

            send({
              type: 'done',
              message_id: messageId2,
              conversation_id: activeConversationId,
              side_effects: {
                meeting_log: crossAgentMeetingLog,
              },
            })
            return
          }
          // ドメインエージェントがいない場合は general にフォールスルー
          intent = 'general'
        }

        // 検索コンテキストをシステムプロンプトに注入するヘルパー
        const withSearch = (prompt: string) =>
          searchContext
            ? `${prompt}\n\n【検索結果（参考情報）】\n${searchContext}\n\n※ URLは回答本文に書かない。情報の内容のみ使うこと。`
            : prompt

        if (isSoaChat && intent === 'goal_update' && intentDomain) {
          // ── 担当エージェントとの会議フロー ───────────────────────────────
          const domainAgent = allDomainAgents.find(a => a.domain === intentDomain) ?? null

          console.log('[OTOMO:GOAL_UPDATE]', {
            domain: intentDomain,
            agent: domainAgent ? `${domainAgent.name}(${domainAgent.domain})` : 'not found',
            userMessage: userMessage.slice(0, 80),
          })

          if (domainAgent) {
            // 会議フェーズを開始（UI に「雪と会議中...」を表示）
            send({
              type: 'meeting',
              agents: [{ name: domainAgent.name, icon: domainAgent.icon, color: domainAgent.color }],
              status: 'consulting',
            })

            // 担当エージェントに専門意見を求める（fast model で高速取得・OTOMO-Lang 形式）
            const perspective = DOMAIN_PERSPECTIVE[domainAgent.domain] ?? 'あなたの専門的立場から'
            // goal_updateは単一エージェントなのでagentIndex={a1: agent.id}で固定
            const goalUpdateIndex = { a1: domainAgent.id }
            const snapInstruction = `\n\n${perspective}、このユーザーの状況・質問に対して専門的な提案をしてください。根拠には固有名詞（アプリ名・教材名・種目名等）と数値（¥・期間・回数）を含めること。`
            const liveCtx = await buildDomainLiveContext(admin, user.id, domainAgent.domain)
            // 3層プロンプト: 個性(agent-prompts) + OTOMO-Lang文法 + 強制フッター
            const agentBase = buildAgentSystemPrompt(domainAgent.domain, 'a1', goalUpdateIndex, domainAgent.system_prompt) + liveCtx
            // snap: meetingLog・saveAgentMeetingLog・SERVICE_EXTRACT に使う自然言語テキスト
            // snapKey: Soa synthesis に渡す1行の要約（OTOMO-Lang の snap= フィールド）
            let snap = ''
            let snapKey = ''
            try {
              const snapRaw = await llmReason.chatRaw(agentBase + snapInstruction, allMessages)
              const { otomo, humanText } = extractOtomoFromLLMOutput(snapRaw)
              snap = (humanText || snapRaw).slice(0, 500)
              snapKey = otomo?.snap ?? snap.slice(0, 80)
            } catch { /* snapなしで続行 */ }

            console.log('[OTOMO:GOAL_UPDATE] エージェントsnap', {
              agent: domainAgent.name,
              snapKey,
              snap: snap.slice(0, 120),
            })

            meetingLog = [{ name: domainAgent.name, icon: domainAgent.icon, content: snap }]

            // 会議ログをエージェントのルーム会話に保存
            if (snap) {
              await saveAgentMeetingLog(
                admin, user.id, domainAgent.id,
                `Soa より相談: 「${userMessage}」`,
                snap,
              ).catch(() => {})
            }

            // サービス名を抽出してリンク検索（goal_updateでも適用）
            if (snap) {
              try {
                const extractRaw = await llmFast.chatRaw(SERVICE_EXTRACT_PROMPT, [{ role: 'user', content: snap }])
                const extracted = parseSafe(extractRaw)
                const services: string[] = extracted?.services?.slice(0, 3) ?? []
                if (services.length > 0) {
                  const serviceResults = await Promise.allSettled(
                    services.map(s => tavilySearch(`${s} 公式サイト`, 1))
                  )
                  const serviceLinks = serviceResults
                    .flatMap(r => r.status === 'fulfilled' ? r.value.slice(0, 1).map(v => ({ title: v.title, url: v.url })) : [])
                    .filter(v => v.url)
                  if (serviceLinks.length > 0) { send({ type: 'sources', items: serviceLinks }); allCollectedSources.push(...serviceLinks) }
                }
              } catch { /* サービスリンク取得失敗は無視 */ }
            }

            // 全ゴール一覧 + エージェント意見を synthesis に注入（snapKey = 1行要約）
            const { data: userGoalsGU } = await admin.from('goals')
              .select('title, domain').eq('user_id', user.id).eq('archived', false)
            const goalsSummaryGU = userGoalsGU?.length
              ? `【ユーザーの全目標】\n${userGoalsGU.map((g: { domain: string; title: string }) => `- ${g.domain}: ${g.title}`).join('\n')}\n\n`
              : ''
            const snapContext = snapKey ? `\n\n${domainAgent.name}の専門的な意見:\n${snapKey}` : ''
            const synthesisUserContentGU = `${goalsSummaryGU}ユーザーのメッセージ: ${userMessage}${snapContext}`
            const synthesisPromptGU = withSearch(CROSS_AGENT_SYNTHESIS_PROMPT)

            // Soa synthesis（バッファリング）
            send({
              type: 'meeting',
              agents: [{ name: domainAgent.name, icon: domainAgent.icon, color: domainAgent.color }],
              status: 'synthesizing',
            })
            console.log('[OTOMO:GOAL_UPDATE] Soa synthesis 開始', { hasSnap: !!snap })
            let synthesisGU = await llmReason.chat(synthesisPromptGU, [{ role: 'user', content: synthesisUserContentGU }])

            // Meta-AI レビュー
            send({
              type: 'meeting',
              agents: [{ name: domainAgent.name, icon: domainAgent.icon, color: domainAgent.color }],
              status: 'reviewing',
            })
            try {
              const reviewRaw = await llmFast.chatRaw(META_AI_REVIEW_PROMPT, [
                {
                  role: 'user',
                  content: `ユーザーの質問: 「${userMessage}」\n\nエージェントの意見:\n${snap}\n\nSoaの回答:\n${synthesisGU}`,
                },
              ])
              const review = parseSafe(reviewRaw)
              console.log('[OTOMO:META_REVIEW:GOAL_UPDATE]', review)
              if (review && !review.pass) {
                send({
                  type: 'meeting',
                  agents: [{ name: domainAgent.name, icon: domainAgent.icon, color: domainAgent.color }],
                  status: 'revising',
                })
                const revInstructionGU = review.revision_instruction
                  || (review.issues?.length ? `以下の問題点を修正して回答し直してください: ${review.issues.join(', ')}` : '品質基準を満たすよう内容を改善してください')
                const revised = await llmReason.chat(
                  synthesisPromptGU + `\n\n【レビュアーからの改訂指示】\n${revInstructionGU}\n前回の回答の問題点を修正して回答し直してください。`,
                  [
                    { role: 'user', content: synthesisUserContentGU },
                    { role: 'assistant', content: synthesisGU },
                    { role: 'user', content: '改訂指示に従って回答を修正してください' },
                  ]
                )
                if (revised.trim().length > 50) synthesisGU = revised.trim()
              }
            } catch { /* レビュー失敗は無視 */ }

            fullContent = synthesisGU
            send({ type: 'delta', content: fullContent })
            console.log('[OTOMO:GOAL_UPDATE] 完了')
          } else {
            console.log('[OTOMO:GOAL_UPDATE] エージェントなし → Soa直答')
            // エージェントが未作成なら Soa が答えつつ作成を促す
            for await (const chunk of llmReason.stream(withSearch(systemPrompt), allMessages)) {
              fullContent += chunk
              send({ type: 'delta', content: chunk })
            }
          }
        } else if (isSoaChat && intent === 'goal_new') {
          // ── goal_new: Soa が答えつつ /goals/new を促す ─────────────────
          for await (const chunk of llmReason.stream(withSearch(systemPrompt), allMessages)) {
            fullContent += chunk
            send({ type: 'delta', content: chunk })
          }
        } else {
          // ── general / ドメインエージェント直接チャット ──────────────────
          for await (const chunk of llmReason.stream(withSearch(systemPrompt), allMessages)) {
            fullContent += chunk
            send({ type: 'delta', content: chunk })
          }
        }

        // Step 3: AIメッセージをDBに保存
        let messageId: string | null = null
        if (activeConversationId) {
          const { data: savedMsg } = await admin
            .from('messages')
            .insert({
              conversation_id: activeConversationId,
              role: 'assistant',
              content: fullContent,
              metadata: (meetingLog.length > 0 || allCollectedSources.length > 0) ? {
                ...(meetingLog.length > 0 ? { meeting_log: meetingLog } : {}),
                ...(allCollectedSources.length > 0 ? { sources: allCollectedSources } : {}),
              } : null,
            })
            .select('id')
            .single()
          messageId = savedMsg?.id ?? null
        }

        // Step 4: ドメインエージェントの場合、会話から記録を抽出してDB保存
        let sideEffects: object | null = null
        const agentDomain = agentData?.domain
        if (agentDomain && agentDomain !== 'soa') {
          try {
            const today = new Date().toISOString().split('T')[0]
            const convText = `今日の日付: ${today}\nユーザー: ${userMessage}\nAI: ${fullContent}`

            if (agentDomain === 'fitness') {
              const raw = await llmFast.chat(FITNESS_EXTRACT_PROMPT, [{ role: 'user', content: convText }])
              const parsed = parseSafe(raw)
              if (parsed?.recorded && parsed.records?.length) {
                const inserts = parsed.records.map((r: { date: string; category: string; exercises: unknown[] }) => ({
                  user_id: user.id,
                  agent_id: agentData?.id ?? null,
                  domain: 'fitness',
                  data: r,
                  created_by: 'ai',
                }))
                await admin.from('records').insert(inserts)
                sideEffects = {
                  type: 'fitness',
                  saved: parsed.records.length,
                  categories: parsed.records.map((r: { category?: string }) => r.category).filter(Boolean),
                }
              }
            }

            if (agentDomain === 'finance') {
              const raw = await llmFast.chat(FINANCE_EXTRACT_PROMPT, [{ role: 'user', content: convText }])
              const parsed = parseSafe(raw)
              if (parsed?.recorded && parsed.transactions?.length) {
                const inserts = parsed.transactions.map((t: {
                  type: string; amount: number; category: string; description: string; date: string
                }) => ({
                  user_id: user.id,
                  type: t.type,
                  amount: t.amount,
                  category: t.category,
                  description: t.description || null,
                  date: t.date,
                  created_by: 'ai',
                }))
                await admin.from('transactions').insert(inserts)
                sideEffects = {
                  type: 'finance',
                  saved: parsed.transactions.length,
                  transactions: parsed.transactions.map((t: {
                    type: string; amount: number; category: string
                  }) => ({ type: t.type, amount: t.amount, category: t.category })),
                }
              }
            }
          } catch {
            // 抽出失敗は無視して続行（メインの会話には影響させない）
          }
        }

        // goal_new の場合は /goals/new への誘導フラグ+ゴール文字列を付与（Soa・ルームチャット共通）
        if (intent === 'goal_new') {
          sideEffects = { ...(sideEffects ?? {}), suggest_new_goal: userMessage }
        }

        // goal_update 会議ログを sideEffects に追加
        if (meetingLog.length > 0) {
          sideEffects = { ...(sideEffects ?? {}), meeting_log: meetingLog }
        }

        // 信頼度評価（ストリーム完了後・done前に実行）
        if (fullContent.length > 30) {
          try {
            const evalRaw = await llmFast.chatRaw(
              `ユーザーの質問に対するAI回答の信頼度を評価してください。

ユーザーの質問: ${userMessage}
AI回答: ${fullContent.slice(0, 600)}

評価基準:
- high: 質問に的確に答えており、事実確認リスクが低い
- medium: 概ね答えているが、一部に検証すべき主張や曖昧な点がある
- low: 事実確認が必要な主張が多い、または質問と大きくずれている

JSONのみ返す: {"confidence": "high", "reason": "10文字以内の理由"}`,
              [{ role: 'user', content: '評価してください' }]
            )
            const cleaned = evalRaw.replace(/```(?:json)?\n?/g, '').trim()
            const m = cleaned.match(/\{[\s\S]*?\}/)
            if (m) {
              const ev = JSON.parse(m[0])
              const conf = ev.confidence as string
              if (conf === 'medium' || conf === 'low') {
                send({ type: 'eval', confidence: conf, reason: ev.reason ?? '' })
              }
            }
          } catch { /* evalエラーは無視 */ }
        }

        send({ type: 'done', message_id: messageId, conversation_id: activeConversationId, side_effects: sideEffects })

        // Step 5: Soa会話のみ Memory Layer 書き込み（fire-and-forget）
        if (isSoaChat && fullContent) {
          const MEMORY_EXTRACT_PROMPT = `会話から記憶に残すべき内容を抽出してください。
出力形式（JSONのみ・他テキスト不要）:
{ "should_save": true|false, "content": "記憶内容（1-2文）", "type": "goal"|"life"|"relationship", "importance": 1|2|3|4|5 }

ルール:
- importance 3以上のみ should_save: true
- 雑談・挨拶は should_save: false
- 具体的な出来事・感情の変化・目標の言及のみ保存
- importance 5: 人生の重要な転換点・大きな感情の動き
- importance 4: 新しい目標・重要な決断
- importance 3: 具体的な出来事・達成・失敗
- importance 1-2: 日常の雑談（保存不要）`
          ;(async () => {
            try {
              const convText = `ユーザー: ${userMessage}\nAI: ${fullContent}`
              const raw = await llmFast.chat(MEMORY_EXTRACT_PROMPT, [{ role: 'user', content: convText }])
              const parsed = parseSafe(raw)
              if (parsed?.should_save && parsed.content && parsed.importance >= 3) {
                await admin.from('memories').insert({
                  user_id: user.id,
                  agent_id: agentData?.id ?? null,
                  type: parsed.type ?? 'life',
                  content: parsed.content,
                  importance: Math.min(5, Math.max(1, parsed.importance)),
                })
              }
            } catch { /* 記憶抽出失敗は無視 */ }
          })()
        }
      } catch (err) {
        send({ type: 'error', message: err instanceof Error ? err.message : 'Unknown error' })
      } finally {
        controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  })
}
