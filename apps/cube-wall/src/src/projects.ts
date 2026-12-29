import { useEffect, useMemo, useState } from 'react'
import { backend, BackendError, platform } from './bridge.ts'
import type { WindowState } from './bridge.ts'
import { example, parseProject } from './project.ts'
import type { Project } from './project.ts'
import { draftBase, fingerprint, refused } from './saves.ts'
import type { Write } from './saves.ts'

export interface Summary {
  id: string
  name: string
  cols: number
  rows: number
  done: number
  revision: number
}

export interface Document {
  id: string
  project: Project
  revision: number
  state?: 'example' | 'recovered' | 'conflict'
}

export function newDocument(project: Project): Document {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  const id = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return { id, project, revision: 0 }
}

export function listProjects(offset: number, signal: AbortSignal) {
  return backend<{ items: Summary[]; more: boolean }>(`/projects?offset=${offset}`, 'GET', undefined, signal)
}

export async function getProject(id: string, signal: AbortSignal): Promise<Document> {
  if (!/^[0-9a-f]{32}$/.test(id)) throw new Error('Invalid project ID')
  const data = await backend<Document>(`/projects/${id}`, 'GET', undefined, signal)
  if (!Number.isSafeInteger(data.revision) || data.revision < 1) throw new Error('Invalid revision')
  return { id, revision: data.revision, project: parseProject(JSON.stringify(data.project)) }
}

export async function resume(state: WindowState | null | undefined, exampleTitle: string, signal: AbortSignal) {
  if (state && /^[0-9a-f]{32}$/.test(state.id)) {
    let saved: Document | undefined
    try {
      saved = await getProject(state.id, signal)
    } catch (error) {
      if (!(error instanceof BackendError && error.status === 404)) throw error
    }
    const draft = state.draft
    if (draft && Number.isSafeInteger(draft.revision) && draft.revision >= 0) {
      const project = parseProject(JSON.stringify(draft.project))
      if (!saved || JSON.stringify(project) !== JSON.stringify(saved.project)) {
        const base = draftBase(draft, saved)
        return { id: state.id, project, revision: base ?? draft.revision, state: base === null ? 'conflict' : 'recovered' } as Document
      }
    }
    if (saved) return saved
  }
  const { items } = await listProjects(0, signal)
  if (items.length) return getProject(items[0].id, signal)
  return { ...newDocument({ ...example(), name: exampleTitle }), state: 'example' } as Document
}

type Failure = 'error' | 'conflict' | 'recovered'

// One request at a time. Edits arriving during a write use the acknowledged revision,
// so a write without an answer is repeated as it was before anything newer is sent.
export function useProjectSave(initial: Document, project: Project, view: Omit<WindowState, 'id' | 'draft'>, locked: boolean) {
  const [revision, setRevision] = useState(initial.revision)
  const clean = initial.state === 'example' || (!initial.state && initial.revision > 0)
  const [saved, setSaved] = useState(clean ? initial.project : null)
  const [writing, setWriting] = useState(false)
  const [unanswered, setUnanswered] = useState<Write | null>(null)
  const [failure, setFailure] = useState<Failure | null>(initial.state === 'example' ? null : initial.state ?? null)
  const [immediate, setImmediate] = useState(false)
  const dirty = saved !== project
  const { grid, axes, selected } = view
  const { id } = initial

  // Undo can return to the last saved snapshot while an older edit is still in flight.
  const keepDraft = dirty || writing || !!unanswered
  const sent = useMemo(() => unanswered ? fingerprint(unanswered.project) : undefined, [unanswered])
  useEffect(() => {
    if (locked) return
    const payload: WindowState = { id, grid, axes, selected }
    if (keepDraft) payload.draft = { revision, project, ...(sent && { sent }) }
    const timer = setTimeout(() => {
      void platform('workspace.state', 'save', payload).catch(() => {})
    }, keepDraft ? 0 : 60)
    return () => clearTimeout(timer)
  }, [id, grid, axes, selected, keepDraft, sent, revision, project, locked])

  useEffect(() => {
    if (locked || writing || !dirty || failure) return
    const timer = setTimeout(async () => {
      const write = unanswered ?? { revision, project }
      setWriting(true)
      setUnanswered(write)
      setImmediate(false)
      try {
        const result = await backend<{ revision: number }>(`/projects/${id}`, 'PUT', write)
        if (result.revision !== write.revision + 1) throw new Error('Missing revision')
        setRevision(result.revision)
        setSaved(write.project)
        setUnanswered(null)
      } catch (error) {
        const status = error instanceof BackendError ? error.status : 0
        if (refused(status)) setUnanswered(null)
        setFailure(status === 409 ? 'conflict' : 'error')
      } finally {
        setWriting(false)
      }
    }, immediate || revision === 0 ? 0 : 350)
    return () => clearTimeout(timer)
  }, [dirty, writing, failure, id, project, revision, unanswered, immediate, locked])

  function save() {
    if (writing || failure === 'conflict') return
    setFailure(null)
    setSaved(null)
    setImmediate(true)
  }

  return { revision, busy: writing || (dirty && !failure), failure, save }
}
