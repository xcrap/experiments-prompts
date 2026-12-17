import * as oidc from 'openid-client'
import type { openLibrary } from './library'

type Sessions = ReturnType<typeof openLibrary>['sessions']
export type GoogleFetch = oidc.DiscoveryRequestOptions[typeof oidc.customFetch]
type Flow = { state: string; nonce: string; verifier: string; expires: number }
const flowCookie = '__Host-promptdeck-google'
const sessionCookie = '__Host-promptdeck-session'
const flowSeconds = 600
const sessionSeconds = 7 * 86400
const issuer = new URL('https://accounts.google.com')
const callbackPath = '/auth/google/callback'
const hash = (value: string) => new Bun.CryptoHasher('sha256').update(value).digest('hex')

function setCookie(headers: Headers, name: string, value: string, ttl: number) {
  headers.append('Set-Cookie', `${name}=${value}; Path=/; Max-Age=${ttl}; HttpOnly; Secure; SameSite=Lax`)
}

const noStore = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' }
const denied = (status = 403) =>
  Response.json({ error: status === 401 ? 'Sign in required.' : 'Access denied.' }, { status, headers: noStore })

export function authConfig(env: Record<string, string | undefined>) {
  const { APP_ORIGIN, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_ALLOWED_EMAIL, GOOGLE_WORKSPACE_DOMAIN } = env
  const inputs = [
    APP_ORIGIN,
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    GOOGLE_ALLOWED_EMAIL,
    GOOGLE_WORKSPACE_DOMAIN,
  ]
  if (inputs.every((v) => v === undefined)) return null
  const clientId = GOOGLE_CLIENT_ID?.trim()
  const secret = GOOGLE_CLIENT_SECRET?.trim()
  const email = GOOGLE_ALLOWED_EMAIL?.trim().toLowerCase()
  const domain = GOOGLE_WORKSPACE_DOMAIN?.trim().toLowerCase()
  if (!APP_ORIGIN || !clientId || !secret || !email || !domain) {
    throw new Error(
      'Google sign-in requires APP_ORIGIN, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_ALLOWED_EMAIL and GOOGLE_WORKSPACE_DOMAIN.',
    )
  }
  const origin = new URL(APP_ORIGIN)
  if (origin.protocol !== 'https:' || origin.href !== origin.origin + '/') {
    throw new Error('APP_ORIGIN must be an HTTPS origin without a path.')
  }
  if (!/^[^@\s,]+@[^@\s,]+$/.test(email) || email.split('@')[1] !== domain) {
    throw new Error('Set one allowed Google email in the configured Workspace domain.')
  }
  return { origin, clientId, secret, email, domain }
}

type Config = ReturnType<typeof authConfig>

// The no-config app only accepts direct loopback requests, never a proxy or tunnel.
function localOnly(req: Request, url: URL) {
  const forwarded = Array.from(req.headers.keys()).some((h) =>
    /^(forwarded$|via$|x-forwarded-|x-real-ip$|cf-)/i.test(h),
  )
  const origin = req.headers.get('origin')
  if (forwarded || !['localhost', '127.0.0.1'].includes(url.hostname) || (origin && origin !== url.origin)) {
    return denied()
  }
  if (url.pathname === '/api/session' && req.method === 'GET') {
    return Response.json({ required: false, authenticated: true, email: null }, { headers: noStore })
  }
}

