import { zodiac } from './zodiac.ts'

// Artwork lives on a six-color sticker grid, including the built-in examples.
const [R, O, Y, G, B, W] = [0, 1, 2, 3, 4, 5]
type Point = [number, number]

export function scaleGrid(cells: number[], width: number, w: number, h: number) {
  const height = cells.length / width
  return Array.from({ length: w * h }, (_, i) => {
    const x = Math.floor((i % w + 0.5) * width / w)
    const y = Math.floor((Math.floor(i / w) + 0.5) * height / h)
    return cells[y * width + x]
  })
}

class Grid {
  readonly pixels: number[]
  readonly w: number
  readonly h: number

  constructor(w: number, h: number, color: number) {
    this.w = w
    this.h = h
    this.pixels = Array(w * h).fill(color)
  }

  band(x: number, y: number, width: number, color: number, height = 1) {
    const start = Math.max(0, Math.round(x))
    const end = Math.min(this.w, Math.round(x + width))
    if (end <= start) return
    for (let j = Math.max(0, Math.round(y)); j < Math.min(this.h, Math.round(y + height)); j++) {
      this.pixels.fill(color, j * this.w + start, j * this.w + end)
    }
  }

  disc(cx: number, cy: number, rx: number, color: number, ry = rx) {
    for (let y = Math.ceil(cy - ry); y <= cy + ry; y++) {
      const dx = Math.sqrt(1 - ((y - cy) / ry) ** 2) * rx
      const first = Math.ceil(cx - dx)
      this.band(first, y, Math.floor(cx + dx) + 1 - first, color)
    }
  }

  polygon(points: Point[], color: number) {
    const min = Math.min(...points.map(p => p[1]))
    const max = Math.max(...points.map(p => p[1]))
    for (let y = min; y < max; y++) {
      const xs: number[] = []
      points.forEach(([x1, y1], i) => {
        const [x2, y2] = points[(i + 1) % points.length]
        if ((y1 > y) !== (y2 > y)) xs.push(x1 + (x2 - x1) * (y + 0.5 - y1) / (y2 - y1))
      })
      xs.sort((a, b) => a - b)
      for (let i = 0; i < xs.length; i += 2) this.band(xs[i], y, xs[i + 1] - xs[i], color)
    }
  }
}

