import { memo, useId } from 'react'

const lines = Array.from({ length: 31 }, (_, i) => {
  const t = i / 30
  const curl = Math.sin(t * Math.PI)
  return `M-12 ${128 - 40 * t} C${74 - 54 * t} ${151 - 50 * t} ${95 + 60 * t} ${144 - 174 * t} ${184 + 57 * t} ${76 + 60 * t - 30 * curl} S${357 + 35 * t} ${18 + 123 * t - 85 * curl} 440 ${84 + 24 * t}`
})
const palette = ['#c5a0ff', '#81c5dc', '#f8aa83', '#dfa5c9']
export const Artwork = memo(function Artwork({ title, model }: { title: string; model: string }) {
  const id = useId()
  const index = /claude/i.test(model) ? 0 : /gpt/i.test(model) ? 1 : title.length % palette.length
  const color = palette[index]
  return (
    <div className="artwork" style={{ color }} aria-hidden="true">
      <svg viewBox="0 0 420 190" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id={id}>
            {['.15', '.6', '1', '.5', '.97', '.58', '.25'].map((stopOpacity, i) => (
              <stop key={i} offset={i / 6} stopColor={color} stopOpacity={stopOpacity} />
            ))}
          </linearGradient>
        </defs>
        {index % 2 === 0 ? (
          <g fill="none" stroke={`url(#${id})`} strokeWidth=".95" opacity=".85">
            {lines.map((d, i) => (
              <path key={i} d={d} />
            ))}
          </g>
        ) : (
          <g fill="none" stroke={color} strokeWidth=".85" opacity=".72" transform="translate(210 96) rotate(-17)">
            {Array.from({ length: 42 }, (_, i) => {
              const t = (i / 42) * Math.PI * 2
              return (
                <ellipse
                  key={i}
                  cx={Math.cos(t) * 68}
                  cy={Math.sin(t) * 32}
                  rx="51"
                  ry="25"
                  transform={`rotate(${(i * 180) / 42} ${Math.cos(t) * 68} ${Math.sin(t) * 32})`}
                />
              )
            })}
          </g>
        )}
      </svg>
    </div>
  )
})
