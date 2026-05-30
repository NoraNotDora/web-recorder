const els = {
  statusText: document.getElementById("statusText"),
  statusDot: document.getElementById("statusDot"),
  eventCount: document.getElementById("eventCount"),
  startedAt: document.getElementById("startedAt"),
  startBtn: document.getElementById("startBtn"),
  stopBtn: document.getElementById("stopBtn"),
  clearBtn: document.getElementById("clearBtn"),
  jsonBtn: document.getElementById("jsonBtn"),
  playwrightBtn: document.getElementById("playwrightBtn"),
  agentBtn: document.getElementById("agentBtn"),
  sessionName: document.getElementById("sessionName"),
  sessionGoal: document.getElementById("sessionGoal"),
  sessionTags: document.getElementById("sessionTags"),
  sourceHint: document.getElementById("sourceHint"),
  sessionNotes: document.getElementById("sessionNotes"),
  captureValues: document.getElementById("captureValues"),
  redactPasswords: document.getElementById("redactPasswords"),
  eventList: document.getElementById("eventList")
};

let currentState = null;

document.addEventListener("DOMContentLoaded", refresh);
els.startBtn.addEventListener("click", () => sendAndRefresh({ type: "START_RECORDING", session: readSessionForm() }));
els.stopBtn.addEventListener("click", () => sendAndRefresh({ type: "STOP_RECORDING" }));
els.clearBtn.addEventListener("click", () => sendAndRefresh({ type: "CLEAR_EVENTS" }));
els.jsonBtn.addEventListener("click", exportJson);
els.playwrightBtn.addEventListener("click", exportPlaywright);
els.agentBtn.addEventListener("click", exportAgentPack);

for (const input of sessionInputs()) {
  input.addEventListener("change", saveSession);
  input.addEventListener("blur", saveSession);
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && Object.keys(changes).some((key) => ["events", "isRecording", "startedAt", "session"].includes(key))) {
    refresh();
  }
});

async function refresh() {
  const response = await chrome.runtime.sendMessage({ type: "GET_STATE" });
  if (!response?.ok) {
    return;
  }
  currentState = response.state;
  render(currentState);
}

async function sendAndRefresh(message) {
  await chrome.runtime.sendMessage(message);
  await refresh();
}

function render(state) {
  const events = state.events || [];
  renderSession(state.session || {});
  els.statusText.textContent = state.isRecording ? "Recording" : "Idle";
  els.statusDot.classList.toggle("recording", state.isRecording);
  els.eventCount.textContent = String(events.length);
  els.startedAt.textContent = state.startedAt ? formatTime(state.startedAt) : "-";
  els.startBtn.disabled = state.isRecording;
  els.stopBtn.disabled = !state.isRecording;
  els.jsonBtn.disabled = events.length === 0;
  els.playwrightBtn.disabled = events.length === 0;
  els.agentBtn.disabled = events.length === 0;

  els.eventList.replaceChildren(
    ...events
      .slice(-20)
      .reverse()
      .map((event) => {
        const li = document.createElement("li");
        li.className = "event";
        const title = document.createElement("b");
        title.textContent = event.type;
        const detail = document.createElement("span");
        detail.textContent = event.text || event.selector || event.url || "";
        li.append(title, detail);
        return li;
      })
  );
}

function exportJson() {
  const payload = buildRecordingPayload();
  download(`web-recorder-${stamp()}.json`, JSON.stringify(payload, null, 2), "application/json");
}

function exportPlaywright() {
  const events = currentState?.events || [];
  const script = buildPlaywrightScript(events);
  download(`web-recorder-${stamp()}.spec.js`, script, "text/javascript");
}

function exportAgentPack() {
  const payload = buildRecordingPayload();
  const agentPack = {
    schema: "web-recorder.agent-pack.v1",
    purpose: "Use this package to understand a human browser workflow, derive stable automation, and plan implementation.",
    session: payload.session,
    timelineSummary: summarizeTimeline(payload.events),
    domains: Array.from(new Set(payload.events.map((event) => safeDomain(event.url)).filter(Boolean))),
    selectors: summarizeSelectors(payload.events),
    playwrightDraft: buildPlaywrightScript(payload.events),
    mcpHint: {
      localServer: "mcp/web-recorder-mcp.js",
      suggestedStorageDir: "recordings",
      toolNames: ["list_recordings", "read_recording", "summarize_recording"]
    },
    events: payload.events
  };
  download(`web-recorder-agent-pack-${stamp()}.json`, JSON.stringify(agentPack, null, 2), "application/json");
}

