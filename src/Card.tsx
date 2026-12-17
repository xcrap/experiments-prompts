import { useState } from 'react'
import { Ellipsis, Star, Trash2, Pencil, Play, RotateCcw, Paperclip, Download } from 'lucide-react'
import { CopyButton, KindBadge, Model, Popup, isVideo, mediaUrl } from './ui'
import type { Prompt } from './library'

interface Props {
  prompt: Prompt
  open: () => void
  edit: () => void
  favorite: () => void
  trash: () => void
  remove: () => void
}

export function Card({ prompt: p, open, edit, favorite, trash, remove }: Props) {
  const cover = p.media[0]
  const [duration, setDuration] = useState(0)
  const [failed, setFailed] = useState('')
  const video = cover && isVideo(cover)
  const note = !cover || failed === cover.id
  const more = (
    <Popup className="icon-button" trigger={<Ellipsis size={19} />} label={'Options for ' + p.title}>
      {(close) => (
        <>
          {p.trashed ? (
            <>
              <button
                onClick={() => {
                  close()
                  trash()
                }}
              >
                <RotateCcw />
                Restore
              </button>
              <button
                className="danger-text"
                onClick={() => {
                  close()
                  remove()
                }}
              >
                <Trash2 />
                Delete forever
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => {
                  close()
                  edit()
                }}
              >
                <Pencil />
                Edit prompt
              </button>
              <button
                onClick={() => {
                  close()
                  favorite()
                }}
              >
                <Star />
                {p.favorite ? 'Unfavorite' : 'Add to favorites'}
              </button>
              {cover && (
                <a href={mediaUrl(cover)} download={cover.name} onClick={close}>
                  <Download />
                  Download {video ? 'video' : 'image'}
                </a>
              )}
              <div className="rule" />
              <button
                className="danger-text"
                onClick={() => {
                  close()
                  trash()
                }}
              >
                <Trash2 />
                Move to Trash
              </button>
            </>
          )}
        </>
      )}
    </Popup>
  )
  return (
    <article className={note ? 'card note' : 'card'}>
      <div className="preview">
        {note ? null : video ? (
          <video
            key={cover.id}
            aria-hidden="true"
            muted
            playsInline
            src={mediaUrl(cover) + '#t=0.1'}
            preload="metadata"
            onLoadedMetadata={(e) => setDuration(Math.round(e.currentTarget.duration))}
            onError={() => setFailed(cover.id)}
          />
        ) : (
          <img loading="lazy" src={mediaUrl(cover)} alt="" onError={() => setFailed(cover.id)} />
        )}
        <KindBadge kind={p.kind} />
        {video && failed !== cover.id && (
          <>
            <span className="play">
              <Play size={16} fill="currentColor" />
            </span>
            {Number.isFinite(duration) && duration > 0 && (
              <span className="duration">
                {Math.floor(duration / 60)}:{String(duration % 60).padStart(2, '0')}
              </span>
            )}
          </>
        )}
        {p.media.length > 1 && (
          <span className="attachments-count">
            <Paperclip size={13} />
            {p.media.length}
          </span>
        )}
      </div>
      <div className="card-body">
        <h2 className="ellipsis">
          <button className="open-card" onClick={open} title={p.title}>
            {p.title}
          </button>
        </h2>
        <p>{p.body || p.media.map((m) => m.name).join(', ')}</p>
      </div>
      {p.labels.length > 0 && (
        <div className="note-labels">
          {p.labels.slice(0, 3).map((l) => (
            <span className="ellipsis" key={l}>
              #{l}
            </span>
          ))}
        </div>
      )}
      <div className="card-foot">
        {p.model ? (
          <Model name={p.model} />
        ) : (
          <time className="model" dateTime={new Date(p.updated).toISOString()}>
            {new Date(p.updated).toLocaleDateString(undefined, {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })}
          </time>
        )}
        <div className="actions">
          {p.trashed ? (
            <button className="icon-button" title="Restore" aria-label="Restore" onClick={trash}>
              <RotateCcw size={17} />
            </button>
          ) : (
            <button
              type="button"
              aria-label={(p.favorite ? 'Unfavorite ' : 'Favorite ') + p.title}
              aria-pressed={p.favorite}
              className="icon-button favorite"
              title={p.favorite ? 'Remove from favorites' : 'Add to favorites'}
              onClick={favorite}
            >
              <Star size={17} fill={p.favorite ? 'currentColor' : 'none'} />
            </button>
          )}
          <CopyButton text={p.body} />
          {more}
        </div>
      </div>
    </article>
  )
}
