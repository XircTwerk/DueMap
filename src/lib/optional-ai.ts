import { parseAiDeadlines } from './ai-contract'
import type { AiDeadline } from './ai-contract'

const endpoint = '/api/extract'

export async function checkAiAvailability(signal: AbortSignal): Promise<boolean> {
  try {
    const response = await fetch(endpoint, { signal, cache: 'no-store' })
    return response.status === 204
  } catch {
    return false
  }
}

export async function extractWithAi(text: string, termStart: string): Promise<AiDeadline[] | null> {
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, termStart }),
      signal: AbortSignal.timeout(18_000),
    })
    if (!response.ok || response.status === 204) return null
    const items = parseAiDeadlines(await response.json())
    return items?.length ? items : null
  } catch {
    return null
  }
}
