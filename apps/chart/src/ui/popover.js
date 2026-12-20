function numeric(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export function positionAnchoredPopover({
  menu,
  trigger,
  viewport = { width: globalThis.innerWidth, height: globalThis.innerHeight },
  gap = 6,
  margin = 8,
}) {
  menu.style.position = "fixed";
  const anchor = trigger.getBoundingClientRect();
  const popover = menu.getBoundingClientRect();
  const width = numeric(viewport?.width, globalThis.innerWidth);
  const height = numeric(viewport?.height, globalThis.innerHeight);
  const popoverWidth = numeric(popover.width);
  const popoverHeight = numeric(popover.height);
  const safeMargin = Math.max(0, numeric(margin, 8));
  const safeGap = Math.max(0, numeric(gap, 6));
  const maxLeft = Math.max(safeMargin, width - popoverWidth - safeMargin);
  const left = Math.min(Math.max(numeric(anchor.left), safeMargin), maxLeft);
  const below = numeric(anchor.bottom) + safeGap;
  const above = numeric(anchor.top) - safeGap - popoverHeight;
  const top = below + popoverHeight <= height - safeMargin
    ? below
    : Math.max(safeMargin, above);

  const scale = menu.currentCSSZoom || 1;
  menu.style.left = `${Math.round(left / scale)}px`;
  menu.style.top = `${Math.round(top / scale)}px`;
}

export function setAnchoredPopoverOpen({ menu, trigger, open, ...position }) {
  if (!menu || !trigger) throw new TypeError("An anchored popup requires a menu and trigger");
  menu.classList.toggle("hidden", !open);
  trigger.setAttribute("aria-expanded", String(open));
  if (open) positionAnchoredPopover({ menu, trigger, ...position });
  return open;
}

export function dismissDialogOnBackdrop(dialog, close = () => dialog.close()) {
  dialog.addEventListener("click", event => {
    if (!dialog.open || event.target !== dialog) return;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) close();
  });
}
