import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button, HelpTip, Notice } from '@xyzos/desk-ui'
import { Check, ChevronLeft, ChevronRight, Printer, RotateCcw } from 'lucide-react'
import { Dialog } from './Controls.tsx'
import { faceAt, moves, solved, solveFace, turn } from './cube.ts'
import { useText } from './locale.ts'
import { colorsFor } from './palettes.ts'
import { finishedSize } from './project.ts'
import type { Project } from './project.ts'
import { pageCols, pageRows } from './pages.ts'
import type { page } from './pages.ts'

declare const PRINT_WORKER: string
type Sheet = ReturnType<typeof page>

function Face({ cells, colors }: { cells: number[]; colors: string[] }) {
  const t = useText()
  return <div className="cube-face" role="img" aria-label={cells.map(c => t.colors[c]).join(', ')}>
    {cells.map((c, i) => <i key={i} style={{ backgroundColor: colors[c] }} />)}
  </div>
}

function Simulator({ target, colors }: { target: number[]; colors: string[] }) {
  const t = useText()
  const [step, setStep] = useState(0)
  const formula = solveFace(target)
  const state = formula.slice(0, step).reduce(turn, solved(target[4]))
  const done = step === formula.length
  function describe(id: number) {
    const move = moves[id]
    return `${move.name} · ${t.sidesList[move.face]} ${t.rotation[move.rotation]}`
  }
  return <>
    <div className="orientation">
      <i style={{ backgroundColor: colors[target[4]] }} />{t.colors[target[4]]} {t.front}
      <i style={{ backgroundColor: colors[state[4]] }} />{t.colors[state[4]]} {t.top}
    </div>
    <div className="simulation">
      <div>
        <div className="net">
          {[0, 4, 2, 1, 5, 3].map(face => <div key={face} title={t.sidesList[face]} className={`side-${face}`}>
            <Face cells={state.slice(face * 9, face * 9 + 9)} colors={colors} />
          </div>)}
        </div>
        <span>{step === 0 ? t.start : `${t.step} ${step}`}</span>
      </div>
      <div className="target"><Face cells={target} colors={colors} /><span>{t.target}</span></div>
    </div>
    <h2>{t.moves} <HelpTip text={`${t.movesTip} ${t.sides}`} openOnClick /></h2>
    {formula.length > 0 && <div className="buttons formula">
      {formula.map((id, i) => <Button key={i} size="sm" onClick={() => setStep(i + 1)}
        aria-current={step === i + 1 ? 'step' : undefined} pressed={step === i + 1}
        title={describe(id)}>{moves[id].name}</Button>)}
    </div>}
    <span aria-live="polite">{done ? (formula.length ? t.check : t.noMoves) : `${t.step} ${step + 1} · ${describe(formula[step])}`}</span>
    {formula.length > 0 && <div className="buttons">
      <Button onClick={() => setStep(0)} disabled={!step} aria-label={t.start} title={t.start}><RotateCcw /></Button>
      <Button onClick={() => setStep(step - 1)} disabled={!step}>{t.prevStep}</Button>
      <Button onClick={() => setStep(step + 1)} disabled={done}>{t.nextStep}</Button>
    </div>}
  </>
}

