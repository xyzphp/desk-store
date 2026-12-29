export interface Terms {
  loanAmount: string
  loanYears: string
  annualRate: string
  repaymentType: 'equalPrincipal' | 'equalPrincipalInterest'
  startDate: string
}

export interface Prepayment {
  principal: number
  interest: number
  date: string
}

export interface Plan {
  name: string
  basicInfo: Terms
  customRates: Record<number, number>
  prepaymentData: Record<number, Prepayment[]>
}

export interface Payment extends Prepayment {
  type: 'normal' | 'prepayment'
  month: number
  payment: number
  rate: number | '-'
  remainingPrincipal: number
  cumulativeInterest: number
  rowIndex: string
}

export function todayISO(now = new Date()) {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(value => String(value).padStart(2, '0')).join('-')
}

function validDate(date: string) {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(date)) return false
  const time = Date.parse(`${date}T00:00:00Z`)
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date
}

// Always start with the original day, so February does not move a March 31 payment.
export function dueDate(start: string, month: number) {
  const [year, firstMonth, day] = start.split('-').map(Number)
  const last = new Date(Date.UTC(year, firstMonth + month - 1, 0))
  last.setUTCDate(Math.min(day, last.getUTCDate()))
  return last.toISOString().slice(0, 10)
}

export function newPlan(name: string, today = todayISO()): Plan {
  return {
    name,
    basicInfo: {
      loanAmount: '100', loanYears: '20', annualRate: '4.9',
      repaymentType: 'equalPrincipalInterest', startDate: dueDate(`${today.slice(0, 7)}-01`, 2),
    },
    customRates: {},
    prepaymentData: {},
  }
}

export function validRate(value: string) {
  return /^\d{1,3}(\.\d{1,8})?$/.test(value) && Number(value) <= 100
}

export function termsError(info: Terms) {
  if (!/^\d{1,8}(\.\d{1,6})?$/.test(info.loanAmount) || Number(info.loanAmount) <= 0 || Number(info.loanAmount) > 1e7) {
    return 'invalidAmount'
  }
  if (!/^([1-9]|[12]\d|30)$/.test(info.loanYears)) return 'invalidYears'
  if (!validRate(info.annualRate)) return 'invalidRate'
  if (!validDate(info.startDate) || info.startDate > '9969-12-31') return 'invalidDate'
}

export function rateChanges(rates: Plan['customRates']) {
  return Object.keys(rates).map(Number).filter(month => rates[month] !== rates[month - 1])
}

// Change the current rate segment without destroying later repricings.
export function setRate(plan: Plan, month: number, rate?: number): Plan {
  const rates = { ...plan.customRates }
  const old = rates[month]
  for (let i = month; i <= 360 && rates[i] === old; i++) {
    if (rate === undefined) delete rates[i]
    else rates[i] = rate
  }
  return { ...plan, customRates: rates }
}

export function setPrepayment(plan: Plan, month: number, index: number, entry?: Prepayment): Plan {
  const groups = { ...plan.prepaymentData }
  const payments = [...(groups[month] ?? [])]
  if (entry) payments[index] = entry
  else payments.splice(index, 1)
  if (payments.length) groups[month] = payments
  else delete groups[month]
  return { ...plan, prepaymentData: groups }
}

function annuity(principal: number, rate: number, months: number) {
  return rate === 0 ? principal / months : principal * rate / -Math.expm1(-months * Math.log1p(rate))
}

export type Issue = {
  error: NonNullable<ReturnType<typeof termsError>> | 'outsideTerm' | 'overpayment' | 'tooMany' | 'outsidePeriod'
  month?: number
}

export interface Schedule {
  rows: Payment[]
  principal: number
  totalPayment: number
  totalInterest: number
  monthlyPayment: number
  periods: number
}

export function calculate(plan: Plan): Schedule | Issue {
  const { basicInfo: info, prepaymentData, customRates } = plan
  const error = termsError(info)
  if (error) return { error }
  const months = Number(info.loanYears) * 12
  const principal = Number(info.loanAmount) * 10000
  const baseRate = Number(info.annualRate)
  const rows: Payment[] = []
  let balance = principal
  let totalInterest = 0
  let periods = 0
  let monthly = annuity(principal, baseRate / 100 / 12, months)
  const lastExtra = Math.max(0, ...Object.keys(prepaymentData).map(Number))
  if (lastExtra > months) return { error: 'outsideTerm', month: lastExtra }
  if (Object.values(prepaymentData).flat().length > 360) return { error: 'tooMany' }

  for (let month = 1; month <= months; month++) {
    const date = dueDate(info.startDate, month)
    const extras = (prepaymentData[month] ?? []).map((item, index) => ({
      ...item, date: item.date || date, index,
    })).sort((a, b) => a.date.localeCompare(b.date))
    for (const extra of extras) {
      if (extra.date > date || (month > 1 && extra.date < dueDate(info.startDate, month - 1))) {
        return { error: 'outsidePeriod', month }
      }
      if (balance <= 0 || extra.principal > balance + 0.005) return { error: 'overpayment', month }
      const paid = Math.abs(extra.principal - balance) < 0.005 ? balance : extra.principal
      balance -= paid
      totalInterest += extra.interest
      rows.push({
        type: 'prepayment', month, date: extra.date, principal: paid, interest: extra.interest,
        payment: paid + extra.interest, rate: '-', remainingPrincipal: balance, cumulativeInterest: totalInterest,
        rowIndex: `${month}_pre_${extra.index}`,
      })
    }
    if (balance <= 0) {
      if (lastExtra > month) return { error: 'overpayment', month: lastExtra }
      break
    }

    const rate = customRates[month] ?? baseRate
    const monthlyRate = rate / 100 / 12
    const interest = balance * monthlyRate
    const remaining = months - month + 1
    let paid = balance / remaining
    if (info.repaymentType === 'equalPrincipalInterest') {
      // Keep the original instalment after prepayment. Raise it only if a higher
      // interest rate would otherwise leave principal outstanding at maturity.
      monthly = Math.max(monthly, annuity(balance, monthlyRate, remaining))
      paid = monthly - interest
      if (remaining === 1 || balance - paid < 0.005) paid = balance
    }
    balance -= paid
    totalInterest += interest
    periods++
    rows.push({
      type: 'normal', month, date, principal: paid, interest, rate,
      payment: paid + interest, remainingPrincipal: balance, cumulativeInterest: totalInterest, rowIndex: `${month}`,
    })
    if (balance <= 0) {
      if (lastExtra > month) return { error: 'overpayment', month: lastExtra }
      break
    }
  }
  const totalPayment = principal + totalInterest
  return { rows, principal, totalInterest, totalPayment, periods, monthlyPayment: periods ? totalPayment / periods : 0 }
}

