import type { ReactNode } from 'react';

type IconProps = { className?: string };

function Svg({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      {children}
    </svg>
  );
}

const stroke = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

export function IconPencil(props: IconProps) {
  return (
    <Svg {...props}>
      <path {...stroke} d="M4.5 19.5l3.8-.9L19 8.0 16 5 5.4 15.6 4.5 19.5z" />
      <path {...stroke} d="M13.6 7.4l3 3" />
    </Svg>
  );
}

export function IconMarker(props: IconProps) {
  return (
    <Svg {...props}>
      <path {...stroke} d="M5 19l8.2-8.2" />
      <path {...stroke} d="M14 6l4 4-3.2 1.2L12.8 9.2 14 6z" />
      <path {...stroke} d="M4 20h6" />
    </Svg>
  );
}

export function IconEraser(props: IconProps) {
  return (
    <Svg {...props}>
      <path {...stroke} d="M4 16.5l7.2-7.2a2 2 0 0 1 2.8 0L18 13.3a2 2 0 0 1 0 2.8L13.2 20H7L4 16.5z" />
      <path {...stroke} d="M8.5 12.5l5 5" />
    </Svg>
  );
}

export function IconBucket(props: IconProps) {
  return (
    <Svg {...props}>
      <path {...stroke} d="M8 10l6.5-6.5a1.8 1.8 0 0 1 2.5 2.5L10.5 12.5 8 10z" />
      <path {...stroke} d="M8 10l-2.2 2.2a3.2 3.2 0 0 0 4.5 4.5L12.5 14" />
      <path {...stroke} d="M16.5 15.5c.8 1.2 1.2 2 .4 3.1-.7.9-1.8.2-2.4-.8" />
    </Svg>
  );
}

export function IconLine(props: IconProps) {
  return (
    <Svg {...props}>
      <path {...stroke} d="M5 18L19 6" />
      <circle cx="5" cy="18" r="1.4" fill="currentColor" />
      <circle cx="19" cy="6" r="1.4" fill="currentColor" />
    </Svg>
  );
}

export function IconCircle(props: IconProps) {
  return (
    <Svg {...props}>
      <circle {...stroke} cx="12" cy="12" r="7" />
    </Svg>
  );
}

export function IconBox(props: IconProps) {
  return (
    <Svg {...props}>
      <rect {...stroke} x="5" y="6" width="14" height="12" rx="1.5" />
    </Svg>
  );
}

export function IconPlay(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M8 5.5v13l11-6.5-11-6.5z" fill="currentColor" />
    </Svg>
  );
}

export function IconDropper(props: IconProps) {
  return (
    <Svg {...props}>
      <path {...stroke} d="M14 4l6 6M9 9l8 8M7 15l-3 5 5-3 8-8-2-2-8 8z" />
    </Svg>
  );
}

export function IconLasso(props: IconProps) {
  return (
    <Svg {...props}>
      <path {...stroke} d="M7 8c2-4 8-4 10 0s0 8-4 9-8 1-8-3 3-4 5-2" />
    </Svg>
  );
}

export function IconHand(props: IconProps) {
  return (
    <Svg {...props}>
      <path {...stroke} d="M8 11V6.5a1.2 1.2 0 0 1 2.4 0V11M10.4 8.5a1.2 1.2 0 0 1 2.4 0V11M12.8 9.2a1.2 1.2 0 0 1 2.4 0V12M15.2 10.5a1.2 1.2 0 0 1 2.3.4V15c0 3-2 5-5 5h-1c-3 0-5-2-5-5v-4" />
    </Svg>
  );
}

export function IconText(props: IconProps) {
  return (
    <Svg {...props}>
      <path {...stroke} d="M5 6h14M12 6v12" />
    </Svg>
  );
}

export function IconStop(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />
    </Svg>
  );
}
