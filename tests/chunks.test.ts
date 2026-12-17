import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { authConfig } from '../server/auth'
import { handler } from '../server/http'
import { openLibrary } from '../server/library'
import { maxUpload, type Library } from '../src/library'

const origin = 'https://prompts.example.test'
const config = authConfig({
  APP_ORIGIN: origin,
  GOOGLE_ALLOWED_EMAIL: 'owner@example.test',
  GOOGLE_WORKSPACE_DOMAIN: 'example.test',
  GOOGLE_CLIENT_ID: 'test-client',
  GOOGLE_CLIENT_SECRET: 'test-only',
})!
const hash = (value: string) => new Bun.CryptoHasher('sha256').update(value).digest('hex')
const scope = hash(JSON.stringify([origin, config.clientId, config.email, config.domain]))
let dir: string
let store: ReturnType<typeof openLibrary>
let handle: ReturnType<typeof handler>

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'promptdeck-parts-'))
  store = openLibrary(dir)
  for (const session of ['one', 'two']) store.sessions.save(hash(session), scope, Date.now() + 60_000)
  handle = handler(store, config)
})
afterEach(() => {
  store.close()
  rmSync(dir, { recursive: true, force: true })
})

function request(path: string, method: string, session: string, body?: Blob, headers = {}) {
  return handle(
    new Request(origin + '/api/' + path, {
      method,
      body,
      headers: { origin, 'X-Promptdeck': '1', cookie: '__Host-promptdeck-session=' + session, ...headers },
    }),
  )
}
async function encode() {
  const form = new FormData()
  const existing = store.read().prompts[0]
  form.set(
    'prompt',
    JSON.stringify({
      ...existing,
      title: '',
      body: 'test',
      kind: 'Video',
      labels: [],
      category: null,
      model: 'test',
    }),
  )
  if (existing) form.append('media', existing.media[0].id)
  form.append('media', Bun.file('tests/fixtures/clip.mp4'), 'clip.mp4')
  const response = new Response(form)
  const type = response.headers.get('content-type')!
  const data = await response.blob()
  const path = existing ? 'prompts/' + existing.id : 'prompts'
  const method = existing ? 'PUT' : 'POST'
  const id = crypto.randomUUID()
  const end = data.size
  function part(start: number, stop: number, session = 'one', headers = {}, endpoint = path) {
    return request(endpoint, method, session, data.slice(start, stop), {
      'X-Promptdeck-Upload': id,
      'X-Promptdeck-Form': type,
      'X-Promptdeck-Range': start + '-' + (stop - 1) + '/' + end,
      ...headers,
    })
  }
  return { part, end, cancel: (session = 'one') => request('uploads/' + id, 'DELETE', session) }
}

test('Remote multipart creates and edits commit only after the final authenticated chunk', async () => {
  for (const count of [1, 2]) {
    const { part, end } = await encode()
    expect((await part(0, 512, 'forged')).status).toBe(401)
    expect((await part(0, 512)).status).toBe(202)
    expect(store.read().prompts[0]?.media.length || 0).toBe(count - 1)
    expect((await part(512, end, 'two')).status).toBe(409)
    expect((await part(512, end, 'one', {}, count === 1 ? 'prompts/' : 'prompts/other')).status).toBe(409)
    const result = await part(512, end)
    expect(result.status).toBe(200)
    const { prompts } = (await result.json()) as Library
    expect(prompts[0].media).toHaveLength(count)
    for (const file of prompts[0].media) {
      expect(file.name).toBe('clip.mp4')
      expect(await store.file(file.id).bytes()).toEqual(await Bun.file('tests/fixtures/clip.mp4').bytes())
    }
    expect((await part(512, end)).status).toBe(409)
  }
})
test('Partial uploads are bounded, ordered and cancellable only by the initiating session', async () => {
  const { part, end, cancel } = await encode()
  expect(
    (await part(0, 512, 'one', { 'X-Promptdeck-Range': '0-511/' + (maxUpload + 1024 * 1024 + 1) })).status,
  ).toBe(413)
  expect((await part(0, 512, 'one', { 'X-Promptdeck-Range': '0-8388608/8388609' })).status).toBe(413)
  expect((await part(512, end)).status).toBe(409)
  expect((await part(0, 512)).status).toBe(202)
  expect((await part(0, 512)).status).toBe(409)
  expect((await cancel('two')).status).toBe(204)
  expect((await part(512, 1024)).status).toBe(202)
  expect((await cancel()).status).toBe(204)
  expect((await part(1024, end)).status).toBe(409)
  expect((await part(0, 512, 'one', { 'X-Promptdeck-Range': '0-512/' + end })).status).toBe(409)
  expect((await part(512, end)).status).toBe(409)
  expect(store.read().prompts).toEqual([])
})
