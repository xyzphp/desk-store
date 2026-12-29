import { useRef, useState, useEffect } from 'react'
import { Button, HelpTip, Icon, IconButton, Panel, Progress, Select, Table, formatCivilDate } from '@xyzos/desk-ui'
import type { TableColumn } from '@xyzos/desk-ui'
import { useText } from './locale.ts'
import type { Payment, Schedule, summarize } from './mortgage.ts'
import type { Adjustment } from './Terms.tsx'

interface ResultProps {
  schedule: Schedule
  status: ReturnType<typeof summarize>
  today: string
  year: string
  chooseYear: (year: string) => void
  edit: (item: Adjustment) => void
}

function Overview({ schedule, status, today }: Pick<ResultProps, 'schedule' | 'status' | 'today'>) {
  const t = useText()
  const { next } = status
  const figures = [
    [t.paidPrincipal, t.money(status.paidPrincipal)],
    [t.paidInterest, t.money(status.paidInterest)],
    [t.paidPeriods, t.count(status.paidPeriods)],
    [t.remaining, t.money(status.remainingPrincipal)],
    [t.remainingInterest, t.money(status.remainingInterest)],
    [t.remainingPeriods, t.count(status.remainingPeriods)],
    [t.totalPayment, t.money(schedule.totalPayment)],
    [t.totalInterest, t.money(schedule.totalInterest)],
    [t.average, t.money(schedule.monthlyPayment)],
  ]
  return <Panel className="overview" aria-label={t.overview}>
    <div className="headline" data-guide="overview">
      <div className="next">
        <span>{t.nextPayment} <HelpTip text={t.paidTip} openOnClick /></span>
        <strong>{next ? t.money(status.nextPayment) : t.paidOff}</strong>
        {next && <span><Icon name="calendar-days" size={14} />{formatCivilDate(next.date, 'ymd', t.locale)} · {t.month(next.month)}</span>}
      </div>
      <div className="progress">
        <Progress shape="circle" value={status.paidPrincipal} max={schedule.principal} label={t.progress}
          format={(value, max) => `${Math.floor(value / max * 100 + 1e-7)}%`} />
        <div>
          <strong>{t.progress}</strong>
          <span>{formatCivilDate(today, 'ymd', t.locale)}</span>
        </div>
      </div>
    </div>
    <dl className="figures">
      {figures.map(([title, value]) => <div key={title}>
        <dt>{title}{title === t.average && <HelpTip text={t.averageTip} openOnClick />}</dt>
        <dd>{value}</dd>
      </div>)}
    </dl>
  </Panel>
}

export function Results(props: ResultProps) {
  const { schedule, today, status, year, chooseYear, edit } = props
  const t = useText()
  const ledger = useRef<HTMLDivElement>(null)
  const [compact, setCompact] = useState(false)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setCompact(entry.contentRect.width < 854))
    observer.observe(ledger.current!)
    return () => observer.disconnect()
  }, [])
  const years = Array.from(new Set(schedule.rows.map(row => row.date.slice(0, 4))))
  const current = status.next?.date.slice(0, 4) ?? years[years.length - 1]
  const filter = year === 'all' || years.includes(year) ? year : current
  const rows = filter === 'all' ? schedule.rows : schedule.rows.filter(row => row.date.startsWith(filter))
  function locate() {
    chooseYear(current)
    requestAnimationFrame(() => {
      ledger.current?.querySelector('[data-next]')?.scrollIntoView({ block: 'center', inline: 'nearest' })
    })
  }
  function adjust(row: Payment) {
    if (row.type === 'prepayment') {
      edit({ type: 'extra', month: row.month, index: Number(row.rowIndex.split('_')[2]), fixed: true })
    } else {
      edit({ type: 'rate', month: row.month, fixed: true })
    }
  }
  function label(row: Payment) {
    const due = row.date === status.next?.date
    const state = row.date <= today ? t.paid : due ? t.due : t.upcoming
    return <div className="period" data-next={due || undefined}>
      <strong>{formatCivilDate(row.date, 'iso', t.locale)}</strong>
      <span>{t.month(row.month)} · {row.type === 'prepayment' ? `${t.ahead} · ` : ''}{state}</span>
    </div>
  }
  function rate(row: Payment) {
    return row.type === 'prepayment' ? '—' : `${row.rate}%`
  }
  const columns: TableColumn<Payment>[] = [
    { key: 'date', header: t.date, width: '146px', render: label },
    { key: 'payment', header: t.payment, align: 'end', render: row => <strong>{t.amountText(row.payment)}</strong> },
    { key: 'principal', header: t.principal, align: 'end', render: row => t.amountText(row.principal) },
    { key: 'interest', header: t.interest, align: 'end', render: row => t.amountText(row.interest) },
    { key: 'rate', header: t.rateShort, align: 'end', width: '86px', render: rate },
    { key: 'balance', header: t.remaining, align: 'end', width: '124px', render: row => t.amountText(row.remainingPrincipal) },
    { key: 'cumulative', header: t.cumulative, align: 'end', width: '122px', render: row => t.amountText(row.cumulativeInterest) },
    { key: 'edit', header: t.change, align: 'end', width: '65px', render: () => <Icon name="pencil" size={15} /> },
  ]
  return <main className="results">
    <Overview {...props} />
    <Panel flush className="ledger">
      <div className="line ledger-head" data-guide="schedule">
        <h2>{t.schedule} <span>(¥)</span></h2>
        <div className="actions">
          <Select aria-label={t.year} value={filter} onChange={e => chooseYear(e.target.value)}>
            {years.map(value => <option key={value} value={value}>{value}</option>)}
            <option value="all">{t.allYears}</option>
          </Select>
          {status.next && <Button icon="calendar-days" onClick={locate}>{t.locate}</Button>}
        </div>
      </div>
      <div ref={ledger}>
        {compact ? rows.map(row => <article key={row.rowIndex} className="instalment">
          <div className="line">
            {label(row)}
            <strong>{t.money(row.payment)}</strong>
            <IconButton label={`${t.change} · ${t.month(row.month)}`} icon="pencil" variant="quiet" onClick={() => adjust(row)} />
          </div>
          <dl className="detail-grid">
            <div><dt>{t.principal}</dt><dd>{t.amountText(row.principal)}</dd></div>
            <div><dt>{t.interest}</dt><dd>{t.amountText(row.interest)}</dd></div>
            <div><dt>{t.remaining}</dt><dd>{t.amountText(row.remainingPrincipal)}</dd></div>
            <div><dt>{t.cumulative}</dt><dd>{t.amountText(row.cumulativeInterest)}</dd></div>
            {row.type === 'normal' && <div><dt>{t.rateShort}</dt><dd>{rate(row)}</dd></div>}
          </dl>
        </article>) : <Table caption={t.schedule} columns={columns} rows={rows} wrap rowKey={row => row.rowIndex}
          selectedKey={status.next?.rowIndex} onRowSelect={adjust} />}
      </div>
    </Panel>
  </main>
}
