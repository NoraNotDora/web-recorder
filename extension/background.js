const DEFAULT_STATE = {
  isRecording: false,
  startedAt: null,
  stoppedAt: null,
  events: [],
  session: createSession()
};

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(DEFAULT_STATE);
  await chrome.storage.local.set({ ...DEFAULT_STATE, ...existing });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender)
    .then(sendResponse)
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
});

async function handleMessage(message, sender) {
  switch (message?.type) {
    case "GET_STATE":
      return { ok: true, state: await getState() };
    case "START_RECORDING":
      return startRecording(message.session);
    case "STOP_RECORDING":
      return stopRecording();
    case "CLEAR_EVENTS":
      return clearEvents();
    case "UPDATE_SESSION":
      return updateSession(message.session);
    case "RECORDED_EVENT":
      return recordEvent(message.event, sender);
    default:
      return { ok: false, error: "Unknown message type" };
  }
}

async function getState() {
  return chrome.storage.local.get(DEFAULT_STATE);
}

async function startRecording(sessionPatch = {}) {
  const state = await getState();
  await chrome.storage.local.set({
    isRecording: true,
    startedAt: Date.now(),
    stoppedAt: null,
    events: [],
    session: normalizeSession({ ...state.session, ...sessionPatch })
  });
  await broadcastRecordingState(true);
  return { ok: true, state: await getState() };
}

async function stopRecording() {
  await chrome.storage.local.set({
    isRecording: false,
    stoppedAt: Date.now()
  });
  await broadcastRecordingState(false);
  return { ok: true, state: await getState() };
}

async function clearEvents() {
  const state = await getState();
  await chrome.storage.local.set({
    events: [],
    startedAt: state.isRecording ? Date.now() : null,
    stoppedAt: null
  });
  return { ok: true, state: await getState() };
}

async function updateSession(sessionPatch = {}) {
  const state = await getState();
  const session = normalizeSession({ ...state.session, ...sessionPatch });
  await chrome.storage.local.set({ session });
  return { ok: true, state: await getState() };
}

async function recordEvent(event, sender) {
  const state = await getState();
  if (!state.isRecording || !event) {
    return { ok: true, ignored: true };
  }

  const enrichedEvent = {
    ...event,
    id: event.id || createId(),
    tabId: sender?.tab?.id ?? null,
    frameId: sender?.frameId ?? null,
    recordedAt: Date.now()
  };

  const events = [...state.events, enrichedEvent].slice(-2000);
  await chrome.storage.local.set({ events });
  return { ok: true, event: enrichedEvent };
}

async function broadcastRecordingState(isRecording) {
  const tabs = await chrome.tabs.query({});
  await Promise.allSettled(
    tabs.map((tab) => {
      if (!tab.id || !tab.url || !/^https?:|^file:/.test(tab.url)) {
        return Promise.resolve();
      }
      return chrome.tabs.sendMessage(tab.id, {
        type: "RECORDING_STATE",
        isRecording
      });
    })
  );
}

function createId() {
  return `evt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function createSession() {
  return {
    name: "",
    goal: "",
    tags: "",
    notes: "",
    captureValues: true,
    redactPasswords: true,
    sourceHint: ""
  };
}

function normalizeSession(session = {}) {
  return {
    ...createSession(),
    ...session,
    captureValues: session.captureValues !== false,
    redactPasswords: session.redactPasswords !== false
  };
}
