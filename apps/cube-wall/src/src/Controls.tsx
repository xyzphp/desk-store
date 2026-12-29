import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ComponentProps } from 'react'
import {
  Button, ColorPicker, Field, Input, InputNumber, Modal, SegmentedControl, Select, Switch,
} from '@xyzos/desk-ui'
import { ArrowLeftRight, Check, ImageUp, Plus, Ruler, SlidersHorizontal, Sparkles } from 'lucide-react'
import { templates, zodiacStart } from './art.ts'
import { useText } from './locale.ts'
import type { Messages } from './locale.ts'
import { colorsFor, palettes, rgbOf } from './palettes.ts'
import { defaultCols, defaultRows, editPalette, editPixels, finishedSize, maxSize, projectName } from './project.ts'
import type { Project } from './project.ts'
import { paintWall } from './render.ts'

export function Dialog(props: Omit<ComponentProps<typeof Modal>, 'open'>) {
  const platform = document.documentElement.dataset.windowPlatform
  return <Modal open surface="solid" titlebarPlatform={platform === 'macos' ? 'macos' : 'windows'} {...props} />
}

export function Artwork({ pixels, width, colors }: { pixels: number[]; width: number; colors: string[] }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    paintWall(ref.current!, pixels, width, 4, false, colors)
  }, [pixels, width, colors])
  return <canvas ref={ref} aria-hidden="true" />
}

export function templateName(id: number, t: Messages) {
  return t.english ? t.templatesEN[id] : templates[id].name
}

function Thumbnail({ id, project, choose, caption, disabled }: {
  id: number; project: Project; choose: (id: number) => void; caption?: boolean; disabled?: boolean
}) {
  const t = useText()
  const grid = useMemo(() => templates[id].draw(), [id])
  const name = templateName(id, t)
  return <button className="thumbnail" title={name} aria-label={name} disabled={disabled} onClick={() => choose(id)}>
    <Artwork pixels={grid.pixels} width={grid.w} colors={colorsFor(project)} />
    {caption && <span>{name}</span>}
  </button>
}

type EditDialog = { project: Project; apply: (next: Project) => void; close: () => void }

export function Gallery({ project, choose, close }: Omit<EditDialog, 'apply'> & { choose: (id: number) => void }) {
  const t = useText()
  const [group, setGroup] = useState<'classic' | 'zodiac'>('zodiac')
  return <Dialog title={t.templates} onCancel={close} size="lg">
    <SegmentedControl variant="settings" aria-label={t.templates} value={group} onChange={setGroup}
      options={[{ value: 'zodiac', label: t.zodiac }, { value: 'classic', label: t.classic }]} />
    <div className="gallery" data-guide="gallery">
      {templates.map((_, id) => (id >= zodiacStart) === (group === 'zodiac') &&
        <Thumbnail key={id} id={id} project={project} choose={choose} caption />)}
    </div>
  </Dialog>
}

export function Palette({ value, set, colors }: { value: number; set: (color: number) => void; colors: string[] }) {
  const t = useText()
  const [r, g, b] = rgbOf(colors[value])
  const tick = r * 0.299 + g * 0.587 + b * 0.114 > 155 ? 'var(--ds-shade)' : 'var(--ds-highlight)'
  return <div className="palette" role="group" aria-label={t.palette}>
    {colors.map((color, i) => <button key={i} style={{ background: color }} onClick={() => set(i)}
      aria-pressed={i === value} aria-label={t.colors[i]} title={`${t.colors[i]} (${i + 1}) · ${color.toUpperCase()}`}>
      {value === i && <Check color={tick} strokeWidth={3} />}
    </button>)}
  </div>
}

