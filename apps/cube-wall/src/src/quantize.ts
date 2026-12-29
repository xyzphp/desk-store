import { palettes, rgbOf } from './palettes.ts'

export type Adjustments = {
  fit: 'cover' | 'contain'
  zoom: number
  x: number
  y: number
  brightness: number
  contrast: number
  dither: boolean
}

export const defaults: Adjustments = {
  fit: 'cover', zoom: 100, x: 50, y: 50, brightness: 0, contrast: 10, dither: false,
}

const rgb = palettes.map(p => p.colors.map(rgbOf))
const channel = (n: number) => Math.min(255, Math.max(0, n))

export function nearestColor(r: number, g: number, b: number, scheme: number | number[][] = 0) {
  const palette = typeof scheme === 'number' ? rgb[scheme] : scheme
  let match = 0
  let best = Infinity
  const saturation = (Math.max(r, g, b) - Math.min(r, g, b)) / 255
  for (let i = 0; i < palette.length; i++) {
    const [red, green, blue] = palette[i]
    const dr = r - red
    const dg = g - green
    const db = b - blue
    // Dark and neutral regions rely on lightness for legibility. A saturated
    // input also needs its chroma preserved, especially for yellow and orange.
    const luminance = 0.22 * dr + 0.71 * dg + 0.07 * db
    const distance = 3 * luminance ** 2 + (0.035 + saturation) * (dr * dr + dg * dg + db * db)
    if (distance < best) {
      match = i
      best = distance
    }
  }
  return match
}

export function convert(image: HTMLImageElement, cols: number, rows: number, options: Adjustments, scheme: number | string[]) {
  const palette = typeof scheme === 'number' ? rgb[scheme] : scheme.map(rgbOf)
  const w = cols * 3
  const h = rows * 3
  const source = document.createElement('canvas')
  source.width = w
  source.height = h
  const ctx = source.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  const ratios = [w / image.naturalWidth, h / image.naturalHeight]
  const scale = (options.fit === 'cover' ? Math.max(...ratios) : Math.min(...ratios)) * options.zoom / 100
  const width = image.naturalWidth * scale
  const height = image.naturalHeight * scale
  ctx.drawImage(image, (w - width) * options.x / 100, (h - height) * options.y / 100, width, height)
  const data = ctx.getImageData(0, 0, w, h).data
  const values = Float32Array.from(data, c => (c - 128) * (1 + options.contrast / 100) + 128 + options.brightness * 2.55)
  const pixels: number[] = []
  for (let i = 0; i < w * h; i++) {
    const k = i * 4
    const c = nearestColor(channel(values[k]), channel(values[k + 1]), channel(values[k + 2]), palette)
    pixels.push(c)
    if (!options.dither) continue
    for (let j = 0; j < 3; j++) {
      const diff = (channel(values[k + j]) - palette[c][j]) / 16
      if (i % w < w - 1) values[k + j + 4] += 7 * diff
      if (i >= w * (h - 1)) continue
      const below = k + j + w * 4
      if (i % w > 0) values[below - 4] += 3 * diff
      values[below] += 5 * diff
      if (i % w < w - 1) values[below + 4] += diff
    }
  }
  return pixels
}
