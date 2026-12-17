import { useEffect, useState, type ReactNode } from 'react'
import { LogOut, RefreshCw } from 'lucide-react'
import google from '@lobehub/icons-static-svg/icons/google-color.svg'
import logo from './mark.svg'
import { unauthorized } from './ui'
import './session.css'

type Session = { required: boolean; authenticated: boolean; email: string | null }
const signedOut: Session = { required: true, authenticated: false, email: null }

const messages = new Map([
  ['denied', 'This Google account has no access to the library. Choose a different account.'],
  ['error', 'Couldn’t sign in with Google. Try again.'],
  ['expired', 'Your session expired. Sign in again to continue.'],
])

export function SessionGate({ children }: { children: (email: string | null) => ReactNode }) {
  const [session, setSession] = useState<Session | 'error' | null>(null)
  const [reason, setReason] = useState(() => new URLSearchParams(location.search).get('auth'))

  useEffect(() => {
    const controller = new AbortController()
    async function check() {
      try {
        const response = await fetch('/api/session', { cache: 'no-store', signal: controller.signal })
        if (!response.ok) throw Error()
        const status: Session = await response.json()
        if (
          typeof status?.authenticated !== 'boolean' ||
          typeof status.required !== 'boolean' ||
          (status.required && status.authenticated && (typeof status.email !== 'string' || !status.email))
        )
          throw Error()
        if (!controller.signal.aborted) setSession(status)
      } catch {
        if (!controller.signal.aborted) setSession('error')
      }
    }
    function expire() {
      controller.abort()
      setSession(signedOut)
      setReason('expired')
    }
    function restore(e: PageTransitionEvent) {
      if (e.persisted) location.reload()
    }
    check()
    window.addEventListener(unauthorized, expire)
    window.addEventListener('pageshow', restore)
    return () => {
      controller.abort()
      window.removeEventListener(unauthorized, expire)
      window.removeEventListener('pageshow', restore)
    }
  }, [])

  useEffect(() => {
    if (!session || session === 'error' || !session.required || !session.authenticated || !window.BroadcastChannel)
      return
    const channel = new BroadcastChannel('promptdeck')
    channel.onmessage = ({ data }) => {
      if (data === 'logout') {
        setReason(null)
        setSession(signedOut)
      }
    }
    return () => channel.close()
  }, [session])

  if (!session)
    return (
      <div className="session-loading" role="status">
        Opening Promptdeck…
      </div>
    )
  if (session !== 'error' && session.authenticated) return children(session.required ? session.email : null)

  const unavailable = session === 'error'
  const error = unavailable
    ? 'Could not reach the library. Check your connection and try again.'
    : messages.get(reason || '')
  return (
    <main className="sign-in">
      <section aria-labelledby="sign-in-title">
        <div className="sign-in-mark" aria-hidden="true">
          <svg width="112" height="112" viewBox="0 0 112 112" fill="none">
            <circle
              cx="56"
              cy="56"
              r="48"
              stroke="#ffffff48"
              strokeWidth="5"
              pathLength="60"
              strokeDasharray=".2 .8"
            />
            <circle
              cx="56"
              cy="56"
              r="48"
              stroke="#ffffff60"
              strokeWidth="7"
              pathLength="12"
              strokeDasharray=".045 .955"
            />
          </svg>
          <img width="46" height="46" alt="" src={logo} />
        </div>
        <h1 id="sign-in-title">Promptdeck</h1>
        {error ? <p role="alert">{error}</p> : <p>Sign in to open your private library.</p>}
        {unavailable ? (
          <button className="secondary" onClick={() => location.reload()}>
            <RefreshCw size={16} /> Retry
          </button>
        ) : (
          <a className="sign-in-google" href="/auth/google">
            <img width="19" height="19" src={google} alt="" />
            Sign in with Google
          </a>
        )}
      </section>
    </main>
  )
}

export function Account({ email }: { email: string }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function signOut() {
    setFailed(false)
    setBusy(true)
    try {
      const response = await fetch('/auth/logout', { method: 'POST', headers: { 'X-Promptdeck': '1' } })
      if (!response.ok && response.status !== 401) throw Error()
      if (window.BroadcastChannel) {
        const channel = new BroadcastChannel('promptdeck')
        channel.postMessage('logout')
        channel.close()
      }
      location.replace('/')
    } catch {
      setBusy(false)
      setFailed(true)
    }
  }

  return (
    <section>
      <div className="session-account">
        <div>
          <h2>Google account</h2>
          <p>{email}</p>
        </div>
        <button className="secondary" disabled={busy} onClick={signOut}>
          <LogOut size={15} /> {busy ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
      {failed && <div role="alert">Could not sign out. Please try again.</div>}
    </section>
  )
}