export function randomSeed(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function cloud(g: Grid, x: number, y: number, w: number, color = W) {
  g.band(x, y, w, color)
  g.band(x + 3, y - 1, w - 6, color)
  g.band(x + w * 0.22, y - 2, w * 0.41, color)
  g.band(x + w * 0.28, y - 3, w * 0.21, color)
  g.band(x + w * 0.68, y + 2, w * 0.48, color)
}

function gate(g: Grid, x: number, y: number) {
  for (const offset of [-5, 4]) {
    g.band(x + offset, y, 2, R, 15)
    g.band(x + offset, y + 13, 2, B, 2)
  }
  g.band(x - 7, y + 4, 15, R)
  g.band(x, y + 1, 1, R, 3)
  g.band(x - 8, y, 17, R, 2)
  g.band(x - 9, y - 1, 19, B)
  g.band(x - 10, y - 2, 3, B)
  g.band(x + 8, y - 2, 3, B)
}

function fuji() {
  const g = new Grid(57, 75, Y)
  const rand = randomSeed(21)
  g.band(0, 25, 57, O, 26)
  for (const [x, y, w] of [[0, 20, 8], [0, 23, 16], [37, 22, 21], [48, 20, 9], [29, 24, 16]]) {
    g.band(x, y, w, O)
  }
  g.disc(17, 18.5, 10.5, R)
  cloud(g, -5, 7, 22)
  cloud(g, 38, 13, 25)
  cloud(g, -9, 19, 20)
  g.band(0, 10, 6, W)
  g.band(48, 6, 7, W)
  g.band(52, 5, 6, W)
  g.band(34, 15, 14, W)
  g.band(27, 20, 13, W)
  g.band(24, 21, 10, W)
  g.band(0, 24, 13, Y)
  g.band(6, 26, 11, Y)
  g.band(11, 28, 18, O)
  g.band(24, 25, 12, Y)
  g.band(0, 30, 22, Y)
  g.band(0, 31, 12, Y)
  g.band(43, 26, 17, Y)
  g.band(47, 23, 10, W)
  g.band(50, 22, 8, W)
  for (const [x, y] of [[28, 9], [35, 5], [39, 8]]) {
    g.band(x, y, 1, B)
    g.band(x + 1, y + 1, 2, B)
    g.band(x + 3, y, 1, B)
  }

  // The snow line and shadowed east slope are drawn directly on 57 x 75 stickers.
  g.polygon([[-2, 47], [14, 39], [23, 32], [31, 23], [37, 23], [46, 33], [58, 41], [58, 53], [-2, 53]], B)
  g.polygon([[11, 41], [22, 32], [31, 22], [37, 22], [46, 32], [55, 39],
    [42, 32], [45, 36], [38, 30], [39, 34], [35, 29], [33, 35], [31, 32], [25, 39], [28, 32],
    [19, 40], [24, 33]], W)
  g.polygon([[36, 23], [47, 34], [42, 31], [37, 27], [38, 30], [34, 26]], B)
  g.polygon([[24, 38], [17, 45], [19, 41]], W)
  g.polygon([[33, 35], [29, 43], [31, 37]], W)
  g.polygon([[42, 35], [49, 42], [44, 38]], W)
  g.band(49, 35, 10, W)
  g.band(51, 34, 8, W)
  g.band(0, 36, 10, W)
  g.band(0, 37, 17, W)
  g.band(4, 41, 11, Y)
  g.polygon([[0, 41], [11, 45], [19, 44], [27, 48], [36, 45], [40, 46], [49, 42], [57, 43], [57, 53], [0, 53]], G)
  for (let x = 0; x < 57; x++) {
    const y = Math.round(49 - 1.4 * Math.cos(x / 4) - 0.004 * (x - 28) ** 2 + rand() * 2)
    g.band(x, y, 1, B, 53 - y)
    if (x < 20 || x > 43) g.band(x, y + 2, 1, G, 52 - y)
  }
  g.band(0, 51, 57, B, 24)
  g.band(0, 51, 55, W)
  g.band(0, 52, 51, Y)
  for (const [x, y, w] of [[0, 55, 20], [28, 54, 10], [40, 55, 9], [36, 57, 7], [8, 60, 5], [1, 63, 10],
    [25, 59, 6], [43, 60, 11], [38, 62, 10], [34, 64, 6], [28, 66, 10], [33, 67, 4], [30, 70, 7], [4, 66, 7]]) {
    g.band(x, y, w, W)
  }
  for (let y = 53; y < 75; y++) {
    const width = 16 - (y - 53) * 0.5 + rand() * 4
    const x = 19 - width / 2 + (rand() - 0.5) * 7
    g.band(x - 2, y, width + 5, y % 4 ? Y : W)
    g.band(x, y, width, y % 3 ? O : Y)
    if (y % 3 !== 0) g.band(x + 2, y, width - 4, R)
    if (y % 4 === 0) g.band(x + width - 1, y, 6, B)
  }
  g.polygon([[0, 48], [9, 52], [14, 51], [21, 53], [11, 54], [16, 56], [0, 58]], G)
  g.polygon([[57, 42], [48, 49], [35, 53], [47, 54], [44, 56], [57, 57]], G)
  for (const [x, y, h] of [[55, 36, 17], [50, 41, 13], [46, 45, 8], [1, 39, 13], [4, 45, 7]]) {
    for (let j = 0; j < h; j++) {
      const r = Math.floor(j / 4 + (j % 4) * 0.36)
      g.band(x - r, y + j, r * 2 + 1, j % 4 === 0 && j > 4 ? B : G)
    }
  }
  gate(g, 11, 39)
  g.band(2, 54, 17, B)
  g.band(0, 57, 13, B)
  g.band(43, 54, 15, B)
  g.band(48, 59, 10, G)
  g.band(2, 61, 5, G)
  g.polygon([[0, 65], [6, 69], [19, 75], [0, 75]], G)
  g.polygon([[57, 61], [49, 65], [45, 69], [30, 75], [57, 75]], G)
  for (const [x, y] of [[2, 69], [5, 72], [10, 73], [41, 73], [46, 71], [51, 68], [55, 65], [54, 72]]) {
    g.band(x - 1, y, 3, R)
    g.band(x, y - 1, 1, Y, 2)
  }
  return g
}

function cat() {
  const g = new Grid(57, 75, B)
  for (const [x, y] of [[4, 8], [26, 12], [38, 6], [51, 10], [3, 27], [53, 29], [4, 56], [51, 63]]) {
    g.band(x - 2, y, 5, Y)
    g.band(x, y - 2, 1, Y, 5)
  }
  for (const [x, y] of [[0, 16], [20, 5], [35, 15], [53, 51], [2, 65]]) g.band(x, y, 2, W, 2)
  g.disc(28, 71, 21, O, 25)
  g.disc(28, 71, 14, W, 23)
  for (const sign of [-1, 1]) {
    const mirror = (points: number[][]): Point[] => points.map(([x, y]) => [28 + sign * x, y])
    g.polygon(mirror([[4, 28], [18, 13], [21, 13], [22, 38]]), O)
    g.polygon(mirror([[10, 28], [18, 18], [19, 31]]), R)
  }
  g.disc(28, 40, 24, O, 19)
  g.disc(28, 50, 18, W, 10)
  g.polygon([[28, 26], [16, 47], [40, 47]], W)
  for (const x of [17, 39]) {
    g.disc(x, 37, 5, B, 6)
    g.disc(x - 1, 35, 1.8, W)
    g.disc(x + 2, 39, 1, W)
    g.disc(x > 28 ? 44 : 12, 45, 4, R, 1.6)
    g.disc(x > 28 ? 34 : 22, 47, 8, W, 6)
  }
  for (const x of [22, 28, 34]) g.band(x - 1, x === 28 ? 22 : 23, 3, R, x === 28 ? 6 : 4)
  g.band(26, 43, 5, R, 2)
  g.band(27, 45, 3, R)
  g.band(28, 46, 1, B, 2)
  g.band(24, 48, 4, B)
  g.band(29, 48, 4, B)
  for (const x of [0, 43]) {
    g.band(x, 48, 14, W)
    g.band(x + (x === 0 ? 2 : -2), 51, 14, W)
  }
  g.band(0, 68, 57, Y, 7)
  for (const x of [12, 44]) {
    g.disc(x, 66, 8, O, 6)
    g.disc(x, 69, 8, W, 4)
    for (const dx of [-3, 3]) g.band(x + dx, 68, 1, O, 5)
  }
  return g
}

function bloom() {
  const g = new Grid(57, 75, G)
  for (const [x, y] of [[7, 7], [17, 3], [47, 6], [3, 50], [51, 46], [12, 60], [53, 59], [5, 70], [42, 71]]) {
    g.disc(x, y, 2.7, W)
    g.disc(x, y, 1.3, O)
  }
  g.band(27, 49, 3, B, 26)
  g.polygon([[29, 70], [11, 64], [9, 55], [22, 58]], B)
  g.polygon([[29, 65], [35, 53], [46, 52], [42, 61]], B)
  for (let i = 0; i < 14; i++) {
    const a = i * Math.PI / 7
    g.disc(28 + Math.cos(a) * 18, 29 + Math.sin(a) * 18, 7, Y)
  }
  g.disc(28, 29, 15, O)
  g.disc(28, 29, 13.5, R)
  for (const x of [23, 33]) g.disc(x, 27, 1.8, B, 3.4)
  g.band(22, 33, 2, B, 2)
  g.band(33, 33, 2, B, 2)
  g.band(24, 35, 9, B, 2)
  return g
}

function heart() {
  const g = new Grid(57, 75, W)
  const stripes = [R, O, Y, G, B]
  for (let i = 0; i < 5; i++) g.band(0, 23 + i * 5, 57, stripes[i], 5)
  for (let i = 0; i < 3; i++) {
    const c = [W, B, R][i]
    const r = 14 - i * 2
    g.disc(19, 30, r, c)
    g.disc(37, 30, r, c)
    g.polygon([[19 - r, 33], [38 + r, 33], [29, 60 - i * 3], [28, 60 - i * 3]], c)
  }
  g.band(14, 25, 6, W, 3)
  g.band(12, 28, 3, W, 5)
  for (const [x, y] of [[9, 11], [45, 60], [32, 8], [18, 65]]) {
    g.band(x - 2, y, 5, Y)
    g.band(x, y - 2, 1, Y, 5)
  }
  return g
}

function rocket() {
  const g = new Grid(57, 75, B)
  const rand = randomSeed(72)
  for (let i = 0; i < 50; i++) {
    const x = rand() * 56
    const y = rand() * 74
    g.band(x, y, 1, W)
    if (i % 5 === 1) {
      g.band(x - 1, y, 3, Y)
      g.band(x, y - 1, 1, Y, 3)
    }
  }
  g.disc(11, 12, 7.5, O)
  g.polygon([[0, 17], [24, 5], [24, 8], [1, 20]], Y)
  g.polygon([[16, 43], [27, 52], [1, 75]], O)
  g.polygon([[19, 45], [25, 50], [8, 66]], Y)
  g.polygon([[31, 30], [13, 32], [5, 40], [23, 40]], R)
  g.polygon([[37, 37], [36, 56], [27, 63], [27, 45]], R)
  g.polygon([[14, 40], [30, 24], [50, 18], [45, 38], [28, 53]], W)
  g.polygon([[32, 24], [50, 18], [45, 36]], R)
  g.disc(31, 36, 5.5, O)
  g.disc(31, 36, 4, B)
  g.disc(32, 35, 1.3, W)
  return g
}

function coast() {
  const g = new Grid(57, 75, B)
  g.disc(41, 19, 10, Y)
  cloud(g, -3, 9, 29)
  cloud(g, 24, 25, 16)
  cloud(g, 42, 32, 20)
  g.band(0, 38, 57, W, 2)
  const rand = randomSeed(84)
  for (let i = 0; i < 36; i++) g.band(rand() * 57, 41 + rand() * 24, rand() * 7 + 2, i % 2 ? G : W)
  g.polygon([[0, 51], [25, 59], [43, 62], [57, 68], [57, 75], [0, 75]], Y)
  g.polygon([[28, 47], [53, 47], [49, 52], [33, 52]], R)
  g.band(40, 27, 1, W, 21)
  g.polygon([[39, 28], [39, 45], [28, 45]], W)
  g.polygon([[42, 31], [42, 45], [51, 45]], O)
  g.polygon([[4, 60], [14, 28], [17, 27], [10, 60]], O)
  for (const [x, y] of [[0, 40], [0, 25], [3, 15], [26, 15], [36, 29], [28, 40]]) {
    g.polygon([[15, 29], [x * 0.7 + 5, y * 0.6 + 6], [x, y], [15, 32]], G)
  }
  g.disc(16, 29, 3, G)
  g.band(9, 68, 18, O)
  g.band(3, 71, 9, O)
  return g
}

function blocks() {
  const g = new Grid(57, 75, W)
  const rand = randomSeed(34)
  for (let y = 0; y < 75; y += 19) {
    for (let x = 0; x < 57; x += 19) {
      const c = Math.floor(rand() * 6)
      g.band(x, y, 19, c, 19)
      if ((x + y) % 38 === 0) g.disc(x + 9, y + 9, 9.3, (c + 2) % 6)
      else g.polygon([[x, y], [x + 19, y], [x, y + 19]], (c + 3) % 6)
    }
  }
  return g
}

function fruit() {
  const g = new Grid(57, 75, Y)
  const rand = randomSeed(74)
  for (let i = 0; i < 85; i++) g.band(rand() * 57, rand() * 75, 2, W, 2)
  for (let i = 0; i < 3; i++) g.disc(28, 28, 25 - i * 3, [G, W, R][i])
  g.band(0, 0, 57, Y, 25)
  for (const [x, y] of [[14, 31], [21, 36], [28, 31], [35, 36], [42, 31], [28, 42]]) g.disc(x, y, 1.4, B, 2.4)
  for (const [x, y] of [[6, 9], [22, 14], [48, 19], [36, 6], [9, 20]]) g.band(x, y, 2, W, 2)
  return g
}

const originalTemplates = [
  { name: '富士山日落', draw: fuji },
  { name: '橘猫', draw: cat },
  { name: '微笑花朵', draw: bloom },
  { name: '彩虹爱心', draw: heart },
  { name: '星际火箭', draw: rocket },
  { name: '海边假日', draw: coast },
  { name: '几何变奏', draw: blocks },
  { name: '夏日西瓜', draw: fruit },
]

// Template indices are part of saved projects. Append the new set after the originals.
export const zodiacStart = originalTemplates.length
export const templates = [
  ...originalTemplates,
  ...zodiac.map(({ name, pattern }) => ({
    name,
    draw() {
      const lines = pattern.trim().split(/\s+/)
      const pixels = Array.from(lines.join(''), symbol => 'ROYGBW'.indexOf(symbol))
      return { w: lines[0].length, h: lines.length, pixels }
    },
  })),
]

export function templatePixels(id: number, cols: number, rows: number) {
  const grid = templates[id].draw()
  return scaleGrid(grid.pixels, grid.w, cols * 3, rows * 3)
}

// A small procedural scene composer for working offline, independent of the
// image-generation service. Only the subjects offered in the UI are supported.
export function landscape(prompt: string, seed: number, cols: number, rows: number) {
  const rand = randomSeed(seed)
  const night = /夜|月|星|night|moon|star/i.test(prompt)
  const sunset = !night && /日落|黄昏|夕|晚|霞|日出|sunset|sunrise/i.test(prompt)
  const snow = /雪|冬|snow|winter/i.test(prompt)
  const sea = /海|帆|船|ocean|sea|boat/i.test(prompt)
  const water = sea || /河|湖|江|水|lake|river/i.test(prompt)
  const sky = sunset ? Y : B
  const g = new Grid(90, 60, sky)
  const cx = Math.round(12 + rand() * 66)
  const cy = Math.round(9 + rand() * 10)
  if (night) {
    for (let i = 0; i < 70; i++) g.band(rand() * 90, rand() * 32, 1, i % 3 ? W : Y)
    g.disc(cx, cy, 8, Y)
    g.disc(cx + 4, cy - 3, 7.5, sky)
  } else {
    if (sunset) g.band(0, 22, 90, O, 18)
    g.disc(cx, cy, rand() * 6 + 6, sunset ? R : Y)
    for (let i = 0; i < 4; i++) cloud(g, rand() * 100 - 15, rand() * 19 + 4, 12 + rand() * 19)
  }
  if (!sea || /山|mountain/i.test(prompt)) {
    for (let i = 0; i < 4; i++) {
      const peak = Math.floor(13 + rand() * 20)
      const x = Math.floor(i * 26 + rand() * 16)
      const mountain = i % 2 || sunset ? B : G
      g.polygon([[x - 28, 42], [x, peak], [x + 25, 42]], mountain)
      g.polygon([[x - 28, 42], [x, peak], [x - 9, 42]], snow ? W : mountain === G ? B : G)
      g.polygon([[x - 8, peak + 8], [x, peak], [x + 7, peak + 8], [x, peak + 5], [x - 2, peak + 8], [x - 3, peak + 6]], W)
    }
  }
  g.band(0, 38, 90, water ? B : snow ? W : G, 22)
  g.band(0, 38, 90, water || !snow ? W : B)
  for (let i = 0; i < 75; i++) {
    const x = rand() * 90
    const y = 39 + rand() * 21
    g.band(x, y, 2 + rand() * 6, water ? (i % 3 ? G : W) : snow ? B : i % 2 ? Y : O)
    if (water && i % 2) g.band(cx + rand() * 11 - 9, y, rand() * 11 + 2, sunset && i % 3 ? O : Y)
  }
  if (sea) {
    const x = cx > 45 ? 26 : 62
    g.polygon([[x - 12, 46], [x + 12, 46], [x + 8, 50], [x - 7, 50]], R)
    g.band(x, 23, 1, W, 23)
    g.polygon([[x - 1, 24], [x - 1, 44], [x - 12, 44]], W)
    g.polygon([[x + 2, 27], [x + 2, 44], [x + 12, 44]], O)
  }
  if (!sea || /林|树|松|forest|tree/i.test(prompt)) {
    for (let i = 0; i < 13; i++) {
      const x = i % 2 ? rand() * 22 : 90 - rand() * 22
      const y = Math.floor(41 + rand() * 19)
      const h = 8 + Math.floor(rand() * 21)
      g.band(x, y - 7, 2, O, 8)
      for (let j = 0; j < 3; j++) {
        const b = y - 3 - j * h / 4
        g.polygon([[x - 6 + j, Math.floor(b)], [x, Math.floor(b - h / 2)], [x + 6 - j, Math.floor(b)]], j === 2 && snow ? W : i % 3 ? G : B)
      }
    }
  }
  if (/屋|房|家|村|house|cabin/i.test(prompt)) {
    const x = 20 + Math.floor(rand() * 50)
    g.band(x - 8, 39, 16, W, 11)
    g.polygon([[x - 12, 40], [x, 29], [x + 12, 40]], R)
    g.band(x - 2, 43, 4, O, 7)
    for (const dx of [-6, 4]) g.band(x + dx, 43, 3, night ? Y : B, 3)
  }
  if (/鸟居|神社|torii/i.test(prompt)) gate(g, 42, 28)
  return scaleGrid(g.pixels, 90, cols * 3, rows * 3)
}
