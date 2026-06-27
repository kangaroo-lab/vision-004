# VISION-004 — AI Goal Navigation Platform（静的モック）

> 「人生の目標」を対話的に言語化し、日常行動に落とし込むAIナビゲーションアプリ。  
> このリポジトリは**静的モック**（画面遷移のみ・データはハードコード）です。

---

## コンセプト

ユーザーが「何のために生きているか」を対話から引き出し、  
カレンダー・TODO・AIチャットを通じて日常を目標と繋げる。

```
オンボーディング → WHYドリリング → 理想像確認
       ↓
  Soaチャット（AI）← カレンダー / ToDo / Rooms
```

---

## 画面構成（全11ページ）

### オンボーディング（初回のみ）
| パス | 画面名 | 概要 |
|------|--------|------|
| `/onboarding` | AI自己命名 | AIが「凪（Nagi）」として自己紹介 |
| `/onboarding/why` | WHYドリリング | 7往復の対話で「なぜ」を深掘り |
| `/onboarding/ideal` | 理想像確認 | ドリリングから抽出した理想像・コア価値を確認 |

### メイン（常設タブ）
| パス | 画面名 | 概要 |
|------|--------|------|
| `/soa` | Soaチャット | メインAIとの対話。理想像バナー・cross-agentパネル付き |
| `/calendar` | カレンダー | 月グリッド → 日タップで時間軸ビュー（0:00〜23:00） |
| `/todo` | ToDo | 進捗バー・タグ付きタスク・チェック操作 |
| `/rooms` | Roomsリスト | ドメイン（領域）カード一覧 |

### Rooms（ドメイン別）
| パス | 画面名 | 概要 |
|------|--------|------|
| `/rooms/[id]` | 個別チャット | AI（燈・颯）との領域別チャット |
| `/rooms/[id]/domain` | ドメイン詳細 | finance: 収支グラフ / fitness: トレーニングログ |
| `/soa`（パネル） | cross-agent | 「颯×燈が相談中」パネルをSoaチャット内に統合 |

---

## 技術スタック

| 項目 | 内容 |
|------|------|
| Framework | Next.js 15（App Router） |
| 言語 | TypeScript |
| スタイル | Tailwind CSS + CSS変数（デザインシステム） |
| 特記 | 外部UIライブラリなし・Markdownレンダリング自前実装 |

---

## セットアップ

```bash
npm install
npm run dev
```

`http://localhost:3000` で起動。`/onboarding` から開始。

---

## 補足

- **全データはハードコード**。APIもDBも接続なし。
- PCレスポンシブ対応（768px以上でXスタイルサイドバーレイアウト）。
- デザインシステム（サンライズカラー・CSS変数）は本実装でそのまま継承予定。

### 動的実装フェーズ（次フェーズ）で追加予定
- Supabase によるデータ永続化
- Claude API によるLLM対話（WHYドリリング・Soaチャット）
- Goal Mode / Companion Mode 自動切替

---

## ディレクトリ構成

```
src/
├── app/
│   ├── onboarding/          # オンボーディング3画面
│   ├── (main)/              # メイン4タブ（共通ボトムナビ）
│   │   ├── soa/             # Soaチャット
│   │   ├── calendar/        # カレンダー
│   │   ├── todo/            # ToDo
│   │   └── rooms/[id]/      # Rooms + ドメイン詳細
│   └── globals.css
└── components/
    └── MarkdownMessage.tsx   # Markdownレンダラー（外部依存ゼロ）
```
