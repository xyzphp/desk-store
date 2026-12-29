import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Button, ConfirmDialog, Notice, PromptDialog, SegmentedControl, Toolbar, Tour, Workspace,
} from '@xyzos/desk-ui'
import type { TourStep } from '@xyzos/desk-ui'
import { BackendError, onHost, platform, useLifetime } from './bridge.ts'
import { ExportDialog, ImportDialog, Library, readJSON } from './Library.tsx'
import { useText } from './locale.ts'
import type { Messages } from './locale.ts'
import { mount, useToday } from './main.tsx'
import type { FrameProps } from './main.tsx'
import { calculate, newPlan, summarize, termsError } from './mortgage.ts'
import type { Plan } from './mortgage.ts'
import { create, resume, savePlan } from './plans.ts'
import type { EditorState, WindowState } from './plans.ts'
import { Results } from './Schedule.tsx'
import { AdjustmentDialog, LoanTerms } from './Terms.tsx'
import type { Adjustment } from './Terms.tsx'
import './style.css'

type Panel = 'library' | 'import' | 'export' | 'copy' | Adjustment
type Confirm = { title: string; message: string; action: string; run: () => void }

function help(t: Messages, modal: boolean) {
  const container = Array.from(document.querySelectorAll('dialog[open]')).at(-1) ?? document.body
  const steps: TourStep[] = []
  function add(id: string, title: string, description: string) {
    const target = container.querySelector<HTMLElement>(`[data-guide="${id}"]`)
    if (target?.getClientRects().length) steps.push({ id, title, description, target })
  }
  if (modal) {
    add('library', t.plans, t.helpPlans)
    add('import-dialog', t.importTitle, t.helpImport)
    add('export-dialog', t.exportTitle, t.helpExport)
    add('adjustment', t.change, t.helpChanges)
    if (!steps.length) steps.push({ title: t.app, description: t.helpSave })
  } else {
    steps.push({ title: t.app, description: t.helpIntro })
    add('plans', t.plans, t.helpPlans)
    add('import', t.import, t.helpImport)
    add('panes', t.schedule, t.helpPanes)
    add('terms', t.terms, t.helpTerms)
    add('changes', t.rateHistory, t.rateFromTip)
    add('prepayments', t.prepayment, t.prepayTip)
    add('overview', t.overview, t.paidTip)
    add('schedule', t.schedule, t.helpSchedule)
    add('save', t.save, t.helpSave)
    add('export', t.export, t.helpExport)
    steps.push({ title: t.widget, description: t.helpWidget })
  }
  return { container, steps, key: Date.now() }
}

function App({ init, locked }: FrameProps) {
  const t = useText()
  const [initial, setInitial] = useState<EditorState>()
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)
  const state = init.params?.fromWidget && !init.workspaceState?.draft ? null : init.workspaceState
  useEffect(() => {
    if (locked || initial) return
    const controller = new AbortController()
    setFailed(false)
    resume(state, t.defaultName, controller.signal).then(doc => {
      if (!controller.signal.aborted) setInitial(doc)
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true)
    })
    return () => controller.abort()
  }, [locked, initial, state, t, attempt])
  if (initial) return <Editor initial={initial} init={init} locked={locked} />
  return <div className="loading">
    {failed ? <Notice tone="error">{t.loadFailed} <Button onClick={() => setAttempt(n => n + 1)}>{t.retry}</Button></Notice> : t.loading}
  </div>
}

