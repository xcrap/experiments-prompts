import { join } from 'node:path'
import home from '../index.html'
import { handler } from './http'
import { openLibrary } from './library'
import { maxUpload } from '../src/library'
import { authConfig } from './auth'

const auth = authConfig(process.env)
const store = openLibrary(process.env.DATA_DIR || join(import.meta.dir, '../data'))
const server = Bun.serve({
  hostname: '127.0.0.1',
  port: Number(process.env.PORT ?? 4317),
  development: process.env.NODE_ENV === 'development' ? { hmr: true, console: false } : false,
  routes: { '/': home },
  maxRequestBodySize: maxUpload + 1024 * 1024,
  idleTimeout: 120,
  fetch: handler(store, auth),
})
console.log('Promptdeck is running at ' + server.url)
