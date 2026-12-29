import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { Button } from '@xyzos/desk-ui'
import {
  Box, Check, Eraser, Hand, Minus, PaintBucket, Pencil, Pipette, Plus, Redo2,
  RotateCcw, Scan, Trash2, Undo2, X,
} from 'lucide-react'
import { faceAt, solveFace, solved, turn } from './cube.ts'
import { colorsFor } from './palettes.ts'
import { editPixels, fill, gapRatio, line, span } from './project.ts'
import type { Project } from './project.ts'
import { paintWall } from './render.ts'
import { useText } from './locale.ts'

export const tools = [
  { key: 'pencil', icon: Pencil, hotkey: 'B' },
  { key: 'eraser', icon: Eraser, hotkey: 'E' },
  { key: 'fill', icon: PaintBucket, hotkey: 'G' },
  { key: 'pick', icon: Pipette, hotkey: 'I' },
  { key: 'pan', icon: Hand, hotkey: 'H' },
] as const
export type Tool = typeof tools[number]['key']

type Props = {
  project: Project
  commit: (next: Project) => void
  tool: Tool
  changeTool: (tool: Tool) => void
  color: number
  pick: (color: number) => void
  undo?: () => void
  redo?: () => void
  clear: () => void
  grid: boolean
  axes: boolean
  selected: number | null
  onSelect: (index: number) => void
  preview: boolean
  setPreview: (active: boolean) => void
  space: boolean
}

type Point = { x: number; y: number }
type Gesture =
  | { type: 'pan' | 'rotate'; start: Point; initial: Point }
  | { type: 'select'; start: Point; initial: Point; index: number }
  | { type: 'draw'; pixels: number[]; last: number; color: number }
  | { type: 'pinch'; distance: number; zoom: number; initial: Point; start: Point }

const origin = { x: 0, y: 0 }
const defaultAngle = { x: -28, y: -18 }
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))

function Axes({ cols, rows, cell, gap }: { cols: number; rows: number; cell: number; gap: number }) {
  const interval = cell > 23 ? 1 : cell > 10 ? 3 : cell > 4 ? 5 : 10
  return <>
    <div className="axis axis-x" style={{ gap }}>{Array.from({ length: cols }, (_, i) =>
      <span key={i}>{i % interval === 0 ? i + 1 : ''}</span>)}</div>
    <div className="axis axis-y" style={{ gap }}>{Array.from({ length: rows }, (_, i) =>
      <span key={i}>{i % interval === 0 ? i + 1 : ''}</span>)}</div>
  </>
}

function WallEdge({ project, side }: { project: Project; side: 'top' | 'right' | 'left' | 'bottom' }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const { cols, rows, pixels } = project
    const horizontal = side === 'top' || side === 'bottom'
    const sideIndex = { top: 0, right: 1, bottom: 3, left: 4 }[side]
    const cells: number[] = []
    const width = horizontal ? cols * 3 : 3
    const length = horizontal ? cols : rows
    for (let i = 0; i < length; i++) {
      const index = horizontal
        ? i + (side === 'bottom' ? (rows - 1) * cols : 0)
        : i * cols + (side === 'right' ? cols - 1 : 0)
      const face = faceAt(pixels, cols, index)
      const cube = solveFace(face).reduce(turn, solved(face[4]))
      for (let j = 0; j < 9; j++) {
        const at = horizontal ? i * 3 + j % 3 + Math.floor(j / 3) * width : i * 9 + j
        cells[at] = cube[sideIndex * 9 + j]
      }
    }
    const ratio = gapRatio(project)
    const detail = Math.min(18, 4096 / (3 * span(length, ratio)))
    paintWall(ref.current!, cells, width, detail, true, colorsFor(project), ratio)
  }, [project, side])
  const ratio = gapRatio(project)
  const dimension = side === 'top' || side === 'bottom'
    ? { height: `${100 / span(project.rows, ratio)}%` } : { width: `${100 / span(project.cols, ratio)}%` }
  return <canvas ref={ref} className={`wall-edge ${side}`} style={dimension} />
}

