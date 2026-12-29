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

/** Pointing at a part of something. */
export const PointerIcon = (): ReactElement => (
  <Line size={14}>
    <path d="M2.5 2.5l4 11 1.7-4.8 4.8-1.7z" />
  </Line>
);

/** A session's screen, with a prompt. */
export const SessionIcon = (): ReactElement => (
  <Line size={14}>
    <path d="M2.5 3h11v10h-11zM5 6.2 7 8l-2 1.8M8.5 10H11" />
  </Line>
);

export const ChatIcon = (): ReactElement => (
  <Line size={14}>
    <path d="M3 3h10a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1H8L5 14v-2.5H3a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" />
  </Line>
);

/** A cog: Crew’s settings. */
export const GearIcon = (): ReactElement => (
  <Line>
    <circle cx="8" cy="8" r="2" />
    <path d="M6.86 3.24L6.93 1.59L9.07 1.59L9.14 3.24A4.9 4.9 0 0 1 10.56 3.82L11.77 2.71L13.29 4.23L12.18 5.44A4.9 4.9 0 0 1 12.76 6.86L14.41 6.93L14.41 9.07L12.76 9.14A4.9 4.9 0 0 1 12.18 10.56L13.29 11.77L11.77 13.29L10.56 12.18A4.9 4.9 0 0 1 9.14 12.76L9.07 14.41L6.93 14.41L6.86 12.76A4.9 4.9 0 0 1 5.44 12.18L4.23 13.29L2.71 11.77L3.82 10.56A4.9 4.9 0 0 1 3.24 9.14L1.59 9.07L1.59 6.93L3.24 6.86A4.9 4.9 0 0 1 3.82 5.44L2.71 4.23L4.23 2.71L5.44 3.82A4.9 4.9 0 0 1 6.86 3.24Z" />
  </Line>
);

export const ChevronIcon = (): ReactElement => (
  <Line>
    <path d="M4 6l4 4 4-4" />
  </Line>
);

export const PencilIcon = (): ReactElement => (
  <Line size={14}>
    <path d="M3 13l.7-2.9 7.2-7.2a1 1 0 0 1 1.4 0l.8.8a1 1 0 0 1 0 1.4L5.9 12.3 3 13ZM9.8 4l2.2 2.2" />
  </Line>
);

/** To the part above, or to the one below. */
export const ToPartIcon = ({ up }: { up: boolean }): ReactElement => (
  <Line size={14}>
    <path d={up ? "M3.5 3h9M8 13V6M5 8.8 8 5.8l3 3" : "M3.5 13h9M8 3v7M5 7.2l3 3 3-3"} />
  </Line>
);

/** The sign of the Group Leader: a ship's wheel. */
export const WheelIcon = ({ size = 16 }: { size?: number }): ReactElement => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="6.2" />
    <circle cx="12" cy="12" r="1.8" />
    <path d="M12 1.8v8.4M12 13.8v8.4M1.8 12h8.4M13.8 12h8.4M4.8 4.8l5.9 5.9M13.3 13.3l5.9 5.9M19.2 4.8l-5.9 5.9M10.7 13.3l-5.9 5.9" />
  </svg>
);

/** The sign of a Group Leader: the wheel is the First Mate's alone. */
export const FlagIcon = ({ size = 16 }: { size?: number }): ReactElement => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={size > 24 ? 1.4 : 1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5.5 21.5v-19M5.5 4l14 5-14 5" />
  </svg>
);

/** Solid signs for what is pressed to hold a crewmate, end it or let it go on. */
const Solid = ({ children }: { children: ReactNode }): ReactElement => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
    {children}
  </svg>
);

export const PauseIcon = (): ReactElement => (
  <Solid>
    <rect x="4" y="3" width="3" height="10" rx="1" />
    <rect x="9" y="3" width="3" height="10" rx="1" />
  </Solid>
);

export const StopIcon = (): ReactElement => (
  <Solid>
    <rect x="3.5" y="3.5" width="9" height="9" rx="1.5" />
  </Solid>
);

export const PlayIcon = (): ReactElement => (
  <Solid>
    <path d="M5 3.2v9.6a.6.6 0 0 0 .9.5l7.4-4.8a.6.6 0 0 0 0-1L5.9 2.7a.6.6 0 0 0-.9.5z" />
  </Solid>
);

/** A team. */
export const CrewIcon = ({ size = 16 }: { size?: number }): ReactElement => (
  <Line size={size}>
    <circle cx="6" cy="5.2" r="2.4" />
    <path d="M1.8 13c.3-2.5 2-3.9 4.2-3.9s3.9 1.4 4.2 3.9" />
    <path d="M10.6 3.1a2.3 2.3 0 0 1 0 4.3M12.2 9.5c1.2.6 1.9 1.8 2.1 3.5" />
  </Line>
);

export const CaretIcon = (): ReactElement => (
  <svg width="8" height="8" viewBox="0 0 8 8" fill="currentColor" aria-hidden="true">
    <path d="M2 .5 6 4 2 7.5Z" />
  </svg>
);

/** At the right of a select. */
export const MinusIcon = (): ReactElement => (
  <Line size={12}>
    <path d="M3 8h10" />
  </Line>
);

export const PlusIcon = (): ReactElement => (
  <Line size={12}>
    <path d="M3 8h10M8 3v10" />
  </Line>
);

export const SelectIcon = (): ReactElement => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    <path d="M3 4.5 6 7.5 9 4.5" />
  </svg>
);

export const BackIcon = (): ReactElement => (
  <svg width="8" height="10" viewBox="0 0 8 10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5.5 1.5 2 5l3.5 3.5" />
  </svg>
);
