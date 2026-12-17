import { Database } from 'bun:sqlite'
import { copyFileSync, mkdirSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileTypeFromBuffer } from 'file-type'
import {
  kinds,
  maxUpload,
  mediaTypes,
  unique,
  type Category,
  type Draft,
  type Library,
  type Media,
  type Prompt,
} from '../src/library'
import { categories, starter } from './starter'

export class RequestError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message)
  }
}
function check(condition: unknown, message: string, status = 400): asserts condition {
  if (!condition) throw new RequestError(message, status)
}
function string(value: unknown, max: number, field: string) {
  check(
    typeof value === 'string' && !value.includes('\0') && value.length <= max,
    `Invalid ${field}. Use up to ${max} characters.`,
  )
  return value.trim()
}
export function parse(text: string) {
  try {
    const obj = JSON.parse(text)
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj
  } catch {}
  throw new RequestError('Invalid data.')
}

type Row = Omit<Prompt, 'labels' | 'favorite' | 'sample' | 'media'> & {
  labels: string
  favorite: number
  sample: number
}
const uuid = () => crypto.randomUUID()

export function openLibrary(root: string, examples: boolean) {
  const uploads = join(root, 'media')
  const path = (id: string) => join(uploads, id)
  mkdirSync(uploads, { recursive: true })
  const db = new Database(join(root, 'library.sqlite'), { create: true, strict: true })
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL COLLATE NOCASE, color TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS prompts (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, kind TEXT NOT NULL,
      model TEXT NOT NULL, category TEXT REFERENCES categories(id) ON DELETE SET NULL,
      labels TEXT NOT NULL, favorite INTEGER NOT NULL, sample INTEGER NOT NULL,
      created INTEGER NOT NULL, updated INTEGER NOT NULL, trashed INTEGER
    ) STRICT;
    CREATE TABLE IF NOT EXISTS attachments (
      id TEXT PRIMARY KEY, prompt TEXT NOT NULL REFERENCES prompts(id) ON DELETE CASCADE,
      name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, position INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS media_order ON attachments(prompt, position);
  `)
  const listCategories = () => db.query<Category, []>('SELECT * FROM categories ORDER BY rowid').all()
  const listMedia = (id: string) =>
    db.query<Media, [string]>('SELECT id,name,mime,size FROM attachments WHERE prompt=? ORDER BY position').all(id)
  function find(id: string) {
    const row = db.query<Row, [string]>('SELECT * FROM prompts WHERE id=?').get(id)
    check(row, 'Prompt not found.', 404)
    return row
  }
  function saveRow(p: Prompt) {
    db.query(
      `INSERT INTO prompts VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET title=excluded.title,body=excluded.body,kind=excluded.kind,
      model=excluded.model,category=excluded.category,labels=excluded.labels,sample=excluded.sample,updated=excluded.updated`,
    ).run(
      p.id,
      p.title,
      p.body,
      p.kind,
      p.model,
      p.category,
      JSON.stringify(p.labels),
      +p.favorite,
      +p.sample,
      p.created,
      p.updated,
      p.trashed,
    )
    db.query('DELETE FROM attachments WHERE prompt=?').run(p.id)
    p.media.forEach((m, i) =>
      db.query('INSERT INTO attachments VALUES(?,?,?,?,?,?)').run(m.id, p.id, m.name, m.mime, m.size, i),
    )
  }

  db.transaction(() => {
    if (db.query<{ user_version: number }, []>('PRAGMA user_version').get()!.user_version) return
    if (examples) {
      categories.forEach((c) => db.query('INSERT INTO categories VALUES(?,?,?)').run(c.id, c.name, c.color))
      starter.forEach(({ file, favorite, ...draft }, i) => {
        const media: Media[] = []
        if (file) {
          const id = uuid()
          copyFileSync(join(import.meta.dir, '../samples', file), path(id))
          media.push({
            id,
            name: file,
            size: statSync(path(id)).size,
            mime: file.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg',
          })
        }
        const time = Date.now() - (1 + i * 7) * 3600000
        saveRow({
          ...draft,
          id: uuid(),
          created: time,
          updated: time,
          trashed: null,
          favorite: !!favorite,
          sample: true,
          media,
        })
      })
    }
    db.exec('PRAGMA user_version=1')
  }).immediate()

  function read(): Library {
    const prompts = db
      .query<Row, []>('SELECT * FROM prompts ORDER BY updated DESC')
      .all()
      .map((row) => ({
        ...row,
        labels: JSON.parse(row.labels) as string[],
        favorite: !!row.favorite,
        sample: !!row.sample,
        media: listMedia(row.id),
      }))
    return { categories: listCategories(), prompts }
  }

  function category(input: Category, id?: string) {
    const name = string(input.name, 50, 'category name')
    check(name && /^#[a-f0-9]{6}$/i.test(input.color), 'Choose a category name and color.')
    const all = listCategories()
    check(
      !all.some((c) => c.id !== id && c.name.toLowerCase() === name.toLowerCase()),
      'That category already exists.',
    )
    if (id) {
      check(
        db.query('UPDATE categories SET name=?,color=? WHERE id=?').run(name, input.color, id).changes,
        'Category not found.',
        404,
      )
    } else {
      db.query('INSERT INTO categories VALUES(?,?,?)').run(uuid(), name, input.color)
    }
  }

  function cleanup(media: Media[]) {
    for (const m of media) {
      try {
        rmSync(path(m.id), { force: true })
      } catch {
        console.warn('Could not remove unused media', m.id)
      }
    }
  }
  async function save(form: FormData, id?: string) {
    const input = parse(String(form.get('prompt')))
    check(kinds.includes(input.kind), 'Choose a prompt type.')
    check(Array.isArray(input.labels) && input.labels.length <= 50, 'Use up to 50 labels.')
    const draft: Draft = {
      title: string(input.title, 160, 'title'),
      // Preserve indentation when users paste code or templates.
      body: string(input.body, 200000, 'prompt') ? input.body : '',
      kind: input.kind,
      model: string(input.model, 100, 'model'),
      category: input.category || null,
      labels: unique(
        input.labels.map((l: unknown) => string(l, 40, 'label').replace(/^#+/, '').trim()).filter(Boolean),
      ),
    }
    const parts = form.getAll('media')
    check(parts.length <= 32, 'Use up to 32 attachments.')
    check(draft.body || parts.length, 'Add prompt text or at least one attachment.')
    const old = id ? find(id) : null
    const before = id ? listMedia(id) : []
    const media: Media[] = []
    const added: Media[] = []
    let size = 0
    try {
      for (const part of parts) {
        if (typeof part === 'string') {
          const existing = before.find((m) => m.id === part)
          check(existing && !media.includes(existing), 'Invalid attachment.')
          media.push(existing)
          continue
        }
        size += part.size
        check(size <= maxUpload, 'Upload up to 256 MB at once.', 413)
        const type = await fileTypeFromBuffer(await part.slice(0, 8192).arrayBuffer()).catch(() => undefined)
        check(type && mediaTypes.includes(type.mime), 'Use a JPEG, PNG, GIF, WebP, AVIF, MP4, WebM or MOV file.')
        const file = { id: uuid(), name: string(part.name, 255, 'file name'), mime: type.mime, size: part.size }
        added.push(file)
        await Bun.write(path(file.id), part)
        media.push(file)
      }
      draft.title ||=
        draft.body.trim().split('\n')[0].slice(0, 80) || media[0]?.name.slice(0, 160) || 'Untitled prompt'
      if (draft.category)
        check(
          listCategories().some((c) => c.id === draft.category),
          'Choose an existing category.',
        )
      if (id) {
        const current = find(id)
        check(
          !current.trashed && current.updated === input.updated,
          'The prompt changed. Reopen it before saving.',
          409,
        )
      }
      const updated = Math.max(Date.now(), (old?.updated ?? 0) + 1)
      db.transaction(saveRow)({
        ...draft,
        id: id || uuid(),
        created: old?.created ?? updated,
        updated,
        sample: false,
        favorite: !!old?.favorite,
        trashed: null,
        media,
      })
    } catch (error) {
      cleanup(added)
      throw error
    }
    cleanup(before.filter((m) => !media.includes(m)))
  }
  function change(id: string, input: { favorite?: boolean; trash?: boolean }) {
    find(id)
    if (typeof input.favorite === 'boolean')
      db.query('UPDATE prompts SET favorite=? WHERE id=?').run(+input.favorite, id)
    else if (typeof input.trash === 'boolean')
      db.query('UPDATE prompts SET trashed=? WHERE id=?').run(input.trash ? Date.now() : null, id)
    else throw new RequestError('Unknown action.')
  }
  function purge(ids: string[]) {
    const files = ids.flatMap(listMedia)
    db.transaction(() => {
      for (const id of ids) db.query('DELETE FROM prompts WHERE id=?').run(id)
    })()
    cleanup(files)
  }
  function remove(id: string) {
    check(find(id).trashed, 'Move the prompt to Trash first.')
    purge([id])
  }

  return {
    read,
    save,
    change,
    category,
    remove,
    removeCategory(id: string) {
      db.query('DELETE FROM categories WHERE id=?').run(id)
    },
    removeSamples() {
      purge(
        db
          .query<{ id: string }, []>('SELECT id FROM prompts WHERE sample=1')
          .all()
          .map((p) => p.id),
      )
    },
    file(id: string) {
      const row = db.query<{ mime: string }, [string]>('SELECT mime FROM attachments WHERE id=?').get(id)
      check(row, 'Attachment not found.', 404)
      return Bun.file(path(id), { type: row.mime })
    },
    close() {
      db.close()
    },
  }
}
