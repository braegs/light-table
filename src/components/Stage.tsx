import type { Ref } from 'react';

export function Stage({
  hostRef,
  hint,
  badge,
  playing,
}: {
  hostRef: Ref<HTMLDivElement>;
  hint: boolean;
  badge: string;
  playing: boolean;
}) {
  return (
    <div className="stage">
      <div className={playing ? 'paper is-playing' : 'paper'} ref={hostRef} data-testid="paper">
        {hint ? <div className="hint">Draw here</div> : null}
        <div className="badge" data-testid="frame-readout">
          {badge}
        </div>
      </div>
    </div>
  );
}