export function Guide({ project, index, select, print, progress }: {
  project: Project; index: number; select: (index: number) => void
  print: () => void; progress: (indices: number[]) => void
}) {
  const t = useText()
  const { cols, rows, completed, pixels } = project
  const count = cols * rows
  const complete = completed.includes(index)
  const target = faceAt(pixels, cols, index)
  function mark() {
    if (complete) {
      progress(completed.filter(i => i !== index))
      return
    }
    const marked = new Set([...completed, index])
    progress([...marked])
    if (marked.size === count) return
    let next = (index + 1) % count
    while (marked.has(next)) next = (next + 1) % count
    select(next)
  }
  return <aside className="inspector">
    <section>
      <div className="row">
        <h2>{t.progress}</h2>
        <Button variant="quiet" onClick={print}><Printer />{t.print}</Button>
      </div>
      <div className="row">{completed.length} / {count}<b>{Math.floor(completed.length / count * 100)}%</b></div>
      <progress value={completed.length} max={count} aria-label={t.progress} />
    </section>
    <section data-guide="steps">
      <div className="row">
        <h2>{t.at(Math.floor(index / cols) + 1, index % cols + 1)}</h2>
        <div className="buttons">
          <Button aria-label={t.prevCube} disabled={!index} onClick={() => select(index - 1)}><ChevronLeft /></Button>
          <Button aria-label={t.nextCube} disabled={index + 1 === count} onClick={() => select(index + 1)}><ChevronRight /></Button>
        </div>
      </div>
      <Simulator key={index} target={target} colors={colorsFor(project)} />
    </section>
    <section data-guide="mark">
      <Button block variant={complete ? 'default' : 'primary'} onClick={mark}>
        <Check />{complete ? t.unmark : completed.length + 1 === count ? t.mark : t.markNext}
      </Button>
    </section>
  </aside>
}

export function PrintGuide({ project, close }: { project: Project; close: () => void }) {
  const t = useText()
  const { cols, rows, name } = project
  const colors = colorsFor(project)
  const count = Math.ceil(cols / pageCols) * Math.ceil(rows / pageRows)
  const [pages, setPages] = useState<Sheet[]>([])
  const [failed, setFailed] = useState(false)
  const [printing, setPrinting] = useState(false)
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([PRINT_WORKER], { type: 'text/javascript' }))
    let worker: Worker | undefined
    try {
      worker = new Worker(url)
      worker.onmessage = event => setPages(previous => [...previous, event.data])
      worker.onerror = () => setFailed(true)
      worker.postMessage({ project, count })
    } catch {
      setFailed(true)
    }
    return () => {
      worker?.terminate()
      URL.revokeObjectURL(url)
    }
  }, [project, count])
  useEffect(() => {
    if (!printing) return
    const finish = () => setPrinting(false)
    window.addEventListener('afterprint', finish)
    const timer = setTimeout(() => window.print(), 100)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('afterprint', finish)
    }
  }, [printing])
  return <Dialog title={t.print} onCancel={close} footer={<>
    <Button onClick={close}>{t.close}</Button>
    <Button variant="primary" disabled={pages.length !== count || printing} onClick={() => setPrinting(true)}>
      <Printer />{t.printNow}
    </Button>
  </>}>
    <div className="stack" data-guide="print">
      <strong>{name} · {cols} × {rows} · {finishedSize(project)}</strong>
      {failed ? <Notice tone="error">{t.printFailed}</Notice> : <>
        <span>{pages.length === count ? t.print : t.printing} · {pages.length} / {count}</span>
        <progress max={count} value={pages.length} aria-label={t.printing} />
      </>}
    </div>
    {printing && createPortal(<div className="print-pages">
      {pages.map(({ startX, startY, cards }, i) => <article key={i}>
        <h2>{name} · {cols} × {rows} <span>{i + 1} / {count}</span></h2>
        <h3>{t.rows} {startY + 1}–{Math.min(startY + pageRows, rows)} · {t.cols} {startX + 1}–{Math.min(startX + pageCols, cols)}</h3>
        <div className="specs">
          {Number((project.size * 10).toFixed(2))} mm · {t.gap} {project.spaced ? project.gapMM : 0} mm · {finishedSize(project)}
          {colors.map((color, slot) => <span key={slot}><i style={{ backgroundColor: color }} />{t.colors[slot]}</span>)}
        </div>
        <p>{t.movesTip} {t.sides}</p>
        <div className="print-grid">
          {cards.map(({ target, index, formula, top }) => <div className="print-card" key={index}>
            <b>{t.at(Math.floor(index / cols) + 1, index % cols + 1)}</b>
            <Face cells={target} colors={colors} />
            <div>{t.colors[target[4]]} {t.front} · {t.colors[top]} {t.top}</div>
            <strong>{formula || t.noMoves}</strong>
          </div>)}
        </div>
      </article>)}
    </div>, document.body)}
  </Dialog>
}
