import { join } from 'node:path'
import home from '../index.html'
import { handler } from './http'
import { openLibrary } from './library'
import { maxUpload } from '../src/library'

const store = openLibrary(
  process.env.DATA_DIR || join(import.meta.dir, '../data'),
  process.env.SEED_EXAMPLES !== '0',
)
const server = Bun.serve({
  hostname: '127.0.0.1',
  port: Number(process.env.PORT ?? 4317),
  development: process.env.NODE_ENV === 'development' ? { hmr: true, console: false } : false,
  routes: { '/': home },
  maxRequestBodySize: maxUpload + 1024 * 1024,
  idleTimeout: 120,
  fetch: handler(store),
})
console.log('Promptdeck is running at ' + server.url)
