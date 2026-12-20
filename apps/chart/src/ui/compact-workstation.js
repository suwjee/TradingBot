import { desktopSiteRequested } from "../platform/layout-mode.js";

export const compactWorkstationQuery = desktopSiteRequested
  ? "(width: 0px)"
  : "(max-width: 1024px), (max-width: 1366px) and (pointer: coarse)";

/** Disclose workspace navigation; the chart toolbars stay in one scrollable header. */
export function mountCompactWorkstation(root, { icon }) {
  const media = window.matchMedia(compactWorkstationQuery);
  const header = root.querySelector(".topbar-scroll");
  const topbar = header.closest(".topbar");
  const navigation = root.querySelector(".leftbar");
  header.insertAdjacentHTML("afterbegin", `<button class="icon-btn compact-trigger" type="button" data-compact-toggle="navigation" aria-label="Workspace menu" aria-controls="compactNavigation" aria-expanded="false"><svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button>`);
  root.insertAdjacentHTML("beforeend", `<div class="compact-scrim" hidden aria-hidden="true"></div><section id="compactNavigation" class="compact-sheet compact-sheet-navigation" role="region" aria-labelledby="compactNavigationTitle" hidden><header class="compact-sheet-heading"><h2 id="compactNavigationTitle">Workspaces</h2><button class="icon-btn compact-sheet-close" type="button" aria-label="Close workspaces">${icon("close", 20)}</button></header><div class="compact-sheet-body"></div></section><button class="icon-btn compact-fullscreen-exit" type="button" aria-label="Exit full screen">${icon("close", 20)}</button>`);
  const scrim = root.querySelector(".compact-scrim");
  const sheet = root.querySelector("#compactNavigation");
  const trigger = root.querySelector("[data-compact-toggle=navigation]");
  root.querySelector(".compact-fullscreen-exit").addEventListener("click", () => document.exitFullscreen());

  // Keep the original desktop locations and order, even after repeated resizing.
  const origins = new Map();
  function remember(element) {
    const marker = document.createComment("compact control location");
    element.before(marker);
    origins.set(element, marker);
  }
  remember(navigation);
  const destinations = ["chartNavBtn", "candleExportBtn", "cookingBtn", "alertBtn"].map(id => {
    const button = root.querySelector(`#${id}`);
    remember(button);
    return button;
  });
  const secondaryHeading = document.createElement("h3");
  secondaryHeading.className = "compact-nav-heading";
  secondaryHeading.textContent = "Tools & settings";

  function close({ focus = false } = {}) {
    const wasOpen = !sheet.hidden;
    delete root.dataset.compactMenu;
    scrim.hidden = true;
    sheet.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    if (focus && wasOpen && media.matches && trigger.getClientRects().length) trigger.focus({ preventScroll: true });
  }

  function arrange() {
    close();
    if (media.matches) {
      sheet.querySelector(".compact-sheet-body").append(navigation);
      navigation.prepend(...destinations, secondaryHeading);
    } else {
      secondaryHeading.remove();
      for (const [element, marker] of origins) marker.after(element);
    }
  }

  trigger.addEventListener("click", () => {
    if (!sheet.hidden) return close();
    root.dataset.compactMenu = "navigation";
    scrim.hidden = false;
    sheet.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    [...navigation.querySelectorAll("button:enabled")].find(button => button.getClientRects().length)?.focus({ preventScroll: true });
  });
  sheet.querySelector(".compact-sheet-close").addEventListener("click", () => close({ focus: true }));
  navigation.addEventListener("click", event => {
    if (media.matches && event.target.closest(".nav-item:enabled")) close({ focus: navigation.contains(document.activeElement) });
  });
  document.addEventListener("pointerdown", event => {
    if (!sheet.hidden && !trigger.contains(event.target) && !sheet.contains(event.target)) close();
  }, true);
  document.addEventListener("keydown", event => {
    if (sheet.hidden || event.defaultPrevented || (!sheet.contains(event.target) && !trigger.contains(event.target))) return;
    if (event.key === "Escape") return close({ focus: true });
    if (event.key !== "Tab") return;
    const controls = [...sheet.querySelectorAll("button:enabled")].filter(button => button.getClientRects().length);
    if ((event.shiftKey && document.activeElement === controls[0]) || (!event.shiftKey && document.activeElement === controls.at(-1))) {
      event.preventDefault();
      (event.shiftKey ? controls.at(-1) : controls[0])?.focus();
    }
  });
  media.addEventListener("change", arrange);
  arrange();
  const showScrolledBroker = () => topbar.toggleAttribute("data-scrolled", media.matches && topbar.scrollLeft > 2);
  topbar.addEventListener("scroll", showScrolledBroker, { passive: true });
  media.addEventListener("change", showScrolledBroker);
  showScrolledBroker();

  // Indicate additional runtime status entries without reserving more screen space.
  const status = root.querySelector(".status-scroll");
  const updateStatusScroll = () => {
    status.toggleAttribute("data-scroll-before", status.scrollLeft > 2);
    status.toggleAttribute("data-scroll-after", status.scrollLeft + status.clientWidth < status.scrollWidth - 2);
  };
  status.addEventListener("scroll", updateStatusScroll, { passive: true });
  if (typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(updateStatusScroll);
    observer.observe(status);
    for (const child of status.children) observer.observe(child);
  }
  updateStatusScroll();

  function restoreFocus(control) {
    if (control?.getClientRects().length) control.focus();
    else if (media.matches && control && navigation.contains(control)) trigger.focus();
  }

  return { close, restoreFocus };
}
