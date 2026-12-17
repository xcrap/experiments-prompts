export const kinds = ['Text', 'Image', 'Video'] as const
export type Kind = (typeof kinds)[number]
export const colors = ['#b79bfa', '#81b3ff', '#efa782', '#76cdb5', '#ee95bd', '#e3ca7c', '#a8b2c4']
export const maxUpload = 256 * 1024 * 1024
export const mediaTypes = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
]
export interface Category {
  id: string
  name: string
  color: string
}
export interface Media {
  id: string
  name: string
  mime: string
  size: number
}
export interface Draft {
  title: string
  body: string
  model: string
  kind: Kind
  category: string | null
  labels: string[]
}
export interface Prompt extends Draft {
  id: string
  favorite: boolean
  sample: boolean
  trashed: number | null
  created: number
  updated: number
  media: Media[]
}
export interface Library {
  prompts: Prompt[]
  categories: Category[]
}
export function unique(values: string[]) {
  const found = new Map<string, string>()
  for (const value of values) {
    const key = value.toLowerCase()
    if (!found.has(key)) found.set(key, value)
  }
  return [...found.values()]
}
