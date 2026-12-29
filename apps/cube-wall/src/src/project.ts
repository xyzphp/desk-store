import { scaleGrid, templatePixels, templates } from './art.ts'
import { faceAt } from './cube.ts'
import { colorsFor, isColorSet, palettes } from './palettes.ts'
import type { PaletteSettings } from './palettes.ts'

export type WallSettings = PaletteSettings & {
  size: number
  gapMM: number
  spaced: boolean
}

export type Project = WallSettings & {
  name: string
  cols: number
  rows: number
  pixels: number[]
  template?: number
  completed: number[]
}

export const maxSize = 100
export const defaultCols = 19
export const defaultRows = 25
const defaults: WallSettings = { size: 5.7, gapMM: 3, spaced: true, palette: 0, customColors: {} }

export function example(id = 0, cols = defaultCols, rows = defaultRows, settings = defaults): Project {
  const { size, gapMM, spaced, palette, customColors } = settings
  return {
    name: templates[id].name, cols, rows, size, gapMM, spaced, palette, customColors, template: id,
    pixels: templatePixels(id, cols, rows), completed: [],
  }
}

export function editPalette(project: Project, colors: string[]): Project {
  const current = colorsFor(project)
  if (!isColorSet(colors) || colors.every((c, i) => c === current[i])) return project
  const { palette } = project
  const customColors = { ...project.customColors }
  if (colors.every((c, i) => c === palettes[palette].colors[i])) delete customColors[palette]
  else customColors[palette] = colors
  return { ...project, customColors }
}

export function gapRatio(settings: WallSettings) {
  return settings.spaced ? settings.gapMM / (settings.size * 10) : 0
}

export function span(count: number, ratio: number) {
  return count + (count - 1) * ratio
}

export function finishedSize(p: Project) {
  const length = (n: number) => Number((span(n, gapRatio(p)) * p.size).toFixed(2))
  return `${length(p.cols)} × ${length(p.rows)} cm`
}

export function validDimension(n: number) {
  return Number.isInteger(n) && n >= 1 && n <= maxSize
}

export function parseProject(text: string, fallback = '未命名作品'): Project {
  const data = JSON.parse(text)
  const { cols, rows, name, pixels, template, size, completed, spaced, gapMM, palette } = data
  if (!validDimension(cols) || !validDimension(rows) || !Array.isArray(pixels) || pixels.length !== cols * rows * 9 ||
    !pixels.every(c => Number.isInteger(c) && c >= 0 && c < 6) || typeof name !== 'string') {
    throw new Error('无效的魔方墙文件')
  }
  const customColors: PaletteSettings['customColors'] = {}
  for (const id of palettes.keys()) {
    const colors = data.customColors?.[id]
    if (isColorSet(colors)) customColors[id] = colors.map(c => c.toLowerCase())
  }
  return {
    name: projectName(name, fallback), cols, rows, pixels, customColors,
    size: Number.isFinite(size) && size >= 1 && size <= 30 ? size : defaults.size,
    gapMM: Number.isFinite(gapMM) && gapMM >= 0.1 && gapMM <= 30 ? gapMM : defaults.gapMM,
    spaced: typeof spaced === 'boolean' ? spaced : defaults.spaced,
    palette: Number.isInteger(palette) && palettes[palette] ? palette : defaults.palette,
    template: Number.isInteger(template) && templates[template] ? template : undefined,
    completed: Array.isArray(completed)
      ? [...new Set<number>(completed.filter(i => Number.isInteger(i) && i >= 0 && i < cols * rows))] : [],
  }
}

export function projectName(value: string, fallback: string) {
  return Array.from(value.replace(/[\u0000-\u001f]/g, ' ').trimStart()).slice(0, 50).join('').trimEnd() || fallback
}

export function resizeProject(project: Project, cols: number, rows: number, source = project): Project {
  if (cols === project.cols && rows === project.rows) return project
  const pixels = source.template === undefined
    ? scaleGrid(source.pixels, source.cols * 3, cols * 3, rows * 3)
    : templatePixels(source.template, cols, rows)
  return { ...project, pixels, cols, rows, completed: [] }
}

export function editPixels(project: Project, pixels: number[]): Project {
  if (project.pixels.every((c, i) => c === pixels[i])) return project
  const completed = project.completed.filter(index => {
    const original = faceAt(project.pixels, project.cols, index)
    return faceAt(pixels, project.cols, index).every((c, i) => c === original[i])
  })
  return { ...project, template: undefined, pixels, completed }
}

export function fill(pixels: number[], width: number, start: number, color: number) {
  const original = pixels[start]
  if (original === color) return
  const stack = [start]
  function visit(i: number) {
    if (pixels[i] === original) {
      pixels[i] = color
      stack.push(i)
    }
  }
  pixels[start] = color
  while (stack.length) {
    const pixel = stack.pop()!
    if (pixel % width > 0) visit(pixel - 1)
    if ((pixel + 1) % width > 0) visit(pixel + 1)
    visit(pixel - width)
    visit(pixel + width)
  }
}

export function line(pixels: number[], width: number, from: number, to: number, color: number) {
  const x = from % width
  const y = Math.floor(from / width)
  const dx = to % width - x
  const dy = Math.floor(to / width) - y
  const steps = Math.max(Math.abs(dx), Math.abs(dy), 1)
  for (let n = 0; n <= steps; n++) {
    pixels[Math.round(y + dy * n / steps) * width + Math.round(x + dx * n / steps)] = color
  }
}
