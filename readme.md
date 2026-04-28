# build a tool dependency graph (60-120 mins)

we care about the quality and structure of the dependency relationships you discover

some actions need precursor actions before being able to execute them

a concrete example

1. the tool `GMAIL_REPLY_TO_THREAD` which needs a `thread_id`
2. which can be got by `GMAIL_LIST_THREADS` as an example, there could be other ways to get a `thread_id` too

a second more dense exmaple
the send email tool needs an email, if you give a name it should fetch the name from contacts and then you can send the email



when we agentically execute actions inside composio, we need to know either what info to get from the user or what other action we should take before we execute the action.

you are supposed to build a dependency graph for this

to keep this limited in scope, we expect you to only do it for [Google Super](https://docs.composio.dev/toolkits/googlesuper) and [Github](https://docs.composio.dev/toolkits/github)

the final submission should be a visualized dependency graph where i can see connection (this is not super important just should exist for me to see if graph with edges and nodes)

## get started

1. go to https://platform.composio.dev and get an api key
2. run `COMPOSIO_API_KEY=PUT_YOUR_KEY_HERE sh scaffold.sh` will give you an **openrouter-key**
3. check `src/index.ts` to see how to fetch full google raw tools (fastest way to run is https://bun.sh/)

you can implement this with whatever language you want, feel free to use language models and coding tools

## submit

once you are done use `sh upload.sh <your_email> [--skip-session]`

## agent session tracing (required by default)

- `upload.sh` collects recent local agent sessions into `agent-sessions/` before creating your submission zip.
- It includes recent activity from this task folder for Codex, Claude Code, OpenCode, and Cursor (90-minute window).
- If no recent sessions are found, interactive runs prompt you before continuing.
- Use `--skip-session` only if you explicitly want to upload without session tracing.

examples:

- `sh upload.sh your_email@example.com`
- `sh upload.sh your_email@example.com --skip-session`

NOTE:  Feel free to use LLM, you will be judged by the quality of output, eval...

---

## Solution: Composio Tool Dependency Graph

### Graph Overview

| Metric | Value |
|--------|-------|
| Tools analyzed | 1,246 (437 Google Super + 867 GitHub) |
| Connected nodes | 608 |
| Dependency edges | 4,029 |
| High confidence edges | 2,915 |
| Medium confidence edges | 1,114 |
| Service categories | 24 |
| Max dependency chain depth | 9 |

### Graph Depth & Dependency Chains

The graph reaches a **maximum chain depth of 9**, meaning some tools require up to 9 precursor actions to execute. The deepest chain discovered:

```
SEND_DRAFT → CREATE_EMAIL_DRAFT → DELETE_DRAFT → BATCH_MODIFY_MESSAGES → CREATE_LABEL → LIST_HISTORY → GET_PROFILE → SEND_EMAIL → DELETE_MESSAGE
```

**Depth distribution across all 608 connected tools:**

| Depth | Tools | Description |
|-------|-------|-------------|
| 0 | 166 | **Root tools** — pure data providers (e.g., `LIST_THREADS`, `FIND_FILE`, `LIST_BRANCHES`) |
| 1 | 289 | Depend on 1 precursor level (e.g., `REPLY_TO_THREAD` needs `LIST_THREADS`) |
| 2 | 108 | 2 levels deep (e.g., `BATCH_MODIFY_MESSAGES` needs labels + message IDs) |
| 3 | 31 | 3 levels deep |
| 4+ | 14 | Deep workflow chains |

### Tool Connection Architecture

#### Resource ID Flow

Tools connect through **shared resource identifiers**. When Tool A's output contains a resource ID that Tool B requires as input, a dependency edge is created:

```
FIND_FILE ──[file_id]──→ GET_FILE_METADATA
                    ├──→ DOWNLOAD_FILE
                    ├──→ CREATE_PERMISSION
                    ├──→ MOVE_FILE
                    └──→ DELETE_FILE

LIST_THREADS ──[thread_id]──→ REPLY_TO_THREAD
                          ├──→ FETCH_MESSAGE_BY_THREAD_ID
                          ├──→ ADD_LABEL_TO_EMAIL
                          └──→ MOVE_TO_TRASH

CREATE_AN_ISSUE ──[issue_number]──→ ADD_ASSIGNEES
                               ├──→ ADD_LABELS_TO_AN_ISSUE
                               ├──→ CREATE_AN_ISSUE_COMMENT
                               ├──→ LOCK_AN_ISSUE
                               └──→ CREATE_A_PULL_REQUEST
```

#### Cross-Service Connections

The graph captures workflows that span multiple Google/GitHub services:

| Connection | Edges | Example Flow |
|-----------|-------|-------------|
| Drive → Sheets | 151 | `FIND_FILE` provides `spreadsheet_id` for `INSERT_ROW` |
| Drive → Docs | 75 | `UPLOAD_FILE` provides `document_id` for `GET_DOCUMENT` |
| Repos → PRs | 130 | `GET_A_REPOSITORY` provides context for `CREATE_A_PULL_REQUEST` |
| Repos → Issues | 78 | `LIST_REPOSITORIES` provides context for `CREATE_AN_ISSUE` |
| Repos → Commits | 78 | Repository context for `LIST_COMMITS` |
| Repos → Branches | 52 | Repository context for `LIST_BRANCHES` |
| Contacts → Gmail | 15 | `GET_CONTACTS` provides `email_address` for `SEND_EMAIL` |
| Calendar ↔ Google Other | 128 | Calendar IDs flow between services |

#### Top Connection Hubs

**Most-depended-on tools** (highest outgoing edges — other tools need their output):

| Tool | Outgoing Edges | What it provides |
|------|---------------|-----------------|
| `FIND_FILE` | 141 | `file_id` for all Drive/Sheets/Docs operations |
| `LIST_FILE_LABELS` | 137 | `file_id` for downstream file operations |
| `GET_SPREADSHEET_INFO` | 65 | `spreadsheet_id`, `sheet_id` for Sheets operations |
| `UPLOAD_FILE` | 64 | `file_id` for newly uploaded files |
| `CREATE_FILE` | 63 | `file_id` for newly created files |

**Most-dependent tools** (highest incoming edges — need the most precursors):

| Tool | Incoming Edges | What it needs |
|------|---------------|--------------|
| `CREATE_OR_UPDATE_FILE_CONTENTS` | 39 | `repo`, `branch`, `commit_sha` |
| `CREATE_A_PULL_REQUEST` | 38 | `repo`, `branch`, `issue_number` |
| `LIST_BRANCHES_FOR_HEAD_COMMIT` | 35 | `repo`, `commit_sha` |
| `CREATE_AN_ISSUE_COMMENT` | 34 | `repo`, `issue_number` |
| `LIST_COMMITS` | 34 | `repo`, `branch`, `commit_sha` |

### Implementation

#### 3-Phase Dependency Discovery

**Phase 1 — Explicit Reference Extraction** (133 edges found)
Scans all tool descriptions and parameter descriptions for direct slug mentions. Handles short-form references (`GMAIL_LIST_THREADS` → `GOOGLESUPER_LIST_THREADS`):

```typescript
// Tool REPLY_TO_THREAD's thread_id description says:
// "Use GMAIL_LIST_THREADS or GMAIL_FETCH_EMAILS to retrieve valid thread IDs"
// → creates edge: GOOGLESUPER_LIST_THREADS → GOOGLESUPER_REPLY_TO_THREAD
```

**Phase 2 — Parameter-Resource Matching** (3,144 edges found)
Maps 30+ canonical resource types (`thread_id`, `file_id`, `issue_number`, etc.) to producer tools. Analyzes ALL input parameters, not just required ones:

```typescript
// Canonical mapping:
// "thread_id", "threadId" → canonical "thread_id"
// Producers: LIST_THREADS, FETCH_EMAILS, SEND_EMAIL

// Skip user-known params (no precursor needed):
// "repo", "owner", "org", "username", "body", "title", "query"
```

**Phase 3 — Cross-Service Rules** (752 edges found)
Handcrafted rules for inter-service workflows that pattern matching can't discover:

```
Contacts/People → Gmail (email_address for SEND_EMAIL, REPLY_TO_THREAD)
Drive files → Sheets (file_id usable as spreadsheet_id)
Spreadsheet lookup → Sheet operations (spreadsheet_id → row/cell ops)
Thread listing → Message operations (thread_id/message_id)
Issue creation → PR/comment operations (issue_number)
PR listing → Review operations (pull_number)
```

#### Confidence Scoring

- **High confidence** (2,915 edges): Explicit slug reference in description OR required parameter match
- **Medium confidence** (1,114 edges): Optional parameter match OR cross-service rule

#### User-Input vs Tool-Output Params

The graph distinguishes between parameters that **require a precursor tool** and those the **user provides directly**:

- **Tool-produced**: `thread_id`, `file_id`, `event_id`, `issue_number`, `pull_number`, `commit_sha`, `release_id`
- **User-known**: `repo`, `owner`, `org`, `username`, `body`, `subject`, `title`, `query`

### Project Structure

```
src/
├── fetch-tools.ts       # Fetches 1,304 tool schemas from Composio API
├── build-graph-v2.ts    # 3-phase dependency analyzer
├── llm-enhance.ts       # LLM-assisted semantic matching (OpenRouter/Gemini)
├── gen-viz.ts           # Generates interactive D3.js visualization
└── index.ts             # Original entry point

data/
├── all_tools.json       # Full tool schemas (4.2 MB)
├── dep-graph.json       # Final graph output (608 nodes, 4,029 edges)
├── googlesuper_tools.json
└── github_tools.json

visualization.html       # Interactive dependency graph (open in browser)
```

### How to Run

```bash
bun install
COMPOSIO_API_KEY=your_key sh scaffold.sh
bun run src/fetch-tools.ts        # Fetch tool schemas
bun run src/build-graph-v2.ts     # Build dependency graph
bun run src/gen-viz.ts            # Generate visualization
open visualization.html           # View in browser
```

### Visualization

Interactive D3.js force-directed graph with:
- **Toolkit clustering**: Google Super (purple) and GitHub (amber) naturally separate
- **Node sizing**: Larger nodes = more connections
- **Hover**: Highlights dependency neighborhood, shows tooltip with in/out degree
- **Click**: Opens detail panel showing all dependencies and dependents with param names
- **Search**: Finds tools and expands to show all connected neighbors
- **Filters**: By toolkit, category (Gmail/Drive/Sheets/Issues/PRs/etc.), and confidence level
