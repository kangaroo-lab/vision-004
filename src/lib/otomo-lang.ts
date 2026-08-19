// OTOMO-Lang v3.0 — エージェント間通信プロトコル
// 設計書: 02.基本-詳細設計/06-otomo-lang.md
import { AGENT_PROMPTS, DEFAULT_SPECIALIST_PROMPT } from './agent-prompts'

export interface ReactionContext {
  primaryName: string
  primaryFullText: string
}

export const OTOMO_LANG_CODEBOOK = `
## OTOMO-Lang（エージェント間通信プロトコル）

ユーザーへの返答には使わない。エージェント間通信専用。
必ずこのフォーマットで1行だけ返すこと。自然言語の説明は不要。

### 構文
[送信元] > [送信先] : verb | [アクション] | conf=[0-99] | snap="[1文]"

### 動詞
QUERY  問い合わせ（返答必須）
RP     返答
CK     進捗確認
ALERT  上申

### アクション（RP時に付与）
OK WARN BLOCK NO_DATA
FREQ_UP FREQ_DOWN FREQ_OK LOAD_UP LOAD_DOWN REST   （fitness）
MTH_SWITCH MTH_OK MATERIAL                          （study）
COST_OK COST_HIGH SAVE_OK SAVE_LOW                  （finance）

### snapped（必須）
snap="今日Soaがユーザーに伝えるべき1文"

### 返答例
a1 > SOA : RP | FREQ_DOWN | conf=82 | snap="週1に下げて続けよう"
a2 > SOA : RP | COST_OK   | conf=91 | snap="今の収支でジム代は最適だよ"
`

export interface OtomoMessage {
  from: string
  to: string[]
  verb: string
  address: string | null
  payload: Record<string, string>
  snap?: string
  actionCode?: string
  conf?: number
}

export function buildAgentSystemPrompt(
  domain: string,
  agentAddr: string,
  agentIndex: Record<string, string>,
  customPrompt?: string | null,
  reactionContext?: ReactionContext,
): string {
  // 層1: エージェント個性（カスタム > ドメイン定義 > デフォルト）
  const base = customPrompt ?? AGENT_PROMPTS[domain] ?? DEFAULT_SPECIALIST_PROMPT

  // 他エージェント一覧
  const othersNote = Object.entries(agentIndex)
    .filter(([k]) => k !== agentAddr)
    .map(([k]) => k)
    .join(', ')

  // リアクションラウンド用ヘッダー（主担当の回答を見て反応する場合）
  const reactionHeader = reactionContext
    ? `【連鎖議論モード】\n主担当（${reactionContext.primaryName}）の回答:\n${reactionContext.primaryFullText}\n\n` +
      `上記の回答に対して、あなたの専門性の観点から補足・異議・追加視点があれば答えてください。` +
      `あなたの専門領域から見て特に付け加えることがなければ NO_DATA を返すこと。`
    : ''

  // NO_DATA 指示（アドレス固有化して明確に）
  const noDataInstruction = `### NO_DATA ルール（厳守）
この質問が上記「担当外」の条件に当てはまる場合、以下1行のみ返すこと:
${agentAddr} > SOA : RP | NO_DATA | conf=0 | snap="担当外の質問です"
NO_DATA のとき根拠文は不要。他は一切書かない。`

  // プロンプト末尾に強制インストラクション（recency effect で遵守率向上）
  const footer = `⚡ 返答ルール（最重要・必ず守ること）:
1行目は必ず "${agentAddr} > SOA : RP | [アクション] | conf=[0-99] | snap="[1文]"" の形式から始める
自然言語から始めてはならない。担当外のとき: "${agentAddr} > SOA : RP | NO_DATA | conf=0 | snap="...""のみ返す`

  return [
    reactionHeader,     // 連鎖議論モード（あれば先頭に）
    base,               // 層1: 個性
    OTOMO_LANG_CODEBOOK, // 層2: 文法（単一ソース）
    `### チーム番地\n- あなた: ${agentAddr}${othersNote ? `\n- 他の担当: ${othersNote}` : ''}`,
    noDataInstruction,
    footer,             // 層3: 強制フッター（末尾＝最後に読む＝最も遵守される）
  ].filter(Boolean).join('\n\n')
}

export function parseOtomoLang(raw: string): OtomoMessage | null {
  // "a1 > SOA : RP | FREQ_DOWN | conf=82 | snap="週1に下げよう""
  const headerMatch = raw.match(/^([^>]+)>\s*([^:]+):\s*([A-Z_]+)\s*(.*)$/)
  if (!headerMatch) return null

  const [, fromRaw, toRaw, verb, rest] = headerMatch
  const to = toRaw.split(',').map((s) => s.trim())
  const params: Record<string, string> = {}
  let address: string | null = null
  let snap: string | undefined
  let actionCode: string | undefined
  let conf: number | undefined

  // verb(address) 形式を処理
  const verbArgMatch = verb.match(/^([A-Z_]+)\(([^)]+)\)$/)
  const cleanVerb = verbArgMatch ? verbArgMatch[1] : verb.trim()
  if (verbArgMatch) address = verbArgMatch[2].split(',')[0].trim()

  // パイプ区切りの引数を処理
  const segments = rest.split('|').map((s) => s.trim()).filter(Boolean)
  for (const segment of segments) {
    const snapMatch = segment.match(/^snap="(.+)"$/)
    if (snapMatch) { snap = snapMatch[1]; continue }

    const kvMatch = segment.match(/^([a-zA-Z_]+)=(.+)$/)
    if (kvMatch) {
      const key = kvMatch[1].trim()
      const val = kvMatch[2].trim()
      if (key === 'conf') { conf = parseInt(val, 10); continue }
      params[key] = val
      continue
    }

    // アクションコード（KEY=VAL でないもの）
    if (/^[A-Z_]+$/.test(segment)) {
      actionCode = segment
    }
  }

  return {
    from: fromRaw.trim(),
    to,
    verb: cleanVerb,
    address,
    payload: params,
    snap,
    actionCode,
    conf,
  }
}

export function extractOtomoFromLLMOutput(output: string): {
  otomo: OtomoMessage | null
  humanText: string
} {
  const lines = output.split('\n')
  const otomoLine = lines.find((l) =>
    /^[a-z0-9[\]:]+\s*>\s*[A-Z]/.test(l.trim())
  )
  return {
    otomo: otomoLine ? parseOtomoLang(otomoLine.trim()) : null,
    humanText: lines
      .filter((l) => l !== otomoLine)
      .join('\n')
      .trim(),
  }
}

// 矛盾するアクションコードのペア（v3.0 討論プロトコル用）
const CONFLICT_PAIRS: [string, string][] = [
  ['FREQ_UP', 'FREQ_DOWN'],
  ['FREQ_UP', 'FREQ_OK'],
  ['BLOCK', 'OK'],
  ['MTH_SWITCH', 'MTH_OK'],
  ['COST_HIGH', 'COST_OK'],
  ['SAVE_LOW', 'SAVE_OK'],
]

export function detectConflict(messages: OtomoMessage[]): boolean {
  const actions = new Set(
    messages.map((m) => m.actionCode).filter(Boolean) as string[]
  )
  return CONFLICT_PAIRS.some(([a, b]) => actions.has(a) && actions.has(b))
}
