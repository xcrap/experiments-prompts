import { useState, useEffect, useRef, type CSSProperties } from 'react'
import { ArrowDown, ArrowUp, CornerDownLeft } from 'lucide-react'
import { kinds, type Kind } from './library'
import { TypeIcon } from './TypeIcon'
import './dial.css'

const width = 594
const size = 320
const compactWidth = 438
const compactHeight = 350
const center = size / 2
const radius = 147
const rad = Math.PI / 180

function point(angle: number, r: number) {
  return [center + r * Math.cos(angle * rad), center + r * Math.sin(angle * rad)]
}

// Round both the inner and outer corners of an annular sector.
function sector(start: number, end: number, inner: number, outer: number, corner: number) {
  const outside = corner / outer / rad
  const inside = corner / inner / rad
  const large = Number(end - start > 180)
  return `M${point(start + outside, outer)}
    A${outer} ${outer} 0 ${large} 1 ${point(end - outside, outer)}
    Q${point(end, outer)} ${point(end, outer - corner)}
    L${point(end, inner + corner)}
    Q${point(end, inner)} ${point(end - inside, inner)}
    A${inner} ${inner} 0 ${large} 0 ${point(start + inside, inner)}
    Q${point(start, inner)} ${point(start, inner + corner)}
    L${point(start, outer - corner)}
    Q${point(start, outer)} ${point(start + outside, outer)}Z`
}

const ring = sector(-56, 236, 90, 145, 9)
const tab = sector(-18, 18, 89, radius, 7)

// The SVG and the HTML buttons share a coordinate system. Leave the knob
// along its radius and meet the button perpendicular to its left edge.
const choices = kinds.map((kind, i) => {
  const angle = (i - 1) * 38
  const [iconX, iconY] = point(angle, 117)
  const [rimX, rimY] = point(angle, radius - 0.5)
  const offset = (compactWidth - size) / 2
  const [bendX, bendY] = point(angle, radius + 46)
  const column = ((i + 0.5) * compactWidth) / kinds.length
  const x = angle === 0 ? 380 : 350
  const y = point(angle, 169)[1]
  return {
    kind,
    angle,
    path: `M${rimX} ${rimY} C${point(angle, radius + 21)} ${x - 32} ${y} ${x + 1} ${y}`,
    // In the compact layout, transpose the dial so it points down into three columns.
    compactPath: `M${rimY + offset} ${rimX} C${bendY + offset} ${bendX} ${column} ${compactHeight - 29} ${column} ${compactHeight + 1}`,
    icon: {
      '--bearing': angle + 'deg',
      '--x': (iconX / size) * 100 + '%',
      '--y': (iconY / size) * 100 + '%',
    } as CSSProperties,
    button: { '--x': (x / width) * 100 + '%', '--y': (y / size) * 100 + '%' } as CSSProperties,
  }
})

