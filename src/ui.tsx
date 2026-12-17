import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type CSSProperties } from 'react'
import { Box, Check, ChevronDown, Copy, X } from 'lucide-react'
import type { Kind, Library, Media } from './library'

import { TypeIcon } from './TypeIcon'
export const unauthorized = 'promptdeck:unauthorized'
export type Modify = (path: string, method: string, data?: object) => Promise<Library>

// Keep large remote saves below reverse proxy request limits. Encoding once
// preserves the same multipart fields and file order as a direct local save.
async function uploadForm(url: string, method: string, data: FormData) {
  const encoded = new Response(data)
  const type = encoded.headers.get('Content-Type')!
  const body = await encoded.blob()
  const id = crypto.randomUUID()
  const size = 8 * 1024 * 1024
  const cancel = () => {
    void fetch('/api/uploads/' + id, {
      method: 'DELETE',
      headers: { 'X-Promptdeck': '1' },
      keepalive: true,
    }).catch(() => {})
  }
  window.addEventListener('pagehide', cancel)
  let saved = false
  try {
    for (let start = 0; start < body.size; start += size) {
      const end = Math.min(start + size, body.size)
      const response = await fetch(url, {
        method,
        headers: {
          'X-Promptdeck': '1',
          'X-Promptdeck-Upload': id,
          'X-Promptdeck-Form': type,
          'X-Promptdeck-Range': `${start}-${end - 1}/${body.size}`,
        },
        body: body.slice(start, end, 'application/octet-stream'),
      })
      if (!response.ok) return response
      if (end === body.size && response.status === 200) {
        saved = true
        return response
      }
      if (response.status !== 202) break
    }
    throw Error('Upload interrupted. Save again.')
  } finally {
    window.removeEventListener('pagehide', cancel)
    if (!saved) cancel()
  }
}

export async function request(path: string, method = 'GET', data?: object): Promise<Library> {
  const url = '/api/' + path
  const chunked =
    data instanceof FormData &&
    location.protocol === 'https:' &&
    data.getAll('media').reduce((size, value) => size + (typeof value === 'string' ? 0 : value.size), 0) >
      64 * 1024 * 1024
  const response = chunked
    ? await uploadForm(url, method, data)
    : await fetch(url, {
        method,
        headers: { 'X-Promptdeck': '1' },
        body: data instanceof FormData ? data : JSON.stringify(data),
      })
  if (!response.ok) {
    if (response.status === 401) window.dispatchEvent(new Event(unauthorized))
    const body = await response.json().catch(() => null)
    throw Error(
      body?.error || (response.status === 413 ? 'Upload up to 256 MB at once.' : 'Unable to reach the library.'),
    )
  }
  return response.json()
}
export const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.')
export const mediaUrl = (m: Media) => '/media/' + m.id
export const isVideo = (m: Media) => m.mime.startsWith('video/')
export const swatch = (color: string) => ({ '--swatch': color }) as CSSProperties

const logos: [RegExp, string][] = [
  [/midjourney/i, 'midjourney'],
  [/claude|anthropic/i, 'claude-color'],
  [/gemini|veo|imagen|nano banana/i, 'gemini-color'],
  [/gpt|openai|dall.e|sora|^o[134]/i, 'openai'],
  [/runway/i, 'runway'],
  [/flux/i, 'flux'],
  [/kling/i, 'kling-color'],
  [/deepseek/i, 'deepseek-color'],
  [/grok/i, 'grok'],
]
export function Model({ name }: { name: string }) {
  const logo = logos.find(([match]) => match.test(name))?.[1]
  return (
    <span className="model" title={name}>
      {logo ? (
        <img alt="" className={logo.endsWith('color') ? '' : 'mono'} src={'/logos/' + logo + '.svg'} />
      ) : (
        <Box size={15} />
      )}
      <span className="ellipsis">{name || 'No model'}</span>
    </span>
  )
}
export function KindBadge({ kind }: { kind: Kind }) {
  return (
    <span className="kind-badge">
      <TypeIcon kind={kind} />
      {kind}
    </span>
  )
}

export function CopyButton({ text, full = false }: { text: string; full?: boolean }) {
  const [state, set] = useState('')
  useEffect(() => {
    if (!state) return
    const t = setTimeout(() => set(''), 1500)
    return () => clearTimeout(t)
  }, [state])
  if (!text) return null
  return (
    <button
      type="button"
      className={full ? 'primary' : 'icon-button'}
      title={state || 'Copy prompt'}
      aria-label={state || 'Copy prompt'}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          set('Copied')
        } catch {
          set('Copy failed')
        }
      }}
    >
      {state === 'Copied' ? <Check size={17} className="success" /> : <Copy size={17} />}
      {full ? (
        state || 'Copy prompt'
      ) : (
        <span aria-live="polite" className={state ? 'copy-feedback' : 'sr-only'}>
          {state}
        </span>
      )}
    </button>
  )
}

export function Modal({
  title,
  children,
  close,
  className = '',
}: {
  title: string
  children: ReactNode
  close: () => void
  className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  const outside = useRef(false)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    dialog.querySelector<HTMLElement>('[data-focus]')?.focus()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      className={className}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onPointerDown={(e) => {
        outside.current = e.target === ref.current
      }}
      onClick={(e) => {
        if (outside.current && e.target === ref.current) close()
      }}
    >
      <div className="modal-surface">
        <header className="modal-head">
          <h1 id={id}>{title}</h1>
          <button className="icon-button" aria-label="Close" type="button" onClick={close}>
            <X size={19} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function Popup({
  trigger,
  label,
  children,
  className = '',
  panel = '',
  align = 'right',
}: {
  trigger: ReactNode
  label: string
  children: (close: () => void) => ReactNode
  className?: string
  panel?: string
  align?: 'right' | 'left'
}) {
  const [open, set] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const id = useId()
  useLayoutEffect(() => {
    if (!open) return
    const anchor = btn.current!,
      el = box.current!
    const place = () => {
      const r = anchor.getBoundingClientRect()
      const left = align === 'left' ? r.left : r.right - el.offsetWidth
      const top =
        r.bottom + el.offsetHeight + 16 > innerHeight && r.top > el.offsetHeight + 10
          ? r.top - el.offsetHeight - 7
          : r.bottom + 7
      el.style.top = Math.max(8, Math.min(innerHeight - el.offsetHeight - 8, top)) + 'px'
      el.style.left = Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, left)) + 'px'
    }
    function dismiss(e: Event) {
      if (!root.current?.contains(e.target as Node)) set(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        set(false)
        anchor.focus()
      }
    }
    place()
    const resize = new ResizeObserver(place)
    resize.observe(el)
    document.addEventListener('keydown', escape)
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      resize.disconnect()
      document.removeEventListener('keydown', escape)
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, align])
  return (
    <div ref={root} className="popup">
      <button
        ref={btn}
        type="button"
        title={label}
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => set(!open)}
        className={className}
      >
        {trigger}
      </button>
      {open && (
        <div ref={box} id={id} className={'popup-panel ' + panel}>
          {children(() => {
            set(false)
            btn.current?.focus()
          })}
        </div>
      )}
    </div>
  )
}

export function Select({
  label,
  children,
  value,
  change,
}: {
  label: string
  children: ReactNode
  value: string
  change: (value: string) => void
}) {
  return (
    <div className="select">
      <select aria-label={label} value={value} onChange={(e) => change(e.target.value)}>
        {children}
      </select>
      <ChevronDown size={15} />
    </div>
  )
}
