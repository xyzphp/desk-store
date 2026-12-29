import assert from 'node:assert/strict'
import test from 'node:test'
import { templates, zodiacStart } from '../src/art.ts'
import { faceAt, moves, solved, turn } from '../src/cube.ts'
import { generationError, generationTimeoutMs } from '../src/generation.ts'
import { page, pageCols, pageRows } from '../src/pages.ts'
import { colorsFor, palettes, rgbOf } from '../src/palettes.ts'
import { editPalette, editPixels, example, finishedSize, gapRatio, parseProject } from '../src/project.ts'
import { nearestColor } from '../src/quantize.ts'
import { draftBase, fingerprint, refused } from '../src/saves.ts'
import { zodiac } from '../src/zodiac.ts'

test('image requests allow for delivery and report the failed stage without echoing errors', () => {
  assert.ok(generationTimeoutMs > 610_000)
  assert.equal(generationError(new TypeError('Failed to fetch')), 'generationConnection')
  assert.equal(generationError(new Error('Timeout')), 'generationTimeout')
  assert.equal(generationError(new Error('生图超时，请稍后重试')), 'generationTimeout')
  assert.equal(generationError(new Error('该应用今日的 AI 用量已达上限')), 'generationQuota')
  assert.equal(generationError(new Error('当前账号无权调用所选模型')), 'generationDenied')
  assert.equal(generationError(new Error('生图请求被上游拒绝，请检查工具支持、额度或生成要求')), 'generationRejected')
  assert.equal(generationError(new Error('上游图片不完整或无法解码')), 'generationInvalid')
  assert.equal(generationError(new Error('unexpected limit details')), 'generationFailed')
})

test('default dimensions include a divider only between adjacent cubes', () => {
  const wall = example()
  assert.deepEqual([wall.cols, wall.rows, wall.gapMM, wall.spaced], [19, 25, 3, true])
  assert.equal(finishedSize(wall), '113.7 × 149.7 cm')
  assert.equal(finishedSize({ ...wall, spaced: false }), '108.3 × 142.5 cm')
  assert.equal(finishedSize(example(0, 1, 1)), '5.7 × 5.7 cm')
  const adjusted = { ...wall, gapMM: 4.5 }
  assert.equal(finishedSize(adjusted), '116.4 × 153.3 cm')
  assert.equal(gapRatio(adjusted), 4.5 / 57)
  const off = parseProject(JSON.stringify({ ...adjusted, spaced: false }))
  assert.equal(gapRatio(off), 0)
  assert.equal(finishedSize({ ...off, spaced: true }), finishedSize(adjusted))
})

test('older projects keep their drawings and new settings survive a round trip', () => {
  const { name, pixels, cols, rows } = example(3, 30, 20)
  pixels[0] = 2
  const saved = parseProject(JSON.stringify({ name, pixels, cols, rows, completed: [0, 1] }))
  assert.equal(palettes[saved.palette].name, '经典色系')
  assert.equal(saved.spaced, true)
  assert.deepEqual(saved.pixels, pixels)
  const pastel = { ...saved, palette: palettes.findIndex(p => p.name === '马卡龙'), gapMM: 2.5, spaced: false }
  assert.deepEqual(parseProject(JSON.stringify(pastel)), pastel)
  const changed = pastel.pixels.slice()
  changed[0] = 3
  assert.deepEqual(editPixels(pastel, changed).completed, [1])
})

test('a save without an answer is told apart from somebody else\'s change', () => {
  const sent = example()
  const stored = parseProject(JSON.stringify({ ...sent, extra: true }))
  const other = { ...sent, name: 'Other' }
  const draft = { revision: 5, sent: fingerprint(sent) }
  assert.equal(draftBase(draft, { revision: 5, project: other }), 5)
  assert.equal(draftBase(draft, { revision: 6, project: stored }), 6)
  assert.equal(draftBase(draft, { revision: 6, project: other }), null)
  assert.equal(draftBase(draft, { revision: 7, project: stored }), null)
  assert.equal(draftBase({ revision: 5 }, { revision: 6, project: stored }), null)
  assert.equal(draftBase({ revision: 0, sent: fingerprint(sent) }, { revision: 1, project: stored }), 1)
  assert.equal(draftBase({ revision: 0 }), 0)
  assert.equal(draftBase(draft), null)
  assert.deepEqual([0, 400, 409, 500, 504].map(refused), [false, true, true, false, false])
})

