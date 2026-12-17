import { useState } from 'react'
import {
  LayoutGrid,
  Star,
  Clock3,
  Trash2,
  Folder,
  Plus,
  Hash,
  Settings2,
  PanelLeft,
  Ellipsis,
  ChevronDown,
  X,
} from 'lucide-react'
import logo from './mark.svg'
import type { Category, Prompt } from './library'
import { swatch } from './ui'

export type Section = 'All prompts' | 'Favorites' | 'Recent' | 'Trash'
export const sections = { 'All prompts': LayoutGrid, Favorites: Star, Recent: Clock3, Trash: Trash2 }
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

export function Sidebar({ view, active, labels, categories, go, onCategory, onSettings, toggle, mobile }: Props) {
  const [expanded, setExpanded] = useState(false)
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
      <div className="brand">
        <img src={logo} width="30" height="30" alt="" />
        Promptdeck
        <button className="icon-button" title="Hide sidebar" aria-label="Hide sidebar" onClick={toggle}>
          {mobile ? <X size={19} /> : <PanelLeft size={17} />}
        </button>
      </div>
      <nav aria-label="Library">
        <div className="nav-group">
          {mainLink('All prompts', active.length)}
          {mainLink('Favorites', active.filter((p) => p.favorite).length)}
          {mainLink('Recent')}
        </div>
        <div className="nav-group">
          <h2>
            Categories
            <button
              className="icon-button"
              title="New category"
              aria-label="New category"
              onClick={() => onCategory()}
            >
              <Plus size={17} />
            </button>
          </h2>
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
            <button className="nav-row" onClick={() => onCategory()}>
              <Plus />
              Add category
            </button>
          )}
        </div>
        {!!labels.length && (
          <div className="nav-group">
            <h2>Labels</h2>
            <div className="labels">
              {labels.slice(0, expanded ? undefined : 7).map((l) => (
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
              {labels.length > 7 && (
                <button
                  className="tag show-more"
                  aria-label={expanded ? 'Fewer labels' : 'Show all labels'}
                  onClick={() => setExpanded(!expanded)}
                >
                  {expanded ? (
                    <ChevronDown style={{ transform: 'rotate(180deg)' }} size={13} />
                  ) : (
                    '+' + (labels.length - 7)
                  )}
                </button>
              )}
            </div>
          </div>
        )}
      </nav>
      <footer>
        {mainLink('Trash')}
        <button className="nav-row" onClick={onSettings}>
          <Settings2 />
          Settings
        </button>
      </footer>
    </aside>
  )
}