// Returning a response stops the request before any library or media lookup.
export function createGuard(sessions: Sessions, config: Config, fetchGoogle?: GoogleFetch) {
  if (!config) return localOnly
  const { origin, clientId, secret, email, domain } = config
  const callback = new URL(callbackPath, origin)
  const scope = hash(JSON.stringify([origin.origin, clientId, email, domain]))
  const flows = new Map<string, Flow>()
  let discovery: Promise<oidc.Configuration> | undefined
  function google() {
    discovery ??= oidc
      .discovery(issuer, clientId, secret, undefined, {
        timeout: 10,
        [oidc.customFetch]: fetchGoogle,
        execute: [oidc.enableNonRepudiationChecks],
      })
      .catch((error) => {
        discovery = undefined
        throw error
      })
    return discovery
  }

  return async (req: Request, url: URL) => {
    const { method, headers } = req
    const source = headers.get('origin')
    const protocol = headers.get('x-forwarded-proto')
    if (url.host !== origin.host || (protocol && protocol !== 'https') || (source && source !== origin.origin)) {
      return denied()
    }
    if (!['GET', 'HEAD'].includes(method) && (source !== origin.origin || headers.get('x-promptdeck') !== '1')) {
      return denied()
    }
    const cookies = new Bun.CookieMap(headers.get('cookie') || '')
    const session = cookies.get(sessionCookie)
    const tokenHash = session && hash(session)
    const flowId = cookies.get(flowCookie)
    const responseHeaders = new Headers(noStore)
    function redirect(to: string) {
      responseHeaders.set('Location', to)
      return new Response(null, { headers: responseHeaders, status: 303 })
    }

    if (url.pathname === '/auth/google' && method === 'GET') {
      try {
        const nonce = oidc.randomNonce()
        const verifier = oidc.randomPKCECodeVerifier()
        const state = oidc.randomState()
        // The browser binding is never included in the redirect or callback URL.
        const nextId = oidc.randomState()
        const target = oidc.buildAuthorizationUrl(await google(), {
          redirect_uri: callback.href,
          scope: 'openid email',
          state,
          nonce,
          prompt: 'select_account',
          code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
          code_challenge_method: 'S256',
        })
        if (flowId) flows.delete(flowId)
        const now = Date.now()
        for (const [key, flow] of flows) {
          if (flow.expires <= now) flows.delete(key)
        }
        if (flows.size >= 1024) flows.delete(flows.keys().next().value!)
        flows.set(nextId, { state, nonce, verifier, expires: now + flowSeconds * 1000 })
        setCookie(responseHeaders, flowCookie, nextId, flowSeconds)
        return redirect(target.href)
      } catch {
        return redirect('/?auth=error')
      }
    }

    if (url.pathname === callbackPath && method === 'GET') {
      const flow = flowId && flows.get(flowId)
      if (!flowId || !flow || flow.expires <= Date.now() || url.searchParams.get('state') !== flow.state) {
        return redirect('/?auth=error')
      }
      flows.delete(flowId)
      setCookie(responseHeaders, flowCookie, '', 0)
      try {
        const current = new URL(callback)
        current.search = url.search
        const tokens = await oidc.authorizationCodeGrant(await google(), current, {
          expectedState: flow.state,
          expectedNonce: flow.nonce,
          pkceCodeVerifier: flow.verifier,
        })
        const claims = tokens.claims()
        if (
          typeof claims?.sub !== 'string' ||
          !claims.sub ||
          typeof claims.email !== 'string' ||
          claims.email.toLowerCase() !== email ||
          claims.email_verified !== true ||
          claims.hd !== domain
        ) {
          return redirect('/?auth=denied')
        }
        // Discard Google tokens. Only a digest of a fresh opaque session is persisted.
        const token = oidc.randomState()
        if (tokenHash) sessions.revoke(tokenHash)
        sessions.save(hash(token), scope, Date.now() + sessionSeconds * 1000)
        setCookie(responseHeaders, sessionCookie, token, sessionSeconds)
        return redirect('/')
      } catch {
        return redirect('/?auth=error')
      }
    }

    if (url.pathname === '/auth/logout' && method === 'POST') {
      if (tokenHash) sessions.revoke(tokenHash)
      if (flowId) flows.delete(flowId)
      setCookie(responseHeaders, sessionCookie, '', 0)
      setCookie(responseHeaders, flowCookie, '', 0)
      return Response.json({ ok: true }, { headers: responseHeaders })
    }
    const authenticated = !!tokenHash && sessions.valid(tokenHash, scope)
    if (url.pathname === '/api/session' && method === 'GET') {
      return Response.json(
        { required: true, authenticated, email: authenticated ? email : null },
        { headers: noStore },
      )
    }
    if (!authenticated) return denied(401)
  }
}