test('all scheme swatches map to the same six physical sticker indices', () => {
  for (const [scheme, { colors }] of palettes.entries()) {
    assert.equal(new Set(colors).size, 6)
    colors.forEach((color, sticker) => {
      const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16))
      assert.equal(nearestColor(r, g, b, scheme), sticker)
    })
  }
})

test('custom swatches stay local to their scheme and travel with project files and examples', () => {
  const initial = { ...example(), completed: [2, 6] }
  const first = editPalette(initial, colorsFor(initial).with(0, '#010203'))
  const pastel = { ...first, palette: 1 }
  assert.deepEqual(colorsFor(pastel), palettes[1].colors)
  const changed = editPalette(pastel, colorsFor(pastel).with(4, '#113355'))
  assert.equal(colorsFor(initial)[0], '#fa3831')
  assert.equal(colorsFor(changed, 0)[0], '#010203')
  assert.equal(colorsFor(changed)[4], '#113355')
  assert.equal(nearestColor(17, 51, 85, colorsFor(changed).map(rgbOf)), 4)
  assert.deepEqual(changed.pixels, initial.pixels)
  assert.deepEqual(changed.completed, initial.completed)
  assert.deepEqual(parseProject(JSON.stringify(changed)), changed)
  const next = example(zodiacStart, 19, 25, changed)
  assert.deepEqual(colorsFor(next), colorsFor(changed))
  const reset = editPalette(next, palettes[1].colors)
  assert.equal(reset.customColors[1], undefined)
  assert.equal(colorsFor(reset, 0)[0], '#010203')
  const broken = parseProject(JSON.stringify({ ...changed, customColors: { 1: colorsFor(changed).with(0, 'bad') } }))
  assert.deepEqual(colorsFor(broken), palettes[1].colors)
})

test('all twelve zodiac patterns are distinct six-color charts after the original eight examples', () => {
  assert.equal(zodiacStart, 8)
  assert.equal(templates.slice(zodiacStart).map(t => t.name).join(''), '子鼠丑牛寅虎卯兔辰龙巳蛇午马未羊申猴酉鸡戌狗亥猪')
  assert.equal(new Set(zodiac.map(t => t.pattern)).size, 12)
  for (const { pattern } of zodiac) {
    const rows = pattern.trim().split(/\s+/)
    assert.equal(rows.length, 75)
    rows.forEach(row => assert.match(row, /^[ROYGBW]{57}$/))
  }
})

test('all portrait templates print each cube once and the printed moves reproduce each face', () => {
  const moveIds = new Map(moves.map((move, id) => [move.name, id]))
  for (const [id, template] of templates.entries()) {
    const art = template.draw()
    assert.deepEqual([art.w, art.h], [57, 75])
    const wall = example(id)
    assert.deepEqual(wall.pixels, art.pixels)
    const count = Math.ceil(wall.cols / pageCols) * Math.ceil(wall.rows / pageRows)
    assert.equal(count, 20)
    const seen = new Set<number>()
    for (let i = 0; i < count; i++) {
      const { cards } = page(wall, i)
      for (const { index, formula } of cards) {
        assert.ok(index >= 0 && index < 475 && !seen.has(index))
        seen.add(index)
        const target = faceAt(wall.pixels, wall.cols, index)
        const sequence = formula ? formula.split(' ').map(m => moveIds.get(m)!) : []
        const cube = sequence.reduce(turn, solved(target[4]))
        assert.deepEqual(cube.slice(18, 27), target, `${wall.name} #${index + 1}`)
      }
    }
    assert.equal(seen.size, 475)
  }
})
