import { parseProject } from './project.ts'
import type { Project } from './project.ts'

// A save as it was sent. Until an answer arrives nobody knows whether the server stored it.
export interface Write {
  revision: number
  project: Project
}

// Only a clear refusal says that nothing was stored. After a lock, a timeout or a server
// error the same content has to be sent again before newer edits: the server recognises
// a repeated save by its content and answers with the revision it already has.
export function refused(status: number) {
  return status >= 400 && status < 500
}

// Short enough to keep in the window state next to the draft (cyrb53).
export function fingerprint(project: Project) {
  const text = JSON.stringify(parseProject(JSON.stringify(project)))
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    a = Math.imul(a ^ code, 2654435761)
    b = Math.imul(b ^ code, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}

// The revision a draft continues from, or null if somebody else changed the project.
// sent is the fingerprint of a save that was still unanswered when the draft was kept.
export function draftBase(draft: { revision: number; sent?: string }, saved?: Write) {
  const current = saved?.revision ?? 0
  if (current === draft.revision) return current
  return saved && draft.sent && current === draft.revision + 1 && fingerprint(saved.project) === draft.sent ? current : null
}
