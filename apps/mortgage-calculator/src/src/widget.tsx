import { useEffect, useState } from 'react'
import { Icon, formatCivilDate } from '@xyzos/desk-ui'
import { onHost, platform } from './bridge.ts'
import { mount, useToday } from './main.tsx'
import type { FrameProps } from './main.tsx'
import { useText } from './locale.ts'
import { calculate, summarize } from './mortgage.ts'
import type { Schedule } from './mortgage.ts'
import { loadPlan } from './plans.ts'
import './widget.css'

interface Snapshot {
  name: string
  schedule: Schedule
}

function Widget({ init, locked }: FrameProps) {
  const t = useText()
  const today = useToday()
  const [snapshot, setSnapshot] = useState<Snapshot | null>()
  const [failed, setFailed] = useState(false)
  const [version, setVersion] = useState(0)
  useEffect(() => {
    if (locked) {
      setSnapshot(undefined)
      return
    }
    const controller = new AbortController()
    const { signal } = controller
    function refresh() { setVersion(v => v + 1) }
    function visible() { if (!document.hidden) refresh() }
    const stop = onHost('backend:changed', refresh)
    document.addEventListener('visibilitychange', visible)
    const timer = window.setInterval(visible, 5 * 60 * 1000)
    loadPlan(signal).then(doc => {
      if (signal.aborted) return
      setFailed(false)
      if (!doc) {
        setSnapshot(null)
        return
      }
      const schedule = calculate(doc.plan)
      if ('error' in schedule) throw new Error('Invalid plan')
      setSnapshot({ name: doc.plan.name, schedule })
    }).catch(() => {
      if (!signal.aborted) {
        setSnapshot(undefined)
        setFailed(true)
      }
    })
    return () => {
      controller.abort()
      stop()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [locked, version])
  if (locked) return null
  function open() {
    void platform('ui', 'openApp', { id: init.appId, params: { fromWidget: true, requested: Date.now() } })
      .catch(() => setFailed(true))
  }
  if (failed) return <button className="card center" onClick={() => setVersion(v => v + 1)}>
    <Icon name="refresh-cw" />{t.loadFailed} {t.retry}
  </button>
  if (!snapshot) return <button className="card center" onClick={open} disabled={snapshot === undefined}>
    <Icon name="calculator" />{snapshot === null ? t.widgetEmpty : t.loading}
  </button>
  const { schedule, name } = snapshot
  const { next, nextPayment, remainingPrincipal, remainingInterest, paidPeriods, remainingPeriods } = summarize(schedule, today)
  const percent = (1 - remainingPrincipal / schedule.principal) * 100
  return <button className="card" onClick={open} title={t.open}>
    <span className="head"><Icon name="calendar-days" size={15} /><b>{name}</b><Icon name="arrow-right" size={14} /></span>
    <span className="amount">
      <span>{t.nextPayment}</span>
      <strong>{next ? t.money(nextPayment) : t.paidOff}</strong>
      {next && <time dateTime={next.date}>{formatCivilDate(next.date, 'iso', t.locale)}</time>}
    </span>
    <span className="balance">
      <span>{t.remaining}</span><strong>{t.money(remainingPrincipal)}</strong>
      <span className="interest">{t.remainingInterest}</span><strong className="interest">{t.money(remainingInterest)}</strong>
    </span>
    <span className="track" aria-label={t.progress} role="progressbar" aria-valuenow={Math.round(percent)}>
      <span style={{ width: `${percent}%` }} />
    </span>
    <span className="foot">
      <span>{t.paidPeriods} {paidPeriods}</span><span>{t.remainingPeriods} {remainingPeriods}</span>
    </span>
  </button>
}

mount(Widget)
