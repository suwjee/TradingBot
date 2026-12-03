import { mountWorkspaceHeader } from "../../ui/workspace-state.js";
import { CookingSyntaxError, cookingExample, parseCookingStrategy } from "./strategy.js";

const draftKey = "qg:cooking-strategy-draft:v1";
const priceStatuses = { prepared: "Trade levels", filled: "Entry filled", unfilled: "Entry not reached",
  "missing-price": "Price unavailable", "invalid-stop": "Stop on the wrong side of entry" };

function escape(value) {
  const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(value ?? "").replace(/[&<>"']/g, character => entities[character]);
}

function fieldLabel(name) {
  return ({ trueFalse: "T/F verdict", trueFalseRepairTime: "T/F repair time",
    conditionReadyTime: "Condition ready time" })[name] ?? name.replace(/^bridge\./, "").split(".").map(part =>
    part.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/^[a-z]/, character => character.toUpperCase()),
  ).join(" / ");
}

function runLabel({ timeframe, direction }) {
  const duration = timeframe % 3600 === 0 ? `${timeframe / 3600}h`
    : timeframe % 60 === 0 ? `${timeframe / 60}m` : `${timeframe}s`;
  return `${direction[0].toUpperCase() + direction.slice(1)} · ${duration}`;
}

export function mountCooking({ root, headerRoot, getChart, formatTime, icon }) {
  const page = document.createElement("section");
  page.className = "cooking-workspace";
  page.hidden = true;
  page.setAttribute("aria-label", "Cooking strategy conditions");
  const header = document.createElement("div");
  header.className = "cooking-header";
  header.innerHTML = `${icon("cooking", 22)}<h1>Cooking</h1>`;
  page.innerHTML = `<div class="cooking-layout">
    <form class="cooking-panel cooking-form">
      <div class="cooking-heading"><h2>Strategy editor</h2><button type="button" data-action="example">Load example</button></div>
      <p class="cooking-context" data-part="chart"></p>
      <label for="cooking-strategy">Cooking syntax</label>
      <textarea id="cooking-strategy" rows="21" maxlength="16000" dir="ltr" spellcheck="false"
        autocapitalize="off" autocomplete="off" aria-describedby="cooking-syntax-help cooking-syntax-error"></textarea>
      <div class="cooking-actions">
        <p id="cooking-syntax-help" class="cooking-help">Ctrl+Enter to run</p>
        <button type="submit" class="cooking-primary" disabled>Run strategy</button>
      </div>
      <p id="cooking-syntax-error" data-part="error" role="alert"></p>
      <details class="cooking-reference">
        <summary>Syntax reference</summary>
        <dl>
          <div><dt>Stage-1</dt><dd><code>from</code>, <code>to</code>, <code>tf</code>, <code>direction</code>. Dates use Tehran time and the end includes the last RAW candle open.</dd></div>
          <div><dt>Stage-2</dt><dd><code>a AND (red.s OR blue.e1)</code>. AND matches in confirmation order. OR offers alternatives.</dd></div>
          <div><dt>Filters</dt><dd><code>red.s[trueFalse = T, close &gt; open] AS entry</code>. Use <code>[]</code> to filter a behavior and <code>AS</code> to give it a name.</dd></div>
          <div><dt>Stage-3</dt><dd><code>ep: red.s.close</code>, <code>sl: a.low</code>, <code>tp: 3</code>. Use a name such as <code>entry.close</code> when alternatives share a role. Entry activates when the sequence and the price fields are ready.</dd></div>
          <div><dt>Wildcard</dt><dd><code>*</code> selects file boundaries, eligible timeframes, both directions, any behavior, or all whole R multiples from 1, according to its position.</dd></div>
        </dl>
        <details><summary>Behavior fields</summary><div data-part="fields"></div></details>
      </details>
    </form>
    <section class="cooking-panel cooking-results" aria-labelledby="cooking-results-title">
      <h2 id="cooking-results-title">Strategy results</h2>
      <p data-part="status" role="status">Run the strategy to see historical matches.</p>
      <div data-part="results"></div>
    </section>
  </div>`;
  root.append(page);
  const form = page.querySelector("form");
  const editor = page.querySelector("textarea");
  const submit = form.querySelector("[type=submit]");
  const parts = Object.fromEntries([...page.querySelectorAll("[data-part]")].map(node => [node.dataset.part, node]));
  let chart, catalog, catalogPromise, request;
  let labels = {};
  let resultShown = false;
  try { editor.value = localStorage.getItem(draftKey) ?? cookingExample; }
  catch { editor.value = cookingExample; }

  function clearResult(message) {
    const wasRunning = Boolean(request);
    request?.abort();
    request = null;
    submit.disabled = !chart || !catalog;
    parts.error.textContent = "";
    editor.removeAttribute("aria-invalid");
    if (resultShown || wasRunning || message) {
      parts.results.replaceChildren();
      parts.status.textContent = message || "Strategy changed. Run again to update the results.";
      resultShown = false;
    }
  }

  function refresh() {
    if (page.hidden) return;
    const next = getChart();
    if (chart !== undefined && chart?.id === next?.id && chart?.chartId === next?.chartId
        && chart?.rawSha256 === next?.rawSha256 && chart?.from === next?.from && chart?.to === next?.to) return;
    chart = next;
    clearResult(next ? "Run your strategy on the current RAW chart." : "Open a RAW chart to test the strategy.");
    parts.chart.textContent = chart ? `${chart.symbol} · ${chart.rawSeconds}s RAW · ${formatTime(chart.from)} → ${formatTime(chart.to)} Tehran`
      : "Open a RAW chart first.";
  }

  async function loadCatalog() {
    const response = await fetch("/api/cooking/conditions");
    if (!response.ok) throw new Error("Cannot load the Cooking field catalog.");
    catalog = await response.json();
    const definitions = Object.assign({}, ...Object.values(catalog.groups));
    labels = Object.fromEntries(Object.entries(definitions).map(([name, definition]) => [name, definition[0]]));
    parts.fields.innerHTML = Object.entries(definitions).map(([name, definition]) => {
      const words = [catalog.common, definition[4], definition[2] == null ? catalog.nativeDecision : ""].join(" ");
      const fields = [...new Set(words.trim().split(/\s+/).flatMap(word => (catalog.expansions[word] ?? word).split(" ")))];
      return `<details><summary>${escape(labels[name])}</summary><p><code>${escape(fields.join(", "))}</code></p></details>`;
    }).join("");
    submit.disabled = !chart;
  }

  function edit() {
    try { localStorage.setItem(draftKey, editor.value); } catch { /* Draft remains in the current tab. */ }
    clearResult();
  }

  editor.addEventListener("input", edit);
  editor.addEventListener("keydown", event => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      if (!submit.disabled) form.requestSubmit();
    }
  });
  form.querySelector('[data-action="example"]').addEventListener("click", () => {
    editor.value = cookingExample;
    edit();
    editor.focus();
  });

  function evidenceMarkup({ behavior, fields }) {
    const label = [labels[behavior], fields.color, fields.number, fields.trueFalse].filter(value => value != null).join(" ");
    const precision = { "raw-event": "RAW timestamp", "raw-interval-close": "RAW interval close",
      "bar-close": "Confirmation candle close" }[fields.precision];
    const properties = Object.entries(fields).filter(([field]) => !["sourceTime", "confirmedTime", "precision"].includes(field));
    const format = (field, value) => (/(?:Time|\.time|\.eventTime|^regimeStart|^regimeEnd)$/.test(field) ? formatTime(value)
      : Array.isArray(value) ? value.join(", ") : value);
    return `<li><details><summary>${escape(label)} <time>${escape(formatTime(fields.confirmedTime))}</time></summary>
      <div class="cooking-evidence-clock">Source ${escape(formatTime(fields.sourceTime))} · ${escape(precision)}</div>
      <dl>${properties.map(([field, value]) => `<div><dt>${escape(fieldLabel(field))}</dt><dd>${escape(format(field, value))}</dd></div>`).join("")}</dl>
    </details></li>`;
  }

  function tradeMarkup(trade) {
    if (!trade) return "";
    const levels = [["Entry", trade.entry], ["Stop", trade.stop], ["Risk", trade.risk],
      ["Target", trade.target ?? (trade.tp === "*" ? "1R, 2R, 3R, …" : null)],
      ["Ready", formatTime(trade.ready)],
      [trade.fillClock === "raw-interval" ? "Entry RAW interval" : "Filled at", trade.filledAt != null ? formatTime(trade.filledAt) : null],
      ["Outcome", typeof trade.outcomes === "string" ? trade.outcomes : null],
    ].filter(([, value]) => value != null);
    return `<h3>${escape(priceStatuses[trade.status] ?? trade.status)}</h3>
      <dl>${levels.map(([label, price]) => `<div><dt>${label}</dt><dd>${escape(price)}</dd></div>`).join("")}</dl>`;
  }

  function targetsMarkup(targets) {
    if (!targets) return "";
    const categories = [["filled", "Filled"], ["unfilled", "Unfilled"], ["invalid-stop", "Invalid stop"], ["missing-price", "Missing price"]];
    const cards = categories.filter(([id]) => targets.trades[id]).map(([id, label]) => `${label} ${targets.trades[id].toLocaleString()}`);
    const bandLabel = band => band.to === band.from ? `${band.from}R` : band.to
      ? `${band.from}–${band.to}R` : `${band.from}R and higher`;
    const rows = targets.bands.length ? targets.bands.map(band => [bandLabel(band), band.counts])
      : Object.keys(targets.fixed).length ? [["Selected target", targets.fixed]] : [];
    const table = rows.length ? `<div class="cooking-targets"><table><thead><tr>
      <th scope="col">Target</th><th scope="col">Wins</th><th scope="col">Losses</th>
      <th scope="col">Open</th><th scope="col">Ambiguous</th><th scope="col">Win rate</th>
      </tr></thead><tbody>${rows.map(([label, counts]) => {
        const resolved = (counts.win ?? 0) + (counts.loss ?? 0);
        const winRate = resolved ? `${((counts.win ?? 0) * 100 / resolved).toFixed(1)}%` : "—";
        const cells = ["win", "loss", "open", "ambiguous"].map(key => (counts[key] ?? 0).toLocaleString());
        return `<tr><th scope="row">${escape(label)}</th>${cells.map(value => `<td>${value}</td>`).join("")}<td>${winRate}</td></tr>`;
      }).join("")}</tbody></table></div>` : "";
    return `<h3>Trade outcomes</h3><p>${cards.join(" · ")}</p>${table}`;
  }

  function runMarkup(run, multiple) {
    const title = `${runLabel(run)} · ${run.count.toLocaleString()} finalized historical ${run.count === 1 ? "match" : "matches"}`;
    const contents = `${run.through ? `<p>Evaluated through ${escape(formatTime(run.through - 1))}</p>` : ""}
      ${targetsMarkup(run.targets)}
      ${run.count > run.resultLimit ? `<p>Showing first ${run.resultLimit} matches.</p>` : ""}
      <ol class="cooking-match-list">${run.matches.map((match, index) => {
        const fields = match.at(-1).at(-1).fields;
        const stamp = fields.conditionReadyTime ?? fields.confirmedTime;
        return `<li><details><summary>${escape(formatTime(stamp))} · ${match.length} ${match.length === 1 ? "condition" : "conditions"}</summary>
          <ol class="cooking-match-stages">${match.map((step, position) =>
            `<li><strong>Condition ${position + 1}</strong><ul>${step.map(evidenceMarkup).join("")}</ul></li>`,
          ).join("")}</ol>${tradeMarkup(run.trades[index])}</details></li>`;
      }).join("")}</ol>`;
    return multiple ? `<details><summary>${escape(title)}</summary>${contents}</details>` : contents;
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!chart || !catalog || request) return;
    refresh();
    if (!chart) return;
    const strategy = editor.value;
    clearResult("Evaluating strategy on the current RAW chart…");
    const current = new AbortController();
    request = current;
    submit.disabled = true;
    try {
      parseCookingStrategy(strategy, catalog);
      const response = await fetch("/api/cooking/conditions", {
        method: "POST", signal: current.signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: chart.id, chartId: chart.chartId, rawSha256: chart.rawSha256, strategy }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The strategy calculation failed.");
      if (request !== current) return;
      const active = getChart();
      if (active?.id !== chart.id || active?.chartId !== chart.chartId || active?.rawSha256 !== chart.rawSha256) {
        refresh();
        return;
      }
      resultShown = true;
      const count = result.runs.reduce((sum, run) => sum + run.count, 0);
      const matches = `${count.toLocaleString()} finalized historical ${count === 1 ? "match" : "matches"}`;
      parts.status.textContent = result.runs.length > 1 ? `${matches} · ${result.runs.length} runs` : `${runLabel(result.runs[0])} · ${matches}`;
      parts.results.innerHTML = result.runs.map(run => runMarkup(run, result.runs.length > 1)).join("");
    } catch (error) {
      if (request !== current || current.signal.aborted) return;
      parts.status.textContent = "The strategy did not run.";
      parts.error.textContent = error.message;
      if (error instanceof CookingSyntaxError) {
        editor.setAttribute("aria-invalid", "true");
        editor.focus();
        editor.setSelectionRange(error.offset, error.offset);
      }
    } finally {
      if (request === current) {
        request = null;
        submit.disabled = false;
      }
    }
  });

  return {
    refresh,
    open() {
      page.hidden = false;
      root.classList.add("cooking-workspace-active");
      mountWorkspaceHeader(headerRoot, header);
      refresh();
      if (!catalogPromise) {
        catalogPromise = loadCatalog().catch(error => {
          parts.error.textContent = error.message;
          catalogPromise = null;
        });
      }
    },
    close() {
      if (page.hidden) return;
      page.hidden = true;
      root.classList.remove("cooking-workspace-active");
      header.remove();
      if (request) clearResult("Strategy run canceled.");
    },
  };
}
