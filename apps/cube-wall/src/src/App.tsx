import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button, ConfirmDialog, Notice, PromptDialog, SegmentedControl, Tour, Workspace } from '@xyzos/desk-ui'
import type { TourStep } from '@xyzos/desk-ui'
import { ArrowLeft, BookOpen, CloudCheck, Download, FolderOpen, PencilLine, Save } from 'lucide-react'
import { onHost } from './bridge.ts'
import type { WindowState } from './bridge.ts'
import { ColorDialog, Dimensions, Gallery, Inspector, Palette, templateName } from './Controls.tsx'
import type { ControlPanel } from './Controls.tsx'
import { Guide, PrintGuide } from './Guide.tsx'
import { GenerateDialog, ImportDialog } from './Images.tsx'
import { ExportDialog, Library } from './Library.tsx'
import { useText } from './locale.ts'
import type { Messages } from './locale.ts'
import { colorsFor } from './palettes.ts'
import { editPixels, example, projectName, resizeProject } from './project.ts'
import type { Project } from './project.ts'
import { newDocument, resume, useProjectSave } from './projects.ts'
import type { Document } from './projects.ts'
import { tools, WallCanvas } from './Workspace.tsx'
import type { Tool } from './Workspace.tsx'

type Panel = ControlPanel | 'library' | 'import' | 'rename' | 'clear' | 'discard' | 'export' | 'print'
type History = { past: Project[]; present: Project; future: Project[] }
type Pane = 'canvas' | 'controls'

export function App({ workspace, locked }: { workspace?: WindowState | null; locked: boolean }) {
  const t = useText()
  const [current, setCurrent] = useState<Document>()
  const [restore, setRestore] = useState(workspace)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (current || locked) return
    const controller = new AbortController()
    setFailed(false)
    resume(restore, templateName(0, t), controller.signal).then(doc => {
      if (!controller.signal.aborted) setCurrent(doc)
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true)
    })
    return () => controller.abort()
  }, [current, restore, locked, attempt, t])
  if (!current) return <div className="loading">
    {failed ? <Notice tone="error">{t.loadFailed} <Button onClick={() => setAttempt(attempt + 1)}>{t.retry}</Button></Notice> : t.loading}
  </div>
  return <Editor key={current.id} initial={current} locked={locked}
    restore={restore?.id === current.id ? restore : null}
    reopen={view => { setRestore(view); setCurrent(undefined) }}
    choose={next => { setRestore(null); setCurrent(next) }} />
}

function helpSteps(t: Messages, panel: Panel | null, guide: boolean) {
  const steps: TourStep[] = []
  const scope = Array.from(document.querySelectorAll('dialog[open]')).at(-1)
  function add(id: string, title: string, description: string) {
    const target = (scope ?? document).querySelector<HTMLElement>(`[data-guide="${id}"]`)
    if (target?.getClientRects().length) steps.push({ id, title, description, target })
  }
  if (panel) {
    add('adjust', t.adjust, t.imageHelp)
    add('import', t.upload, t.fileHelp)
    add('generate', t.generate, t.generateHelp)
    add('library', t.projects, t.projectsHelp)
    add('export-dialog', t.export, t.exportHelp)
    add('gallery', t.templates, t.galleryHelp)
    add('wall-size', t.dimensions, panel === 'new' ? t.settingsHelp : t.sizeTip)
    add('tune', t.tune, t.tuneHelp)
    add('replace', t.replace, t.replaceHelp)
    add('print', t.print, t.printHelp)
    if (!steps.length) steps.push({ title: t.help, description: t.projectsHelp })
  } else {
    steps.push({ title: t.help, description: guide ? t.guideHelp : t.intro })
    add('library-button', t.projects, t.projectsHelp)
    add('panes', guide ? t.guide : t.settings, t.paneHelp)
    add('source', t.source, t.sourceHelp)
    add('dimensions', t.dimensions, t.settingsHelp)
    add('tools', t.tools, t.toolsHelp)
    add('preview', t.preview, t.previewHelp)
    add('steps', t.moves, t.stepsHelp)
    add('mark', t.progress, t.markHelp)
    if (!guide) add('guide', t.guide, t.guideHelp)
    add('export', t.export, t.exportHelp)
  }
  return { steps, container: scope ?? document.body }
}

