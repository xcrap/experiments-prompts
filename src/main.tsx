import { createRoot } from 'react-dom/client'
import { useState, useEffect, useRef } from 'react'
import {
  Plus,
  Search,
  X,
  Menu,
  PanelRight,
  ChevronRight,
  SlidersHorizontal,
  Grid2X2,
  List,
  ArrowDownWideNarrow,
  ChevronDown,
  Check,
  FolderOpen,
  Pencil,
} from 'lucide-react'
import { kinds, unique, type Kind, type Library, type Category, type Prompt } from './library'
import { Modal, Popup, Select, message, request, type Modify } from './ui'
import logo from './mark.svg'
import { SessionGate } from './Session'
import { PromptDial } from './PromptDial'
import { TypeIcon } from './TypeIcon'
import { Sidebar, type View } from './Sidebar'
import { Card } from './Card'
import { CategoryEditor, Editor, Viewer, Settings, Confirm } from './dialogs'
import './styles.css'

type Dialog =
  | { type: 'edit'; prompt?: Prompt; kind?: Kind }
  | { type: 'picker' }
  | { type: 'view' | 'delete'; prompt: Prompt }
  | { type: 'category'; category?: Category }
  | { type: 'settings' }

const sorts = ['Last edited', 'Newest first', 'Oldest first', 'Title A to Z'] as const
const all: View = { section: 'All prompts' }
function App({ email }: { email: string | null }) {
  const [library, setLibrary] = useState<Library | null>(null)
  const [error, setError] = useState('')
  const [view, setView] = useState<View>(all)
  const [layout, setLayout] = useState(localStorage.getItem('layout') || 'grid')
  const [collapsed, setCollapsed] = useState(localStorage.getItem('collapsed') === 'true')
  const [mobile, setMobile] = useState(false)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [query, setQuery] = useState('')
  const [model, setModel] = useState('')
  const [kind, setKind] = useState<Kind | ''>('')
  const [withFiles, setWithFiles] = useState(false)
  const [sort, setSort] = useState<(typeof sorts)[number]>('Last edited')
  const [toast, setToast] = useState<{ text: string; undo?: () => void }>()
  const workspace = useRef<HTMLElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const filters = Number(!!model) + Number(withFiles)
  const clearFilters = () => {
    setModel('')
    setWithFiles(false)
  }
  const go = (next: View) => {
    setView(next)
    setKind('')
    setQuery('')
    clearFilters()
    setMobile(false)
    workspace.current?.scrollTo(0, 0)
  }
  const show = (next: Dialog | null) => {
    setMobile(false)
    setDialog(next)
  }
  const close = () => setDialog(null)
  const create = (kind: Kind) => show({ type: 'edit', kind })
  const notify = (text: string, undo?: () => void) => setToast({ text, undo })
  const modify: Modify = async (...args) => {
    const next = await request(...args)
    setLibrary(next)
    return next
  }
  useEffect(() => {
    request('library')
      .then(setLibrary)
      .catch((e) => setError(message(e)))
    const keydown = (e: KeyboardEvent) => {
      if (e.isComposing || document.querySelector('dialog[open]')) return
      const typing = (e.target as HTMLElement)?.matches('input,textarea,select')
      if ((e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) || (!typing && e.key === '/')) {
        e.preventDefault()
        search.current?.select()
      } else if (e.key === 'n' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault()
        show({ type: 'edit' })
      }
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [])
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(undefined), toast.undo ? 5200 : 2400)
    return () => clearTimeout(id)
  }, [toast])

  const { prompts, categories } = library || { prompts: [], categories: [] }
  const active = prompts.filter((p) => !p.trashed)
  const labels = unique(active.flatMap((p) => p.labels))
  const models = unique(prompts.map((p) => p.model).filter(Boolean))
  const current = categories.find((c) => c.id === view.category)
  const title = current?.name || (view.label && '#' + view.label) || view.section
  const trash = view.section === 'Trash'
  const term = query.trim().toLowerCase()
  const collection = (trash ? prompts.filter((p) => p.trashed) : active).filter((p) => {
    if (view.section === 'Favorites' && !p.favorite) return false
    if (view.section === 'Recent' && p.updated < Date.now() - 7 * 86400000) return false
    if (current && p.category !== current.id) return false
    if (view.label && !p.labels.some((l) => l.toLowerCase() === view.label!.toLowerCase())) return false
    if ((model && p.model.toLowerCase() !== model.toLowerCase()) || (withFiles && !p.media.length)) return false
    return (
      !term ||
      [
        p.title,
        p.body,
        p.notes,
        p.model,
        p.kind,
        ...p.labels.map((l) => '#' + l),
        categories.find((c) => c.id === p.category)?.name,
        ...p.media.map((m) => m.name),
      ]
        .join(' ')
        .toLowerCase()
        .includes(term)
    )
  })
  useEffect(() => {
    workspace.current?.scrollTo(0, 0)
  }, [kind, query, model, withFiles, sort])
  const results = collection
    .filter((p) => !kind || p.kind === kind)
    .sort((a, b) => {
      switch (sort) {
        case 'Title A to Z':
          return a.title.localeCompare(b.title)
        case 'Newest first':
          return b.created - a.created
        case 'Oldest first':
          return a.created - b.created
        default:
          return (b.trashed || b.updated) - (a.trashed || a.updated)
      }
    })
  async function toggleTrash(p: Prompt, move = !p.trashed) {
    try {
      await modify('prompts/' + p.id, 'PATCH', { trash: move })
      notify(move ? 'Moved to Trash' : 'Prompt restored', move ? () => toggleTrash(p, false) : undefined)
    } catch (e) {
      notify(message(e))
    }
  }
  const sidebar = (
    <Sidebar
      active={active}
      labels={labels}
      categories={categories}
      view={view}
      go={go}
      onCategory={(category) => show({ type: 'category', category })}
      onSettings={() => show({ type: 'settings' })}
      mobile={mobile}
      toggle={() => setMobile(false)}
    />
  )
  return (
    <div className={'app' + (collapsed ? ' collapsed' : '')}>
      {!collapsed && !mobile && sidebar}
      {mobile && (
        <Modal title="Navigation" className="drawer" close={() => setMobile(false)}>
          {sidebar}
        </Modal>
      )}
      <header className="top">
        <div className="brand">
          <img src={logo} width="34" height="34" alt="" />
          <span>Promptdeck</span>
          <ChevronRight className="crumb" size={15} />
          <div className="heading">
            <h1 title={title} className="ellipsis">
              {title}
            </h1>
            {current && (
              <button
                className="icon-button"
                aria-label="Edit category"
                onClick={() => show({ type: 'category', category: current })}
              >
                <Pencil size={14} />
              </button>
            )}
          </div>
        </div>
        <div className="search">
          <Search size={18} />
          <input
            ref={search}
            type="search"
            aria-label="Search prompts"
            placeholder="Search prompts…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setQuery('')
                search.current?.blur()
              }
            }}
          />
          {query ? (
            <button className="icon-button" aria-label="Clear search" onClick={() => setQuery('')}>
              <X size={15} />
            </button>
          ) : (
            <kbd>{/Mac|iPad|iPhone/.test(navigator.platform) ? '⌘' : 'Ctrl'} K</kbd>
          )}
        </div>
        <div className="header-controls">
          <div className="create-set">
            <button className="create" title="New prompt (N)" onClick={() => show({ type: 'edit' })}>
              <Plus size={17} />
              New prompt
            </button>
            <button
              className="choose-type"
              aria-label="Choose prompt type"
              title="Choose prompt type"
              onClick={() => show({ type: 'picker' })}
            >
              <ChevronDown size={14} />
            </button>
          </div>
          <button
            className="icon-button toggle-nav"
            aria-label={collapsed ? 'Show sidebar' : 'Hide sidebar'}
            title={collapsed ? 'Show sidebar' : 'Hide sidebar'}
            onClick={() => {
              setCollapsed(!collapsed)
              localStorage.setItem('collapsed', String(!collapsed))
            }}
          >
            <PanelRight size={19} />
          </button>
          <button className="icon-button mobile-nav" aria-label="Show navigation" onClick={() => setMobile(true)}>
            <Menu size={21} />
          </button>
        </div>
      </header>
      <main ref={workspace}>
        <section className="content" aria-label="Prompts">
          <div className="toolbar">
            <div className="quick-types" role="group" aria-label="Filter by prompt type">
              {(['', ...kinds] as const).map((type) => {
                const count = type ? collection.filter((p) => p.kind === type).length : collection.length
                return (
                  <button
                    key={type || 'all'}
                    aria-pressed={kind === type}
                    aria-label={type || 'All'}
                    onClick={() => setKind(type)}
                  >
                    <TypeIcon kind={type} />
                    {type || 'All'}
                    {collection.length > 0 && <span className="type-count">{count}</span>}
                  </button>
                )
              })}
            </div>
            <div className="tools">
              <Popup
                label="Filters"
                className={'tool filter' + (filters ? ' selected' : '')}
                panel="filter-panel"
                trigger={
                  <>
                    <SlidersHorizontal size={16} />
                    <span className="tool-label">Filters</span>
                    {filters > 0 && <span>{filters}</span>}
                  </>
                }
              >
                {() => (
                  <>
                    <header>
                      Filters
                      <button className="link" onClick={clearFilters}>
                        Reset
                      </button>
                    </header>
                    <span>Model</span>
                    <Select label="Filter by model" value={model} change={setModel}>
                      <option value="">All models</option>
                      {models.map((m) => (
                        <option key={m}>{m}</option>
                      ))}
                    </Select>
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={withFiles}
                        onChange={(e) => setWithFiles(e.target.checked)}
                      />
                      With attachments
                    </label>
                  </>
                )}
              </Popup>
              <Popup
                label="Sort prompts"
                className="tool sort"
                trigger={
                  <>
                    <ArrowDownWideNarrow size={17} />
                    <span className="tool-label">{sort}</span>
                    <ChevronDown size={14} />
                  </>
                }
              >
                {(done) =>
                  sorts.map((s) => (
                    <button
                      key={s}
                      onClick={() => {
                        setSort(s)
                        done()
                      }}
                    >
                      {s}
                      {s === sort && <Check className="push" />}
                    </button>
                  ))
                }
              </Popup>
              <div className="segments layouts">
                {(['grid', 'list'] as const).map((mode) => {
                  const Icon = mode === 'grid' ? Grid2X2 : List
                  return (
                    <button
                      key={mode}
                      title={mode === 'grid' ? 'Grid view' : 'List view'}
                      aria-label={mode === 'grid' ? 'Grid view' : 'List view'}
                      aria-pressed={layout === mode}
                      onClick={() => {
                        setLayout(mode)
                        localStorage.setItem('layout', mode)
                      }}
                    >
                      <Icon size={17} />
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
          {(current || view.label || view.section !== 'All prompts') && (
            <div className="mobile-context">
              <button className="tag" onClick={() => go(all)}>
                <span className="ellipsis">{title}</span>
                <X size={13} />
              </button>
              {current && (
                <button
                  className="icon-button"
                  aria-label="Edit category"
                  onClick={() => show({ type: 'category', category: current })}
                >
                  <Pencil size={14} />
                </button>
              )}
            </div>
          )}
          {view.section === 'Recent' && <p className="hint">Prompts edited in the past seven days</p>}
          {filters > 0 && (
            <div className="active-filters">
              {model && (
                <button className="tag" onClick={() => setModel('')}>
                  {model}
                  <X size={12} />
                </button>
              )}
              {withFiles && (
                <button className="tag" onClick={() => setWithFiles(false)}>
                  With attachments
                  <X size={12} />
                </button>
              )}
            </div>
          )}
          <span className="sr-only" role="status">
            {results.length} prompts
          </span>
          {!!results.length ? (
            <div className={'cards ' + layout}>
              {results.map((p) => (
                <Card
                  key={p.id}
                  prompt={p}
                  open={() => show({ type: 'view', prompt: p })}
                  edit={() => show({ type: 'edit', prompt: p })}
                  remove={() => show({ type: 'delete', prompt: p })}
                  favorite={() =>
                    modify('prompts/' + p.id, 'PATCH', { favorite: !p.favorite }).catch((e) => notify(message(e)))
                  }
                  trash={() => toggleTrash(p)}
                />
              ))}
            </div>
          ) : library && !error && !term && !filters && !trash && view.section !== 'Favorites' ? (
            <div className="blank-library">
              <h2>
                {kind
                  ? 'No ' + kind.toLowerCase() + ' prompts here yet'
                  : active.length
                    ? 'No prompts here yet'
                    : 'Create your first prompt'}
              </h2>
              <PromptDial key={kind} initial={kind || 'Text'} create={create} />
            </div>
          ) : (
            <div className="empty">
              <FolderOpen size={36} />
              <h2>
                {error ||
                  (!library
                    ? 'Loading…'
                    : term || filters || kind
                      ? 'No matching prompts'
                      : trash
                        ? 'Trash is empty'
                        : view.section === 'Favorites'
                          ? 'No favorites yet'
                          : 'No prompts yet')}
              </h2>
              {error ? (
                <button className="secondary" onClick={() => location.reload()}>
                  Retry
                </button>
              ) : (
                !!library &&
                (filters || term || kind ? (
                  <button className="secondary" onClick={() => go(view)}>
                    Clear search and filters
                  </button>
                ) : view.section === 'Favorites' ? (
                  <p>Star a prompt to keep it here.</p>
                ) : null)
              )}
            </div>
          )}
        </section>
      </main>
      {dialog?.type === 'picker' && (
        <Modal title="New prompt" className="dial-picker" close={close}>
          <PromptDial initial={kind || 'Text'} create={create} modal />
        </Modal>
      )}
      {dialog?.type === 'edit' && (
        <Editor
          prompt={dialog.prompt}
          categories={categories}
          labels={labels}
          models={models}
          modify={modify}
          close={close}
          initial={{
            category: current?.id || null,
            labels: view.label ? [view.label] : [],
            kind: dialog.kind || kind || 'Text',
            model,
          }}
          saved={(savedKind) => {
            if (kind && kind !== savedKind) setKind(savedKind)
            close()
            if (trash || (view.section === 'Favorites' && !dialog.prompt)) go(all)
            else {
              setQuery('')
              clearFilters()
            }
            notify('Prompt saved')
          }}
        />
      )}
      {dialog?.type === 'view' && (
        <Viewer
          prompt={dialog.prompt}
          category={categories.find((c) => c.id === dialog.prompt.category)}
          edit={() => show({ type: 'edit', prompt: dialog.prompt })}
          close={close}
          restore={() => {
            toggleTrash(dialog.prompt)
            close()
          }}
        />
      )}
      {dialog?.type === 'delete' && (
        <Confirm
          title="Delete forever?"
          description={'“' + dialog.prompt.title + '” and all its attachments will be permanently deleted.'}
          action="Delete forever"
          close={close}
          confirm={async () => {
            await modify('prompts/' + dialog.prompt.id, 'DELETE')
            close()
            notify('Prompt deleted')
          }}
        />
      )}
      {dialog?.type === 'category' && (
        <CategoryEditor
          category={dialog.category}
          modify={modify}
          close={close}
          saved={(deleted) => {
            if (deleted && view.category === dialog.category?.id) go(all)
            close()
            notify(deleted ? 'Category deleted' : 'Category saved')
          }}
        />
      )}
      {dialog?.type === 'settings' && <Settings email={email} close={close} />}
      <div role="status" className={'toast' + (toast ? ' visible' : '')}>
        {toast?.text}
        {toast?.undo && (
          <button className="link" onClick={toast.undo}>
            Undo
          </button>
        )}
      </div>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<SessionGate>{(email) => <App email={email} />}</SessionGate>)
