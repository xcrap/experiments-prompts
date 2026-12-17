import { useState, type ReactNode } from 'react'
import {
  Layers3,
  Star,
  Clock3,
  Trash2,
  Folder,
  FolderPlus,
  Plus,
  Hash,
  Settings2,
  Ellipsis,
  ChevronDown,
  X,
} from 'lucide-react'
import type { Category, Prompt } from './library'
import { swatch } from './ui'

export type Section = 'All prompts' | 'Favorites' | 'Recent' | 'Trash'
export const sections = { 'All prompts': Layers3, Favorites: Star, Recent: Clock3, Trash: Trash2 }
export type View = { section: Section; category?: string; label?: string }
interface Props {
  view: View
  active: Prompt[]
  labels: string[]
  categories: Category[]
  go: (v: View) => void
  onCategory: (c?: Category) => void
  onSettings: () => void
  toggle: () => void
  mobile: boolean
}

function Group({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(true)
  return (
    <section className="nav-section">
      <div className="group-strip">
        <button aria-expanded={open} onClick={() => setOpen(!open)}>
          <ChevronDown size={14} />
          {title}
        </button>
        {action}
      </div>
      {open && <div className="nav-group">{children}</div>}
    </section>
  )
}

export function Sidebar({ view, active, labels, categories, go, onCategory, onSettings, toggle, mobile }: Props) {
  const mainLink = (name: Section, count?: number) => {
    const Icon = sections[name]
    return (
      <button
        className="nav-row"
        aria-current={view.section === name && !view.category && !view.label ? 'page' : undefined}
        onClick={() => go({ section: name })}
      >
        <Icon />
        {name}
        {count !== undefined && <span className="count">{count}</span>}
      </button>
    )
  }
  return (
    <aside className="sidebar">
      {mobile && (
        <button className="icon-button close-nav" aria-label="Hide sidebar" onClick={toggle}>
          <X size={19} />
        </button>
      )}
      <nav aria-label="Library">
        <Group title="Library">
          {mainLink('All prompts', active.length)}
          {mainLink('Favorites', active.filter((p) => p.favorite).length)}
          {mainLink('Recent')}
          {mainLink('Trash')}
        </Group>
        <Group
          title="Categories"
          action={
            categories.length > 0 && (
              <button
                className="icon-button"
                title="New category"
                aria-label="New category"
                onClick={() => onCategory()}
              >
                <Plus size={16} />
              </button>
            )
          }
        >
          {categories.map((c) => (
            <div className="category-row" key={c.id}>
              <button
                className="nav-row"
                aria-current={view.category === c.id ? 'page' : undefined}
                onClick={() => go({ section: 'All prompts', category: c.id })}
              >
                <Folder style={swatch(c.color)} />
                <span className="ellipsis">{c.name}</span>
                <span className="count">{active.filter((p) => p.category === c.id).length}</span>
              </button>
              <button
                className="icon-button category-edit"
                aria-label={'Edit ' + c.name}
                title="Edit category"
                onClick={() => onCategory(c)}
              >
                <Ellipsis size={17} />
              </button>
            </div>
          ))}
          {!categories.length && (
            <button className="nav-row add-folder" onClick={() => onCategory()}>
              <FolderPlus />
              Add category
            </button>
          )}
        </Group>
        {!!labels.length && (
          <Group title="Labels">
            <div className="labels">
              {labels.map((l) => (
                <button
                  key={l}
                  className="tag"
                  aria-pressed={view.label === l}
                  onClick={() =>
                    go(view.label === l ? { section: 'All prompts' } : { section: 'All prompts', label: l })
                  }
                >
                  <Hash size={12} />
                  <span className="ellipsis">{l}</span>
                </button>
              ))}
            </div>
          </Group>
        )}
      </nav>
      <footer>
        <button className="nav-row" onClick={onSettings}>
          <Settings2 />
          Settings
        </button>
      </footer>
    </aside>
  )
}
