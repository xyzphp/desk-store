import { faceAt, moves, solved, solveFace } from './cube.ts'
import type { Project } from './project.ts'

type Card = { index: number; target: number[]; formula: string; top: number }
export const pageCols = 5
export const pageRows = 6

export function page(project: Project, i: number) {
  const horizontalPages = Math.ceil(project.cols / pageCols)
  const startY = Math.floor(i / horizontalPages) * pageRows
  const startX = (i % horizontalPages) * pageCols
  const cards: Card[] = []
  for (let y = startY; y < Math.min(project.rows, startY + pageRows); y++) {
    for (let x = startX; x < Math.min(project.cols, startX + pageCols); x++) {
      const index = y * project.cols + x
      const target = faceAt(project.pixels, project.cols, index)
      const formula = solveFace(target).map(m => moves[m].name).join(' ')
      cards.push({ index, target, formula, top: solved(target[4])[4] })
    }
  }
  return { startX, startY, cards }
}
