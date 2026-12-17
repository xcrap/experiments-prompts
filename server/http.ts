import { join } from 'node:path'
import { openLibrary, parse, RequestError } from './library'
import { maxUpload } from '../src/library'
import { authConfig, createGuard, type GoogleFetch } from './auth'
import { chunkUploads } from './uploads'

type Store = ReturnType<typeof openLibrary>
const invalid = (error: string, status = 400) => Response.json({ error }, { status })

export function serveMedia(req: Request, file: Bun.BunFile) {
  const headers = new Headers({
    'Content-Type': file.type,
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
    'Cross-Origin-Resource-Policy': 'same-origin',
  })
  const range = req.headers.get('range')
  if (!range) return new Response(file, { headers })
  const match = /^bytes=(\d*)-(\d*)$/.exec(range)
  const size = file.size
  const start = match?.[1] ? Number(match[1]) : Math.max(0, size - Number(match?.[2]))
  const end = match?.[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1
  if (!match || start > end) {
    headers.set('Content-Range', `bytes */${size}`)
    return new Response(null, { status: 416, headers })
  }
  headers.set('Content-Range', `bytes ${start}-${end}/${size}`)
  headers.set('Content-Length', String(end - start + 1))
  return new Response(file.slice(start, end + 1), { status: 206, headers })
}

export function handler(store: Store, config: ReturnType<typeof authConfig> = null, fetchGoogle?: GoogleFetch) {
  const guard = createGuard(store.sessions, config, fetchGoogle)
  const uploads = config && chunkUploads()
  return async (req: Request) => {
    try {
      const url = new URL(req.url)
      const response = await guard(req, url)
      if (response) return response
      const method = req.method
      const [, root, resource, id, ...extra] = url.pathname.split('/')
      if (extra.length) return invalid('Not found.', 404)
      if (root === 'media' && !id && ['GET', 'HEAD'].includes(method)) return serveMedia(req, store.file(resource))
      if (root === 'logos' && !id && /^[a-z-]+\.svg$/.test(resource)) {
        const file = Bun.file(join(import.meta.dir, '../node_modules/@lobehub/icons-static-svg/icons', resource))
        if (await file.exists())
          return new Response(file, { headers: { 'Cache-Control': 'public,max-age=86400' } })
      }
      if (root !== 'api') return invalid('Not found.', 404)
      if (method !== 'GET' && req.headers.get('x-promptdeck') !== '1') return invalid('Use the local app.', 403)
      if (uploads && resource === 'uploads' && method === 'DELETE' && id) return uploads.cancel(req, id)
      if (resource === 'prompts' && ((method === 'POST' && !id) || (method === 'PUT' && id))) {
        if (Number(req.headers.get('content-length')) > maxUpload + 1024 * 1024)
          return invalid('Upload up to 256 MB at once.', 413)
        const chunked = req.headers.has('x-promptdeck-upload')
        if (chunked && !uploads) return invalid('Chunk uploads require sign in.', 403)
        const form = chunked ? await uploads!.receive(req, url.pathname) : await req.formData().catch(() => null)
        if (form instanceof Response) return form
        if (!form) return invalid('Invalid form.')
        await store.save(form, id)
      } else if (resource === 'prompts' && method === 'PATCH' && id) {
        store.change(id, parse(await req.text()))
      } else if (resource === 'prompts' && method === 'DELETE' && id) {
        store.remove(id)
      } else if (resource === 'categories' && ((method === 'POST' && !id) || (method === 'PUT' && id))) {
        store.category(parse(await req.text()), id)
      } else if (resource === 'categories' && method === 'DELETE' && id) {
        store.removeCategory(id)
      } else if (resource !== 'library' || method !== 'GET' || id) {
        return invalid('Not found.', 404)
      }
      return Response.json(store.read(), { headers: { 'Cache-Control': 'no-store' } })
    } catch (error) {
      if (error instanceof RequestError) return invalid(error.message, error.status)
      console.error(error)
      return invalid('Could not access the library. Check the local server.', 500)
    }
  }
}