function Rim({ id }: { id: string }) {
  return (
    <svg className="rim" viewBox="0 0 320 320" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={id + '-edge'} x2="25%" y2="100%">
          <stop stopColor="#ffffff40" />
          <stop offset=".58" stopColor="#ffffff0b" />
          <stop offset="1" stopColor="#ffffff15" />
        </linearGradient>
        <linearGradient id={id + '-body'} x1="20%" y1="0%" x2="76%" y2="95%">
          <stop stopColor="#404045" />
          <stop offset=".58" stopColor="#333339" />
          <stop offset="1" stopColor="#29292f" />
        </linearGradient>
        <linearGradient id={id + '-glass'} x1="0%" y1="0%" x2="96%" y2="85%">
          <stop stopColor="#62616c" />
          <stop offset=".58" stopColor="#484850" />
          <stop offset="1" stopColor="#414148" />
        </linearGradient>
        <pattern id={id + '-grain'} width="4" height="4" patternUnits="userSpaceOnUse">
          <path d="M-1 1L1 -1M0 4L4 0M3 5L5 3" stroke="#fff" strokeOpacity=".095" strokeWidth=".85" />
        </pattern>
        <clipPath id={id + '-window'}>
          <path className="turn" d={tab} />
        </clipPath>
      </defs>
      <path d={ring} fill={`url(#${id}-body)`} stroke={`url(#${id}-edge)`} />
      <g className="ticks">
        {Array.from({ length: 41 }, (_, i) => {
          const a = 68 + i * 4
          const major = i % 5 === 0
          return (
            <path
              key={i}
              d={`M${point(a, major ? 113 : 116)}L${point(a, major ? 123 : 120)}`}
              stroke={major ? '#ffffff55' : '#ffffff30'}
              strokeLinecap="round"
            />
          )
        })}
      </g>
      <g className="turn selector">
        <path d={tab} fill={`url(#${id}-glass)`} stroke="#ffffff30" />
        <path
          d={`M${point(-13, radius)}A${radius} ${radius} 0 0 1 ${point(13, radius)}`}
          stroke="#ddcdf8"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </g>
      <rect width="320" height="320" clipPath={`url(#${id}-window)`} fill={`url(#${id}-grain)`} />
    </svg>
  )
}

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
  const drag = useRef<{ x: number; y: number } | null>(null)
  const turned = useRef(false)
  const active = choices[kinds.indexOf(selected)]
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
      if (['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault()
        move(e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 1)
        root.current?.querySelector<HTMLButtonElement>('.cap')?.focus({ preventScroll: true })
      } else if (e.key === 'Enter' && (target === document.body || root.current?.contains(target))) {
        e.preventDefault()
        create(selected)
      }
    }
    window.addEventListener('keydown', navigate)
    return () => window.removeEventListener('keydown', navigate)
  })
  return (
    <div ref={root} className="composer" role="group" aria-label="Create a prompt">
      <div className="mechanism" style={{ '--position': active.angle + 'deg' } as CSSProperties}>
        <svg className="connection" viewBox={`0 0 ${width} ${size}`} fill="none" aria-hidden="true">
          <g className="turn" style={{ transformOrigin: `${center}px ${center}px` }}>
            <path
              key={selected}
              transform={`rotate(${-active.angle} ${center} ${center})`}
              d={active.path}
              pathLength="1"
            />
          </g>
        </svg>
        <svg
          className="connection compact"
          viewBox={`0 0 ${compactWidth} ${compactHeight}`}
          fill="none"
          aria-hidden="true"
        >
          <g className="turn" style={{ transformOrigin: `${compactWidth / 2}px ${center}px` }}>
            <path
              key={selected}
              transform={`rotate(${active.angle - 90} ${compactWidth / 2} ${center})`}
              d={active.compactPath}
              pathLength="1"
            />
          </g>
        </svg>
        <div className="dial">
          <Rim id={prefix} />
          <button
            className="cap"
            type="button"
            aria-label={'Create ' + selected.toLowerCase() + ' prompt'}
            data-focus={modal || undefined}
            onPointerDown={(e) => {
              if (e.button !== 0 || !e.isPrimary) return
              turned.current = false
              drag.current = { x: e.clientX, y: e.clientY }
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerMove={(e) => {
              const start = drag.current
              if (!start || !e.currentTarget.hasPointerCapture(e.pointerId)) return
              const dx = e.clientX - start.x
              const dy = e.clientY - start.y
              const distance = Math.abs(dx) > Math.abs(dy) ? dx : dy
              if (Math.abs(distance) > 8) turned.current = true
              const steps = Math.trunc(distance / 22)
              if (!steps) return
              setSelected(
                (current) => kinds[Math.max(0, Math.min(kinds.length - 1, kinds.indexOf(current) + steps))],
              )
              drag.current = { x: e.clientX, y: e.clientY }
            }}
            onLostPointerCapture={() => {
              drag.current = null
            }}
            onClick={(e) => {
              if (!turned.current || !e.detail) create(selected)
              turned.current = false
            }}
          >
            <span className="index-mark turn" />
            <svg className="face" viewBox="0 0 160 160" aria-hidden="true">
              <defs>
                <linearGradient id={prefix + '-enamel'} x1="15%" x2="85%" y2="100%">
                  <stop stopColor="#dedee2" />
                  <stop offset=".68" stopColor="#f4f4f7" />
                  <stop offset="1" stopColor="#e9e9ec" />
                </linearGradient>
              </defs>
              <circle cx="80" cy="80" r="61.5" fill="#37373d" />
              <circle cx="80" cy="80" r="60" fill="#fafafa" />
              <circle cx="80" cy="80" r="57" fill="#a2a2a8" />
              <circle cx="80" cy="80" r="56" fill="white" />
              <circle cx="80" cy="80" r="54.7" fill={`url(#${prefix}-enamel)`} />
            </svg>
            <span className="plus-mark" />
          </button>
          {choices.map(({ kind, icon }) => (
            <button
              key={kind}
              className="dial-type"
              aria-label={'New ' + kind.toLowerCase() + ' prompt'}
              style={icon}
              data-active={kind === selected}
              onMouseEnter={() => setSelected(kind)}
              onFocus={() => setSelected(kind)}
              onClick={() => create(kind)}
            >
              <TypeIcon kind={kind} />
            </button>
          ))}
        </div>
        <div className="targets">
          {choices.map(({ kind, button }) => (
            <button
              key={kind}
              className="target"
              aria-label={kind + ' prompt'}
              style={button}
              data-active={selected === kind}
              onMouseEnter={() => setSelected(kind)}
              onFocus={() => setSelected(kind)}
              onClick={() => create(kind)}
            >
              <TypeIcon kind={kind} />
              <span>
                {kind}
                <span className="suffix"> prompt</span>
              </span>
              <CornerDownLeft size={16} aria-hidden="true" />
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
