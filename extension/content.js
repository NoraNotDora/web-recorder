let isRecording = false;
let session = {};
let lastInputBySelector = new Map();

init();

async function init() {
  const response = await sendMessage({ type: "GET_STATE" });
  isRecording = Boolean(response?.state?.isRecording);
  session = response?.state?.session || {};
  if (isRecording) {
    recordEvent("navigation", document.documentElement);
  }
}

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "RECORDING_STATE") {
    const wasRecording = isRecording;
    isRecording = Boolean(message.isRecording);
    if (isRecording && !wasRecording) {
      recordEvent("navigation", document.documentElement);
    }
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.session) {
    session = changes.session.newValue || {};
  }
});

window.addEventListener("pageshow", () => {
  if (isRecording) {
    recordEvent("navigation", document.documentElement);
  }
});

document.addEventListener(
  "click",
  (event) => {
    recordEvent("click", event.target, {
      pointer: pickPointer(event)
    });
  },
  true
);

document.addEventListener(
  "input",
  debounceByTarget((event) => {
    const target = event.target;
    const selector = getSelector(target);
    const value = getValue(target);
    if (!selector || lastInputBySelector.get(selector) === value) {
      return;
    }
    lastInputBySelector.set(selector, value);
    recordEvent("input", target, { value });
  }, 400),
  true
);

document.addEventListener(
  "change",
  (event) => {
    recordEvent("change", event.target, {
      value: getValue(event.target),
      checked: "checked" in event.target ? Boolean(event.target.checked) : null
    });
  },
  true
);

document.addEventListener(
  "submit",
  (event) => {
    recordEvent("submit", event.target);
  },
  true
);

document.addEventListener(
  "keydown",
  (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.key === "Enter") {
      recordEvent("keydown", event.target, {
        key: event.key,
        code: event.code,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        shiftKey: event.shiftKey
      });
    }
  },
  true
);

document.addEventListener(
  "copy",
  () => {
    recordEvent("copy", document.activeElement, {
      selection: String(window.getSelection() || "").slice(0, 500)
    });
  },
  true
);

document.addEventListener(
  "selectionchange",
  debounce(() => {
    const selection = String(window.getSelection() || "").trim();
    if (selection.length > 0) {
      recordEvent("selection", document.activeElement, {
        selection: selection.slice(0, 500)
      });
    }
  }, 500)
);

window.addEventListener(
  "scroll",
  debounce(() => {
    recordEvent("scroll", document.documentElement, {
      scrollX: Math.round(window.scrollX),
      scrollY: Math.round(window.scrollY)
    });
  }, 700),
  true
);

function recordEvent(type, target, extra = {}) {
  if (!isRecording || !target) {
    return;
  }

  const element = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
  const event = {
    id: createId(),
    type,
    timestamp: Date.now(),
    url: location.href,
    title: document.title,
    selector: getSelector(element),
    text: getText(element),
    value: "value" in element ? getValue(element) : "",
    meta: {
      tag: element?.tagName || "",
      id: element?.id || "",
      name: element?.getAttribute?.("name") || "",
      type: element?.getAttribute?.("type") || "",
      role: element?.getAttribute?.("role") || "",
      ariaLabel: element?.getAttribute?.("aria-label") || "",
      placeholder: element?.getAttribute?.("placeholder") || "",
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight
      },
      ...extra
    }
  };

  sendMessage({ type: "RECORDED_EVENT", event });
}

function getSelector(element) {
  if (!element || element.nodeType !== Node.ELEMENT_NODE) {
    return "";
  }

  const attrSelector = getStableAttributeSelector(element);
  if (attrSelector && isUnique(attrSelector)) {
    return attrSelector;
  }

  const parts = [];
  let node = element;

  while (node && node.nodeType === Node.ELEMENT_NODE && node !== document.documentElement) {
    let part = node.tagName.toLowerCase();
    const stable = getStableAttributeSelector(node);

    if (stable) {
      part = stable;
      parts.unshift(part);
      const selector = parts.join(" > ");
      if (isUnique(selector)) {
        return selector;
      }
      node = node.parentElement;
      continue;
    }

    const className = Array.from(node.classList || [])
      .filter((name) => !/\d{3,}|active|selected|hover|focus/i.test(name))
      .slice(0, 2)
      .map(cssEscape)
      .join(".");

    if (className) {
      part += `.${className}`;
    }

    const parent = node.parentElement;
    if (parent) {
      const siblings = Array.from(parent.children).filter((child) => child.tagName === node.tagName);
      if (siblings.length > 1) {
        part += `:nth-of-type(${siblings.indexOf(node) + 1})`;
      }
    }

    parts.unshift(part);
    const selector = parts.join(" > ");
    if (isUnique(selector)) {
      return selector;
    }
    node = node.parentElement;
  }

  return parts.join(" > ");
}

function getStableAttributeSelector(element) {
  const attrs = ["data-testid", "data-test", "data-cy", "aria-label", "name", "id"];
  for (const attr of attrs) {
    const value = element.getAttribute?.(attr);
    if (value) {
      return `${element.tagName.toLowerCase()}[${attr}="${cssString(value)}"]`;
    }
  }
  return "";
}

function isUnique(selector) {
  try {
    return document.querySelectorAll(selector).length === 1;
  } catch {
    return false;
  }
}

function getText(element) {
  if (!element) {
    return "";
  }
  return (element.innerText || element.textContent || "").replace(/\s+/g, " ").trim().slice(0, 300);
}

function getValue(element) {
  if (!element) {
    return "";
  }
  if (session.captureValues === false) {
    return "";
  }
  if (session.redactPasswords !== false && element.getAttribute?.("type")?.toLowerCase() === "password") {
    return "";
  }
  if (element.isContentEditable) {
    return element.innerText || "";
  }
  if ("value" in element) {
    return String(element.value ?? "");
  }
  return "";
}

function pickPointer(event) {
  return {
    clientX: Math.round(event.clientX),
    clientY: Math.round(event.clientY),
    button: event.button
  };
}

function debounce(callback, wait) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => callback(...args), wait);
  };
}

function debounceByTarget(callback, wait) {
  const timers = new WeakMap();
  return (event) => {
    const target = event.target;
    clearTimeout(timers.get(target));
    timers.set(
      target,
      setTimeout(() => callback(event), wait)
    );
  };
}

function sendMessage(message) {
  return chrome.runtime.sendMessage(message).catch(() => null);
}

function createId() {
  return `evt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function cssEscape(value) {
  if (window.CSS?.escape) {
    return CSS.escape(value);
  }
  return String(value).replace(/[^a-zA-Z0-9_-]/g, "\\$&");
}

function cssString(value) {
  return String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}
