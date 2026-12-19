import type { ReactNode, Ref } from 'react'

export function Stage({
  hostRef,
  paperRef,
  badge,
  zoom,
  pan,
  floating,
  children,
}: {
  hostRef: Ref<HTMLDivElement>
  paperRef: Ref<HTMLDivElement>
  badge: string
  zoom: number
  pan: { x: number; y: number }
  floating: boolean
  children?: ReactNode
}) {
  return (
    <div className="stage" ref={hostRef} data-testid="stage">
      <div
        className="paper"
        ref={paperRef}
        data-testid="paper"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: 'center center',
          willChange: 'transform',
        }}
      >
        <div className="hint" aria-hidden="true">
          Draw here
        </div>
        <div className="badge" data-testid="frame-readout">
          {badge}
        </div>
      </div>
      {floating ? <div className="float-tools">{children}</div> : null}
    </div>
  )
}
