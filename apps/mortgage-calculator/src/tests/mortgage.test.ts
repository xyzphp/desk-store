import assert from 'node:assert/strict'
import test from 'node:test'
import { calculate, dueDate, exportJSON, newPlan, parsePlan, rateChanges, setPrepayment, setRate, summarize } from '../src/mortgage.ts'
import type { Plan } from '../src/mortgage.ts'

function result(plan: Plan) {
  const schedule = calculate(plan)
  if ('error' in schedule) assert.fail(schedule.error)
  return schedule
}

function example() {
  const plan = newPlan('Example', '2025-12-31')
  plan.basicInfo.loanYears = '1'
  plan.basicInfo.loanAmount = '1.2'
  plan.basicInfo.annualRate = '0'
  return plan
}

test('zero interest, short months and payment-day boundaries', () => {
  const plan = example()
  assert.equal(plan.basicInfo.startDate, '2026-01-01')
  assert.equal(dueDate('2024-01-31', 2), '2024-02-29')
  assert.equal(dueDate('2024-01-31', 3), '2024-03-31')
  assert.equal(dueDate('2024-02-29', 13), '2025-02-28')
  const schedule = result(plan)
  assert.equal(schedule.monthlyPayment, 1000)
  assert.equal(schedule.totalInterest, 0)
  assert.equal(summarize(schedule, '2025-12-31').paidPeriods, 0)
  const summary = summarize(schedule, '2026-01-01')
  assert.equal(summary.next?.month, 2)
  assert.equal(summary.remainingPrincipal, 11000)
  assert.equal(summarize(schedule, '2026-12-01').remainingPeriods, 0)
})

test('legacy rates, multiple prepayments, reported totals and stale computed data', () => {
  const plan = example()
  plan.basicInfo.repaymentType = 'equalPrincipal'
  plan.basicInfo.annualRate = '12'
  const data = {
    ...plan,
    customRates: { 2: 6, 3: 0, 360: 3 },
    prepaymentData: { 1: [
      { principal: 100, interest: 1, date: '2026-01-01' },
      { principal: 1100, interest: 2, date: '2025-12-22' },
    ] },
    allRows: [{ payment: -1 }], results: { totalPayment: -1 },
  }
  const imported = parsePlan(data, 'Example')
  const schedule = result(imported)
  assert.equal(schedule.rows[0].rowIndex, '1_pre_1')
  assert.equal(schedule.rows[2].principal, 900)
  assert.equal(schedule.rows[2].interest, 108)
  assert.equal(schedule.rows[2].cumulativeInterest, 111)
  assert.equal(schedule.rows[3].interest, 49.5)
  assert.equal(schedule.rows[4].interest, 0)
  assert.equal(schedule.rows[5].rate, 12)
  const summary = summarize(schedule, '2025-12-22')
  assert.equal(summary.paidPeriods, 0)
  assert.equal(summary.nextPayment, 1109)
  assert.equal(summary.paidPrincipal, 1100)
  assert.deepEqual(parsePlan(JSON.parse(exportJSON(imported, schedule)), 'Example'), imported)
})

test('a rate change applies to its segment and later changes survive', () => {
  const later = setRate(example(), 6, 4.15)
  const plan = setRate(later, 2, 3)
  assert.deepEqual(rateChanges(plan.customRates), [2, 6])
  assert.equal(plan.customRates[5], 3)
  assert.equal(plan.customRates[6], 4.15)
  assert.deepEqual(setRate(plan, 2), later)
  const schedule = result(plan)
  assert.equal(schedule.rows.at(-1)?.remainingPrincipal, 0)
  assert.equal(schedule.periods, 12)
  assert.ok(schedule.rows.every(row => row.principal >= 0))
})

test('early settlement counts actual instalments and caps the last one', () => {
  const plan = setPrepayment(example(), 2, 0, { date: '', principal: 10550, interest: 2 })
  const schedule = result(plan)
  assert.equal(schedule.periods, 2)
  assert.equal(schedule.rows.at(-1)?.payment, 450)
  assert.equal(schedule.totalPayment, 12002)
  assert.equal(summarize(schedule, '2026-02-01').next, undefined)
  const full = result(setPrepayment(plan, 2, 0, { date: '', principal: 11000, interest: 0 }))
  assert.equal(full.periods, 1)
  assert.equal(full.rows.length, 2)
  assert.equal(summarize(full, '2026-02-01').remainingPrincipal, 0)
})

test('reject malformed periods, dates, rates and excess principal', () => {
  const plan = example()
  assert.throws(() => parsePlan({ ...plan, customRates: { 0: 4 } }, ''))
  assert.throws(() => parsePlan({ ...plan, customRates: { 3: -0.1 } }, ''))
  assert.throws(() => parsePlan({ ...plan, basicInfo: { ...plan.basicInfo, startDate: '2026-02-29' } }, ''))
  const extra = { principal: 12000, interest: 0, date: '2026-02-01' }
  assert.deepEqual(calculate(setPrepayment(plan, 2, 0, extra)), { error: 'overpayment', month: 2 })
  assert.deepEqual(calculate(setPrepayment(plan, 1, 0, extra)), { error: 'outsidePeriod', month: 1 })
})
