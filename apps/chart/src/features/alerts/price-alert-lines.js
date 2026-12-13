import { icon } from "../../ui/icons.js";

const DOT_LENGTH = .65;
const EXTENSION_FADE_MS = 180;
const PRICE_LABEL_REVEAL_MS = 2_000;
const CANDLES_BEFORE_TOUCH = 2_000;

export function createPriceAlertLines({ shell, chartElement, getPlot, redraw, edit, duplicate, remove, movePrice }) {
  const entries = new Map();
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let confirming = null;
  let candles = [];

  function cancelConfirmation() {
    const entry = confirming;
    confirming = null;
    entry?.setConfirmation(false);
  }
  document.addEventListener("pointerdown", event => {
    if (confirming && !confirming.toolbar.contains(event.target)) cancelConfirmation();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") cancelConfirmation();
  });

  function createEntry(rule) {
    const row = document.createElement("div");
    row.className = "price-alert-line";
    row.hidden = true;
    const toolbar = document.createElement("div");
    toolbar.className = "price-alert-line-actions";
    toolbar.dataset.alertId = rule.id;
    toolbar.setAttribute("role", "group");
    toolbar.innerHTML = `
      <button type="button" data-edit>${icon("alertSettings", 14)}</button>
      <button type="button" data-copy>${icon("copy", 13)}</button>
      <button type="button" data-remove>${icon("close", 13)}</button>`;
    const priceLabel = document.createElement("span");
    priceLabel.className = "price-alert-price-label";
    priceLabel.setAttribute("aria-hidden", "true");
    row.append(toolbar, priceLabel);
    const gear = toolbar.querySelector("[data-edit]");
    const copy = toolbar.querySelector("[data-copy]");
    const cross = toolbar.querySelector("[data-remove]");
    const entry = { row, toolbar, priceLabel, rule, gesture: null, hovered: false, extensionFadeStartedAt: -Infinity };
    let toolbarFade;
    let priceLabelFade;
    let ignoreClick = false;
    function revealPriceLabel(event) {
      if (event.pointerType !== "mouse") return;
      clearTimeout(priceLabelFade);
      priceLabel.classList.add("is-revealed");
      priceLabelFade = setTimeout(() => priceLabel.classList.remove("is-revealed"), PRICE_LABEL_REVEAL_MS);
    }
    toolbar.addEventListener("pointerenter", revealPriceLabel);
    priceLabel.addEventListener("pointerenter", revealPriceLabel);
    toolbar.onpointerenter = event => {
      clearTimeout(toolbarFade);
      toolbar.classList.add("is-revealed");
      if (event.pointerType === "touch") return;
      entry.hovered = true;
      redraw();
    };
    toolbar.onpointerleave = () => {
      toolbarFade = setTimeout(() => toolbar.classList.remove("is-revealed"), 2_000);
      if (!entry.hovered) return;
      entry.hovered = false;
      entry.extensionFadeStartedAt = performance.now();
      redraw();
    };
    entry.dispose = () => {
      if (confirming === entry) cancelConfirmation();
      clearTimeout(toolbarFade);
      clearTimeout(priceLabelFade);
      row.remove();
    };
    entry.refresh = next => {
      if (next === entry.rule && gear.title) return;
      entry.rule = next;
      toolbar.setAttribute("aria-label", `${next.name} at ${next.price}`);
      for (const [button, verb] of [[gear, "Edit"], [copy, "Duplicate"], [cross, "Delete"]]) {
        button.title = `${verb} ${next.name} · Drag to move`;
        button.setAttribute("aria-label", `${verb} ${next.name}`);
      }
      if (confirming === entry) entry.setConfirmation(true);
    };
    entry.setConfirmation = active => {
      toolbar.toggleAttribute("data-confirming", active);
      cross.innerHTML = icon(active ? "check" : "close", 13);
      const label = `${active ? "Confirm deletion of" : "Delete"} ${entry.rule.name}`;
      cross.title = active ? label : `${label} · Drag to move`;
      cross.setAttribute("aria-label", label);
    };
    entry.refresh(rule);
    function action(handler) {
      return event => {
        if (event.detail && ignoreClick) return;
        handler();
      };
    }
    copy.onclick = action(() => {
      cancelConfirmation();
      duplicate(rule.id);
    });
    cross.onclick = action(async () => {
      if (confirming !== entry) {
        cancelConfirmation();
        confirming = entry;
        entry.setConfirmation(true);
        return;
      }
      cancelConfirmation();
      cross.disabled = true;
      try { await remove(rule.id); } finally { cross.disabled = false; }
    });
    gear.onclick = action(() => {
      cancelConfirmation();
      edit(rule.id, gear);
    });
    toolbar.onpointerdown = event => {
      const button = event.target.closest("button");
      if (!button || button.disabled || event.button !== 0 || !event.isPrimary) return;
      ignoreClick = false;
      const { coordinateAt, height } = getPlot();
      const y = coordinateAt(entry.rule.price);
      if (!Number.isFinite(y)) return;
      entry.gesture = { pointerId: event.pointerId, startY: event.clientY,
        offset: event.clientY - chartElement.getBoundingClientRect().top - y, height, price: entry.rule.price };
      button.setPointerCapture(event.pointerId);
    };
    toolbar.onpointermove = event => {
      const gesture = entry.gesture;
      if (!gesture || gesture.pointerId !== event.pointerId) return;
      if (!ignoreClick && Math.abs(event.clientY - gesture.startY) < 3) return;
      if (!ignoreClick) {
        ignoreClick = true;
        cancelConfirmation();
      }
      const y = event.clientY - chartElement.getBoundingClientRect().top - gesture.offset;
      const price = getPlot().priceAt(Math.max(0, Math.min(gesture.height - 1, y)));
      if (Number.isFinite(price)) {
        gesture.price = price;
        redraw();
      }
    };
    toolbar.onpointerup = async event => {
      const gesture = entry.gesture;
      if (!gesture || gesture.pointerId !== event.pointerId) return;
      entry.gesture = null;
      if (ignoreClick && gesture.price !== entry.rule.price) {
        // Keep the preview at the released price while waiting for the storage lock.
        entry.pendingPrice = gesture.price;
        await movePrice(rule.id, gesture.price);
        delete entry.pendingPrice;
      }
      redraw();
    };
    toolbar.onlostpointercapture = () => {
      if (!entry.gesture) return;
      entry.gesture = null;
      redraw();
    };
    shell.append(row);
    return entry;
  }

  function sync(rules) {
    const active = new Set(rules.map(rule => rule.id));
    for (const [id, entry] of entries) {
      if (!active.has(id)) {
        entry.dispose();
        entries.delete(id);
      }
    }
    for (const rule of rules) {
      const entry = entries.get(rule.id);
      if (entry) entry.refresh(rule);
      else entries.set(rule.id, createEntry(rule));
    }
  }

  function setCandles(next, unchangedCount = 0) {
    if (next === candles) return;
    candles = next;
    for (const entry of entries.values()) {
      const touch = entry.touch;
      if (!touch) continue;
      // Reuse the search through candles untouched by a live append or tail update.
      if (touch.index >= unchangedCount) entry.touch = null;
      else touch.searchedCount = Math.min(touch.searchedCount, unchangedCount);
    }
  }

  function startIndex(entry, price) {
    if (!entry.touch || entry.touch.price !== price) entry.touch = { price, index: -1, searchedCount: 0 };
    const touch = entry.touch;
    for (let index = candles.length - 1; index >= touch.searchedCount; index--) {
      const { low, high } = candles[index];
      if (low <= price && price <= high) {
        touch.index = index;
        break;
      }
    }
    touch.searchedCount = candles.length;
    return Math.max(0, touch.index - CANDLES_BEFORE_TOUCH);
  }

  function paint(ctx, width, height, coordinateAt, candleCoordinateAt) {
    if (!entries.size) return;
    const positioned = [];
    ctx.save();
    ctx.strokeStyle = "#000";
    ctx.globalAlpha = 1;
    ctx.lineWidth = .6;
    ctx.setLineDash([DOT_LENGTH, 4]);
    ctx.lineDashOffset = 0;
    ctx.beginPath();
    for (const entry of entries.values()) {
      const price = entry.gesture?.price ?? entry.pendingPrice ?? entry.rule.price;
      const y = coordinateAt(price);
      if (!Number.isFinite(y) || y < 0 || y >= height) {
        entry.row.hidden = true;
        continue;
      }
      const startX = candles.length ? candleCoordinateAt(startIndex(entry, price)) : null;
      const left = Number.isFinite(startX) ? Math.max(0, startX) : null;
      if (left !== null && left < width) {
        ctx.moveTo(left, y);
        ctx.lineTo(width, y);
      }
      positioned.push({ entry, price, y, left });
    }
    ctx.stroke();
    const now = performance.now();
    for (const { entry, y, left } of positioned) {
      if (!(left > 0)) continue;
      const remaining = 1 - (now - entry.extensionFadeStartedAt) / EXTENSION_FADE_MS;
      const opacity = entry.hovered ? 1 : (reduceMotion.matches ? 0 : remaining);
      if (opacity <= 0) continue;
      // Start with a gap where the backward extension meets the permanent dots.
      ctx.lineDashOffset = left < width ? DOT_LENGTH : 0;
      ctx.globalAlpha = opacity;
      ctx.beginPath();
      ctx.moveTo(Math.min(left, width), y);
      ctx.lineTo(0, y);
      ctx.stroke();
      if (!entry.hovered) redraw();
    }
    ctx.restore();
    positioned.sort((a, b) => a.y - b.y);
    const rowHeight = 22;
    const topEdge = rowHeight / 2;
    const bottomEdge = height - topEdge;
    const visible = Math.min(positioned.length, Math.max(0, Math.floor(height / rowHeight)));
    const { formatPrice } = getPlot();
    let nextTop = topEdge;
    for (const [index, { entry: { row, priceLabel }, price, y }] of positioned.entries()) {
      row.hidden = width < 85 || index >= visible;
      if (row.hidden) continue;
      const top = Math.max(nextTop, Math.min(y, bottomEdge - (visible - index - 1) * rowHeight));
      nextTop = top + rowHeight;
      row.style.left = `${width - 25}px`;
      row.style.top = `${top}px`;
      const text = formatPrice(price);
      if (priceLabel.textContent !== text) priceLabel.textContent = text;
    }
  }
  return { sync, paint, setCandles };
}
