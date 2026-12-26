import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_AI_CHARACTERS } from '../src/lib/ai-contract'

const route = 'https://duemap.test/api/extract'
const fixture = { text: 'Jan 22: Design test (15%)', termStart: '2027-01-11' }
const deadline = { title: 'Design test', kind: 'exam', date: '2027-01-22', week: 2, weight: 15 }

function post(body = JSON.stringify(fixture), extraHeaders: Record<string, string> = {}) {
  return new Request(route, { method: 'POST', body, headers: { 'Content-Type': 'application/json', ...extraHeaders } })
}

function modelOutput(items: unknown[]) {
  return Response.json({
    status: 'completed',
    output: [
      { type: 'reasoning', summary: [] },
      { type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ items }) }] },
    ],
  })
}

describe('optional extraction API', () => {
  const upstream = vi.fn<typeof fetch>()
  let handle: (request: Request) => Promise<Response>

  beforeEach(async () => {
    vi.resetModules()
    upstream.mockReset().mockImplementation(async () => modelOutput([deadline]))
    vi.stubEnv('OPENAI_API_KEY', 'fixture-only')
    vi.stubEnv('VERCEL', '1')
    vi.stubGlobal('fetch', upstream)
    handle = (await import('../api/extract')).default.fetch
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    vi.useRealTimers()
  })

  it('signals when AI is configured without making an upstream request', async () => {
    const response = await handle(new Request(route))
    expect(response.status).toBe(204)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(upstream).not.toHaveBeenCalled()
  })

  it('falls back silently without a key and reads no syllabus bytes', async () => {
    vi.stubEnv('OPENAI_API_KEY', '')
    const request = post()

    expect((await handle(new Request(route))).status).toBe(404)
    const response = await handle(request)

    expect(response.status).toBe(204)
    expect(await response.text()).toBe('')
    expect(request.bodyUsed).toBe(false)
    expect(upstream).not.toHaveBeenCalled()
  })

  it('keeps upstream credentials and instructions on the server', async () => {
    const response = await handle(post())
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ items: [deadline] })
    expect(upstream).toHaveBeenCalledTimes(1)

    const [url, init] = upstream.mock.calls[0]
    expect(url).toBe('https://api.openai.com/v1/responses')
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer fixture-only')
    const sent = JSON.parse(String(init?.body))
    expect(sent).toMatchObject({
      store: false,
      max_output_tokens: 6_000,
      text: { format: { type: 'json_schema', strict: true } },
    })
    expect(JSON.parse(sent.input[1].content)).toEqual(fixture)
    expect(response.headers.has('authorization')).toBe(false)
  })

  it('rejects unexpected methods and invalid input before any model call', async () => {
    expect((await handle(new Request(route, { method: 'DELETE' }))).status).toBe(405)
    expect((await handle(post('bad JSON'))).status).toBe(400)
    expect((await handle(post('null'))).status).toBe(400)
    expect((await handle(post(JSON.stringify({ ...fixture, termStart: '2027-02-30' })))).status).toBe(400)
    expect((await handle(post('text', { 'Content-Type': 'text/plain' }))).status).toBe(415)
    expect(upstream).not.toHaveBeenCalled()
  })

  it('limits actual stream size, advertised size, and syllabus characters', async () => {
    const advertised = await handle(post('{}', { 'Content-Length': '200000' }))
    const raw = await handle(post(JSON.stringify({ ...fixture, text: ' '.repeat(132_000) })))
    const characters = await handle(post(JSON.stringify({ ...fixture, text: 'a'.repeat(MAX_AI_CHARACTERS + 1) })))

    expect([advertised.status, raw.status, characters.status]).toEqual([413, 413, 413])
    expect(upstream).not.toHaveBeenCalled()
  })

  it('applies rate limits per client and resets when the window expires', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-12T03:00:00Z'))

    const fromOneClient = () => handle(post(undefined, { 'x-vercel-forwarded-for': '192.0.2.8' }))
    for (let attempt = 0; attempt < 4; attempt += 1) {
      expect((await fromOneClient()).status).toBe(200)
    }
    const blocked = await fromOneClient()
    expect(blocked.status).toBe(429)
    expect(blocked.headers.get('retry-after')).toBe('60')
    expect(upstream).toHaveBeenCalledTimes(4)
    expect((await handle(post(undefined, { 'x-vercel-forwarded-for': '192.0.2.9' }))).status).toBe(200)

    vi.setSystemTime(Date.now() + 60_000)
    expect((await fromOneClient()).status).toBe(200)
  })

  it('limits combined calls across clients in the same instance', async () => {
    for (let client = 1; client <= 24; client += 1) {
      expect((await handle(post(undefined, { 'x-vercel-forwarded-for': `192.0.2.${client}` }))).status).toBe(200)
    }
    expect((await handle(post(undefined, { 'x-vercel-forwarded-for': '192.0.2.25' }))).status).toBe(429)
    expect(upstream).toHaveBeenCalledTimes(24)
  })

  it('caps concurrent calls and releases capacity when they finish', async () => {
    let release!: (response: Response) => void
    const pending = new Promise<Response>((resolve) => { release = resolve })
    upstream.mockReturnValueOnce(pending).mockReturnValueOnce(pending.then(() => modelOutput([deadline])))

    const first = handle(post())
    const second = handle(post())
    await vi.waitFor(() => expect(upstream).toHaveBeenCalledTimes(2))

    expect((await handle(post())).status).toBe(429)
    release(modelOutput([deadline]))
    expect((await first).status).toBe(200)
    expect((await second).status).toBe(200)
    expect((await handle(post())).status).toBe(200)
  })

  it('sanitizes upstream errors and declines malformed or incomplete results', async () => {
    upstream.mockResolvedValueOnce(Response.json({ error: 'private upstream detail' }, { status: 429 }))
    const upstreamError = await handle(post())
    expect(upstreamError.status).toBe(502)
    expect(await upstreamError.json()).toEqual({ error: 'AI extraction is unavailable.' })

    upstream.mockResolvedValueOnce(modelOutput([{ ...deadline, date: '2027-02-30' }]))
    expect((await handle(post())).status).toBe(502)

    upstream.mockResolvedValueOnce(Response.json({ status: 'incomplete', output: [] }))
    expect((await handle(post())).status).toBe(502)
  })
})
