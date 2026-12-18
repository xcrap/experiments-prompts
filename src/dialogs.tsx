import { TypeIcon } from './TypeIcon'
import { Account } from './Session'
import { useState, useRef, useEffect, type FormEvent } from 'react'
import {
  Check,
  ChevronDown,
  Download,
  Folder,
  ImagePlus,
  Pencil,
  RotateCcw,
  StickyNote,
  Trash2,
  X,
  Paperclip,
} from 'lucide-react'
import {
  kinds,
  colors,
  unique,
  mediaTypes,
  maxUpload,
  type Draft,
  type Prompt,
  type Media,
  type Category,
} from './library'
import { Modal, Model, CopyButton, KindBadge, Select, isVideo, mediaUrl, message, swatch, type Modify } from './ui'

type Close = { close: () => void }
export function Confirm({
  title,
  description,
  action,
  confirm,
  close,
}: Close & {
  title: string
  description: string
  action: string
  confirm: () => void | Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <Modal title={title} close={() => !busy && close()} className="small">
      <div className="dialog-content">
        <p>{description}</p>
        {error && <div role="alert">{error}</div>}
      </div>
      <footer className="modal-actions">
        <button className="secondary" data-focus onClick={close} disabled={busy}>
          Cancel
        </button>
        <button
          className="destructive"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            try {
              await confirm()
            } catch (e) {
              setError(message(e))
              setBusy(false)
            }
          }}
        >
          {action}
        </button>
      </footer>
    </Modal>
  )
}

export function CategoryEditor({
  category,
  modify,
  close,
  saved,
}: Close & {
  category?: Category
  modify: Modify
  saved: (deleted?: boolean) => void
}) {
  const [name, setName] = useState(category?.name || '')
  const [color, setColor] = useState(category?.color || colors[0])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      await modify(category ? 'categories/' + category.id : 'categories', category ? 'PUT' : 'POST', {
        name,
        color,
      })
      saved()
    } catch (e) {
      setError(message(e))
      setBusy(false)
    }
  }
  return (
    <Modal title={category ? 'Edit category' : 'New category'} close={close} className="small">
      <form onSubmit={submit}>
        <div className="dialog-content">
          <label>
            Name
            <input
              required
              data-focus
              placeholder="Category name"
              maxLength={50}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <fieldset>
            <legend>Folder color</legend>
            <div className="color-options">
              {colors.map((c, i) => (
                <button
                  key={c}
                  type="button"
                  aria-label={['Violet', 'Blue', 'Peach', 'Mint', 'Pink', 'Yellow', 'Grey'][i]}
                  aria-pressed={color === c}
                  style={swatch(c)}
                  onClick={() => setColor(c)}
                >
                  {color === c && <Check size={16} />}
                </button>
              ))}
            </div>
          </fieldset>
          {error && <div role="alert">{error}</div>}
        </div>
        <footer className="modal-actions">
          {category && (
            <button
              className="icon-button danger-text left"
              type="button"
              aria-label="Delete category"
              onClick={() => setDeleting(true)}
            >
              <Trash2 size={17} />
            </button>
          )}
          <button className="secondary" type="button" onClick={close}>
            Cancel
          </button>
          <button className="primary" disabled={busy}>
            {category ? 'Save changes' : 'Create category'}
          </button>
        </footer>
      </form>
      {deleting && category && (
        <Confirm
          title="Delete category?"
          action="Delete category"
          description="Your prompts will stay in the library without this category."
          close={() => setDeleting(false)}
          confirm={async () => {
            await modify('categories/' + category.id, 'DELETE')
            saved(true)
          }}
        />
      )}
    </Modal>
  )
}

