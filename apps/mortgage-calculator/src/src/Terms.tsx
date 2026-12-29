import { useState } from 'react'
import type { ComponentProps } from 'react'
import {
  Button, ConfirmDialog, DatePicker, Field, IconButton, Input, Modal, SegmentedControl, Select,
} from '@xyzos/desk-ui'
import { useText } from './locale.ts'
import { calculate, dueDate, rateChanges, setPrepayment, setRate, termsError, validRate } from './mortgage.ts'
import type { Plan, Prepayment, Terms } from './mortgage.ts'

export function Dialog(props: Omit<ComponentProps<typeof Modal>, 'open'>) {
  const platform = document.documentElement.dataset.windowPlatform === 'macos' ? 'macos' : 'windows'
  return <Modal open titlebarPlatform={platform} surface="solid" {...props} />
}

export type Adjustment = { month: number; type: 'rate' | 'extra'; index?: number; fixed?: boolean }

interface EditProps {
  plan: Plan
  update: (plan: Plan) => void
}

export function LoanTerms({ plan, update, edit, month, reset }: EditProps & {
  edit: (item: Adjustment) => void
  month: number
  reset: () => void
}) {
  const t = useText()
  const { basicInfo: info, customRates, prepaymentData } = plan
  const issue = termsError(info)
  const changes = rateChanges(customRates).filter(n => n <= Number(info.loanYears) * 12)
  const extras = Object.entries(prepaymentData)
  function change(fields: Partial<Terms>) {
    update({ ...plan, basicInfo: { ...info, ...fields } })
  }
  return <aside className="terms">
    <section className="stack" data-guide="terms">
      <div className="line">
        <h2>{t.terms}</h2>
        <Button variant="quiet" size="sm" icon="rotate-ccw" onClick={reset}>{t.reset}</Button>
      </div>
      <Field label={t.name} error={!plan.name.trim() ? t.invalidName : undefined}>
        <Input value={plan.name} maxLength={50} onChange={event => update({ ...plan, name: event.target.value })} />
      </Field>
      <Field label={t.amount} error={issue === 'invalidAmount' ? t.invalidAmount : undefined}>
        <Input inputMode="decimal" maxLength={15} value={info.loanAmount} onChange={e => change({ loanAmount: e.target.value })} />
      </Field>
      <div className="pair">
        <Field label={t.years} error={issue === 'invalidYears' ? t.invalidYears : undefined}>
          <Input inputMode="numeric" maxLength={2} value={info.loanYears} onChange={e => change({ loanYears: e.target.value })} />
        </Field>
        <Field label={t.rate} tip={t.rateTip} error={issue === 'invalidRate' ? t.invalidRate : undefined}>
          <Input inputMode="decimal" maxLength={12} value={info.annualRate} onChange={e => change({ annualRate: e.target.value })} />
        </Field>
      </div>
      <Field label={t.type} tip={t.typeTip}>
        <SegmentedControl<Terms['repaymentType']> aria-label={t.type} value={info.repaymentType}
          onChange={value => change({ repaymentType: value })}
          options={[
            { value: 'equalPrincipalInterest', label: t.equalPrincipalInterest },
            { value: 'equalPrincipal', label: t.equalPrincipal },
          ]} />
      </Field>
      <Field label={t.start} tip={t.startTip} error={issue === 'invalidDate' ? t.invalidDate : undefined}>
        <DatePicker value={info.startDate} clearable={false} onValueChange={value => change({ startDate: value })} />
      </Field>
    </section>
    <section data-guide="changes">
      <div className="line">
        <h2>{t.rateHistory}</h2>
        <IconButton icon="plus" label={t.changeRate} disabled={!!issue} onClick={() => edit({ month, type: 'rate' })} />
      </div>
      {!issue && changes.map(n => <Button key={n} className="record" block variant="quiet"
        onClick={() => edit({ month: n, type: 'rate', fixed: true })}>
        <span>{t.month(n)} · {dueDate(info.startDate, n)}</span><strong>{customRates[n]}%</strong>
      </Button>)}
    </section>
    <section data-guide="prepayments">
      <div className="line">
        <h2>{t.prepayment}</h2>
        <IconButton icon="plus" label={t.addPrepayment} disabled={!!issue} onClick={() => edit({ month, type: 'extra' })} />
      </div>
      {extras.map(([key, group]) => group.map((entry, index) =>
        <Button key={`${key}-${index}`} className="record" block variant="quiet" disabled={!!issue}
          onClick={() => edit({ month: Number(key), type: 'extra', index, fixed: true })}>
          <span>{t.month(Number(key))} {entry.date && `· ${entry.date}`}</span>
          <strong>{t.money(entry.principal + entry.interest)}</strong>
        </Button>))}
    </section>
  </aside>
}

