// Indices are physical sticker identities. Every scheme keeps the same
// red, orange, yellow, green, blue, white order and opposite pairs.
export const palettes = [
  { name: '经典色系', colors: ['#fa3831', '#ff8222', '#ffdb32', '#08b86b', '#1763ea', '#ffffff'] },
  { name: '马卡龙', colors: ['#ff8ea8', '#ffbd91', '#ffea95', '#8cdec1', '#8aaef5', '#fffcf6'] },
  { name: '莫兰迪', colors: ['#bc737d', '#d39e80', '#deca91', '#80a698', '#637e9c', '#f4f0e9'] },
  { name: '复古色系', colors: ['#bf3633', '#e77434', '#f9c343', '#187c68', '#234781', '#fff1d3'] },
  { name: '荧光色系', colors: ['#ff165c', '#ff7014', '#f2ff16', '#25ee76', '#1256ff', '#ffffff'] },
  { name: '宝石色系', colors: ['#bc1744', '#f76616', '#ffd137', '#009574', '#433bbd', '#f7f6ff'] },
]

export type PaletteSettings = {
  palette: number
  customColors: Partial<Record<number, string[]>>
}

export function isColorSet(value: unknown): value is string[] {
  return Array.isArray(value) && value.length === 6 &&
    value.every(color => typeof color === 'string' && /^#[\da-f]{6}$/i.test(color))
}

export function colorsFor(settings: PaletteSettings, scheme = settings.palette) {
  return settings.customColors?.[scheme] ?? palettes[scheme].colors
}

export function rgbOf(hex: string) {
  return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
}
