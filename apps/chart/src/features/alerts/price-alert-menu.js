import { icon } from "../../ui/icons.js";
import { dismissDialogOnBackdrop, positionAnchoredPopover, setAnchoredPopoverOpen } from "../../ui/popover.js";

const groups = [
  ["active", "Active", "bell"],
  ["disabled", "Disabled", "bell"],
  ["triggered", "Triggered", "ringingBell"],
];
const priceFormat = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 20 });

function notificationIcon(name, glyph) {
  return `<span role="img" aria-label="${name}" title="${name}">${icon(glyph, 13)}</span>`;
}

export function createPriceAlertMenu({ trigger, findChart, formatDate, onSelect, onDelete, onCreate, onManage }) {
  const menu = document.createElement("section");
  menu.id = "priceAlertList";
  menu.className = "price-alert-menu hidden";
  menu.setAttribute("popover", "manual");
  menu.setAttribute("role", "dialog");
  menu.setAttribute("aria-labelledby", "priceAlertListTitle");
  menu.innerHTML = `<header class="price-alert-menu-heading">
    <h2 id="priceAlertListTitle">Price alerts</h2>
    <button class="icon-btn" type="button" aria-label="Open price alert settings" title="Price alert settings">${icon("alertSettings", 15)}</button>
  </header>`;

  const settings = document.createElement("dialog");
  settings.id = "priceAlertSettings";
  settings.className = "price-alert-manager";
  settings.setAttribute("aria-labelledby", "priceAlertSettingsTitle");
  settings.innerHTML = `<header class="price-alert-menu-heading">
    <h2 id="priceAlertSettingsTitle">Price alert settings</h2>
    <button class="btn primary" data-new-alert type="button">${icon("plus", 13)} New alert</button>
    <button class="icon-btn" type="button" aria-label="Close price alert settings">${icon("close", 15)}</button>
  </header>`;
  const body = document.createElement("div");
  body.className = "price-alert-menu-groups";
  const problem = document.createElement("p");
  problem.className = "price-alert-menu-problem";
  problem.setAttribute("role", "status");
  problem.hidden = true;
  body.append(problem);
  menu.append(body);
  document.body.append(menu, settings);
  const symbolHues = new Map();
  let entries = [];
  let open = false, closeTimer, confirming;

  function closeSettings() {
    confirming = null;
    settings.close();
  }

  function closeSurfaces() {
    setOpen(false);
    if (settings.open) closeSettings();
  }

  function openSettings() {
    onManage();
    setOpen(false);
    trigger.focus({ preventScroll: true });
    settings.append(body);
    render();
    settings.showModal();
  }

  menu.querySelector("header button").onclick = openSettings;
  settings.querySelector(".icon-btn").onclick = closeSettings;
  dismissDialogOnBackdrop(settings, closeSettings);
  const create = settings.querySelector("[data-new-alert]");
  create.onclick = () => {
    closeSettings();
    onCreate();
  };
  settings.addEventListener("cancel", event => {
    event.preventDefault();
    closeSettings();
  });

  function rowFor({ chartId, rule, active, expired }) {
    const row = document.createElement("li");
    row.className = "price-alert-menu-row";
    row.innerHTML = `<button class="price-alert-menu-item" type="button">
      <span class="price-alert-menu-label"><strong></strong><span class="price-alert-symbol"></span></span>
      <span class="price-alert-menu-meta"><span class="price-alert-channel-icons"></span><small></small></span>
      <b class="price-alert-menu-price"></b>${icon("chevron", 12)}
    </button><button class="price-alert-menu-delete" type="button"></button>`;
    const name = rule.name || "Price alert";
    const key = JSON.stringify([chartId, rule.id]);
    const symbol = String(findChart(chartId)?.symbol || "").split(":").at(-1).trim().toUpperCase();
    const item = row.querySelector(".price-alert-menu-item");
    const remove = row.querySelector(".price-alert-menu-delete");
    item.dataset.focusKey = `open-${key}`;
    remove.dataset.focusKey = `delete-${key}`;
    const title = row.querySelector("strong");
    title.textContent = title.title = name;
    const badge = row.querySelector(".price-alert-symbol");
    badge.textContent = symbol || "—";
    badge.title = symbol || "Chart unavailable";
    if (symbol) {
      // Space consecutive colors around the hue circle and keep them stable while the chart is open.
      if (!symbolHues.has(symbol)) symbolHues.set(symbol, (207 + symbolHues.size * 137) % 360);
      badge.style.setProperty("--price-alert-symbol-hue", symbolHues.get(symbol));
    }
    const price = row.querySelector("b");
    price.textContent = price.title = Number.isFinite(rule.price) ? priceFormat.format(rule.price) : "—";
    const channels = row.querySelector(".price-alert-channel-icons");
    channels.innerHTML = [
      rule.inApp && notificationIcon("In-app", "bell"),
      rule.system !== false && notificationIcon("System", "desktop"),
    ].filter(Boolean).join("");
    channels.hidden = !channels.childElementCount;
    const cadence = rule.repeat === "every" ? "Repeat" : "Once";
    const triggeredAt = rule.lastTriggeredAt != null ? formatDate(rule.lastTriggeredAt).replace("T", " ") : "";
    const expiresAt = !triggeredAt && rule.expiresAt != null ? formatDate(rule.expiresAt).replace("T", " ") : "";
    const detail = row.querySelector("small");
    detail.textContent = detail.title = [
      triggeredAt || cadence,
      expired ? "Expired" : triggeredAt && active ? "Still active" : expiresAt ? `Expires ${expiresAt}` : "",
    ].filter(Boolean).join(" · ");
    if (triggeredAt) detail.setAttribute("aria-label", `Last trigger ${detail.textContent}`);
    const deleting = confirming === key;
    const deleteLabel = deleting ? `Confirm deletion of ${name}` : `Delete ${name}`;
    remove.setAttribute("aria-label", deleteLabel);
    remove.title = deleteLabel;
    remove.toggleAttribute("data-confirming", deleting);
    remove.innerHTML = icon(deleting ? "check" : "trash", 14);
    remove.onclick = async () => {
      if (confirming !== key) {
        confirming = key;
        render();
        return;
      }
      confirming = null;
      remove.disabled = true;
      await onDelete(chartId, rule.id);
      if (remove.isConnected) render();
    };
    item.onclick = () => {
      closeSurfaces();
      void onSelect(chartId, rule.id);
    };
    return row;
  }

  function render() {
    const focused = body.contains(document.activeElement) ? document.activeElement.dataset.focusKey : null;
    const collapsed = new Set([...body.querySelectorAll("details:not([open])")].map(group => group.dataset.state));
    const now = Date.now() / 1000;
    const buckets = { active: [], disabled: [], triggered: [] };
    for (const { chartId, rule } of entries) {
      const expired = rule.expiresAt != null && rule.expiresAt <= now;
      const active = rule.enabled && !expired;
      const group = rule.lastTriggeredAt != null ? "triggered" : active ? "active" : "disabled";
      buckets[group].push({ chartId, rule, active, expired });
    }
    buckets.triggered.sort((a, b) => b.rule.lastTriggeredAt - a.rule.lastTriggeredAt);
    body.replaceChildren(problem, ...groups.map(([key, title, symbol]) => {
      const group = document.createElement("details");
      group.className = "price-alert-menu-group";
      group.dataset.state = key;
      group.open = !collapsed.has(key);
      group.innerHTML = `<summary data-focus-key="${key}">
        <span class="price-alert-group-icon">${icon(symbol, 14)}</span>
        <span>${title}</span><span class="price-alert-group-count">${buckets[key].length}</span>
        <span class="price-alert-group-chevron">${icon("chevron", 14)}</span>
      </summary>`;
      if (buckets[key].length) {
        const rows = document.createElement("ul");
        rows.append(...buckets[key].map(rowFor));
        group.append(rows);
      } else {
        const empty = document.createElement("p");
        empty.className = "price-alert-menu-empty";
        empty.textContent = "No alerts";
        group.append(empty);
      }
      return group;
    }));
    if (focused) {
      const replacement = [...body.querySelectorAll("[data-focus-key]")].find(element => element.dataset.focusKey === focused);
      (replacement || body.querySelector("summary")).focus({ preventScroll: true });
    }
  }

  function setOpen(value, { focus = false } = {}) {
    clearTimeout(closeTimer);
    if (value) {
      if (settings.open) return;
      if (!open) {
        menu.append(body);
        render();
        menu.classList.remove("hidden");
        menu.showPopover?.();
      }
    } else {
      if (open) menu.hidePopover?.();
      if (!settings.open) confirming = null;
    }
    open = setAnchoredPopoverOpen({ menu, trigger, open: value });
    if (open && focus) menu.querySelector("summary").focus();
  }

  function scheduleClose() {
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
      if (!trigger.matches(":hover") && !menu.matches(":hover, :focus-within")) setOpen(false);
    }, 170);
  }
  const contains = target => trigger.contains(target) || menu.contains(target);
  trigger.addEventListener("pointerenter", event => {
    if (["mouse", "pen"].includes(event.pointerType)) setOpen(true);
  });
  trigger.addEventListener("pointerleave", scheduleClose);
  menu.addEventListener("pointerenter", () => clearTimeout(closeTimer));
  menu.addEventListener("pointerleave", scheduleClose);
  for (const control of [trigger, menu]) {
    control.addEventListener("focusout", () => {
      queueMicrotask(() => {
        if (open && !contains(document.activeElement) && !trigger.matches(":hover") && !menu.matches(":hover")) setOpen(false);
      });
    });
  }
  trigger.addEventListener("click", openSettings);
  trigger.addEventListener("keydown", event => {
    if (event.key !== "ArrowDown") return;
    event.preventDefault();
    setOpen(true, { focus: true });
  });
  document.addEventListener("pointerdown", event => {
    if (open && !contains(event.target)) setOpen(false);
  }, true);
  document.addEventListener("keydown", event => {
    if (!open || event.key !== "Escape") return;
    event.preventDefault();
    if (menu.contains(document.activeElement)) trigger.focus();
    setOpen(false);
  });
  window.addEventListener("resize", () => {
    if (open) setOpen(trigger.getClientRects().length > 0);
  });
  document.addEventListener("fullscreenchange", () => setOpen(false));

  return {
    setProblem(message) {
      if (problem.textContent === message) return;
      problem.textContent = message;
      problem.hidden = !message;
      if (open) positionAnchoredPopover({ menu, trigger });
    },
    sync(nextEntries, canCreate) {
      entries = nextEntries;
      create.disabled = !canCreate;
      if (open || settings.open) render();
      if (open) positionAnchoredPopover({ menu, trigger });
    },
    close: () => setOpen(false),
  };
}
