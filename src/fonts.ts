export type CartoonFont = {
  id: string
  name: string
  family: string
  file: string
  hint: string
}

export const CARTOON_FONTS: CartoonFont[] = [
  { id: 'bangers', name: 'Bangers', family: 'Bangers', file: '/fonts/Bangers-Regular.ttf', hint: 'Loud comic titles' },
  { id: 'luckiest', name: 'Luckiest Guy', family: 'Luckiest Guy', file: '/fonts/LuckiestGuy-Regular.ttf', hint: 'Chunky cartoon letters' },
  { id: 'fredoka', name: 'Fredoka', family: 'Fredoka', file: '/fonts/Fredoka-SemiBold.ttf', hint: 'Soft rounded letters' },
  { id: 'comic', name: 'Comic Neue', family: 'Comic Neue', file: '/fonts/ComicNeue-Bold.ttf', hint: 'Classic comic print' },
  { id: 'marker', name: 'Permanent Marker', family: 'Permanent Marker', file: '/fonts/PermanentMarker-Regular.ttf', hint: 'Hand-lettered marker' },
]

export function fontById(id: string): CartoonFont {
  return CARTOON_FONTS.find((font) => font.id === id) || CARTOON_FONTS[0]
}

export function loadCartoonFonts(): Promise<void> {
  const fontsApi = typeof document !== 'undefined' ? document.fonts : undefined
  if (!fontsApi || typeof FontFace === 'undefined') return Promise.resolve()
  const jobs = CARTOON_FONTS.map(async (font) => {
    try {
      const face = new FontFace(font.family, `url(${font.file})`, { weight: '400', style: 'normal' })
      await face.load()
      fontsApi.add(face)
    } catch (error) {
      console.error(error)
    }
  })
  return Promise.all(jobs).then(() => undefined)
}
