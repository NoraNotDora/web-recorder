#!/usr/bin/env node

const fs = require("fs/promises");
const path = require("path");
const readline = require("readline");

const recordingsDir = path.resolve(process.env.WEB_RECORD_DIR || path.join(process.cwd(), "recordings"));

const tools = [
  {
    name: "list_recordings",
    description: "List exported Web Recorder JSON files from the local recordings directory.",
    inputSchema: {
      type: "object",
      properties: {}
    }
  },
  {
    name: "read_recording",
    description: "Read one Web Recorder JSON file by filename.",
    inputSchema: {
      type: "object",
      properties: {
        filename: { type: "string" }
      },
      required: ["filename"]
    }
  },
  {
    name: "summarize_recording",
    description: "Summarize one Web Recorder JSON file for agent planning.",
    inputSchema: {
      type: "object",
      properties: {
        filename: { type: "string" }
      },
      required: ["filename"]
    }
  }
];

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: false
});

rl.on("line", async (line) => {
  if (!line.trim()) {
    return;
  }

  let request;
  try {
    request = JSON.parse(line);
  } catch (error) {
    write({ jsonrpc: "2.0", id: null, error: { code: -32700, message: error.message } });
    return;
  }

  try {
    const result = await handle(request);
    if (request.id !== undefined) {
      write({ jsonrpc: "2.0", id: request.id, result });
    }
  } catch (error) {
    if (request.id !== undefined) {
      write({ jsonrpc: "2.0", id: request.id, error: { code: -32000, message: error.message } });
    }
  }
});

async function handle(request) {
  if (request.method === "initialize") {
    return {
      protocolVersion: "2024-11-05",
      capabilities: { tools: {} },
      serverInfo: { name: "web-recorder-mcp", version: "1.0.0" }
    };
  }

  if (request.method === "tools/list") {
    return { tools };
  }

  if (request.method === "tools/call") {
    const name = request.params?.name;
    const args = request.params?.arguments || {};
    const data = await callTool(name, args);
    return {
      content: [
        {
          type: "text",
          text: typeof data === "string" ? data : JSON.stringify(data, null, 2)
        }
      ]
    };
  }

  return {};
}

async function callTool(name, args) {
  if (name === "list_recordings") {
    const files = await listRecordingFiles();
    return {
      recordingsDir,
      files
    };
  }

  if (name === "read_recording") {
    const filePath = safeRecordingPath(args.filename);
    const text = await fs.readFile(filePath, "utf8");
    return JSON.parse(text);
  }

  if (name === "summarize_recording") {
    const filePath = safeRecordingPath(args.filename);
    const recording = JSON.parse(await fs.readFile(filePath, "utf8"));
    return summarize(recording);
  }

  throw new Error(`Unknown tool: ${name}`);
}

async function listRecordingFiles() {
  await fs.mkdir(recordingsDir, { recursive: true });
  const entries = await fs.readdir(recordingsDir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".json"))
    .map((entry) => entry.name)
    .sort();
}

function safeRecordingPath(filename) {
  if (!filename || filename.includes("/") || filename.includes("\\")) {
    throw new Error("filename must be a file name inside the recordings directory");
  }
  return path.join(recordingsDir, filename);
}

function summarize(recording) {
  const events = recording.events || [];
  const domains = Array.from(new Set(events.map((event) => safeDomain(event.url)).filter(Boolean)));
  const eventTypes = {};
  for (const event of events) {
    eventTypes[event.type] = (eventTypes[event.type] || 0) + 1;
  }

  return {
    schema: recording.schema || recording.schemaVersion || "unknown",
    session: recording.session || {},
    startedAt: recording.startedAt || null,
    stoppedAt: recording.stoppedAt || null,
    eventCount: events.length,
    domains,
    eventTypes,
    firstUrl: events[0]?.url || "",
    lastUrl: events[events.length - 1]?.url || "",
    timeline: events.slice(0, 50).map((event, index) => ({
      step: index + 1,
      type: event.type,
      url: event.url,
      selector: event.selector,
      text: event.text
    }))
  };
}

function safeDomain(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

function write(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}
