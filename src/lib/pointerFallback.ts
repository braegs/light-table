/** Older browsers without Pointer Events still drive the same listeners via mouse and touch. */
export function installPointerFallback(): void {
  if (typeof window === 'undefined') return
  const host = window as Window & { PointerEvent?: unknown }
  if (typeof host.PointerEvent === 'function') return

  const touchIds = new Map<number, Element>()

  const dispatch = (type: string, target: Element, source: { clientX: number; clientY: number; button?: number; pressure?: number }) => {
    const event = new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: source.clientX,
      clientY: source.clientY,
      button: source.button || 0,
      buttons: type === 'pointerup' ? 0 : 1,
    })
    Object.defineProperty(event, 'pointerId', { value: 1 })
    Object.defineProperty(event, 'pointerType', { value: 'mouse' })
    Object.defineProperty(event, 'pressure', { value: source.pressure ?? 0.5 })
    target.dispatchEvent(event)
  }

  window.addEventListener('mousedown', (event) => {
    dispatch('pointerdown', event.target as Element, event)
  })
  window.addEventListener('mousemove', (event) => {
    if (event.buttons === 0) return
    dispatch('pointermove', event.target as Element, event)
  })
  window.addEventListener('mouseup', (event) => {
    dispatch('pointerup', event.target as Element, event)
  })

  window.addEventListener(
    'touchstart',
    (event) => {
      const touch = event.changedTouches[0]
      if (!touch) return
      const target = document.elementFromPoint(touch.clientX, touch.clientY) || event.target
      touchIds.set(touch.identifier, target as Element)
      dispatch('pointerdown', target as Element, touch)
    },
    { passive: true },
  )
  window.addEventListener(
    'touchmove',
    (event) => {
      const touch = event.changedTouches[0]
      if (!touch) return
      const target = touchIds.get(touch.identifier) || (document.elementFromPoint(touch.clientX, touch.clientY) as Element)
      if (target && target.closest && target.closest('.stage, .paper, .dock, .side')) event.preventDefault()
      dispatch('pointermove', target || document.body, touch)
    },
    { passive: false },
  )
  window.addEventListener(
    'touchend',
    (event) => {
      const touch = event.changedTouches[0]
      if (!touch) return
      const target = touchIds.get(touch.identifier) || document.body
      touchIds.delete(touch.identifier)
      dispatch('pointerup', target, touch)
    },
    { passive: true },
  )
}
