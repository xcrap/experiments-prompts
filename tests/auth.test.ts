import { afterEach, beforeEach, expect, test } from 'bun:test'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { authConfig, type GoogleFetch } from '../server/auth'
import { handler } from '../server/http'
import { openLibrary } from '../server/library'

const env = {
  APP_ORIGIN: 'https://prompts.example.test',
  GOOGLE_ALLOWED_EMAIL: 'owner@example.test',
  GOOGLE_WORKSPACE_DOMAIN: 'example.test',
  GOOGLE_CLIENT_ID: 'test-client',
  GOOGLE_CLIENT_SECRET: 'test-only',
}
const origin = env.APP_ORIGIN
const issuer = 'https://accounts.google.com'
const callback = '/auth/google/callback'
const flowCookie = '__Host-promptdeck-google'
const sessionCookie = '__Host-promptdeck-session'
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const jwk = { ...publicKey.export({ format: 'jwk' }), alg: 'RS256', kid: 'test-key', use: 'sig' }
const encode = (data: object) => Buffer.from(JSON.stringify(data)).toString('base64url')
let claims: Record<string, unknown>
let challenge: string
let exchanges: number
let corrupt: boolean

// Exercise the real OIDC client, including PKCE and Google ID token verification, offline.
const mockGoogle: GoogleFetch = async (input, init) => {
  const url = new URL(input)
  expect(url.origin).toBe(issuer)
  if (url.pathname === '/.well-known/openid-configuration') {
    return Response.json({
      issuer,
      authorization_endpoint: issuer + '/authorize',
      token_endpoint: issuer + '/token',
      jwks_uri: issuer + '/keys',
      id_token_signing_alg_values_supported: ['RS256'],
    })
  }
  if (url.pathname === '/keys') return Response.json({ keys: [jwk] })
  if (url.pathname !== '/token') throw Error('Unexpected request')
  exchanges++
  const body = new URLSearchParams(String(init?.body))
  expect(body.get('redirect_uri')).toBe(origin + callback)
  expect(createHash('sha256').update(body.get('code_verifier')!).digest('base64url')).toBe(challenge)
  const now = Math.floor(Date.now() / 1000)
  const payload = { iss: issuer, aud: env.GOOGLE_CLIENT_ID, sub: 'account', iat: now, exp: now + 300, ...claims }
  const jwt = encode({ kid: jwk.kid, alg: 'RS256' }) + '.' + encode(payload)
  const signature = sign('RSA-SHA256', Buffer.from(jwt), privateKey)
  if (corrupt) signature[0] ^= 1
  return Response.json({
    token_type: 'Bearer',
    access_token: 'test',
    id_token: jwt + '.' + signature.toString('base64url'),
  })
}

let dir: string
let store: ReturnType<typeof openLibrary>
let handle: ReturnType<typeof handler>
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'promptdeck-auth-'))
  store = openLibrary(dir)
  handle = handler(store, authConfig(env), mockGoogle)
  exchanges = 0
  corrupt = false
})
afterEach(() => {
  store.close()
  rmSync(dir, { recursive: true, force: true })
})

function request(path: string, cookie = '', method = 'GET', headers = {}) {
  // Nest terminates HTTPS upstream and forwards the canonical Host to Bun.
  return handle(
    new Request(origin.replace('https:', 'http:') + path, {
      method,
      headers: { cookie, origin, 'X-Forwarded-Proto': 'https', 'X-Promptdeck': '1', ...headers },
    }),
  )
}

function getCookie(res: Response, name: string) {
  const value = res.headers.getSetCookie().find((v) => v.startsWith(name + '='))!
  expect(value).toContain('HttpOnly')
  expect(value).toContain('Secure')
  expect(value).toContain('SameSite=Lax')
  expect(value).toContain('Path=/')
  return value.split(';')[0]
}

async function start() {
  const res = await request('/auth/google')
  expect(res.status).toBe(303)
  const redirect = new URL(res.headers.get('location')!)
  expect(redirect.origin).toBe(issuer)
  expect(redirect.href).not.toContain('login_hint')
  const params = redirect.searchParams
  expect(params.get('scope')).toBe('openid email')
  expect(params.get('client_id')).toBe(env.GOOGLE_CLIENT_ID)
  expect(params.get('redirect_uri')).toBe(origin + callback)
  expect(params.get('code_challenge_method')).toBe('S256')
  challenge = params.get('code_challenge')!
  claims = {
    email: env.GOOGLE_ALLOWED_EMAIL,
    email_verified: true,
    hd: env.GOOGLE_WORKSPACE_DOMAIN,
    nonce: params.get('nonce'),
  }
  return { cookie: getCookie(res, flowCookie), path: callback + '?code=test&state=' + params.get('state') }
}

