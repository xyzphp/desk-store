// The face order is U, R, F, D, L, B. Each face is read looking directly at it.
const [red, orange, yellow, green, blue, white] = [0, 1, 2, 3, 4, 5]
export const orientations = [
  [white, blue, red, yellow, green, orange],
  [white, green, orange, yellow, blue, red],
  [green, red, yellow, blue, orange, white],
  [white, red, green, yellow, orange, blue],
  [white, orange, blue, yellow, red, green],
  [blue, red, white, green, orange, yellow],
]

type Vector = [number, number, number]
const normals: Vector[] = [
  [0, 1, 0], [1, 0, 0], [0, 0, 1],
  [0, -1, 0], [-1, 0, 0], [0, 0, -1],
]

function dot(a: Vector, b: Vector) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

function cross(a: Vector, b: Vector): Vector {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]
}

const stickers = normals.flatMap((normal, face) => {
  const up = face === 0 ? normals[5] : face === 3 ? normals[2] : normals[0]
  const right = cross(up, normal)
  return Array.from({ length: 9 }, (_, i) => {
    const position = normal.map((v, axis) =>
      v + right[axis] * (i % 3 - 1) + up[axis] * (1 - Math.floor(i / 3))
    ) as Vector
    return { position, normal }
  })
})

// Each permutation maps a destination sticker to its source before the move.
function quarterTurn(axis: Vector) {
  function source(v: Vector): Vector {
    const rotated = cross(axis, v)
    return rotated.map((n, i) => n + axis[i] * dot(axis, v)) as Vector
  }
  return stickers.map(({ position, normal }, i) => {
    if (dot(axis, position) !== 1) return i
    const p = source(position)
    const n = source(normal)
    return stickers.findIndex(s => dot(n, s.normal) === 1 && p.every((v, j) => v === s.position[j]))
  })
}

export const moves = normals.flatMap((axis, face) => {
  const quarter = quarterTurn(axis)
  return ['', '2', "'"].map((suffix, i) => {
    const source = quarter.map(first => i === 0 ? first : i === 1 ? quarter[first] : quarter[quarter[first]])
    const name = 'URFDLB'[face] + suffix
    return { name, face, source, rotation: i }
  })
})

export function solved(front: number) {
  return orientations[front].flatMap(c => Array<number>(9).fill(c))
}

export function turn(state: number[], move: number) {
  return moves[move].source.map(i => state[i])
}

export function faceAt(pixels: number[], cols: number, index: number): number[] {
  const stride = cols * 3
  const start = Math.floor(index / cols) * 3 * stride + (index % cols) * 3
  return [0, 1, 2].flatMap(row => pixels.slice(start + row * stride, start + row * stride + 3))
}

// Adjacent turns of one face collapse to a single turn. Opposite faces commute.
const nextMoves = Array.from({ length: 7 }, (_, previous) =>
  moves.flatMap(({ face }, i) => previous === face || (previous < 6 && previous === face + 3) ? [] : [i])
)

// Index short prefixes as bit sets. A bit is set if a given sticker has a given
// color after that prefix. This lets the reverse search match only the eight
// required stickers, leaving the other five faces entirely unconstrained.
function buildIndex() {
  const prefixes: number[][] = []
  const states: number[][] = []
  function visit(state: number[], path: number[], depth: number, previous: number) {
    if (depth === 0) {
      prefixes.push(path)
      states.push(state)
      return
    }
    for (const id of nextMoves[previous]) {
      visit(turn(state, id), [...path, id], depth - 1, moves[id].face)
    }
  }
  const initial = stickers.map((_, i) => Math.floor(i / 9))
  for (let depth = 0; depth <= 3; depth++) visit(initial, [], depth, 6)
  const words = Math.ceil(states.length / 32)
  const masks = Array.from({ length: 54 * 6 }, () => new Uint32Array(words))
  states.forEach((state, i) => {
    state.forEach((color, sticker) => {
      masks[sticker * 6 + color][i >>> 5] |= 1 << (i & 31)
    })
  })
  return { prefixes, masks, words }
}

let index: ReturnType<typeof buildIndex> | undefined
const cache = new Map<string, number[]>()

export function solveFace(face: number[]): number[] {
  const orientation = orientations[face[4]]
  const required = [0, 2, 6, 8, 1, 3, 5, 7].map(i => orientation.indexOf(face[i]))
  const key = required.join('')
  const cached = cache.get(key)
  if (cached) return cached

  index ??= buildIndex()
  const { prefixes, masks, words } = index
  const positions = [[18, 20, 24, 26, 19, 21, 23, 25]]
  const suffix: number[] = []

  function match(p: number[]) {
    const a = masks[p[0] * 6 + required[0]]
    const b = masks[p[1] * 6 + required[1]]
    const c = masks[p[2] * 6 + required[2]]
    const d = masks[p[3] * 6 + required[3]]
    const e = masks[p[4] * 6 + required[4]]
    const f = masks[p[5] * 6 + required[5]]
    const g = masks[p[6] * 6 + required[6]]
    const h = masks[p[7] * 6 + required[7]]
    for (let i = 0; i < words; i++) {
      const hit = a[i] & b[i] & c[i] & d[i] & e[i] & f[i] & g[i] & h[i]
      if (hit) return prefixes[i * 32 + 31 - Math.clz32(hit & -hit)]
    }
  }

  function search(depth: number, limit: number, previous: number): number[] | undefined {
    const current = positions[depth]
    if (depth === limit) return match(current)
    const next = positions[depth + 1]
    for (const move of nextMoves[previous]) {
      // A final back turn would leave all front stickers untouched.
      if (depth === 0 && moves[move].face === 5) continue
      const from = moves[move].source
      for (let i = 0; i < 8; i++) next[i] = from[current[i]]
      suffix[depth] = move
      const prefix = search(depth + 1, limit, moves[move].face)
      if (prefix) return prefix
    }
  }

  for (let limit = 0; ; limit++) {
    positions.push([])
    const prefix = search(0, limit, 6)
    if (prefix) {
      const result = prefix.concat(suffix.reverse())
      cache.set(key, result)
      return result
    }
  }
}