function Editor({ initial, restore, locked, choose, reopen }: {
  initial: Document; restore: WindowState | null; locked: boolean
  choose: (next?: Document) => void; reopen: (view: WindowState) => void
}) {
  const t = useText()
  const [history, setHistory] = useState<History>({ past: [], present: initial.project, future: [] })
  const { past, present: project, future } = history
  const [tool, setTool] = useState<Tool>('pencil')
  const [space, setSpace] = useState(false)
  const [color, setColor] = useState(0)
  const [grid, setGrid] = useState(restore?.grid !== false)
  const [axes, setAxes] = useState(restore?.axes === true)
  const [preview, setPreview] = useState(false)
  const [selected, select] = useState<number | null>(() => {
    const value = restore?.selected
    return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < project.cols * project.rows ? value : null
  })
  const [panel, open] = useState<Panel | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)
  const [pane, setPane] = useState<Pane>('canvas')
  const [tour, setTour] = useState<ReturnType<typeof helpSteps> & { key: number }>()
  const guide = selected !== null
  const total = project.cols * project.rows
  const { busy, failure, revision, save } = useProjectSave(initial, project, { grid, axes, selected }, locked)
  const canSwitch = !failure && !busy

  function close() {
    open(null)
    setFile(null)
  }
  function commit(next: Project) {
    if (project !== next) setHistory({ past: [...past.slice(-59), project], present: next, future: [] })
  }
  function undo() {
    if (past.length) setHistory({ past: past.slice(0, -1), present: past[past.length - 1], future: [project, ...future] })
  }
  function redo() {
    if (future.length) setHistory({ past: [...past, project], present: future[0], future: future.slice(1) })
  }
  function create(next: Project) {
    if (canSwitch) choose(newDocument(next))
  }
  function copy() {
    const name = projectName(`${t.copy} · ${project.name}`, t.untitled)
    choose(newDocument({ ...project, name }))
  }
  function fromTemplate(id: number) {
    create({ ...example(id, project.cols, project.rows, project), name: templateName(id, t) })
  }
  function pick(value: number) {
    setColor(value)
    if (tool !== 'fill') setTool('pencil')
    setPreview(false)
    setPane('canvas')
  }
  function selectCube(index: number) {
    select(index)
    setPane('controls')
  }
  function toggleGuide() {
    setPreview(false)
    if (guide) {
      select(null)
      setPane('canvas')
    } else {
      const done = new Set(project.completed)
      let i = 0
      while (done.has(i)) i++
      selectCube(i === total ? 0 : i)
    }
  }
  function receive(next: File) {
    setFile(next)
    open(/\.json$/i.test(next.name) ? 'import' : 'upload')
  }
  useEffect(() => {
    if (locked) {
      close()
      setDragging(false)
      setSpace(false)
    }
  }, [locked])
  useEffect(() => {
    setTour(undefined)
    if (locked) return
    return onHost('help:open', () => setTour({ ...helpSteps(t, panel, guide), key: Date.now() }))
  }, [panel, guide, pane, preview, locked, t])
  useEffect(() => {
    if (panel || locked || tour) {
      setSpace(false)
      return
    }
    function handleKey(event: KeyboardEvent) {
      if (event.isComposing || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement ||
        event.target instanceof HTMLSelectElement) return
      const key = event.key.toLowerCase()
      const modifier = event.ctrlKey || event.metaKey
      if (key === 'escape') {
        select(null)
        setPane('canvas')
        setPreview(false)
      } else if (key === ' ' && !(event.target instanceof HTMLButtonElement && event.target.matches(':focus-visible'))) {
        event.preventDefault()
        setSpace(true)
      } else if (modifier && key === 's') {
        event.preventDefault()
        if (!busy && failure !== 'conflict') save()
      } else if (selected !== null) {
        const delta: Record<string, number> = { arrowup: -project.cols, arrowdown: project.cols, arrowleft: -1, arrowright: 1 }
        const next = selected + delta[key]
        if (next >= 0 && next < total) {
          event.preventDefault()
          select(next)
        }
      } else if (modifier && (key === 'z' || key === 'y')) {
        event.preventDefault()
        if (key === 'y' || event.shiftKey) redo()
        else undo()
      } else if (!modifier && !preview) {
        const match = tools.find(item => key === item.hotkey.toLowerCase())
        if (match) setTool(match.key)
        if (/^[1-6]$/.test(key)) pick(Number(key) - 1)
      }
    }
    function release(event: KeyboardEvent) { if (event.code === 'Space') setSpace(false) }
    function blur() { setSpace(false) }
    function paste(event: ClipboardEvent) {
      const image = event.clipboardData?.files[0]
      if (canSwitch && !guide && image?.type.startsWith('image/')) receive(image)
    }
    window.addEventListener('keydown', handleKey)
    window.addEventListener('keyup', release)
    window.addEventListener('blur', blur)
    window.addEventListener('paste', paste)
    return () => {
      window.removeEventListener('keydown', handleKey)
      window.removeEventListener('keyup', release)
      window.removeEventListener('blur', blur)
      window.removeEventListener('paste', paste)
    }
  })

  if (locked) return null
  const canDrop = !panel && !guide && !tour && canSwitch
  return <Workspace surface="ambient" className="app"
    onDragOver={e => { e.preventDefault(); if (canDrop) setDragging(true) }}
    onDragLeave={e => { if (!e.relatedTarget) setDragging(false) }}
    onDrop={e => {
      e.preventDefault()
      setDragging(false)
      if (canDrop && e.dataTransfer.files[0]) receive(e.dataTransfer.files[0])
    }}>
    <header className="topbar">
      <Button variant="quiet" title={t.projects} aria-label={t.projects} data-guide="library-button"
        disabled={!canSwitch} onClick={() => open('library')}><FolderOpen /><span>{t.projects}</span></Button>
      <Button className="title" variant="quiet" title={t.rename} onClick={() => open('rename')}>
        <span>{project.name}</span><PencilLine />
      </Button>
      <div className="save-state" role="status">
        {busy ? t.saving : !failure && (revision
          ? <><CloudCheck />{t.saved}</>
          : <Button variant="quiet" title={t.sample} aria-label={t.sample} onClick={save}><Save /><span>{t.sample}</span></Button>)}
      </div>
      <Button className="export" title={t.export} aria-label={t.export} data-guide="export"
        onClick={() => open('export')}><Download /><span>{t.export}</span></Button>
      <Button variant={guide ? 'default' : 'primary'} className="guide-toggle" data-guide="guide"
        aria-label={guide ? t.back : t.guide} title={guide ? t.back : t.guide} onClick={toggleGuide}>
        {guide ? <ArrowLeft /> : <BookOpen />}<span>{guide ? t.back : t.guide}</span>
      </Button>
    </header>
    {failure && <Notice tone="warning">
      {failure === 'error' ? t.saveFailed : t[failure]}
      <div className="buttons">
        {failure !== 'conflict' && <Button onClick={save}>{failure === 'recovered' ? t.save : t.retry}</Button>}
        <Button onClick={copy}>{t.copy}</Button>
        <Button onClick={() => open('discard')}>{t.reopen}</Button>
      </div>
    </Notice>}
    <div className="mobile-panes" data-guide="panes">
      <SegmentedControl variant="settings" aria-label={t.help} value={pane} onChange={setPane}
        options={[{ value: 'canvas', label: t.canvas }, { value: 'controls', label: guide ? t.guide : t.settings }]} />
    </div>
    <div className="editor" data-pane={pane}>
      <div className="canvas-pane">
        <WallCanvas project={project} commit={commit} tool={tool} changeTool={setTool} color={color}
          pick={pick} undo={past.length ? undo : undefined} redo={future.length ? redo : undefined}
          clear={() => open('clear')} grid={grid} axes={axes} selected={selected} onSelect={selectCube}
          preview={preview} setPreview={setPreview} space={space} />
        {!guide && !preview && <div className="quick-palette">
          <Palette value={color} set={pick} colors={colorsFor(project)} />
        </div>}
      </div>
      {selected !== null ? <Guide project={project} index={selected} select={select} print={() => open('print')}
        progress={completed => commit({ ...project, completed })} /> :
        <Inspector project={project} open={open} choose={fromTemplate} canSwitch={canSwitch}
          commit={commit} grid={grid} axes={axes} setGrid={setGrid} setAxes={setAxes} color={color} pick={pick} />}
    </div>
    {panel === 'library' && <Library active={initial.id} choose={choose} create={() => open('new')} copy={copy}
      upload={() => open('import')} close={close} reload={() => choose()} />}
    {panel === 'discard' && <ConfirmDialog open danger title={t.discard} message={t.discardWarning}
      cancelLabel={t.cancel} confirmLabel={t.discard} onCancel={close}
      onConfirm={() => reopen({ id: initial.id, grid, axes, selected: null })} />}
    {panel === 'rename' && <PromptDialog open title={t.rename} inputLabel={t.name} defaultValue={project.name}
      selectInputOnOpen maxLength={50} required confirmLabel={t.save} cancelLabel={t.cancel}
      onCancel={close} onConfirm={value => {
        const name = projectName(value, project.name)
        if (name !== project.name) commit({ ...project, name })
        close()
      }} />}
    {(panel === 'new' || panel === 'dimensions') && <Dimensions project={project} create={panel === 'new'} close={close}
      apply={next => {
        if (panel === 'new') return create(next)
        const resized = resizeProject(project, next.cols, next.rows)
        commit({ ...next, pixels: resized.pixels, completed: resized.completed })
        close()
      }} />}
    {panel === 'gallery' && <Gallery project={project} choose={fromTemplate} close={close} />}
    {(panel === 'tune' || panel === 'replace') && <ColorDialog project={project} initial={color} mode={panel}
      close={close} apply={next => { commit(next); close() }} />}
    {panel === 'clear' && <ConfirmDialog open danger title={`${t.clear} “${project.name}”`} message={t.clearWarning}
      cancelLabel={t.cancel} confirmLabel={t.clear} onCancel={close} onConfirm={() => {
        commit(editPixels(project, Array(total * 9).fill(5)))
        if (color === 5) setColor(0)
        close()
      }} />}
    {panel === 'export' && <ExportDialog project={project} close={close} print={() => open('print')} />}
    {panel === 'print' && <PrintGuide project={project} close={close} />}
    {(panel === 'upload' || panel === 'import') && <ImportDialog json={panel === 'import'} file={file}
      project={project} create={create} close={close} />}
    {panel === 'generate' && <GenerateDialog project={project} create={create} close={close} />}
    {dragging && <div className="drag-cover">{t.drop}</div>}
    {tour && createPortal(<Tour key={tour.key} open steps={tour.steps} onClose={() => setTour(undefined)}
      onCurrentChange={index => {
        const target = tour.steps[index]?.target
        if (target instanceof HTMLElement) target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }} />, tour.container)}
  </Workspace>
}
