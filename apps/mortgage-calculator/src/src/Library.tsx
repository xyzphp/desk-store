import { useEffect, useRef, useState } from 'react'
import { Button, ConfirmDialog, Field, IconButton, Notice, Tag, Textarea } from '@xyzos/desk-ui'
import { BackendError, useLifetime } from './bridge.ts'
import { useText } from './locale.ts'
import { changePlan, listPlans, loadPlan } from './plans.ts'
import type { Document, Summary } from './plans.ts'
import { exportJSON, parsePlan } from './mortgage.ts'
import type { Plan, Schedule } from './mortgage.ts'
import { Dialog } from './Terms.tsx'

interface LibraryProps {
  active: string
  dirty: boolean
  choose: (document: Document) => void
  create: () => void
  reload: () => void
  close: () => void
}

export function Library({ active, dirty, choose, create, reload, close }: LibraryProps) {
  const t = useText()
  const signal = useLifetime()
  const [offset, setOffset] = useState(0)
  const [version, setVersion] = useState(0)
  const [page, setPage] = useState<Awaited<ReturnType<typeof listPlans>>>()
  const [deleting, setDeleting] = useState<Summary>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<'stale' | 'failed' | 'loadFailed'>()
  useEffect(() => {
    const controller = new AbortController()
    setPage(undefined)
    setError(undefined)
    listPlans(offset, controller.signal).then(result => {
      if (!controller.signal.aborted) setPage(result)
    }).catch(() => {
      if (!controller.signal.aborted) setError('loadFailed')
    })
    return () => controller.abort()
  }, [offset, version])

  async function action(item: Summary, method: 'GET' | 'DELETE' | 'POST') {
    setBusy(true)
    try {
      if (method === 'GET') {
        const doc = await loadPlan(signal, item.id)
        if (doc && !signal.aborted) choose(doc)
      } else {
        await changePlan(item, method, signal)
        if (signal.aborted) return
        if (method === 'DELETE' && item.id === active) reload()
        else {
          setOffset(0)
          setVersion(v => v + 1)
        }
      }
    } catch (err) {
      if (!signal.aborted) setError(err instanceof BackendError && [404, 409].includes(err.status) ? 'stale' : 'failed')
    } finally {
      setBusy(false)
      setDeleting(undefined)
    }
  }

  return <Dialog title={t.plans} busy={busy} onCancel={close}>
    <div className="stack" data-guide="library">
      <Button disabled={busy} icon="plus" onClick={create}>{t.newPlan}</Button>
      {error && <Notice tone="error">{t[error]} <Button onClick={() => setVersion(v => v + 1)}>{t.retry}</Button></Notice>}
      {!page && !error && <span role="status">{t.loading}</span>}
      {page && !page.items.length && <span>{t.empty}</span>}
      {page?.items.map((item, index) => <div className="line library-row" key={item.id}>
        <Button variant="quiet" className="plan-name" pressed={item.id === active} disabled={busy}
          onClick={() => item.id === active ? close() : void action(item, 'GET')}>
          <span>{item.name}</span>
        </Button>
        {index + offset === 0 ? <Tag>{t.featured}</Tag> :
          <Button size="sm" icon="pin" disabled={busy} onClick={() => void action(item, 'POST')}>{t.pin}</Button>}
        <IconButton icon="trash-2" variant="quiet" label={`${t.remove} · ${item.name}`}
          disabled={busy} onClick={() => setDeleting(item)} />
      </div>)}
      {(offset > 0 || page?.more) && <div className="line">
        <Button disabled={!offset || busy} onClick={() => setOffset(Math.max(0, offset - 30))}>{t.previous}</Button>
        <Button disabled={!page?.more || busy} onClick={() => setOffset(offset + 30)}>{t.next}</Button>
      </div>}
    </div>
    {deleting && <ConfirmDialog open danger title={`${t.removePlan} “${deleting.name}”`}
      message={`${t.removeWarning}${deleting.id === active && dirty ? ` ${t.discardWarning}` : ''}`}
      confirmLabel={t.remove} cancelLabel={t.cancel} busy={busy}
      onCancel={() => setDeleting(undefined)} onConfirm={() => void action(deleting, 'DELETE')} />}
  </Dialog>
}

const jsonLimit = 2 * 1024 * 1024

export async function readJSON(file: File, fallback: string) {
  if (file.size > jsonLimit || !file.size) throw new RangeError('Invalid file size')
  return parsePlan(JSON.parse(await file.text()), fallback)
}

export function ImportDialog({ choose, close }: { choose: (plan: Plan) => void; close: () => void }) {
  const t = useText()
  const input = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const signal = useLifetime()
  async function receive(file?: File) {
    try {
      const plan = file ? await readJSON(file, t.defaultName) : parsePlan(JSON.parse(text), t.defaultName)
      if (!signal.aborted) choose(plan)
    } catch (err) {
      setError(err instanceof RangeError ? t.fileLimit : t.importInvalid)
    }
  }
  return <Dialog title={t.importTitle} onCancel={close} footer={<>
    <Button onClick={close}>{t.cancel}</Button>
    <Button variant="primary" disabled={!text.trim()} onClick={() => void receive()}>{t.import}</Button>
  </>}>
    <div className="stack" data-guide="import-dialog">
      <input ref={input} hidden type="file" accept=".json,application/json" onChange={event => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file) void receive(file)
      }} />
      <Button icon="folder-open" onClick={() => input.current?.click()}>{t.importFile}</Button>
      <Field label={t.paste}>
        <Textarea rows={6} maxLength={jsonLimit} spellCheck={false} value={text} onChange={event => setText(event.target.value)} />
      </Field>
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  </Dialog>
}

export function ExportDialog({ plan, schedule, close }: { plan: Plan; schedule: Schedule; close: () => void }) {
  const t = useText()
  const text = exportJSON(plan, schedule)
  const area = useRef<HTMLTextAreaElement>(null)
  const [status, setStatus] = useState('')
  function download() {
    const anchor = document.createElement('a')
    anchor.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
    anchor.download = `${plan.name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')}.json`
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(anchor.href), 1000)
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setStatus(t.copied)
    } catch {
      area.current?.select()
      setStatus(document.execCommand('copy') ? t.copied : t.selectCopy)
    }
  }
  return <Dialog title={t.exportTitle} onCancel={close}>
    <div className="stack" data-guide="export-dialog">
      <Textarea ref={area} rows={6} aria-label={t.exportTitle} readOnly value={text} spellCheck={false} />
      <div className="actions">
        <Button icon="copy" onClick={() => void copy()}>{t.clipboard}</Button>
        <Button variant="primary" icon="download" onClick={download}>{t.download}</Button>
      </div>
      {status && <span role="status">{status}</span>}
    </div>
  </Dialog>
}