function buildRecordingPayload() {
  return {
    app: "Web Recorder",
    version: "1.0.0",
    schema: "web-recorder.recording.v1",
    exportedAt: new Date().toISOString(),
    startedAt: toIso(currentState?.startedAt),
    stoppedAt: toIso(currentState?.stoppedAt),
    session: currentState?.session || {},
    events: currentState?.events || []
  };
}

function buildPlaywrightScript(events) {
  const lines = [
    "const { chromium } = require('playwright');",
    "",
    "(async () => {",
    "  const browser = await chromium.launch({ headless: false });",
    "  const page = await browser.newPage();",
    ""
  ];

  let previousNavigation = "";

  for (const event of events) {
    const selector = jsString(event.selector || "");
    const value = jsString(event.value || event.meta?.value || "");
    const url = jsString(event.url || "");

    if (event.type === "navigation") {
      if (!event.url || previousNavigation === event.url) {
        continue;
      }
      previousNavigation = event.url;
      lines.push(`  await page.goto(${url}, { waitUntil: 'domcontentloaded' });`);
      continue;
    }

    if (!event.selector) {
      lines.push(`  // ${event.type}: ${summarize(event)}`);
      continue;
    }

    if (event.type === "click") {
      lines.push(`  await page.locator(${selector}).click();`);
    } else if (event.type === "input" || event.type === "change") {
      if (isCheckable(event)) {
        lines.push(`  await page.locator(${selector}).${event.meta.checked ? "check" : "uncheck"}();`);
      } else {
        lines.push(`  await page.locator(${selector}).fill(${value});`);
      }
    } else if (event.type === "keydown" && event.meta?.key === "Enter") {
      lines.push(`  await page.locator(${selector}).press('Enter');`);
    } else if (event.type === "scroll") {
      lines.push(`  await page.evaluate(() => window.scrollTo(${event.meta?.scrollX || 0}, ${event.meta?.scrollY || 0}));`);
    } else {
      lines.push(`  // ${event.type}: ${summarize(event)}`);
    }
  }

  lines.push("", "  await browser.close();", "})();", "");
  return lines.join("\n");
}

function summarize(event) {
  return [event.text, event.selector, event.url].filter(Boolean).join(" | ").slice(0, 120);
}

function isCheckable(event) {
  return (
    event.meta?.checked !== null
    && typeof event.meta?.checked === "boolean"
    && ["checkbox", "radio"].includes(String(event.meta?.type || "").toLowerCase())
  );
}

function summarizeTimeline(events) {
  return events.map((event, index) => ({
    step: index + 1,
    type: event.type,
    url: event.url,
    selector: event.selector,
    text: event.text,
    value: event.value ? "[captured]" : "",
    note: event.type === "navigation" ? `Open ${event.url}` : summarize(event)
  }));
}

function summarizeSelectors(events) {
  const counts = new Map();
  for (const event of events) {
    if (!event.selector) {
      continue;
    }
    counts.set(event.selector, (counts.get(event.selector) || 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([selector, count]) => ({ selector, count }));
}

function safeDomain(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

function download(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  chrome.downloads.download({ url, filename, saveAs: true }, () => {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
}

function formatTime(value) {
  return new Date(value).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

function toIso(value) {
  return value ? new Date(value).toISOString() : null;
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

function jsString(value) {
  return JSON.stringify(String(value));
}

function renderSession(session) {
  if (document.activeElement && sessionInputs().includes(document.activeElement)) {
    return;
  }
  els.sessionName.value = session.name || "";
  els.sessionGoal.value = session.goal || "";
  els.sessionTags.value = session.tags || "";
  els.sourceHint.value = session.sourceHint || "";
  els.sessionNotes.value = session.notes || "";
  els.captureValues.checked = session.captureValues !== false;
  els.redactPasswords.checked = session.redactPasswords !== false;
}

function readSessionForm() {
  return {
    name: els.sessionName.value.trim(),
    goal: els.sessionGoal.value.trim(),
    tags: els.sessionTags.value.trim(),
    sourceHint: els.sourceHint.value.trim(),
    notes: els.sessionNotes.value.trim(),
    captureValues: els.captureValues.checked,
    redactPasswords: els.redactPasswords.checked
  };
}

function saveSession() {
  chrome.runtime.sendMessage({ type: "UPDATE_SESSION", session: readSessionForm() });
}

function sessionInputs() {
  return [
    els.sessionName,
    els.sessionGoal,
    els.sessionTags,
    els.sourceHint,
    els.sessionNotes,
    els.captureValues,
    els.redactPasswords
  ];
}
