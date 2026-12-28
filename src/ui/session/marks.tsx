// The drawn marks of a session's lines.

import type { ReactElement } from "react";

export const Dot = (): ReactElement => (
  <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
    <circle cx="4" cy="4" r="3" fill="currentColor" />
  </svg>
);
export const Elbow = (): ReactElement => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
    <path d="M4 0v7h7" fill="none" stroke="currentColor" />
  </svg>
);
export const Prompt = (): ReactElement => <span aria-hidden="true">&gt;</span>;

const Small = ({ children }: { children: ReactElement }): ReactElement => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
export const Done = (): ReactElement => (
  <Small>
    <path d="M2 6.3l2.7 2.7L10 3" />
  </Small>
);
export const Now = (): ReactElement => (
  <Small>
    <circle cx="6" cy="6" r="4" fill="currentColor" stroke="none" />
  </Small>
);
export const Next = (): ReactElement => (
  <Small>
    <circle cx="6" cy="6" r="4" />
  </Small>
);
export const Skipped = (): ReactElement => (
  <Small>
    <path d="M3 6h6" />
  </Small>
);
export const Down = (): ReactElement => (
  <Small>
    <path d="M6 2v8M2.7 6.7 6 10l3.3-3.3" />
  </Small>
);

export const Clip = (): ReactElement => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M13.3 7.4 8.1 12.6a3.2 3.2 0 0 1-4.5-4.5l5.5-5.5a2.1 2.1 0 0 1 3 3l-5.5 5.5a1.05 1.05 0 0 1-1.5-1.5l4.9-4.9" />
  </svg>
);
export const PictureMark = (): ReactElement => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" aria-hidden="true">
    <rect x="2" y="3" width="12" height="10" rx="1.2" />
    <path d="m2.3 11.4 3.4-3.2 2.5 2.2 2-1.7 3.5 2.9" />
    <circle cx="10.4" cy="6" r="1" />
  </svg>
);
export const FileMark = (): ReactElement => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" aria-hidden="true">
    <path d="M9.3 1.8H4.2a1 1 0 0 0-1 1v10.4a1 1 0 0 0 1 1h7.6a1 1 0 0 0 1-1V5.3z" />
    <path d="M9.3 1.8v3.5h3.5" />
  </svg>
);

export const WorkingMark = (): ReactElement => (
  <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
    <circle cx="4" cy="4" r="4" fill="currentColor" />
  </svg>
);
export const WaitingMark = (): ReactElement => (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
    <circle cx="7" cy="7" r="7" fill="currentColor" />
    <g stroke="var(--accent-contrast)" fill="none" strokeLinecap="round">
      <path d="M5.2 5.4a1.85 1.85 0 1 1 2.7 1.65c-.6.3-.9.6-.9 1.15" strokeWidth="1.3" />
      <path d="M7 10.3v.01" strokeWidth="1.7" />
    </g>
  </svg>
);
export const IdleMark = (): ReactElement => (
  <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
    <circle cx="4" cy="4" r="3.35" fill="none" stroke="currentColor" strokeWidth="1.3" />
  </svg>
);
export const PausedMark = (): ReactElement => (
  <svg width="8" height="8" viewBox="0 0 8 8" fill="currentColor" aria-hidden="true">
    <rect x=".5" y="0" width="2.5" height="8" rx=".7" />
    <rect x="5" y="0" width="2.5" height="8" rx=".7" />
  </svg>
);
