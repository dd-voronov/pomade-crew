import type { ReactElement, ReactNode } from "react";

/** Line icons on a 16 px grid, in the text's colour. */
function Line({ size = 16, children }: { size?: number; children: ReactNode }): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={size > 16 ? 1.1 : 1.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export const WarningIcon = ({ size = 16 }: { size?: number }): ReactElement => (
  <Line size={size}>
    <path d="M8 2.5 14 13H2L8 2.5Z" />
    <path d="M8 6.5v3" />
    <path d="M8 11.3v.1" />
  </Line>
);

export const InboxIcon = ({ size = 16 }: { size?: number }): ReactElement => (
  <Line size={size}>
    <path d="M2.3 9 4 3.7h8L13.7 9v3.3H2.3V9Z" />
    <path d="M2.3 9h3.4l.6 1.3h3.4l.6-1.3h3.4" />
  </Line>
);

export const GearIcon = (): ReactElement => (
  <Line>
    <circle cx="8" cy="8" r="2" />
    <path d="M8 1.75v2M8 12.25v2M1.75 8h2M12.25 8h2M3.6 3.6 5 5M11 11l1.4 1.4M12.4 3.6 11 5M5 11l-1.4 1.4" />
  </Line>
);

export const CaretIcon = (): ReactElement => (
  <svg width="8" height="8" viewBox="0 0 8 8" fill="currentColor" aria-hidden="true">
    <path d="M2 .5 6 4 2 7.5Z" />
  </svg>
);
