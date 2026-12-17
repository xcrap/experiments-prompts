import { useState, useEffect, useRef, type CSSProperties } from 'react'
import { ArrowDown, ArrowUp, ArrowUpRight, CornerDownLeft, Plus } from 'lucide-react'
import { kinds, type Kind } from './library'
import { TypeIcon } from './TypeIcon'
import './dial.css'

const point = (angle: number, r: number) => {
  const a = (angle * Math.PI) / 180
  return [160 + r * Math.cos(a), 160 + r * Math.sin(a)]
}
function arc(start: number, end: number, r: number) {
  return `M${point(start, r)} A ${r} ${r} 0 ${Number(end - start > 180)} 1 ${point(end, r)}`
}
const positions = [-42, 0, 42]
const cables = [
  'M268 63 H310 Q322 63 327 53 L329 49 Q334 39 346 39 H372',
  'M306 160 H393',
  'M268 257 H310 Q322 257 327 267 L329 271 Q334 281 346 281 H372',
]

export function PromptDial({
  initial,
  create,
  modal = false,
}: {
  initial: Kind
  create: (kind: Kind) => void
  modal?: boolean
}) {
  const [selected, setSelected] = useState(initial)
  const root = useRef<HTMLDivElement>(null)
  const drag = useRef<number | null>(null)
  const turned = useRef(false)
  const index = kinds.indexOf(selected)
  const prefix = modal ? 'picker' : 'empty'
  const move = (step: number) =>
    setSelected((current) => kinds[(kinds.indexOf(current) + step + kinds.length) % kinds.length])
  useEffect(() => {
    function navigate(e: KeyboardEvent) {
      if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing || e.defaultPrevented) return
      const target = e.target as HTMLElement
      if (target.matches('input,textarea,select') || document.querySelector('.popup-panel')) return
      if (!modal && document.querySelector('dialog[open]')) return
      if (!root.current?.contains(target) && target !== document.body && !target.matches('.quick-types button'))
        return
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        move(e.key === 'ArrowUp' ? -1 : 1)
        root.current?.querySelector<HTMLButtonElement>('.cap')?.focus({ preventScroll: true })
      } else if (e.key === 'Enter' && target === document.body) {
        e.preventDefault()
        create(selected)
      }
    }
    window.addEventListener('keydown', navigate)
    return () => window.removeEventListener('keydown', navigate)
  })
  return (
    <div ref={root} className="composer" role="group" aria-label="Create a prompt">
      <div className="mechanism" style={{ '--angle': positions[index] + 'deg' } as CSSProperties}>
        <svg className="connections" viewBox="0 0 606 320" fill="none" aria-hidden="true">
          {cables.map((d, i) => (
            <g key={i} className={index === i ? 'connected' : ''}>
              <path d={d} stroke="currentColor" strokeWidth="1.25" />
              <circle cx={i === 1 ? 393 : 372} cy={[39, 160, 281][i]} r="3" fill="currentColor" />
            </g>
          ))}
        </svg>
        <div className="dial">
          <svg className="rim" viewBox="0 0 320 320" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id={prefix + '-edge'} x1="0%" y1="0%" x2="53%" y2="100%">
                <stop stopColor="#74757b" />
                <stop offset="1" stopColor="#222225" />
              </linearGradient>
              <linearGradient id={prefix + '-body'} x1="20%" y1="0%" x2="82%" y2="100%">
                <stop stopColor="#414145" />
                <stop offset="1" stopColor="#2b2b30" />
              </linearGradient>
              <pattern
                id={prefix + '-hatch'}
                width="4"
                height="4"
                patternTransform="rotate(42)"
                patternUnits="userSpaceOnUse"
              >
                <rect width="1" height="4" fill="#ffffff20" />
              </pattern>
            </defs>
            <circle cx="160" cy="160" r="155" stroke="#ffffff0f" />
            <circle cx="160" cy="160" r="88" stroke="#ffffff0b" strokeWidth="2" />
            <path d={arc(-67, 247, 118)} stroke={`url(#${prefix}-edge)`} strokeWidth="55" />
            <path d={arc(-67, 247, 118)} stroke={`url(#${prefix}-body)`} strokeWidth="53" />
            {Array.from({ length: 52 }, (_, i) => {
              const a = 70 + i * 3.35
              const [x, y] = point(a, 133)
              const [xx, yy] = point(a, i % 5 === 0 ? 122 : 128)
              return (
                <line
                  key={i}
                  x1={x}
                  y1={y}
                  x2={xx}
                  y2={yy}
                  stroke={i % 5 === 0 ? '#adaeb6' : '#74747e'}
                  strokeWidth={i % 5 === 0 ? 1.4 : 1}
                />
              )
            })}
            {positions.map((a) => (
              <path key={a} d={arc(a - 20.6, a + 20.6, 118)} stroke="#0000002a" strokeWidth="53" />
            ))}
            <g className="selector">
              <path d={arc(-20.5, 20.5, 118)} stroke="#b899eb" opacity=".19" strokeWidth="56" />
              <path d={arc(-20.5, 20.5, 118)} stroke={`url(#${prefix}-hatch)`} strokeWidth="54" />
              <path d={arc(-20.5, 20.5, 145)} stroke="#d7beff" strokeWidth="1.6" />
              <circle className="pin" cx="305" cy="160" r="3" fill="#e0cfff" />
            </g>
          </svg>
          <div className="bezel" />
          <button
            className="cap"
            type="button"
            aria-label={'Create ' + selected.toLowerCase() + ' prompt'}
            data-focus={modal || undefined}
            onPointerDown={(e) => {
              if (e.button !== 0) return
              turned.current = false
              drag.current = e.clientY
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerMove={(e) => {
              if (drag.current === null || Math.abs(drag.current - e.clientY) < 22) return
              turned.current = true
              move(e.clientY > drag.current ? 1 : -1)
              drag.current = e.clientY
            }}
            onLostPointerCapture={() => {
              drag.current = null
            }}
            onClick={(e) => {
              if (!turned.current || !e.detail) create(selected)
              turned.current = false
            }}
          >
            <Plus strokeWidth={1.5} />
          </button>
          {kinds.map((k, i) => {
            const [x, y] = point(positions[i], 118)
            return (
              <button
                key={k}
                className="dial-type"
                aria-label={'New ' + k.toLowerCase() + ' prompt'}
                style={{ left: x / 3.2 + '%', top: y / 3.2 + '%' }}
                data-active={k === selected}
                onMouseEnter={() => setSelected(k)}
                onFocus={() => setSelected(k)}
                onClick={() => create(k)}
              >
                <TypeIcon kind={k} />
              </button>
            )
          })}
        </div>
        <div className="targets">
          {kinds.map((k) => (
            <button
              key={k}
              className="target"
              data-active={selected === k}
              onMouseEnter={() => setSelected(k)}
              onFocus={() => setSelected(k)}
              onClick={() => create(k)}
            >
              <TypeIcon kind={k} />
              {k} prompt
              <ArrowUpRight size={17} />
            </button>
          ))}
        </div>
      </div>
      <div className="dial-keys" aria-hidden="true">
        <kbd>
          <ArrowUp size={12} />
        </kbd>
        <kbd>
          <ArrowDown size={12} />
        </kbd>
        Choose type
        <kbd>
          <CornerDownLeft size={12} />
        </kbd>
        Create
      </div>
    </div>
  )
}
