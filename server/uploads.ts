import { maxUpload } from '../src/library'
import { RequestError } from './library'

const maxForm = maxUpload + 1024 * 1024
const maxChunk = 8 * 1024 * 1024
type Upload = {
  target: string
  type: string
  bytes: Uint8Array<ArrayBuffer>
  offset: number
  parts: number
  reading: boolean
  timer: ReturnType<typeof setTimeout>
}

// Only authenticated requests reach this helper. A new session cannot continue
// an old upload. Partial forms stay in memory and never enter the media folder.
function keyFor(req: Request, id: string) {
  if (!/^[a-f0-9-]{36}$/.test(id)) throw new RequestError('Invalid upload ID.')
  const session = new Bun.CookieMap(req.headers.get('cookie') || '').get('__Host-promptdeck-session')
  if (!session) throw new RequestError('Sign in required.', 401)
  return new Bun.CryptoHasher('sha256').update(session + ':' + id).digest('hex')
}

export function chunkUploads() {
  const pending = new Map<string, Upload>()
  function discard(key: string) {
    const item = pending.get(key)
    if (!item) return
    clearTimeout(item.timer)
    // Drop the buffer even when a stalled request still references the item.
    item.bytes = new Uint8Array()
    pending.delete(key)
  }
  function cancel(req: Request, id: string) {
    discard(keyFor(req, id))
    return new Response(null, { status: 204 })
  }
  async function receive(req: Request, path: string) {
    const key = keyFor(req, req.headers.get('x-promptdeck-upload')!)
    const target = req.method + ' ' + path
    const type = req.headers.get('x-promptdeck-form') || ''
    const range = /^(\d+)-(\d+)\/(\d+)$/.exec(req.headers.get('x-promptdeck-range') || '')
    if (!range || !req.body || !/^multipart\/form-data; boundary=[\w-]{1,70}$/i.test(type)) {
      throw new RequestError('Invalid upload headers.')
    }
    const [start, end, total] = range.slice(1).map(Number)
    if (total > maxForm || end - start + 1 > maxChunk) throw new RequestError('Upload too large.', 413)
    if (start > end || end >= total) throw new RequestError('Invalid upload range.')
    let item = pending.get(key)
    if (!item && start === 0) {
      if (pending.size >= 2) throw new RequestError('Another upload is in progress. Try again shortly.', 429)
      item = {
        target,
        type,
        bytes: new Uint8Array(total),
        offset: 0,
        parts: 0,
        reading: false,
        timer: setTimeout(() => discard(key), 120_000).unref(),
      }
      pending.set(key, item)
    }
    if (
      !item ||
      item.reading ||
      item.target !== target ||
      item.type !== type ||
      item.bytes.length !== total ||
      start !== item.offset
    ) {
      throw new RequestError('Upload expired or out of order. Save again.', 409)
    }
    item.reading = true
    try {
      if (++item.parts > 64) throw new RequestError('Too many upload parts.')
      for await (const chunk of req.body) {
        if (item.offset + chunk.length > end + 1) throw new RequestError('Invalid upload length.')
        item.bytes.set(chunk, item.offset)
        item.offset += chunk.length
        item.timer.refresh()
      }
      if (item.offset !== end + 1 || req.signal.aborted || pending.get(key) !== item) {
        throw new RequestError('Upload interrupted. Save again.', 409)
      }
      if (item.offset < total) {
        item.reading = false
        return new Response(null, { status: 202 })
      }
      const { bytes } = item
      discard(key)
      // Preserve the original boundary's case, file order and kept attachment IDs.
      return await new Response(bytes, { headers: { 'Content-Type': type } }).formData()
    } catch (error) {
      if (pending.get(key) === item) discard(key)
      if (error instanceof RequestError) throw error
      throw new RequestError('Invalid or interrupted upload.')
    }
  }
  return { receive, cancel }
}
