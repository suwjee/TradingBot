import { icon } from "../../ui/icons.js";

export function createPriceAlertLines({ shell, chartElement, getPlot, redraw, edit, duplicate, remove, movePrice }) {
  const entries = new Map();
  const color = getComputedStyle(shell).getPropertyValue("--ui-accent").trim();
  const axisPrice = document.createElement("output");
  axisPrice.className = "price-alert-axis-price";
  axisPrice.setAttribute("aria-hidden", "true");
  axisPrice.hidden = true;
  shell.append(axisPrice);
  let confirming = null;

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
    const toolbar = document.createElement("div");
    toolbar.className = "price-alert-line-actions";
    toolbar.dataset.alertId = rule.id;
    toolbar.setAttribute("role", "group");
    toolbar.hidden = true;
    toolbar.innerHTML = `
      <button type="button" data-edit>${icon("alertSettings", 14)}</button>
      <button type="button" data-copy>${icon("copy", 13)}</button>
      <button type="button" data-remove>${icon("close", 13)}</button>`;
    const gear = toolbar.querySelector("[data-edit]");
    const copy = toolbar.querySelector("[data-copy]");
    const cross = toolbar.querySelector("[data-remove]");
    const entry = { toolbar, rule, gesture: null };
    let fade;
    let ignoreClick = false;
    toolbar.onpointerenter = () => {
      clearTimeout(fade);
      toolbar.classList.add("is-revealed");
    };
    toolbar.onpointerleave = () => {
      fade = setTimeout(() => toolbar.classList.remove("is-revealed"), 2_000);
    };
    entry.dispose = () => {
      if (confirming === entry) cancelConfirmation();
      clearTimeout(fade);
      toolbar.remove();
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
        gesture.moved = true;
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
    shell.append(toolbar);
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

  function paint(ctx, width, height, coordinateAt) {
    if (!entries.size) {
      axisPrice.hidden = true;
      return;
    }
    const positioned = [];
    let moving;
    ctx.save();
    ctx.strokeStyle = `color-mix(in srgb, ${color || "#2962ff"} 90%, black)`;
    ctx.globalAlpha = 1;
    ctx.lineWidth = .5;
    ctx.setLineDash([.65, 4]);
    ctx.beginPath();
    for (const entry of entries.values()) {
      const price = entry.gesture?.price ?? entry.pendingPrice ?? entry.rule.price;
      const y = coordinateAt(price);
      if (!Number.isFinite(y) || y < 0 || y >= height) {
        entry.toolbar.hidden = true;
        continue;
      }
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      if (entry.gesture?.moved) moving = { price, y };
      positioned.push({ toolbar: entry.toolbar, y });
    }
    ctx.stroke();
    ctx.restore();
    axisPrice.hidden = !moving;
    if (moving) {
      axisPrice.value = getPlot().formatPrice(moving.price);
      axisPrice.style.left = `${width + 1}px`;
      axisPrice.style.top = `${Math.max(9, Math.min(height - 9, moving.y))}px`;
    }
    positioned.sort((a, b) => a.y - b.y);
    const rowHeight = 22;
    const topEdge = rowHeight / 2;
    const bottomEdge = height - topEdge;
    const visible = Math.min(positioned.length, Math.max(0, Math.floor(height / rowHeight)));
    let nextTop = topEdge;
    for (const [index, { toolbar, y }] of positioned.entries()) {
      toolbar.hidden = width < 85 || index >= visible;
      if (toolbar.hidden) continue;
      const top = Math.max(nextTop, Math.min(y, bottomEdge - (visible - index - 1) * rowHeight));
      nextTop = top + rowHeight;
      toolbar.style.left = `${width - 25}px`;
      toolbar.style.top = `${top}px`;
    }
  }
  return { sync, paint };
}