test('Incomplete public settings fail closed, and local mode rejects tunnels and foreign hosts', async () => {
  for (const key of Object.keys(env)) expect(() => authConfig({ ...env, [key]: undefined })).toThrow()
  expect(() => authConfig({ ...env, APP_ORIGIN: 'http://example.test' })).toThrow()
  expect(() => authConfig({ ...env, GOOGLE_WORKSPACE_DOMAIN: 'other.test' })).toThrow()
  const local = handler(store, authConfig({}))
  const localURL = 'http://localhost:4317'
  const session = await local(new Request(localURL + '/api/session'))
  expect(await session.json()).toEqual({ authenticated: true, required: false, email: null })
  for (const name of ['X-Forwarded-Host', 'X-Real-IP', 'Forwarded', 'Cf-Connecting-IP']) {
    expect((await local(new Request(localURL + '/api/library', { headers: { [name]: 'proxy' } }))).status).toBe(
      403,
    )
  }
  expect((await local(new Request(origin + '/api/library'))).status).toBe(403)
  expect((await handle(new Request(localURL + '/api/library'))).status).toBe(403)
})

test('Anonymous and forged requests cannot read library data, access attachments or write', async () => {
  const session = await request('/api/session')
  expect(await session.json()).toEqual({ authenticated: false, required: true, email: null })
  for (const [path, method] of [
    ['/api/library', 'GET'],
    ['/media/random', 'GET'],
    ['/media/random', 'HEAD'],
    ['/api/prompts', 'POST'],
    ['/api/categories', 'POST'],
  ]) {
    const res = await request(path, sessionCookie + '=forged', method)
    expect(res.status).toBe(401)
    expect(res.headers.get('cache-control')).toContain('no-store')
  }
  expect((await request('/api/session', '', 'GET', { 'X-Forwarded-Proto': 'http' })).status).toBe(403)
})

test('Callback is browser-bound and single use. Sessions persist, bind to the client and can be revoked.', async () => {
  const { cookie, path } = await start()
  expect((await request(path)).headers.get('location')).toBe('/?auth=error')
  const copied = flowCookie + '=' + new URL(path, origin).searchParams.get('state')
  expect((await request(path, copied)).headers.get('location')).toBe('/?auth=error')
  expect((await request(path + 'x', cookie)).headers.get('location')).toBe('/?auth=error')
  expect(exchanges).toBe(0)
  const beforeLogin = Date.now()
  const result = await request(path, cookie)
  const afterLogin = Date.now()
  expect(result.headers.get('location')).toBe('/')
  const token = getCookie(result, sessionCookie)
  expect(result.headers.getSetCookie().find((v) => v.startsWith(sessionCookie + '='))).toContain('Max-Age=604800;')
  const week = 7 * 24 * 60 * 60 * 1000
  const now = Date.now
  try {
    Date.now = () => beforeLogin + week - 1
    expect((await request('/api/library', token)).status).toBe(200)
    Date.now = () => afterLogin + week
    expect((await request('/api/library', token)).status).toBe(401)
  } finally {
    Date.now = now
  }
  expect((await request(path, cookie)).headers.get('location')).toBe('/?auth=error')
  expect(exchanges).toBe(1)
  store.close()
  store = openLibrary(dir)
  handle = handler(store, authConfig(env), mockGoogle)
  const session = await request('/api/session', token)
  expect(await session.json()).toEqual({ required: true, authenticated: true, email: env.GOOGLE_ALLOWED_EMAIL })
  expect((await request('/api/library', token)).status).toBe(200)
  const otherClient = handler(store, authConfig({ ...env, GOOGLE_CLIENT_ID: 'changed' }))
  expect((await otherClient(new Request(origin + '/api/library', { headers: { cookie: token } }))).status).toBe(
    401,
  )
  expect((await request('/auth/logout', token, 'POST', { origin: 'https://other.test' })).status).toBe(403)
  expect((await request('/auth/logout', token, 'POST', { 'X-Promptdeck': '' })).status).toBe(403)
  expect((await request('/auth/logout', token, 'POST')).status).toBe(200)
  expect((await request('/api/library', token)).status).toBe(401)
})

test('Only a signed, current Google ID token for the exact verified Workspace account is accepted', async () => {
  for (const update of [
    { email: 'other@example.test' },
    { email_verified: false },
    { hd: 'other.test' },
    { hd: undefined },
    { aud: 'wrong-client' },
    { iss: 'https://wrong.test' },
    { nonce: 'wrong' },
    { exp: 1 },
    { sub: '' },
    {},
  ]) {
    const { cookie, path } = await start()
    Object.assign(claims, update)
    corrupt = Object.keys(update).length === 0
    const result = await request(path, cookie)
    expect(result.headers.get('location')).toMatch(/^\/\?auth=(denied|error)$/)
    expect(result.headers.getSetCookie().some((c) => c.startsWith(sessionCookie))).toBe(false)
  }
})
