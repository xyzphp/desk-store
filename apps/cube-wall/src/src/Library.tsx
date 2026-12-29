import { useEffect, useState } from 'react'
import { Button, ConfirmDialog, Notice, SegmentedControl } from '@xyzos/desk-ui'
import { Copy, Download, FileJson, Image, Plus, Printer, Trash2, Upload } from 'lucide-react'
import { backend, safeName, saveFile, useLifetime } from './bridge.ts'
import { Dialog } from './Controls.tsx'
import { useText } from './locale.ts'
import type { Project } from './project.ts'
import { getProject, listProjects } from './projects.ts'
import type { Document, Summary } from './projects.ts'
import { imageBlob } from './render.ts'

export function Library({ active, close, choose, create, copy, upload, reload }: {
  active: string
  close: () => void
  choose: (doc: Document) => void
  create: () => void
  copy: () => void
  upload: () => void
  reload: () => void
}) {
  const t = useText()
  const signal = useLifetime()
  const [offset, setOffset] = useState(0)
  const [version, setVersion] = useState(0)
  const [page, setPage] = useState<{ items: Summary[]; more: boolean }>()
  const [deleting, setDeleting] = useState<Summary>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setPage(undefined)
    setError('')
    listProjects(offset, controller.signal).then(result => {
      if (!controller.signal.aborted) setPage(result)
    }).catch(() => {
      if (!controller.signal.aborted) setError(t.loadFailed)
    })
    return () => controller.abort()
  }, [offset, version, t])
  async function load(id: string) {
    setBusy(true)
    try {
      const doc = await getProject(id, signal)
      if (!signal.aborted) choose(doc)
    } catch {
      if (!signal.aborted) setError(t.loadFailed)
    } finally {
      setBusy(false)
    }
  }
  async function remove(item: Summary) {
    setBusy(true)
    try {
      await backend(`/projects/${item.id}?revision=${item.revision}`, 'DELETE', undefined, signal)
      if (signal.aborted) return
      if (item.id === active) reload()
      else {
        setOffset(0)
        setVersion(value => value + 1)
      }
    } catch {
      if (!signal.aborted) setError(t.deleteFailed)
    } finally {
      setBusy(false)
      setDeleting(undefined)
    }
  }
  return <Dialog title={t.projects} onCancel={close} busy={busy}>
    <div className="stack" data-guide="library">
      <div className="buttons">
        <Button variant="primary" onClick={create} disabled={busy}><Plus />{t.new}</Button>
        <Button onClick={upload} disabled={busy}><Upload />{t.importProject}</Button>
        <Button onClick={copy} disabled={busy}><Copy />{t.copy}</Button>
      </div>
      {error && <Notice tone="error">{error} <Button onClick={() => setVersion(version + 1)}>{t.retry}</Button></Notice>}
      {!error && !page && <span role="status">{t.loading}</span>}
      {page && !page.items.length && <span>{t.noProjects}</span>}
      <div className="projects">
        {page?.items.map(item => <div key={item.id} className="row">
          <Button className="project-item" variant="quiet" disabled={busy} pressed={item.id === active}
            onClick={() => item.id === active ? close() : void load(item.id)}>
            <strong>{item.name}</strong>
            <span>{item.cols} × {item.rows} · {item.done}/{item.cols * item.rows} {item.id === active && `· ${t.current}`}</span>
          </Button>
          <Button variant="quiet" title={t.delete} aria-label={`${t.delete} ${item.name}`} disabled={busy}
            onClick={() => setDeleting(item)}><Trash2 /></Button>
        </div>)}
      </div>
      {(offset > 0 || page?.more) && <div className="row">
        <Button disabled={!offset || busy} onClick={() => setOffset(Math.max(0, offset - 30))}>{t.previous}</Button>
        <Button disabled={!page?.more || busy} onClick={() => setOffset(offset + page!.items.length)}>{t.next}</Button>
      </div>}
    </div>
    {deleting && <ConfirmDialog open danger title={`${t.deleteTitle} “${deleting.name}”`}
      message={t.deleteWarning} cancelLabel={t.cancel} confirmLabel={t.delete} busy={busy}
      onCancel={() => setDeleting(undefined)} onConfirm={() => void remove(deleting)} />}
  </Dialog>
}

export function ExportDialog({ project, close, print }: { project: Project; close: () => void; print: () => void }) {
  const t = useText()
  const signal = useLifetime()
  const [destination, setDestination] = useState<'local' | 'files'>('local')
  const [busy, setBusy] = useState('')
  const [saved, setSaved] = useState('')
  const [error, setError] = useState(false)
  async function send(kind: 'wallImage' | 'pixelImage' | 'projectFile') {
    setBusy(kind)
    setSaved('')
    setError(false)
    const json = kind === 'projectFile'
    const name = safeName(json ? `${project.name}.json` : `${project.name}-${t[kind]}.png`)
    try {
      const blob = json ? new Blob([JSON.stringify(project)], { type: 'application/json' }) : await imageBlob(project, kind === 'wallImage')
      if (signal.aborted) return
      if (destination === 'files') {
        const result = await saveFile(blob, name, signal)
        setSaved(result.name)
      } else {
        const anchor = document.createElement('a')
        const url = URL.createObjectURL(blob)
        anchor.href = url
        anchor.download = name
        anchor.click()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
    } catch {
      if (!signal.aborted) setError(true)
    } finally {
      setBusy('')
    }
  }
  return <Dialog title={t.export} onCancel={close} busy={!!busy}>
    <div className="stack" data-guide="export-dialog">
      <SegmentedControl variant="settings" value={destination} onChange={v => {
        setDestination(v)
        setError(false)
        setSaved('')
      }} disabled={!!busy} aria-label={t.destination}
        options={[{ value: 'local', label: t.download }, { value: 'files', label: t.files }]} />
      {(['wallImage', 'pixelImage', 'projectFile'] as const).map(key =>
        <Button key={key} disabled={!!busy} loading={busy === key} onClick={() => void send(key)}>
          {key === 'projectFile' ? <FileJson /> : <Image />}{t[key]} · {key === 'projectFile' ? 'JSON' : 'PNG'}
          {destination === 'local' ? <Download /> : <Upload />}
        </Button>)}
      <Button disabled={!!busy} onClick={print}><Printer />{t.print}</Button>
      {error && <Notice tone="error">{t.fileFailed}</Notice>}
      {saved && <Notice>{t.fileSaved} · {saved}</Notice>}
    </div>
  </Dialog>
}
