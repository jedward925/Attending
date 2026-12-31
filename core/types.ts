import type { Study } from './studies.ts'

export type ItemKind = 'note' | 'schema' | 'script' | 'article' | 'case' | 'review'
export type NoteType = 'basic' | 'reversed' | 'cloze' | 'occlusion'
export type CardState = 0 | 1 | 2 | 3
export type Rating = 1 | 2 | 3 | 4

export interface Section { key: string; label: string; html: string }
export interface TreeNode { id: string; text: string; children: TreeNode[] }
export interface Source { study?: Study | ''; authors?: string; journal?: string; year?: string; doi?: string; pmid?: string; url?: string; notion?: string; clip?: string; abs?: string; made?: string }

export interface Item {
  id: number; kind: ItemKind; title: string; specialty: string; systems: string[]; topic: string; tags: string[]
  sections: Section[]; tree: TreeNode[]; source: Source; created: number; modified: number; pinned: boolean; trashed: boolean
}
export interface ItemSummary extends Omit<Item, 'sections' | 'tree' | 'source'> { source: Source; cards: number; files: number; excerpt: string; readable: boolean; lacks: boolean; study: Study | '' }
export interface FillLine { text: string; quote: string; page: number; own?: boolean }
export interface Fill { key: string; lines: FillLine[]; model: string; made: number; state: 'filled' | 'edited' | 'none' }
export type ItemPatch = Pick<Item, 'id'> & Partial<Item> & { parts?: Record<string, string> }
export interface FileRow { id: number; item_id: number; name: string; stored: string; pages: number; has_text: number }

export type MarkColor = 'yellow' | 'green' | 'blue' | 'pink'
export interface MarkRect { x: number; y: number; w: number; h: number }
export interface Mark { id: number; fileId: number; page: number; y: number; rects: MarkRect[]; quote: string; color: MarkColor; note: string; cardId: number }

export interface DeckOptions {
  newPerDay: number; reviewsPerDay: number; learningSteps: number[]; relearningSteps: number[]; retention: number
  maxInterval: number; leechThreshold: number; leechSuspend: boolean; burySiblings: boolean; newOrder: 'added' | 'random'; weights: number[] | null
}
export interface Deck { id: number; name: string; options: DeckOptions; inherits: boolean; counts: Counts; total: number }
export interface Counts { fresh: number; learning: number; review: number }

export interface Note {
  id: number; type: NoteType; fields: Record<string, string>; tags: string[]; specialty: string; systems: string[]
  status: 'active' | 'draft'; item_id: number | null; quote: string; guide: string; created: number; modified: number
}
export interface Card {
  id: number; note_id: number; ord: number; deck_id: number; state: CardState; due_at: number; due_day: number
  stability: number; difficulty: number; reps: number; lapses: number; interval: number; step: number; last_review: number
  suspended: number; buried_until: number; flag: number; position: number
}
export interface StudyCard { card: Card; note: Note; deck: string; itemTitle: string; previews: Record<Rating, string>; leech: boolean }
export interface StudyState { next: StudyCard | null; counts: Counts; waitUntil: number; undo: string | null; heldBack: Counts }
export interface Scope { deckId?: number; system?: string; specialty?: string; itemId?: number }
export interface BrowseRow {
  id: number; note_id: number; ord: number; type: NoteType; question: string; deck: string; deck_id: number; state: CardState; due: string
  suspended: number; buried: boolean; flag: number; interval: number; lapses: number; reps: number; tags: string; systems: string; specialty: string; modified: number
}