export function ColorDialog({ project, apply, close, mode, initial }: EditDialog & {
  mode: 'tune' | 'replace'; initial: number
}) {
  const t = useText()
  const preset = palettes[project.palette]
  const [colors, setColors] = useState(() => colorsFor(project))
  const [slot, setSlot] = useState(initial)
  const [target, setTarget] = useState((initial + 1) % 6)
  const replacing = mode === 'replace'
  const pixels = useMemo(() => replacing ? project.pixels.map(c => c === slot ? target : c) : project.pixels,
    [slot, target, project.pixels, replacing])
  return <Dialog title={t[mode]} onCancel={close} size="lg" footer={<>
    <Button onClick={close}>{t.cancel}</Button>
    <Button variant="primary" disabled={replacing && (target === slot || !project.pixels.includes(slot))}
      onClick={() => apply(replacing ? editPixels(project, pixels) : editPalette(project, colors))}>{t.apply}</Button>
  </>}>
    <div className="adjust" data-guide={mode}>
      <div className="art-preview"><Artwork pixels={pixels} width={project.cols * 3} colors={colors} /></div>
      <div className="stack">
        {replacing && <h3>{t.from}</h3>}
        <Palette value={slot} set={setSlot} colors={colors} />
        {replacing ? <>
          <h3>{t.to}</h3>
          <Palette value={target} set={setTarget} colors={colors} />
        </> : <>
          <Field label={`${t.colors[slot]} · HEX`}>
            <ColorPicker value={colors[slot]} clearable={false} onValueChange={next => {
              if (/^#[a-f0-9]{6}$/i.test(next)) setColors(colors.map((color, i) => i === slot ? next.toLowerCase() : color))
            }} />
          </Field>
          <Button onClick={() => setColors(preset.colors)}>{t.restore}</Button>
        </>}
      </div>
    </div>
  </Dialog>
}

export function Dimensions({ project, apply, close, create }: EditDialog & { create: boolean }) {
  const t = useText()
  const [name, setName] = useState('')
  const [cols, setCols] = useState<number | null>(create ? defaultCols : project.cols)
  const [rows, setRows] = useState<number | null>(create ? defaultRows : project.rows)
  const [edge, setEdge] = useState<number | null>(Number((project.size * 10).toFixed(2)))
  const [gap, setGap] = useState<number | null>(project.gapMM)
  const [spaced, setSpaced] = useState(project.spaced)
  const valid = cols && rows && edge && gap && cols >= 1 && cols <= maxSize && rows >= 1 && rows <= maxSize &&
    Number.isInteger(cols) && Number.isInteger(rows) && edge >= 10 && edge <= 300 && gap >= 0.1 && gap <= 30
  const next = valid ? { ...project, cols, rows, size: edge / 10, gapMM: gap, spaced } : null
  function submit() {
    if (!next) return
    apply(create ? {
      ...next, name: projectName(name, t.untitled), template: undefined,
      pixels: Array(next.cols * next.rows * 9).fill(5), completed: [],
    } : next)
  }
  return <Dialog title={create ? t.newWall : t.dimensions} onCancel={close} footer={<>
    <Button onClick={close}>{t.cancel}</Button>
    <Button variant="primary" disabled={!next} onClick={submit}>{create ? t.create : t.apply}</Button>
  </>}>
    <div className="stack" data-guide="wall-size">
      {create && <Field label={t.name}><Input value={name} maxLength={50} placeholder={t.untitled}
        onChange={event => setName(event.target.value)} /></Field>}
      <div className="pair">
        <Field label={t.cols} tip={t.sizeTip}>
          <InputNumber min={1} max={maxSize} precision={0} value={cols} onValueChange={setCols} />
        </Field>
        <Field label={t.rows}>
          <InputNumber min={1} max={maxSize} precision={0} value={rows} onValueChange={setRows} />
        </Field>
        <Field label={t.size}>
          <InputNumber min={10} max={300} step={0.1} precision={2} unit="mm" value={edge} onValueChange={setEdge} />
        </Field>
        <Field label={t.gap}>
          <InputNumber min={0.1} max={30} step={0.1} precision={2} unit="mm" value={gap} onValueChange={setGap} />
        </Field>
      </div>
      <Switch checked={spaced} onCheckedChange={setSpaced}>{t.spacing}</Switch>
      {next && <strong>{t.cubes} {next.cols * next.rows} · {finishedSize(next)}</strong>}
    </div>
  </Dialog>
}

export type ControlPanel = 'new' | 'dimensions' | 'tune' | 'replace' | 'gallery' | 'upload' | 'generate'

interface InspectorProps {
  project: Project
  canSwitch: boolean
  open: (panel: ControlPanel) => void
  choose: (id: number) => void
  commit: (project: Project) => void
  color: number
  pick: (color: number) => void
  grid: boolean
  axes: boolean
  setGrid: (value: boolean) => void
  setAxes: (value: boolean) => void
}

export function Inspector({ project, open, choose, canSwitch, commit, color, pick, grid, axes, setGrid, setAxes }: InspectorProps) {
  const t = useText()
  return <aside className="inspector">
    <section data-guide="source">
      <div className="row">
        <h2>{t.source}</h2>
        <Button variant="quiet" disabled={!canSwitch} onClick={() => open('new')}><Plus />{t.new}</Button>
      </div>
      <div className="pair">
        <Button disabled={!canSwitch} onClick={() => open('upload')}><ImageUp />{t.upload}</Button>
        <Button disabled={!canSwitch} onClick={() => open('generate')}><Sparkles />{t.generate}</Button>
      </div>
      <div className="row">
        <span>{t.templates}</span>
        <Button variant="quiet" size="sm" disabled={!canSwitch} onClick={() => open('gallery')}>{t.more}</Button>
      </div>
      <div className="samples">
        {[0, 1, zodiacStart + 2, zodiacStart + 3, zodiacStart + 4].map(id =>
          <Thumbnail key={id} id={id} project={project} choose={choose} disabled={!canSwitch} />)}
      </div>
    </section>
    <section data-guide="dimensions">
      <div className="row">
        <h2>{t.dimensions}</h2>
        <Button onClick={() => open('dimensions')}><Ruler />{project.cols} × {project.rows}</Button>
      </div>
      <div className="row"><span>{t.cubes}</span><strong>{project.cols * project.rows}</strong></div>
      <div className="row"><span>{t.finished}</span><strong>{finishedSize(project)}</strong></div>
    </section>
    <section>
      <div className="row">
        <h2>{t.palette}</h2>
        <Select aria-label={t.scheme} value={project.palette} onChange={e => commit({ ...project, palette: Number(e.target.value) })}>
          {palettes.map(({ name }, i) => <option key={name} value={i}>{t.english ? t.palettes[i] : name}</option>)}
        </Select>
      </div>
      <Palette value={color} set={pick} colors={colorsFor(project)} />
      <div className="pair">
        <Button variant="quiet" onClick={() => open('tune')}><SlidersHorizontal />{t.tune}</Button>
        <Button variant="quiet" onClick={() => open('replace')}><ArrowLeftRight />{t.replace}</Button>
      </div>
    </section>
    <section>
      <div className="row">
        <Switch checked={grid} onCheckedChange={setGrid}>{t.grid}</Switch>
        <Switch checked={axes} onCheckedChange={setAxes}>{t.axes}</Switch>
      </div>
    </section>
  </aside>
}
