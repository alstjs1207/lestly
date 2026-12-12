import type { ReactNode, SVGProps } from "react";

import { cn } from "~/core/lib/utils";

/**
 * Concept-6 canvas icon symbols (`#i-*` in .doan/canvases/lestly-concept-6-*.html)
 * as React components. Same 24×24 stroke geometry as lucide, stroke 1.8 like the
 * canvas, and the `lucide` class so shared icon rules (`svg.lucide`) still apply.
 * Use them where the canvas glyph differs visibly from the lucide one
 * (navigation, home cards). Lucide's ChevronLeft/ChevronRight/Plus/X already
 * match the canvas paths.
 */
type IconProps = SVGProps<SVGSVGElement>;

function canvasIcon(name: string, body: ReactNode) {
  function Icon({ className, ...props }: IconProps) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={24}
        height={24}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={cn("lucide six-icon six-i-" + name, className)}
        {...props}
      >
        {body}
      </svg>
    );
  }
  Icon.displayName = "SixIcon(" + name + ")";
  return Icon;
}

/** `#i-home` */
export const HomeIcon = canvasIcon(
  "home",
  <path d="M4 11l8-6 8 6v8a1 1 0 0 1-1 1h-4v-5h-6v5H5a1 1 0 0 1-1-1z" />,
);

/** `#i-cal` */
export const CalendarIcon = canvasIcon(
  "cal",
  <>
    <rect x="4" y="5" width="16" height="15" rx="3" />
    <path d="M4 10h16M9 3v4M15 3v4" />
  </>,
);

/** `#i-check` (check in a rounded square) */
export const CheckSquareIcon = canvasIcon(
  "check",
  <>
    <rect x="4" y="4" width="16" height="16" rx="4" />
    <path d="M8.5 12.5l2.5 2.5 4.5-5" />
  </>,
);

/** `#i-users` */
export const UsersIcon = canvasIcon(
  "users",
  <>
    <circle cx="9" cy="9" r="3.2" />
    <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
    <path d="M15.5 6.2a3 3 0 0 1 0 5.6M17.5 19a5 5 0 0 0-2.4-4.3" />
  </>,
);

/** `#i-book` */
export const BookIcon = canvasIcon(
  "book",
  <>
    <path d="M5 5.5A1.5 1.5 0 0 1 6.5 4H19v14H6.5A1.5 1.5 0 0 0 5 19.5z" />
    <path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19" />
  </>,
);

/** `#i-chalk` (instructor) */
export const InstructorIcon = canvasIcon(
  "chalk",
  <>
    <circle cx="12" cy="8" r="3.5" />
    <path d="M5 20c1-3.5 3.8-5.5 7-5.5s6 2 7 5.5" />
  </>,
);

/** `#i-bell` */
export const BellIcon = canvasIcon(
  "bell",
  <>
    <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
    <path d="M10 20a2 2 0 0 0 4 0" />
  </>,
);

/** `#i-gear` (circle with eight spokes) used for 설정. */
export const GearIcon = canvasIcon(
  "gear",
  <>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" />
  </>,
);

/** `#i-more` (three dots) */
export const MoreIcon = canvasIcon(
  "more",
  <>
    <circle cx="6" cy="12" r="1.3" />
    <circle cx="12" cy="12" r="1.3" />
    <circle cx="18" cy="12" r="1.3" />
  </>,
);

/** `#i-x` */
export const CloseIcon = canvasIcon("x", <path d="M6 6l12 12M18 6L6 18" />);

/** `#i-clock` */
export const ClockIcon = canvasIcon(
  "clock",
  <>
    <circle cx="12" cy="12" r="8" />
    <path d="M12 8v4l3 2" />
  </>,
);

/** `#i-alert` */
export const AlertIcon = canvasIcon(
  "alert",
  <>
    <path d="M12 4l9 16H3z" />
    <path d="M12 10v4M12 17v.5" />
  </>,
);

/** `#i-info` */
export const InfoIcon = canvasIcon(
  "info",
  <>
    <circle cx="12" cy="12" r="8" />
    <path d="M12 11v5M12 8v.5" />
  </>,
);

/** `#i-play` */
export const PlayIcon = canvasIcon("play", <path d="M8 6l10 6-10 6z" />);
