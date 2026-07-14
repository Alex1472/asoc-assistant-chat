# Hermes Chat

A lightweight React frontend for interacting with an ASOC agent over a streaming HTTP API.

## Features

- Real-time streaming responses via Server-Sent Events (SSE)
- Chat management — create, rename, delete, paginate
- Tool use visibility — see which tools the agent is running
- Tool approval UI — approve or reject proposed tool calls before execution
- Session token auth via `X-ASOC-Session` header
- Config persisted in `localStorage`

## Requirements

- Node.js 18+
- A running ASOC adapter (default: `http://127.0.0.1:8765`)

## Getting Started

```bash
npm install
npm run dev
```

Open the app, click the ⚙ button, and set your adapter URL and ASOC session token.

## Build

```bash
npm run build
```

Output goes to `dist/`.

## API

The frontend expects a backend that implements the following endpoints:

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/chats` | List chats (paginated) |
| `POST` | `/chats` | Create a new chat |
| `PATCH` | `/chats/:id` | Rename a chat |
| `DELETE` | `/chats/:id` | Delete a chat |
| `GET` | `/chats/:id/messages` | List messages (paginated) |
| `POST` | `/turn` | Start a turn (SSE stream) |
| `POST` | `/decision` | Approve or reject a tool proposal |
| `POST` | `/cancel` | Cancel a running turn |

### SSE Events (`/turn`)

The `/turn` endpoint streams `data: <json>` events:

| Event | Payload | Description |
|-------|---------|-------------|
| `run_started` | — | Turn has started |
| `token` | `delta` | Streaming text chunk |
| `tool_executing` | `tool` | Tool is running |
| `tool_result` | `tool`, `duration` | Tool finished |
| `tool_proposed` | `tool_name`, `description`, `args` | Agent wants to run a tool — awaiting approval |
| `approval_responded` | `action` | Decision was recorded |
| `done` | `output` | Turn complete |
| `error` | `error` | Turn failed |

### Request/Response shapes

**POST `/turn`**
```json
{ "chat_id": "...", "user_message": "..." }
```

**POST `/decision`**
```json
{ "chat_id": "...", "action": "approve" | "reject" }
```

**POST `/cancel`**
```json
{ "chat_id": "..." }
```

## Tech Stack

- [React 18](https://react.dev/)
- [TypeScript](https://www.typescriptlang.org/)
- [Vite](https://vitejs.dev/)

## License

MIT