export function WallCanvas(props: Props) {
  const t = useText()
  const { project, tool, color, preview, setPreview, space, selected } = props
  const { cols, rows, pixels } = project
  const colors = colorsFor(project)
  const guide = selected !== null
  const grid = props.grid || guide || preview
  const axes = (props.axes || guide) && !preview
  const surface = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const pointers = useRef(new Map<number, Point>())
  const [draft, setDraft] = useState<number[] | null>(null)
  const [viewport, setViewport] = useState({ w: 0, h: 0 })
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState(origin)
  const [angle, setAngle] = useState(defaultAngle)
  const [hover, setHover] = useState(-1)
  const [dragging, setDragging] = useState(false)
  const mobile = viewport.w < 640
  const ratio = gapRatio(project)
  const across = span(cols, ratio)
  const downwards = span(rows, ratio)
  const portrait = across / downwards <= 1.06
  const vertical = portrait && viewport.w >= 510 && viewport.h >= 410
  const narrowMargin = viewport.w - (viewport.h - 80) * across / downwards < 430
  const paddingX = vertical ? 196 : mobile ? (axes ? 58 : 36) : viewport.w < 850 ? 80 : 114
  const paddingY = guide ? 80 : vertical ? (narrowMargin ? 144 : 88) : mobile ? 134 : 160
  const available = Math.max(0.1, Math.min((viewport.w - paddingX) / across, (viewport.h - paddingY) / downwards))
  // Repeat each 3 × 3 face at the same device-pixel phase when fitted.
  const density = window.devicePixelRatio || 1
  const devicePitch = available * (1 + ratio) * density
  const fit = devicePitch >= 12 ? Math.round(devicePitch) / ((1 + ratio) * density) : available
  const unit = fit * zoom * (preview ? 0.9 : 1)
  const maxZoom = Math.max(5, Math.ceil(54 / fit))
  const width = unit * across
  const height = unit * downwards
  const pitch = unit * (1 + ratio)
  const maxOffsetX = Math.max(0, (width + viewport.w) / 2 - 70)
  const maxOffsetY = Math.max(0, (height + viewport.h) / 2 - 92)
  const displayTool = space ? 'pan' : tool

  useLayoutEffect(() => {
    const ro = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry.contentRect
      setViewport({ w, h })
    })
    ro.observe(surface.current!)
    return () => ro.disconnect()
  }, [])

  useLayoutEffect(() => {
    const current = draft ?? pixels
    const detail = Math.min(2600 / Math.max(across, downwards) / 3, Math.max(3, unit * density * 2 / 3))
    paintWall(canvas.current!, current, cols * 3, detail, grid, colors, ratio)
  }, [draft, pixels, cols, grid, colors, ratio, across, downwards, unit, density])

  function fitView() {
    setZoom(1)
    setOffset(origin)
    setAngle(defaultAngle)
  }

  useLayoutEffect(fitView, [cols, rows, preview, guide])
  useEffect(() => {
    if (selected === null || !surface.current) return
    if (zoom <= 1 && offset.x === 0 && offset.y === 0) return
    const x = (selected % cols + 0.5 - cols / 2) * pitch
    const y = (Math.floor(selected / cols) + 0.5 - rows / 2) * pitch
    setOffset(o => ({
      x: Math.abs(x + o.x) > (viewport.w - unit) / 2 - 25 ? -x : o.x,
      y: Math.abs(y + o.y) > (viewport.h - unit) / 2 - 78 ? -y : o.y,
    }))
  }, [selected, cols, rows])

  function changeZoom(next: number, point = origin) {
    const z = clamp(Math.round(next * 100) / 100, 0.2, maxZoom)
    setOffset({ x: point.x + (offset.x - point.x) * z / zoom, y: point.y + (offset.y - point.y) * z / zoom })
    setZoom(z)
  }

  useEffect(() => {
    const el = surface.current!
    function wheel(e: WheelEvent) {
      e.preventDefault()
      const bounds = el.getBoundingClientRect()
      const p = { x: e.clientX - bounds.x - bounds.width / 2, y: e.clientY - bounds.y - bounds.height / 2 }
      changeZoom(zoom * Math.exp(-clamp(e.deltaY, -150, 150) * 0.0017), p)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  })

  function hit(e: ReactPointerEvent, cells: number) {
    const rect = canvas.current!.getBoundingClientRect()
    function locate(pixel: number) {
      const cube = Math.floor((pixel + (pitch - unit) / 2) / pitch)
      const sticker = clamp(Math.floor((pixel - cube * pitch) * cells / unit), 0, cells - 1)
      return cube * cells + sticker
    }
    if (e.clientX < rect.left || e.clientX >= rect.right || e.clientY < rect.top || e.clientY >= rect.bottom) return -1
    const x = locate((e.clientX - rect.left) * width / rect.width)
    const y = locate((e.clientY - rect.top) * height / rect.height)
    if (x < 0 || y < 0 || x >= cols * cells || y >= rows * cells) return -1
    return y * cols * cells + x
  }

  function pinch() {
    const [a, b] = pointers.current.values()
    const rect = surface.current!.getBoundingClientRect()
    const center = { x: (a.x + b.x - viewport.w) / 2 - rect.left, y: (a.y + b.y - viewport.h) / 2 - rect.top }
    return { center, distance: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)) }
  }

  function down(e: ReactPointerEvent<HTMLDivElement>) {
    e.preventDefault()
    const start = { x: e.clientX, y: e.clientY }
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, start)
    setHover(-1)
    if (pointers.current.size >= 2) {
      const { center, distance } = pinch()
      gesture.current = { type: 'pinch', initial: offset, zoom, start: center, distance }
      setDraft(null)
      return
    }
    const index = hit(e, 3)
    if (preview) {
      gesture.current = { type: 'rotate', start, initial: angle }
      setDragging(true)
    } else if (space || e.button === 1 || index < 0 || (!guide && tool === 'pan')) {
      gesture.current = { type: 'pan', start, initial: offset }
      setDragging(true)
    } else if (guide) {
      gesture.current = { type: 'select', start, initial: offset, index: hit(e, 1) }
    } else if (tool === 'pick' || e.button === 2 || e.altKey) {
      props.pick(pixels[index])
    } else if (tool === 'fill') {
      const copy = pixels.slice()
      fill(copy, cols * 3, index, color)
      props.commit(editPixels(project, copy))
    } else {
      const paint = tool === 'eraser' ? 5 : color
      const copy = pixels.slice()
      copy[index] = paint
      gesture.current = { type: 'draw', pixels: copy, last: index, color: paint }
      setDraft(copy)
    }
  }

  function move(e: ReactPointerEvent) {
    const current = gesture.current
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (!current) {
      setHover(preview || space || e.pointerType === 'touch' ? -1 : hit(e, guide ? 1 : 3))
      return
    }
    if (current.type === 'pinch') {
      if (pointers.current.size < 2) return
      const { center, distance } = pinch()
      const z = clamp(current.zoom * distance / current.distance, 0.2, maxZoom)
      setZoom(z)
      setOffset({
        x: center.x + (current.initial.x - current.start.x) * z / current.zoom,
        y: center.y + (current.initial.y - current.start.y) * z / current.zoom,
      })
      return
    }
    if (current.type === 'draw') {
      const index = hit(e, 3)
      if (index >= 0 && index !== current.last) {
        line(current.pixels, cols * 3, current.last < 0 ? index : current.last, index, current.color)
        setDraft(current.pixels.slice())
      }
      current.last = index
      return
    }
    const dx = e.clientX - current.start.x
    const dy = e.clientY - current.start.y
    if (current.type === 'rotate') {
      setAngle({ x: clamp(current.initial.x + dx * 0.35, -72, 72), y: clamp(current.initial.y - dy * 0.35, -65, 65) })
    } else if (current.type === 'pan' || Math.hypot(dx, dy) > 5) {
      gesture.current = { ...current, type: 'pan' }
      setDragging(true)
      setOffset({ x: clamp(current.initial.x + dx, -maxOffsetX, maxOffsetX), y: clamp(current.initial.y + dy, -maxOffsetY, maxOffsetY) })
    }
  }

  function up(e: ReactPointerEvent) {
    const current = gesture.current
    pointers.current.delete(e.pointerId)
    gesture.current = null
    if (e.type === 'pointerup') {
      if (current?.type === 'draw' && current.pixels.length === pixels.length) props.commit(editPixels(project, current.pixels))
      if (current?.type === 'select') props.onSelect(current.index)
    }
    setDraft(null)
    setDragging(false)
  }

  function position(index: number, cells: number) {
    const offsetAt = (i: number) => Math.floor(i / cells) * pitch + (i % cells) * unit / cells
    return {
      width: unit / cells, height: unit / cells,
      left: offsetAt(index % (cols * cells)), top: offsetAt(Math.floor(index / (cols * cells))),
    }
  }

  return <main className={`workspace ${preview ? 'preview' : ''} ${vertical ? 'vertical' : ''}`} aria-label={t.canvas} data-guide="canvas">
    <div ref={surface} className={`surface ${dragging ? 'dragging' : ''}`}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onPointerLeave={() => setHover(-1)} onContextMenu={e => e.preventDefault()}>
      <div className="wall" style={{
        width, height,
        transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) ${preview ? `perspective(${Math.max(viewport.w, viewport.h) * 3.6}px) rotateX(${angle.y}deg) rotateY(${angle.x}deg)` : ''}`,
      }}>
        {axes && <Axes cols={cols} rows={rows} cell={unit} gap={unit * ratio} />}
        <canvas ref={canvas} className={`mosaic ${grid ? 'grid' : ''} cursor-${preview ? 'pan' : guide && !space ? 'select' : displayTool}`}
          aria-label={`${project.name} · ${cols} × ${rows} · ${t.cubes} ${cols * rows}`} />
        {preview && (['top', 'right', 'bottom', 'left'] as const).map(side => <WallEdge key={side} side={side} project={project} />)}
        {hover >= 0 && !preview && (guide || displayTool !== 'pan') && <i className="hover-cell" style={{
          ...position(hover, guide ? 1 : 3), background: guide || tool === 'pick' ? 'transparent' : colors[tool === 'eraser' ? 5 : color],
        }}/>}
        {guide && project.completed.map(index => <div className="marked-cell" key={index} style={position(index, 1)}><Check /></div>)}
        {guide && <div className="selected-cell" style={position(selected, 1)} />}
      </div>
    </div>
    {!guide && !preview && <div className="floating toolbar" role="group" aria-label={t.tools} data-guide="tools">
      {tools.map(({ key, icon: Icon, hotkey }) => <Button variant="quiet" key={key} aria-label={t[key]} title={`${t[key]} (${hotkey})`}
        pressed={displayTool === key} onClick={() => props.changeTool(key)}><Icon /></Button>)}
      <span className="divider" />
      <Button variant="quiet" disabled={!props.undo} aria-label={t.undo} title={`${t.undo} (Ctrl+Z)`} onClick={props.undo}><Undo2 /></Button>
      <Button variant="quiet" disabled={!props.redo} aria-label={t.redo} title={`${t.redo} (Ctrl+Shift+Z)`} onClick={props.redo}><Redo2 /></Button>
      <span className="divider" />
      <Button variant="quiet" title={t.clear} aria-label={t.clear} onClick={props.clear}><Trash2 /></Button>
    </div>}
    {preview && <div className="floating preview-info"><Button variant="quiet" onClick={fitView}><RotateCcw />{t.resetView}</Button></div>}
    <div className="floating zoom">
      <Button variant="quiet" title={t.smaller} aria-label={t.smaller} disabled={zoom <= 0.2} onClick={() => changeZoom(zoom - 0.1)}><Minus /></Button>
      <Button variant="quiet" title={t.fit} onClick={fitView} className="zoom-label">{Math.round(zoom * 100)}%</Button>
      <Button variant="quiet" title={t.larger} aria-label={t.larger} disabled={zoom >= maxZoom} onClick={() => changeZoom(zoom + 0.1)}><Plus /></Button>
      <Button variant="quiet" className="fit-view" title={t.fit} aria-label={t.fit} onClick={fitView}><Scan /></Button>
    </div>
    {!guide && <div className="floating view-3d" data-guide="preview">
      <Button variant="quiet" onClick={() => setPreview(!preview)}>
        {preview ? <><X />{t.exit}</> : <><Box />{t.preview}</>}
      </Button>
    </div>}
  </main>
}
