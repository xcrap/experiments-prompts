import { afterEach, beforeEach, test, expect } from 'bun:test'
import { mkdtempSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openLibrary } from '../server/library'
import { handler } from '../server/http'
import type { Library } from '../src/library'

let dir: string
let store: ReturnType<typeof openLibrary>
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'promptdeck-test-'))
  store = openLibrary(dir, false)
})
afterEach(() => {
  store.close()
  rmSync(dir, { recursive: true, force: true })
})

const draft = {
  title: 'Example',
  body: 'Hello, world!',
  model: 'Local 7B',
  kind: 'Text',
  category: null,
  labels: ['Draft', 'test', 'draft'],
}
function form(data: object, ...files: (string | Blob)[]) {
  const f = new FormData()
  f.set('prompt', JSON.stringify(data))
  files.forEach((v) => f.append('media', v))
  return f
}
const req = (path: string, method = 'GET', body?: FormData | string, headers = {}) =>
  handler(store)(
    new Request('http://127.0.0.1:4317/' + path, { method, body, headers: { 'X-Promptdeck': '1', ...headers } }),
  )
const image = () => Bun.file('samples/alpine.jpg')
const video = () => Bun.file('samples/city.mp4')
const files = () => readdirSync(join(dir, 'media'))

test('Mixed uploads survive restart, support seeking and keep the original bytes', async () => {
  const result = await req('api/prompts', 'POST', form(draft, image(), video()))
  expect(result.status).toBe(200)
  store.close()
  store = openLibrary(dir, true)
  const { prompts } = (await (await req('api/library')).json()) as Library
  expect(prompts).toHaveLength(1)
  const p = prompts[0]
  expect(p.model).toBe(draft.model)
  expect(p.labels).toEqual(['Draft', 'test'])
  expect(p.media.map((m) => m.mime)).toEqual(['image/jpeg', 'video/mp4'])
  expect(await store.file(p.media[0].id).bytes()).toEqual(await image().bytes())
  const path = 'media/' + p.media[1].id
  for (const [range, start, end] of [
    ['1-500', 1, 501],
    ['-50', video().size - 50, video().size],
    ['400-', 400, video().size],
  ] as const) {
    const response = await req(path, 'GET', undefined, { range: 'bytes=' + range })
    expect(response.status).toBe(206)
    expect(response.headers.get('content-range')).toBe('bytes ' + start + '-' + (end - 1) + '/' + video().size)
    expect(await response.bytes()).toEqual(await video().slice(start, end).bytes())
  }
  expect((await req(path, 'GET', undefined, { range: 'bytes=400-100' })).status).toBe(416)
})
test('Update preserves kept attachments, rejects stale edits and removes deleted media', async () => {
  await store.save(form(draft, video(), image()))
  const p = store.read().prompts[0]
  await store.save(form({ ...p, body: 'Revised' }, p.media[1].id), p.id)
  expect(files()).toEqual([p.media[1].id])
  const stale = await req('api/prompts/' + p.id, 'PUT', form(p, image()))
  expect(stale.status).toBe(409)
  expect(files()).toEqual([p.media[1].id])
  expect(store.read().prompts[0].body).toBe('Revised')
  expect((await req('media/' + p.media[0].id)).status).toBe(404)
  expect(() => store.remove(p.id)).toThrow()
  store.change(p.id, { trash: true })
  expect(store.read().prompts[0].trashed).toBeNumber()
  store.change(p.id, { trash: false })
  expect(store.read().prompts[0].trashed).toBeNull()
  store.change(p.id, { trash: true })
  store.remove(p.id)
  expect(files()).toEqual([])
})
test('Text templates retain indentation and get a title from the first line', async () => {
  const body = '\n    Write the response for [audience].\n        Include an example.\n'
  await store.save(form({ ...draft, title: '', body }))
  const saved = store.read().prompts[0]
  expect(saved.title).toBe('Write the response for [audience].')
  expect(saved.body).toBe(body)
})
test('Categories keep prompts on removal and prevent duplicate names', async () => {
  store.category({ id: '', name: 'Tests', color: '#ffeebb' })
  expect(() => store.category({ id: '', name: 'tests', color: '#ffffff' })).toThrow()
  const id = store.read().categories[0].id
  await store.save(form({ ...draft, category: id }))
  store.category({ id, name: 'Renamed', color: '#eeffee' }, id)
  expect(store.read().categories[0].name).toBe('Renamed')
  store.removeCategory(id)
  expect(store.read().prompts[0].category).toBeNull()
})
test('Reject empty content, spoofed files, foreign media references and cross-origin updates', async () => {
  const post = (body: FormData) => req('api/prompts', 'POST', body)
  expect((await post(form({ ...draft, body: ' ' }))).status).toBe(400)
  const bad = new File(['<script>'], 'photo.jpg', { type: 'image/jpeg' })
  expect((await post(form(draft, image(), bad))).status).toBe(400)
  expect(files()).toEqual([])
  expect((await req('api/prompts', 'POST', form(draft), { origin: 'https://example.com' })).status).toBe(403)
  await store.save(form({ ...draft, title: '', body: '' }, image()))
  const p = store.read().prompts[0]
  expect(p.title).toBeTruthy()
  expect((await post(form(draft, p.media[0].id))).status).toBe(400)
  expect(store.read().prompts).toHaveLength(1)
})
test('Starter cleanup preserves user content and never reseeds the library', async () => {
  const other = join(dir, 'starter')
  store.close()
  store = openLibrary(other, true)
  const p = store.read().prompts[0]
  await store.save(form({ ...p, model: 'My model' }, p.media[0].id), p.id)
  await store.save(form(draft))
  store.removeSamples()
  store.close()
  store = openLibrary(other, true)
  expect(store.read().prompts).toHaveLength(2)
  expect(store.read().prompts.some((p) => p.model === 'My model')).toBeTrue()
  expect(readdirSync(join(other, 'media'))).toEqual([p.media[0].id])
})