function validMoney(text: string) {
  return /^\d+(\.\d+)?$/.test(text) && Number(text) <= 1e11
}

export function AdjustmentDialog({ item, plan, update, close }: EditProps & { item: Adjustment; close: () => void }) {
  const t = useText()
  const { startDate, loanYears, annualRate } = plan.basicInfo
  const initial = item.index === undefined ? undefined : plan.prepaymentData[item.month][item.index]
  const [type, setType] = useState(item.type)
  const [month, setMonth] = useState(item.month)
  const [rate, setAnnualRate] = useState(String(plan.customRates[month] ?? annualRate))
  const [date, setDate] = useState(initial?.date || dueDate(startDate, month))
  const [principal, setPrincipal] = useState(initial ? String(initial.principal) : '')
  const [interest, setInterest] = useState(String(initial?.interest ?? 0))
  const [removing, setRemoving] = useState(false)
  const isRate = type === 'rate'
  const canDelete = isRate ? rateChanges(plan.customRates).includes(month) : !!initial
  const entry: Prepayment = { principal: Number(principal), interest: Number(interest), date }
  const index = item.index ?? plan.prepaymentData[month]?.length ?? 0
  const amountOK = validMoney(principal) && validMoney(interest) && entry.principal + entry.interest > 0
  const valid = isRate ? validRate(rate) : amountOK && !!date
  const next = isRate ? setRate(plan, month, Number(rate)) : setPrepayment(plan, month, index, entry)
  const result = valid ? calculate(next) : null
  const problem = result && 'error' in result ? result : null
  const title = isRate ? t.changeRate : t.prepayment
  const deleteTitle = `${isRate ? t.deleteRate : t.deleteExtra} · ${t.month(month)}`
  function selectMonth(n: number) {
    setMonth(n)
    setDate(dueDate(startDate, n))
    setAnnualRate(String(plan.customRates[n] ?? annualRate))
  }
  function remove() {
    update(isRate ? setRate(plan, month, plan.customRates[month - 1]) : setPrepayment(plan, month, index))
  }
  return <Dialog title={`${title} · ${t.month(month)}`} onCancel={close} footer={<>
    {canDelete && <Button className="remove" variant="quiet" icon="trash-2" onClick={() => setRemoving(true)}>{t.remove}</Button>}
    <Button onClick={close}>{t.cancel}</Button>
    <Button variant="primary" form="adjustment" type="submit" disabled={!valid || !!problem}>{t.apply}</Button>
  </>}>
    <form id="adjustment" className="stack" data-guide="adjustment" onSubmit={event => {
      event.preventDefault()
      if (valid && !problem && !removing) update(next)
    }}>
      {item.index === undefined && <SegmentedControl<Adjustment['type']> value={type} onChange={setType} aria-label={t.change}
        options={[{ value: 'rate', label: t.changeRate }, { value: 'extra', label: t.prepayment }]} />}
      {item.fixed ? <strong>{t.date} · {dueDate(startDate, month)}</strong> :
        <Field label={isRate ? t.rateFrom : t.period} tip={isRate ? t.rateFromTip : t.prepayTip}>
          <Select value={month} onChange={e => selectMonth(Number(e.target.value))}>
            {Array.from({ length: Number(loanYears) * 12 }, (_, i) =>
              <option value={i + 1} key={i}>{t.month(i + 1)} · {dueDate(startDate, i + 1)}</option>)}
          </Select>
        </Field>}
      {isRate ? <Field label={t.rate} tip={t.rateFromTip} error={valid ? undefined : t.invalidRate}>
        <Input inputMode="decimal" maxLength={12} value={rate} onChange={e => setAnnualRate(e.target.value)} />
      </Field> : <>
        <Field label={t.prepayDate} tip={t.prepayTip}>
          <DatePicker value={date} clearable={false} onValueChange={setDate}
            min={month > 1 ? dueDate(startDate, month - 1) : '1000-01-01'} max={dueDate(startDate, month)} />
        </Field>
        <div className="pair">
          <Field label={`${t.principal} (¥)`}>
            <Input inputMode="decimal" maxLength={18} value={principal} onChange={e => setPrincipal(e.target.value)} />
          </Field>
          <Field label={`${t.interest} (¥)`}>
            <Input inputMode="decimal" maxLength={18} value={interest} onChange={e => setInterest(e.target.value)} />
          </Field>
        </div>
        {!amountOK && principal !== '' && <div className="error" role="alert">{t.invalidPrepayment}</div>}
      </>}
      {problem && <div className="error" role="alert">{problem.month && `${t.month(problem.month)} · `}{t[problem.error]}</div>}
    </form>
    {removing && <ConfirmDialog open danger title={deleteTitle} message={t.recalculate} confirmLabel={t.remove}
      cancelLabel={t.cancel} onCancel={() => setRemoving(false)} onConfirm={remove} />}
  </Dialog>
}
