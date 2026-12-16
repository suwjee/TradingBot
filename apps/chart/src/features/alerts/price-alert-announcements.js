import { icon } from "../../ui/icons.js";

export function createPriceAlertAnnouncements({ shell, sound, reportProblem, notificationSettings = () => ({}) }) {
  const banners = document.createElement("section");
  banners.className = "price-alert-announcements";
  banners.setAttribute("aria-label", "Triggered price alerts");
  shell.append(banners);
  const stopButton = shell.querySelector("[data-stop-sound]");
  const active = new Map();

  function syncStopButton() {
    stopButton.hidden = ![...active.values()].some(entry => entry.voice && !entry.banner);
  }

  function dismiss(id) {
    const entry = active.get(id);
    if (!entry) return;
    active.delete(id);
    clearTimeout(entry.timer);
    entry.voice?.stop();
    entry.notification?.close();
    entry.banner?.remove();
    syncStopButton();
  }

  stopButton.onclick = () => {
    for (const [id, entry] of active) if (entry.voice && !entry.banner) dismiss(id);
  };

  function trigger(rule, message, symbol, price) {
    dismiss(rule.id);
    const { notifyTrading = true, notifySystem = true, notifySound = true } = notificationSettings();
    const audible = notifySound && rule.tone !== "off";
    let duration = audible && rule.untilStopped ? Infinity : Math.max(1, Number(rule.seconds) || 5);
    const entry = {};
    if (notifySystem && rule.system !== false) {
      try {
        if (window.Notification?.permission !== "granted") {
          reportProblem("system", "System notifications need browser permission.");
        } else {
          entry.notification = new window.Notification(`TradingBot · ${rule.name}`, { body: message, silent: true });
          reportProblem("system", "");
        }
      } catch {
        reportProblem("system", "Could not deliver a system notification.");
      }
    }
    if (audible) {
      try {
        entry.voice = sound.playVoice(duration, { volume: rule.volume / 100, tone: rule.tone });
      } catch {}
      reportProblem("sound", entry.voice ? "" : "Alert sound is unavailable in this tab.");
    }
    if (notifyTrading && rule.inApp) {
      const banner = document.createElement("article");
      banner.className = "price-alert-announcement";
      banner.innerHTML = `
        <span class="price-alert-announcement-icon">${icon("ringingBell", 18)}</span>
        <div class="price-alert-announcement-copy" role="alert">
          <strong></strong><p></p><small></small>
        </div>
        <button type="button" class="icon-btn" title="Dismiss alert and stop sound">${icon("close", 16)}</button>`;
      banner.querySelector("strong").textContent = `${rule.name} triggered`;
      banner.querySelector("p").textContent = message;
      banner.querySelector("small").textContent = `${symbol} · ${price}`;
      const close = banner.querySelector("button");
      close.setAttribute("aria-label", `Dismiss ${rule.name} and stop sound`);
      close.onclick = () => dismiss(rule.id);
      entry.banner = banner;
      banners.prepend(banner);
    }
    if (!entry.banner && !entry.voice && !entry.notification) return;
    if (!entry.banner && !entry.voice) duration = 5;
    active.set(rule.id, entry);
    if (Number.isFinite(duration)) entry.timer = setTimeout(() => dismiss(rule.id), duration * 1000);
    syncStopButton();
  }

  return { trigger, dismiss };
}
