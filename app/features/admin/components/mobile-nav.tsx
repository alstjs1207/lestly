import type { ReactNode } from "react";

import { ChevronLeft } from "lucide-react";
import { Link } from "react-router";

/**
 * Mobile pushed-page header from the concept-6 canvas (`.m-nav`):
 * a 30×30 bordered back button (`.ab`), a 16px/700 title and an optional
 * right slot (12.5px/600 muted). Hidden at ≥768px.
 *
 * While it is rendered, the mobile tab bar is hidden (`hideTabBar`, default
 * true), matching the canvas where pushed pages have no tab bar.
 */
export function MobileNav({
  title,
  back,
  onBack,
  backLabel = "뒤로",
  right,
  hideTabBar = true,
  className,
}: {
  title: ReactNode;
  /** Link target for the back button. */
  back?: string;
  /** Click handler for the back button (used when `back` is not given). */
  onBack?: () => void;
  backLabel?: string;
  right?: ReactNode;
  hideTabBar?: boolean;
  className?: string;
}) {
  return (
    <div
      className={["m-nav six-mnav", className].filter(Boolean).join(" ")}
      data-hide-tabbar={hideTabBar ? "" : undefined}
    >
      {back ? (
        <Link to={back} className="ab" aria-label={backLabel}>
          <ChevronLeft className="ic" />
        </Link>
      ) : onBack ? (
        <button
          type="button"
          className="ab"
          aria-label={backLabel}
          onClick={onBack}
        >
          <ChevronLeft className="ic" />
        </button>
      ) : null}
      <h1 className="m-nav-title">{title}</h1>
      {right != null && <span className="r">{right}</span>}
    </div>
  );
}