export function summarize(schedule: Schedule, today: string) {
  let paidPrincipal = 0
  let paidInterest = 0
  let paidPeriods = 0
  let next: Payment | undefined
  let nextPayment = 0
  for (const row of schedule.rows) {
    if (row.date <= today) {
      paidPrincipal += row.principal
      paidInterest += row.interest
      if (row.type === 'normal') paidPeriods++
    } else {
      next ??= row
      if (row.date === next.date) nextPayment += row.payment
    }
  }
  return {
    paidPrincipal, paidInterest, paidPeriods, next, nextPayment,
    remainingPrincipal: next ? Math.max(0, schedule.principal - paidPrincipal) : 0,
    remainingInterest: next ? Math.max(0, schedule.totalInterest - paidInterest) : 0,
    remainingPeriods: schedule.periods - paidPeriods,
  }
}

export function exportJSON(plan: Plan, schedule: Schedule) {
  const { totalPayment, totalInterest, monthlyPayment, rows } = schedule
  const yuan = (value: number) => `${value.toFixed(2)} 元`
  return JSON.stringify({
    ...plan,
    results: { totalPayment: yuan(totalPayment), totalInterest: yuan(totalInterest), monthlyPayment: yuan(monthlyPayment) },
    allRows: rows,
  }, null, 2)
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid record')
  return value as Record<string, unknown>
}

function period(key: string) {
  if (!/^[1-9]\d{0,2}$/.test(key) || Number(key) > 360) throw new Error('Invalid period')
  return Number(key)
}

function decimal(value: unknown) {
  if (typeof value !== 'number' && typeof value !== 'string') throw new Error('Invalid number')
  return String(value).trim()
}

function money(value: unknown) {
  if (typeof value === 'number' && value >= 0 && value <= 1e11) return value
  const text = decimal(value)
  if (!/^\d+(\.\d+)?$/.test(text) || Number(text) > 1e11) throw new Error('Invalid amount')
  return Number(text)
}

// Accept the original calculator's input schema. Computed fields can be stale or untrusted.
export function parsePlan(input: unknown, fallbackName: string, draft = false): Plan {
  const data = record(input)
  const info = record(data.basicInfo)
  const { repaymentType } = info
  if (repaymentType !== 'equalPrincipalInterest' && repaymentType !== 'equalPrincipal') throw new Error('Invalid method')
  const startDate = info.startDate ?? ''
  if (typeof startDate !== 'string' || startDate.length > 10) throw new Error('Invalid date')
  const basicInfo = {
    loanAmount: decimal(info.loanAmount), loanYears: decimal(info.loanYears), annualRate: decimal(info.annualRate),
    startDate: draft || startDate ? startDate : newPlan('').basicInfo.startDate, repaymentType,
  } satisfies Terms
  const name = typeof data.name === 'string' ? data.name.trim() : fallbackName
  if (name.length > 50 || /[\u0000-\u001f\u007f-\u009f]/.test(name)) throw new Error('Invalid name')
  const customRates: Plan['customRates'] = {}
  for (const [key, value] of Object.entries(record(data.customRates ?? {}))) {
    const rate = decimal(value)
    if (!validRate(rate) && !(typeof value === 'number' && value >= 0 && value <= 100)) throw new Error('Invalid rate')
    customRates[period(key)] = Number(rate)
  }
  const prepaymentData: Plan['prepaymentData'] = {}
  let count = 0
  for (const [key, group] of Object.entries(record(data.prepaymentData ?? {}))) {
    if (!Array.isArray(group)) throw new Error('Invalid group')
    count += group.length
    if (count > 360) throw new Error('Too many prepayments')
    if (!group.length) continue
    prepaymentData[period(key)] = group.map(value => {
      const item = record(value)
      const date = item.date ?? ''
      if (typeof date !== 'string' || (date && !validDate(date))) throw new Error('Invalid prepayment date')
      return { principal: money(item.principal), interest: money(item.interest), date }
    })
  }
  const plan = { name: draft ? name : name || fallbackName, basicInfo, customRates, prepaymentData }
  if (!draft && 'error' in calculate(plan)) throw new Error('Invalid plan')
  return plan
}
