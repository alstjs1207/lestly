// React callback ref. Keep the document scrollable past the visible edge of
// fixed actions, including a second navigation bar, wrapped text and safe areas.
export function reserveMobileDockSpace(dock: HTMLElement | null) {
  const main = dock?.closest("main");
  if (!dock || !main) return;

  const measure = () => {
    const style = getComputedStyle(dock);
    const height = dock.getBoundingClientRect().height;
    if (style.position === "fixed" && height > 0) {
      const clearance = Math.ceil(height + (parseFloat(style.bottom) || 0));
      main.style.setProperty("--mobile-dock-clearance", clearance + "px");
    } else {
      main.style.removeProperty("--mobile-dock-clearance");
    }
  };
  measure();
  const observer = new ResizeObserver(measure);
  observer.observe(dock, { box: "border-box" });
  window.addEventListener("resize", measure);
  return () => {
    observer.disconnect();
    window.removeEventListener("resize", measure);
    main.style.removeProperty("--mobile-dock-clearance");
  };
}
