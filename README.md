<p align="center">
  <img src="docs/assets/logo.svg" alt="Web Recorder logo" width="96" height="96">
</p>

<h1 align="center">Web Recorder</h1>

<p align="center">
  Record a browser workflow once, then teach your agent how to mimic your behavior and help you work online.
</p>

<p align="center">
  <img src="docs/assets/agent-workflow.svg" alt="Web Recorder turns browser workflows into agent-readable traces">
</p>

<p align="center">
  <img src="docs/assets/popup-screenshot.svg" alt="Web Recorder extension popup" width="520">
</p>

Web Recorder is a local-first browser workflow recorder for Chrome and Edge. It records human web interactions and exports them as structured JSON, a Playwright draft, or an agent-friendly context package.

The goal is to make browser work reproducible and easier for developers or LLM agents to inspect, refine, and automate.

## Features

- Start, stop, and clear a local recording session.
- Capture navigation, clicks, input, change events, form submits, text selection, copy events, keyboard shortcuts, and scroll position.
- Store task metadata such as name, goal, tags, reference path, and notes.
- Capture URL, page title, timestamp, CSS selector, element text, element metadata, viewport, tab ID, and frame ID.
- Disable input value capture when needed.
- Redact password fields by default.
- Keep the latest 2,000 events locally to avoid unbounded extension storage growth.
- Export raw JSON.
- Export a basic Playwright JavaScript replay draft.
- Export an Agent Context Pack with timeline summary, domains, selectors, Playwright draft, and MCP hints.

## Quick Start

1. Open `chrome://extensions` or the Edge extensions page.
2. Enable Developer mode.
3. Click `Load unpacked`.
4. Select the `extension` directory in this repository.
5. Click the Web Recorder extension icon.
6. Click `Start`, perform the browser workflow, then click `Stop`.
7. Export the result as JSON, Playwright, or Agent Pack.

## Repository Layout

```text
plans.md              Product notes and development plan
extension/
  manifest.json       Chrome/Edge MV3 extension manifest
  background.js       Recording state and local storage
  content.js          Page event capture
  popup.html          Extension popup
  popup.css           Popup styles
  popup.js            Recording controls, event rendering, exports
mcp/
  web-recorder-mcp.js Read-only stdio MCP prototype for exported recordings
recordings/
  .gitkeep            Default local recordings directory
```

## Export Formats

### JSON

The JSON export preserves the raw recording data and session metadata.

### Playwright

The Playwright export is intentionally conservative. It produces an editable replay draft, not a guarantee that every dynamic site will replay perfectly.

### Agent Context Pack

The Agent Pack is designed for downstream developer tools and LLM agents. It includes:

- session metadata
- timeline summary
- visited domains
- selector frequency summary
- Playwright draft
- MCP server hints
- raw events

## MCP Prototype

`mcp/web-recorder-mcp.js` is a dependency-free, read-only stdio MCP server prototype. It reads exported JSON files from a local directory and exposes:

- `list_recordings`
- `read_recording`
- `summarize_recording`

By default, it reads from the repository's `recordings` directory. You can override this with `WEB_RECORD_DIR`.

Example configuration:

```json
{
  "mcpServers": {
    "web-recorder": {
      "command": "node",
      "args": ["/absolute/path/to/web-recorder/mcp/web-recorder-mcp.js"],
      "env": {
        "WEB_RECORD_DIR": "/absolute/path/to/web-recorder/recordings"
      }
    }
  }
}
```

## Known Limits

- Login flows, CAPTCHA, and two-factor authentication are not automated.
- Shadow DOM, canvas apps, and virtualized lists may only be partially recorded.
- Generated Playwright scripts usually need developer or agent refinement.
- The extension records browser behavior; it does not guarantee one-click replay for every website.