function Editor({ initial, init, locked }: FrameProps & { initial: EditorState }) {
  const t = useText()
  const signal = useLifetime()
  const today = useToday()
  const state = init.workspaceState?.id === initial.id ? init.workspaceState : undefined
  const [doc, setDoc] = useState(initial)
  const [pane, setPane] = useState<WindowState['pane']>(state?.pane === 'terms' ? 'terms' : 'schedule')
  const [year, setYear] = useState(typeof state?.year === 'string' ? state.year : '')
  const [operation, setOperation] = useState<'loading' | 'saving'>()
  const busy = !!operation
  const [error, setError] = useState('')
  const [panel, setPanel] = useState<Panel>()
  const [confirm, setConfirm] = useState<Confirm>()
  const [tour, setTour] = useState<ReturnType<typeof help>>()
  const { plan, dirty, revision } = doc
  const schedule = useMemo(() => calculate(plan), [plan])
  const status = 'error' in schedule ? null : summarize(schedule, today)
  const valid = !!plan.name.trim() && !!status

  useEffect(() => {
    if (locked) {
      setPanel(undefined)
      setConfirm(undefined)
      return
    }
    const payload: WindowState = { id: doc.id, year, pane }
    if (dirty) payload.draft = { revision, plan }
    const timer = setTimeout(() => void platform('workspace.state', 'save', payload, signal).catch(() => {}), 100)
    return () => clearTimeout(timer)
  }, [locked, doc.id, year, pane, dirty, revision, plan, signal])

  useEffect(() => {
    setTour(undefined)
    if (locked || confirm) return
    return onHost('help:open', () => setTour(help(t, !!panel)))
  }, [locked, panel, confirm, pane, t])

  function close() {
    setPanel(undefined)
  }
  function switchTo(next: EditorState) {
    setDoc(next)
    setPane('schedule')
    setYear('')
    setError('')
    close()
  }
  function leave(run: () => void) {
    close()
    if (!dirty) run()
    else setConfirm({ title: `${t.discard} · ${plan.name}`, action: t.discard, message: t.discardWarning, run })
  }
  function update(next: Plan) {
    setDoc({ ...doc, plan: next, dirty: true })
    setError('')
    close()
  }
  async function reload(id?: string) {
    setOperation('loading')
    close()
    try {
      const next = await resume(id ? { id, pane, year } : null, t.defaultName, signal)
      if (!signal.aborted) switchTo(next)
    } catch {
      setError(t.loadFailed)
    } finally {
      setOperation(undefined)
    }
  }
  async function save(target: EditorState) {
    close()
    setOperation('saving')
    setError('')
    const current = { ...target, plan: { ...target.plan, name: target.plan.name.trim() }, dirty: true }
    setDoc(current)
    try {
      const saved = await savePlan(current, signal)
      if (!signal.aborted) setDoc(saved)
    } catch (err) {
      if (err instanceof BackendError && err.status === 409) setDoc({ ...current, conflict: true })
      else setError(t.saveFailed)
    } finally {
      setOperation(undefined)
    }
  }
  async function drop(file: File) {
    setOperation('loading')
    try {
      const next = create(await readJSON(file, t.defaultName))
      if (!signal.aborted) leave(() => switchTo(next))
    } catch (err) {
      setError(err instanceof RangeError ? t.fileLimit : t.importInvalid)
    } finally {
      setOperation(undefined)
    }
  }
  useEffect(() => {
    if (locked || busy || panel || confirm) return
    return onHost<{ fromWidget?: boolean }>(`app:params:${init.appId}`, params => {
      if (params?.fromWidget) leave(() => void reload())
    })
  })
  if (locked) return null
  const statusText = operation ? t[operation] : dirty ? t.dirty : revision ? t.saved : t.sample
  return <Workspace surface="ambient" className="app"
    onDragOver={event => event.preventDefault()} onDrop={event => {
      event.preventDefault()
      const file = event.dataTransfer.files[0]
      if (file && !busy && !panel && !confirm && !tour) void drop(file)
    }}>
    <Toolbar className="bar">
      <Button data-guide="plans" icon="folder-open" aria-label={t.plans} title={t.plans} variant="quiet"
        disabled={busy} onClick={() => setPanel('library')}><span>{t.plans}</span></Button>
      <div className="document-title">
        <strong>{plan.name}</strong>
        <span role="status">{statusText}</span>
      </div>
      <Button data-guide="import" icon="upload" aria-label={t.import} title={t.import} disabled={busy}
        onClick={() => setPanel('import')}><span>{t.import}</span></Button>
      <Button data-guide="export" icon="download" aria-label={t.export} title={t.export} disabled={!valid || busy}
        onClick={() => setPanel('export')}><span>{t.export}</span></Button>
      <Button icon="copy" aria-label={t.saveAs} title={t.saveAs} disabled={!valid || busy}
        onClick={() => setPanel('copy')}><span>{t.saveAs}</span></Button>
      <Button data-guide="save" icon="save" variant="primary" loading={operation === 'saving'}
        disabled={busy || !valid || doc.conflict || (!dirty && revision > 0)} onClick={() => void save(doc)}>{t.save}</Button>
    </Toolbar>
    {error && <Notice tone="error">{error}</Notice>}
    {doc.conflict && <Notice tone="warning">{t.conflict}
      <Button disabled={busy} onClick={() => leave(() => void reload(doc.id))}>{t.reload}</Button>
    </Notice>}
    <div data-guide="panes" className="panes">
      <SegmentedControl<WindowState['pane']> value={pane} aria-label={t.app} onChange={setPane}
        options={[{ value: 'terms', label: t.terms }, { value: 'schedule', label: t.schedule }]} />
    </div>
    <div className="body" data-pane={pane} inert={busy}>
      <LoanTerms plan={plan} update={update} edit={setPanel} month={status?.next?.month ?? 1}
        reset={() => setConfirm({
          title: `${t.reset} · ${plan.name}`, message: t.resetTip, action: t.reset,
          run: () => revision ? void reload(doc.id) : switchTo(create(newPlan(t.defaultName), false)),
        })} />
      {'error' in schedule ? <main className="results">
        <Notice tone="warning">
          {schedule.month && `${t.month(schedule.month)} · `}{t[schedule.error]}
          {schedule.month && !termsError(plan.basicInfo) && <Button onClick={() => setPanel({
            month: schedule.month!, type: 'extra', index: 0, fixed: true,
          })}>{t.change}</Button>}
        </Notice>
      </main> : <Results key={doc.id} schedule={schedule} status={status!} today={today} year={year} chooseYear={setYear} edit={setPanel} />}
    </div>
    {panel === 'library' && <Library active={doc.id} dirty={dirty} close={close}
      create={() => leave(() => switchTo(create(newPlan(t.defaultName), false)))}
      choose={next => leave(() => switchTo({ ...next, dirty: false }))} reload={() => {
        switchTo(create(newPlan(t.defaultName), false))
        void reload()
      }} />}
    {panel === 'copy' && <PromptDialog open title={t.saveAs} inputLabel={t.name} required maxLength={50}
      defaultValue={`${plan.name.slice(0, 42)} · ${t.copy}`} confirmLabel={t.save} cancelLabel={t.cancel}
      onCancel={close} onConfirm={name => void save(create({ ...plan, name }))} />}
    {panel === 'import' && <ImportDialog choose={next => leave(() => switchTo(create(next)))} close={close} />}
    {panel === 'export' && !('error' in schedule) && <ExportDialog plan={plan} schedule={schedule} close={close} />}
    {typeof panel === 'object' && <AdjustmentDialog item={panel} plan={plan} update={update} close={close} />}
    {confirm && <ConfirmDialog open danger title={confirm.title} message={confirm.message} confirmLabel={confirm.action}
      cancelLabel={t.cancel} onCancel={() => setConfirm(undefined)} onConfirm={() => {
        setConfirm(undefined)
        confirm.run()
      }} />}
    {tour && createPortal(<Tour open key={tour.key} steps={tour.steps} onClose={() => setTour(undefined)}
      onCurrentChange={index => {
        const target = tour.steps[index]?.target
        if (target instanceof HTMLElement) target.scrollIntoView({ block: 'nearest' })
      }} />, tour.container)}
  </Workspace>
}

mount(App)
