import { backend, BackendError } from './bridge.ts'
import { newPlan, parsePlan } from './mortgage.ts'
import type { Plan } from './mortgage.ts'

export interface Document {
  id: string
  revision: number
  plan: Plan
}

export interface Summary {
  id: string
  revision: number
  name: string
}

export interface WindowState {
  id: string
  year: string
  pane: 'terms' | 'schedule'
  draft?: { revision: number; plan: Plan }
}

export interface EditorState extends Document {
  dirty: boolean
  conflict?: boolean
}

const validID = /^[a-f0-9]{32}$/

export function create(plan: Plan, dirty = true): EditorState {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  const id = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return { id, plan, revision: 0, dirty }
}

export async function loadPlan(signal: AbortSignal, id?: string): Promise<Document | null> {
  if (id !== undefined && !validID.test(id)) throw new Error('Invalid plan ID')
  const { document } = await backend<{ document: Document | null }>(id ? `/plans/${id}` : '/featured', 'GET', undefined, signal)
  if (!document && !id) return null
  if (!document || !validID.test(document.id) || (id && id !== document.id) ||
    !Number.isSafeInteger(document.revision) || document.revision < 1) throw new Error('Invalid plan')
  return { ...document, plan: parsePlan(document.plan, '') }
}

export async function resume(state: WindowState | undefined | null, name: string, signal: AbortSignal): Promise<EditorState> {
  let saved: Document | null = null
  if (state && validID.test(state.id)) {
    try {
      saved = await loadPlan(signal, state.id)
    } catch (error) {
      if (!(error instanceof BackendError && error.status === 404)) throw error
    }
    const draft = state.draft
    if (draft && Number.isSafeInteger(draft.revision) && draft.revision >= 0) {
      const plan = parsePlan(draft.plan, name, true)
      if (JSON.stringify(plan) !== JSON.stringify(saved?.plan)) {
        return { id: state.id, plan, revision: draft.revision, dirty: true, conflict: (saved?.revision ?? 0) !== draft.revision }
      }
    }
  }
  saved ??= await loadPlan(signal)
  return saved ? { ...saved, dirty: false } : create(newPlan(name), false)
}

export async function savePlan(doc: Document, signal: AbortSignal) {
  const { id, revision, plan } = doc
  const result = await backend<{ revision: number }>(`/plans/${id}`, 'PUT', { revision, plan }, signal)
  if (result.revision !== revision + 1) throw new Error('Invalid revision')
  return { id, plan, revision: result.revision, dirty: false }
}

export function listPlans(offset: number, signal: AbortSignal) {
  return backend<{ items: Summary[]; more: boolean }>(`/plans?offset=${offset}`, 'GET', undefined, signal)
}

export function changePlan(item: Summary, method: 'POST' | 'DELETE', signal: AbortSignal) {
  return backend(`/plans/${item.id}?revision=${item.revision}`, method, undefined, signal)
}
