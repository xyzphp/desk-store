import { page } from './pages.ts'

self.onmessage = event => {
  const { project, count } = event.data
  for (let i = 0; i < count; i++) self.postMessage(page(project, i))
}
