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

### Overview

This project analyzes **1,246 non-deprecated tools** across **Google Super** (437) and **GitHub** (867) toolkits to build a dependency graph showing which tools must be called before others. The final graph contains **608 connected nodes** and **4,029 dependency edges**.

### Approach

The dependency analyzer uses a **3-phase strategy**:

1. **Explicit Reference Extraction** — Scans tool descriptions and parameter descriptions for direct mentions of other tool slugs (e.g., `GMAIL_LIST_THREADS` referenced in `REPLY_TO_THREAD`'s `thread_id` description). Also handles short-form references like `GMAIL_X` → `GOOGLESUPER_X`. Produces **high-confidence** edges.

2. **Parameter-Resource Matching** — Maps input parameter names (e.g., `thread_id`, `file_id`, `issue_number`) to canonical resource types, then finds tools that produce those resources (list, get, create operations). Skips user-known params like `repo`, `owner`, `body`, `title` to avoid noise.

3. **Cross-Service Dependency Rules** — Captures inter-service workflows:
   - **Contacts → Gmail**: Contact tools provide email addresses for send/reply actions
   - **Drive → Sheets**: File operations provide IDs usable as spreadsheet IDs
   - **Threads → Messages**: Thread listing provides IDs for message operations
   - **Issues → PRs**: Issue creation provides numbers for PR linking
   - **Repos → All GitHub ops**: Repository context for scoped operations

### Key Design Decisions

- **User-known params excluded**: `repo`, `owner`, `org`, `username` are always known by the user — they don't require precursor tool calls. Including them created 14K+ noisy edges.
- **All params analyzed**: Not just `required` params — optional params like `recipient_email` on `SEND_EMAIL` are critical for discovering contact → email dependencies.
- **Confidence levels**: `high` = explicit slug reference or required param match; `medium` = optional param match or cross-service rule.

### Project Structure

```
├── src/
│   ├── fetch-tools.ts       # Fetches tool schemas from Composio API
│   ├── build-graph-v2.ts    # 3-phase dependency analyzer (main)
│   ├── llm-enhance.ts       # LLM-assisted semantic matching via OpenRouter
│   ├── gen-viz.ts           # Generates interactive D3.js visualization
│   └── index.ts             # Original entry point
├── data/
│   ├── all_tools.json       # Combined tool schemas (1,304 tools)
│   ├── googlesuper_tools.json
│   ├── github_tools.json
│   └── dep-graph.json       # Final graph (608 nodes, 4,029 edges)
├── visualization.html       # Interactive dependency graph visualization
├── scaffold.sh              # Environment setup
└── upload.sh                # Submission script
```

### How to Run

```bash
# 1. Install dependencies
bun install

# 2. Set up environment
COMPOSIO_API_KEY=your_key sh scaffold.sh

# 3. Fetch tool schemas
bun run src/fetch-tools.ts

# 4. Build dependency graph
bun run src/build-graph-v2.ts

# 5. Generate visualization
bun run src/gen-viz.ts

# 6. Open visualization
open visualization.html
```

### Visualization Features

- **Interactive D3.js force-directed graph** with zoom, pan, and drag
- **Hover** any node to highlight its dependency neighborhood
- **Click** any node to see full dependency details (what it depends on + what depends on it)
- **Filter** by toolkit (Google Super / GitHub), category (Gmail, Drive, Issues, PRs, etc.)
- **Search** with neighbor expansion — searching "REPLY" shows REPLY_TO_THREAD plus all its connected tools
- **Confidence filtering** — toggle high/medium confidence edges
- **Color coding** — purple = Google Super, amber = GitHub; node size = connection count

### Results

| Metric | Value |
|--------|-------|
| Total tools analyzed | 1,246 |
| Connected nodes | 608 |
| Dependency edges | 4,029 |
| High confidence edges | 2,915 |
| Medium confidence edges | 1,114 |
| Categories covered | 24 |
| Structural errors | 0 (no broken edges, no self-loops) |

**Example dependencies verified:**
- `REPLY_TO_THREAD` ← `LIST_THREADS` (thread_id), `FETCH_EMAILS` (thread_id), `GET_CONTACTS` (email)
- `SEND_EMAIL` ← `GET_CONTACTS` (email), `SEARCH_PEOPLE` (email), `GET_PROFILE` (email)
- `CREATE_A_PULL_REQUEST` ← `LIST_BRANCHES` (branch), `CREATE_AN_ISSUE` (issue_number)
