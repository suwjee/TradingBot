import { icon } from "../../ui/icons.js";
import { formatTehranTimestamp, shortChartId } from "../../ui/symbol-format.js";

export function createAlertAnnouncements({ root, history, sound, onSoundChange }) {
  const document = root.ownerDocument;
  const container = document.createElement("section");
  container.className = "advanced-alert-announcements";
  container.setAttribute("aria-label", "Triggered Advanced Alerts");
  root.append(container);
  const cards = new Map(), voices = new Map(), waitingForAudio = new Map();

  function stopAlarm(id) {
    const voice = voices.get(id);
    if (!voice) return;
    voices.delete(id);
    voice.stop();
    onSoundChange();
  }

  function render() {
    const pending = history.pendingAnnouncements();
    const active = new Set(pending.map(entry => entry.id));
    for (const id of waitingForAudio.keys()) if (!active.has(id)) waitingForAudio.delete(id);
    for (const [id, card] of cards) {
      if (active.has(id)) continue;
      card.remove();
      cards.delete(id);
      stopAlarm(id);
    }
    let next = container.firstElementChild;
    for (const entry of pending) {
      if (cards.has(entry.id)) {
        next = cards.get(entry.id).nextElementSibling;
        continue;
      }
      const card = document.createElement("article");
      card.className = "advanced-alert-announcement";
      card.innerHTML = `
        <span class="advanced-alert-announcement-icon">${icon("ringingBell", 18)}</span>
        <div class="advanced-alert-announcement-content" role="alert">
          <span class="advanced-alert-announcement-status">Rule triggered</span>
          <strong></strong><p dir="auto" hidden></p><div data-announcement-steps></div>
          <small></small><time data-announcement-trigger></time>
        </div>
        <button type="button" class="icon-btn">${icon("close", 16)}</button>`;
      card.querySelector("strong").textContent = entry.ruleName;
      const message = card.querySelector("p");
      message.textContent = entry.message || "";
      message.hidden = !entry.message;
      const steps = card.querySelector("[data-announcement-steps]");
      for (const event of entry.events) {
        const row = document.createElement("div");
        row.className = "advanced-alert-announcement-step";
        const label = document.createElement("span");
        label.textContent = event.label;
        const candle = document.createElement("time");
        candle.dateTime = new Date(event.time * 1000).toISOString();
        candle.textContent = `Event candle ${formatTehranTimestamp(event.time)} Tehran`;
        row.append(label, candle);
        steps.append(row);
      }
      card.querySelector("small").textContent = entry.scope
        ? `${entry.symbol} · ${shortChartId(entry.scope.chartId)} · ${entry.scope.timeframe}s analysis` : entry.symbol;
      const time = card.querySelector("[data-announcement-trigger]");
      time.dateTime = new Date(entry.time * 1000).toISOString();
      time.textContent = `Trigger candle ${formatTehranTimestamp(entry.time)} Tehran`;
      const close = card.querySelector("button");
      close.setAttribute("aria-label", `Dismiss alert: ${entry.ruleName}`);
      close.title = "Dismiss alert and stop its alarm";
      close.onclick = () => {
        const nextClose = card.nextElementSibling?.querySelector("button") || card.previousElementSibling?.querySelector("button");
        history.dismissServer(entry.id);
        render();
        nextClose?.focus();
      };
      cards.set(entry.id, card);
      container.insertBefore(card, next);
    }
  }

  function playAlarm(entry) {
    const seconds = entry.playback === "unlimited" ? Infinity : entry.seconds;
    const voice = sound.playVoice(seconds, { tone: entry.tone }, () => {
      voices.delete(entry.id);
      onSoundChange();
    });
    if (!voice) {
      if (entry.ruleName) waitingForAudio.set(entry.id, entry);
      return;
    }
    waitingForAudio.delete(entry.id);
    voices.set(entry.id, voice);
    onSoundChange();
  }

  return {
    render, playAlarm,
    resumeAlarms() { for (const entry of waitingForAudio.values()) playAlarm(entry); },
    isPlaying: () => voices.size > 0,
    stopAlarms() {
      waitingForAudio.clear();
      for (const id of voices.keys()) stopAlarm(id);
    },
  };
}
