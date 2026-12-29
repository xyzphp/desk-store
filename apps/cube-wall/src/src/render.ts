import { colorsFor } from './palettes.ts'
import { gapRatio } from './project.ts'
import type { Project } from './project.ts'

export function paintWall(canvas: HTMLCanvasElement, pixels: number[], width: number, unit: number,
  grid: boolean, colors: string[], separation = 0) {
  const height = pixels.length / width
  const ctx = canvas.getContext('2d', { alpha: false })!
  const space = 3 * unit * separation
  canvas.width = Math.round(width * unit + (width / 3 - 1) * space)
  canvas.height = Math.round(height * unit + (height / 3 - 1) * space)
  ctx.fillStyle = '#181a20'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const rounded = grid && unit >= 5
  const radius = unit * 0.14
  const inset = grid ? Math.max(0.3, unit * 0.035) : 0
  // Round both endpoints of each ungridded sticker so adjacent fills meet
  // exactly even when the canvas dimensions are fractional before rounding.
  const edges = Array.from({ length: Math.max(width, height) }, (_, i) => {
    const start = i * unit + Math.floor(i / 3) * space
    const at = grid ? start + inset : Math.round(start)
    const size = grid ? unit - 2 * inset : Math.round((i + 1) * unit + Math.floor(i / 3) * space) - at
    return { at, size }
  })
  for (let y = 0; y < height; y++) {
    const { at: top, size: h } = edges[y]
    for (let x = 0; x < width; x++) {
      const { at: left, size: w } = edges[x]
      ctx.fillStyle = colors[pixels[x + y * width]]
      if (rounded) {
        ctx.beginPath()
        ctx.roundRect(left, top, w, h, radius)
        ctx.fill()
      } else {
        ctx.fillRect(left, top, w, h)
      }
    }
  }
}

export async function imageBlob(project: Project, grid: boolean) {
  const canvas = document.createElement('canvas')
  const spacing = grid ? gapRatio(project) : 0
  const unit = Math.min(48, Math.floor(4096 / (3 * Math.max(project.cols, project.rows) * (1 + spacing))))
  paintWall(canvas, project.pixels, project.cols * 3, unit, grid, colorsFor(project), spacing)
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG export failed')))
  })
}