type Item = { file: File | Media; url: string; video: boolean }
function LabelInput({
  labels,
  setLabels,
  suggestions,
  value,
  change,
}: {
  labels: string[]
  setLabels: (l: string[]) => void
  suggestions: string[]
  value: string
  change: (s: string) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [focus, setFocus] = useState(false)
  const matches = suggestions
    .filter(
      (s) =>
        !labels.some((l) => l.toLowerCase() === s.toLowerCase()) && s.toLowerCase().includes(value.toLowerCase()),
    )
    .slice(0, 5)
  function add(text: string) {
    setLabels(
      unique([
        ...labels,
        ...text
          .split(',')
          .map((s) => s.trim().replace(/^#+/, ''))
          .filter(Boolean),
      ]),
    )
    change('')
  }
  return (
    <div
      className="label-input"
      onFocus={() => setFocus(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocus(false)
      }}
    >
      <label htmlFor="labels">Labels</label>
      <div className="labels control" onClick={() => input.current?.focus()}>
        {labels.map((l) => (
          <button
            className="tag"
            key={l}
            type="button"
            onClick={() => setLabels(labels.filter((v) => v !== l))}
            aria-label={'Remove ' + l}
          >
            {l}
            <X size={12} />
          </button>
        ))}
        <input
          id="labels"
          ref={input}
          placeholder="Add a label…"
          value={value}
          autoComplete="off"
          maxLength={40}
          onChange={(e) => {
            if (e.target.value.includes(',')) add(e.target.value)
            else change(e.target.value)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Enter') {
              e.preventDefault()
              add(value)
            }
            if (e.key === 'Backspace' && !value) setLabels(labels.slice(0, -1))
          }}
        />
      </div>
      {focus && matches.length > 0 && (
        <div className="suggestions">
          {matches.map((s) => (
            <button
              type="button"
              key={s}
              onClick={() => {
                add(s)
                input.current?.focus()
              }}
            >
              #{s}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
const choices: Record<string, string[]> = {
  Text: ['GPT-5', 'Claude Sonnet 4.5', 'Gemini 2.5 Pro', 'DeepSeek'],
  Image: ['Midjourney v7', 'GPT Image 1.5', 'FLUX.1', 'Nano Banana'],
  Video: ['Veo 3.1', 'Runway Gen-4', 'Sora 2', 'Kling'],
}
function ModelInput({ value, change, models }: { value: string; change: (s: string) => void; models: string[] }) {
  const [open, setOpen] = useState(false)
  const matches = models.filter((m) => !value || m.toLowerCase().includes(value.toLowerCase()))
  return (
    <div
      className="model-input"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
    >
      <label htmlFor="model">Model</label>
      <div className="control">
        <input
          id="model"
          autoComplete="off"
          placeholder="Choose or type a model"
          maxLength={100}
          value={value}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(e) => {
            change(e.target.value)
            setOpen(true)
          }}
        />
        <button
          type="button"
          aria-label={value ? 'Clear model' : 'Show models'}
          className="icon-button"
          onClick={() => {
            if (value) change('')
            setOpen(!open || !!value)
          }}
        >
          {value ? <X size={15} /> : <ChevronDown size={16} />}
        </button>
      </div>
      {open && matches.length > 0 && (
        <div className="model-options">
          {matches.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                change(m)
                setOpen(false)
              }}
            >
              <Model name={m} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

interface EditorProps extends Close {
  prompt?: Prompt
  initial: Omit<Draft, 'title' | 'body' | 'notes'>
  categories: Category[]
  labels: string[]
  models: string[]
  modify: Modify
  saved: (kind: Draft['kind']) => void
}
export function Editor({ prompt, categories, initial, labels, models, modify, close, saved }: EditorProps) {
  const [draft, setDraft] = useState<Draft>(prompt || { ...initial, title: '', body: '', notes: '' })
  const [items, setItems] = useState<Item[]>(
    () => prompt?.media.map((file) => ({ file, url: mediaUrl(file), video: isVideo(file) })) || [],
  )
  const [newCategory, setNewCategory] = useState(false)
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [discard, setDiscard] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  const picker = useRef<HTMLInputElement>(null)
  const urls = useRef(new Set<string>())
  useEffect(() => {
    const active = urls.current
    return () => active.forEach((url) => URL.revokeObjectURL(url))
  }, [])
  const cancel = () => {
    if (!busy) {
      if (dirty || label) setDiscard(true)
      else close()
    }
  }
  function update(patch: Partial<Draft>) {
    setDraft((d) => ({ ...d, ...patch }))
    setDirty(true)
  }
  function attach(files: FileList | null) {
    if (!files?.length) return
    if (items.length + files.length > 32) return setError('Use up to 32 attachments.')
    const selected = Array.from(files)
    if (
      selected.some(
        (f) => !mediaTypes.includes(f.type) && !/\.(jpe?g|png|gif|webp|avif|mp4|mov|webm)$/i.test(f.name),
      )
    )
      return setError('Choose a JPEG, PNG, GIF, WebP, AVIF, MP4, WebM or MOV file.')
    const total = [...selected, ...items.map((i) => i.file)].reduce(
      (sum, f) => sum + (f instanceof File ? f.size : 0),
      0,
    )
    if (total > maxUpload) return setError('Upload up to 256 MB at once.')
    const added = selected.map((file) => {
      const url = URL.createObjectURL(file)
      urls.current.add(url)
      return { file, url, video: file.type.startsWith('video/') || /\.(mp4|mov|webm)$/i.test(file.name) }
    })
    setItems([...items, ...added])
    setDirty(true)
    setError('')
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    if (!draft.body.trim() && !items.length) return setError('Add prompt text or at least one attachment.')
    const form = new FormData()
    const value = label.trim().replace(/^#+/, '')
    form.set(
      'prompt',
      JSON.stringify({
        title: draft.title,
        body: draft.body,
        notes: draft.notes,
        model: draft.model,
        kind: draft.kind,
        category: draft.category,
        labels: unique(value ? [...draft.labels, value] : draft.labels),
        updated: prompt?.updated,
      }),
    )
    items.forEach((item) => form.append('media', item.file instanceof File ? item.file : item.file.id))
    setBusy(true)
    setError('')
    try {
      await modify(prompt ? 'prompts/' + prompt.id : 'prompts', prompt ? 'PUT' : 'POST', form)
      saved(draft.kind)
    } catch (e) {
      setError(message(e))
      setBusy(false)
    }
  }
  return (
    <Modal title={prompt ? 'Edit prompt' : 'New prompt'} close={cancel} className="editor">
      <form
        onSubmit={submit}
        onPaste={(e) => {
          if (e.clipboardData.files.length) {
            e.preventDefault()
            attach(e.clipboardData.files)
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) {
            e.preventDefault()
            e.currentTarget.requestSubmit()
          }
        }}
      >
        <fieldset disabled={busy} className="dialog-content">
          <div className="writing-pane">
            <div className="draft-text">
              <label>
                <span className="sr-only">Title</span>
                <input
                  maxLength={160}
                  data-focus
                  value={draft.title}
                  placeholder="Untitled prompt"
                  onChange={(e) => update({ title: e.target.value })}
                />
              </label>
              <label>
                <span className="sr-only">Prompt</span>
                <textarea
                  maxLength={200000}
                  placeholder="Write or paste your prompt…"
                  rows={8}
                  value={draft.body}
                  onChange={(e) => update({ body: e.target.value })}
                />
              </label>
              <div className="length" aria-hidden="true">
                {draft.body.length.toLocaleString()} {draft.body.length === 1 ? 'character' : 'characters'}
              </div>
            </div>
            <div className="attachments">
              <input
                ref={picker}
                type="file"
                aria-label="Upload attachments"
                hidden
                multiple
                accept={mediaTypes.join(',')}
                onChange={(e) => {
                  attach(e.target.files)
                  e.target.value = ''
                }}
              />
              <button
                type="button"
                className={'drop' + (dragging ? ' over' : '')}
                onClick={() => picker.current?.click()}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragging(false)
                  attach(e.dataTransfer.files)
                }}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
              >
                <ImagePlus size={20} />
                <span>
                  <strong>Attach images or videos</strong> or drop them here
                </span>
              </button>
              {items.length > 0 && (
                <div className="thumbnails">
                  {items.map((item, i) => (
                    <div className="thumbnail" key={item.url}>
                      <button
                        type="button"
                        className="thumb"
                        title={i ? 'Make cover' : item.file.name}
                        aria-label={i ? 'Make ' + item.file.name + ' the cover' : 'Cover ' + item.file.name}
                        onClick={() => {
                          setItems([item, ...items.filter((v) => v !== item)])
                          setDirty(true)
                        }}
                      >
                        {item.video ? (
                          <video muted playsInline src={item.url + '#t=0.1'} />
                        ) : (
                          <img alt="" src={item.url} />
                        )}
                        {i === 0 && <small>Cover</small>}
                      </button>
                      <button
                        type="button"
                        className="remove-file"
                        aria-label={'Remove ' + item.file.name}
                        onClick={() => {
                          if (item.file instanceof File) {
                            URL.revokeObjectURL(item.url)
                            urls.current.delete(item.url)
                          }
                          setItems(items.filter((v) => v !== item))
                          setDirty(true)
                        }}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {items.length > 1 && <small>Select a thumbnail to change the cover.</small>}
            </div>
          </div>
          <div className="details-pane">
            <div className="kind-select">
              <div>Prompt type</div>
              <div className="segments kinds" role="group" aria-label="Prompt type">
                {kinds.map((k) => {
                  return (
                    <button
                      type="button"
                      key={k}
                      aria-pressed={draft.kind === k}
                      onClick={() => update({ kind: k })}
                    >
                      <TypeIcon kind={k} />
                      {k}
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="fields">
              <ModelInput
                models={unique([...choices[draft.kind], ...models])}
                value={draft.model}
                change={(model) => update({ model })}
              />
              <div className="category-input">
                <label>Category</label>
                <Select
                  value={draft.category || ''}
                  label="Category"
                  change={(v) => {
                    if (v === 'new') setNewCategory(true)
                    else update({ category: v || null })
                  }}
                >
                  <option value="">Uncategorized</option>
                  {categories.map((c) => (
                    <option value={c.id} key={c.id}>
                      {c.name}
                    </option>
                  ))}
                  <option value="new">+ New category</option>
                </Select>
              </div>
            </div>
            <LabelInput
              labels={draft.labels}
              setLabels={(labels) => update({ labels })}
              suggestions={labels}
              value={label}
              change={setLabel}
            />
            <label>
              Notes
              <textarea
                rows={3}
                maxLength={200000}
                placeholder="Settings, variations, results…"
                value={draft.notes}
                onChange={(e) => update({ notes: e.target.value })}
              />
            </label>
          </div>
        </fieldset>
        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        <footer className="modal-actions">
          <button type="button" className="secondary" disabled={busy} onClick={cancel}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={busy}>
            {busy ? 'Saving…' : prompt ? 'Save changes' : 'Save prompt'}
          </button>
        </footer>
      </form>
      {newCategory && (
        <CategoryEditor
          modify={async (...args) => {
            const next = await modify(...args)
            update({ category: next.categories.at(-1)!.id })
            return next
          }}
          saved={() => setNewCategory(false)}
          close={() => setNewCategory(false)}
        />
      )}
      {discard && (
        <Confirm
          title="Discard changes?"
          action="Discard"
          description="Your changes to this prompt have not been saved."
          close={() => setDiscard(false)}
          confirm={close}
        />
      )}
    </Modal>
  )
}

export function Viewer({
  prompt: p,
  category,
  close,
  edit,
  restore,
}: Close & {
  prompt: Prompt
  category?: Category
  edit: () => void
  restore: () => void
}) {
  const [index, setIndex] = useState(0)
  const [failed, setFailed] = useState('')
  const m = p.media[index]
  return (
    <Modal title={p.title} className="viewer" close={close}>
      <div className="dialog-content">
        {m && (
          <div>
            <div className="stage">
              {failed === m.id ? (
                <p>Preview unavailable. Download the file to open it.</p>
              ) : isVideo(m) ? (
                <video key={m.id} controls playsInline src={mediaUrl(m)} onError={() => setFailed(m.id)} />
              ) : (
                <img key={m.id} src={mediaUrl(m)} alt={m.name} onError={() => setFailed(m.id)} />
              )}
            </div>
            <div className="file-name">
              <Paperclip size={14} />
              <span className="ellipsis">{m.name}</span>
              <a
                className="icon-button"
                href={mediaUrl(m)}
                download={m.name}
                title="Download"
                aria-label="Download"
              >
                <Download size={16} />
              </a>
            </div>
            {p.media.length > 1 && (
              <div className="thumbnails">
                {p.media.map((file, i) => (
                  <button
                    type="button"
                    className="thumb"
                    key={file.id}
                    aria-label={file.name}
                    aria-pressed={i === index}
                    onClick={() => setIndex(i)}
                  >
                    {isVideo(file) ? (
                      <video muted playsInline src={mediaUrl(file) + '#t=0.1'} />
                    ) : (
                      <img alt="" src={mediaUrl(file)} />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <div className="metadata">
          <KindBadge kind={p.kind} />
          <Model name={p.model} />
          {category && (
            <span>
              <Folder size={15} color={category.color} />
              {category.name}
            </span>
          )}
        </div>
        {p.body && <p className="full-prompt">{p.body}</p>}
        {p.notes && (
          <section className="prompt-notes">
            <h2>
              <StickyNote size={15} aria-hidden="true" />
              Notes
            </h2>
            <p>{p.notes}</p>
          </section>
        )}
        {!!p.labels.length && (
          <div className="labels">
            {p.labels.map((l) => (
              <span className="tag" key={l}>
                #{l}
              </span>
            ))}
          </div>
        )}
      </div>
      <footer className="modal-actions">
        <small className="left">
          Edited{' '}
          {new Date(p.updated).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
        </small>
        {p.trashed ? (
          <button className="secondary" onClick={restore}>
            <RotateCcw size={15} />
            Restore
          </button>
        ) : (
          <button className="secondary" onClick={edit}>
            <Pencil size={15} />
            Edit
          </button>
        )}
        <CopyButton text={p.body} full />
      </footer>
    </Modal>
  )
}

export function Settings({ close, email }: Close & { email: string | null }) {
  return (
    <Modal title="Settings" close={close} className="small">
      <div className="dialog-content settings">
        {email ? (
          <Account email={email} />
        ) : (
          <section>
            <h2>Local library</h2>
            <p>
              Prompts and media are stored on this computer. To back up the library, stop the server and copy the
              entire data folder.
            </p>
          </section>
        )}
        <section>
          <h2>Keyboard shortcuts</h2>
          <p>
            Search prompts <kbd>/</kbd>
          </p>
          <p>
            New prompt <kbd>N</kbd>
          </p>
          <p>
            Save prompt <kbd>{/Mac/.test(navigator.platform) ? '⌘' : 'Ctrl'} Enter</kbd>
          </p>
        </section>
      </div>
    </Modal>
  )
}
