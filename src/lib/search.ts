export interface SearchResult {
  title: string
  url: string
  content: string
  score: number
}

export async function tavilySearch(query: string, maxResults = 5): Promise<SearchResult[]> {
  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: process.env.TAVILY_API_KEY,
      query,
      search_depth: 'basic',
      max_results: maxResults,
      include_answer: false,
    }),
  })
  if (!res.ok) {
    console.error('[search] Tavily error:', res.status, await res.text())
    return []
  }
  const data = await res.json()
  return (data.results ?? []) as SearchResult[]
}

export function buildSearchContext(results: SearchResult[]): string {
  if (!results.length) return ''
  return `
## 参考情報（Web検索結果）
${results
  .slice(0, 3)
  .map((r, i) => `${i + 1}. ${r.title}\n   URL: ${r.url}\n   概要: ${r.content.slice(0, 200)}`)
  .join('\n\n')}

上記を参考に回答してください。URLは自然な文脈で1〜2個だけ紹介する。
`
}
