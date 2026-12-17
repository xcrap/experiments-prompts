import type { Kind } from './library'

export function TypeIcon({ kind }: { kind: Kind | '' }) {
  return (
    <svg
      className="type-glyph"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.45"
      aria-hidden="true"
    >
      {kind === 'Image' ? (
        <>
          <rect x="3" y="3" width="18" height="18" rx="4" />
          <circle cx="9" cy="9" r="1.65" stroke="var(--ink,currentColor)" />
          <path
            d="m3.7 18 4.7-4.1a2 2 0 0 1 2.7.1l1.9 1.8m-1.6-1.5 4-4a2 2 0 0 1 2.9 0l2.7 2.8"
            stroke="var(--ink,currentColor)"
          />
        </>
      ) : kind === 'Video' ? (
        <>
          <rect x="2.5" y="4.3" width="19" height="15.4" rx="4" />
          <path
            d="M10 8.7v6.6l5.5-3.3z"
            stroke="var(--ink,currentColor)"
            fill="var(--ink,currentColor)"
            fillOpacity=".2"
          />
        </>
      ) : kind === 'Text' ? (
        <>
          <path d="m2 18 5-13 5 13m-8.3-4.3h6.6" />
          <path
            d="M14 3.5q3 0 3.8 1.2Q18.6 3.5 22 3.5M14 20.5q3 0 3.8-1.2.8 1.2 4.2 1.2m-4.2-15.8v14.6M16 12h3.6"
            stroke="var(--ink,currentColor)"
          />
        </>
      ) : (
        <>
          <rect x="3" y="3" width="7" height="7" rx="1.7" />
          <rect x="14" y="14" width="7" height="7" rx="1.7" />
          <rect x="3" y="14" width="7" height="7" rx="1.7" />
          <rect
            x="14"
            y="3"
            width="7"
            height="7"
            rx="1.7"
            fill="var(--ink,currentColor)"
            fillOpacity=".25"
            stroke="var(--ink,currentColor)"
          />
        </>
      )}
    </svg>
  )
}
