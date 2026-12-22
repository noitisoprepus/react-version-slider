# react-version-slider (npm package)

## Goal

A single-command CLI tool that visually compares the current React working tree against a base branch using a vertical wipe slider, with synchronized navigation, scrolling, and basic interaction mirroring.

### Basic usage

```bash
npx react-version-slider main
```

### With custom ports

```bash
npx react-version-slider main --base-port 3000 --current-port 3001
```

The tool will perform the following steps.

1. Create a Git worktree for the given base branch.
2. Start both React apps (current directory + worktree).
3. Open a comparison page with a vertical draggable divider.
4. Keep routes, scroll position, and basic interactions in sync.
5. Support hot-reloading on the current-changes layer.
6. Clean up the worktree on exit.

## High-Level Architecture

```text
react-version-slider/
├── package.json
├── bin/
│   └── cli.js
├── src/
│   ├── index.js          # Main orchestration
│   ├── git.js            # Worktree create / cleanup
│   ├── detect.js         # Detect React setup + start command
│   ├── server.js         # Start both servers + readiness
│   ├── sync/
│   │   ├── bridge.js     # postMessage bridge logic
│   │   ├── route.js      # Route synchronization
│   │   ├── scroll.js     # Scroll synchronization
│   │   └── interaction.js # Click / input mirroring
│   └── comparison/
│       ├── index.html
│       ├── slider.js     # Vertical wipe
│       └── injector.js   # Script injected into both apps
└── README.md
```

## Detailed Requirements

### 1. CLI Interface

```bash
react-version-slider <base-branch> [options]
```

The `<base-branch>` argument is required (e.g. `main`, `origin/main`, `v1.2.0`).

| Option | Description | Default |
| --- | --- | --- |
| `--base-port <number>` | Port for the base branch instance | 5174 |
| `--current-port <number>` | Port for the current working tree | 5173 |
| `--no-open` | Do not automatically open the browser | Open the browser |

Exit with clear errors in these cases.

- Not a Git repository.
- Base branch does not exist.
- Not a React project.
- Requested ports are unavailable.

### 2. Git Worktree Handling

- Create a temporary worktree for the base branch.
- Preferred location is the system temp directory or `.react-version-slider/` (Git-ignored).
- Command given in the plan is `git worktree add <path> <base-branch>`.
- On exit (`SIGINT`, `SIGTERM`, or normal), remove the worktree cleanly.
- Must work even if the working tree is dirty.

### 3. Project Detection (React only)

Supported setups

- Vite + React.
- Create React App.
- Next.js (basic support).

Detect the following.

- Presence of `react` in dependencies.
- Correct start command (`dev`, `start`, `next dev`, etc.).
- Package manager (npm / yarn / pnpm).

### 4. Starting the Two Instances

- Current working directory → `--current-port` (default 5173).
- Base branch worktree → `--base-port` (default 5174).
- Start both using the detected package manager + script.
- Wait until both respond with HTTP 200.
- **Hot reload.** The current-changes instance must keep its normal HMR / Fast Refresh behavior. The comparison page should not break when the current layer hot-reloads.

### 5. Comparison UI

- Two full-viewport layers (iframes or equivalent).
- Single vertical divider that the user can drag horizontally.
- Dragging the divider reveals more of one version and less of the other (CSS `clip-path` wipe).
- No other visible controls required in the first version.

### 6. Synchronization Features

#### Route Sync

- When the user navigates in either instance (React Router, Next.js router, or browser history), the other instance should navigate to the same path + query string.
- Inject a small script into both apps that listens for route changes and communicates via `postMessage` through the parent comparison page.

#### Scroll Sync

- Vertical (and horizontal if relevant) scroll position should stay roughly in sync between the two instances.
- Use `postMessage` to broadcast scroll position and apply it on the other side (with a short debounce to avoid feedback loops).

#### Interaction Mirroring

- Basic interactions performed on one side should be mirrored on the other.
  - Clicks.
  - Simple form inputs (text fields, checkboxes, selects) where feasible.
- Implementation approach
  - Capture events in the active iframe.
  - Serialize a minimal event description.
  - Replay on the other iframe via the injected script.
- Focus on the most common cases. Perfect mirroring is unnecessary. Complex drag-and-drop or canvas interactions can be out of scope.

#### Bridge Design

- Parent comparison page acts as the message hub.
- Each iframe receives an injected script that performs the following functions.
  - Listens for route/scroll/interaction events.
  - Posts them to the parent.
  - Receives mirrored events from the parent and applies them.

### 7. Hot Reload of Current Changes

- The current working tree instance must retain normal Vite / CRA / Next.js hot module replacement.
- When the current layer reloads or Fast Refreshes, the comparison UI should recover gracefully (re-attach listeners if needed).
- The base branch instance does not need HMR.

### 8. Cleanup

On exit, perform the following.

- Kill both child processes.
- Remove the Git worktree.
- Exit cleanly.

## Implementation Steps for the AI Agent

1. **Scaffold the package**
   - `package.json` with bin entry.
   - Minimal dependencies (`commander` or equivalent, `open`, process management helpers).
2. **Git layer (`src/git.js`)**
   - Create and remove worktrees safely.
3. **Detection (`src/detect.js`)**
   - Identify React project and start command.
4. **Server management (`src/server.js`)**
   - Spawn both servers on configurable ports.
   - Wait for readiness.
   - Support clean shutdown.
5. **Comparison page + slider**
   - Vertical wipe using `clip-path` or mask.
   - Draggable divider only.
6. **Sync system**
   - Injector script that runs inside both React apps.
   - Parent bridge that routes messages.
   - Separate modules for route, scroll, and interaction sync.
   - Guard against infinite feedback loops.
7. **Hot-reload resilience**
   - Re-initialize listeners after the current iframe reloads.
   - Prefer robust event delegation where possible.
8. **CLI wiring**
   - Parse branch + port flags.
   - Orchestrate the full flow.
   - Register cleanup handlers.
9. **README**
   - Usage examples.
   - Supported React setups.
   - Notes on limitations of interaction mirroring.

## Out of Scope

- Support for non-React frameworks.
- Opacity / blend mode.
- Side-by-side layout toggle.
- Advanced interaction mirroring (drag-and-drop, canvas, complex gestures).
- Visual pixel diff highlighting.
- Configuration files (CLI flags only).

## Success Criteria

- `npx react-version-slider main` starts both instances and opens the slider UI.
- Dragging the vertical line cleanly reveals one version or the other.
- Navigating in one instance updates the route in the other.
- Scrolling one instance scrolls the other.
- Basic clicks and form inputs are mirrored.
- Editing files in the current working tree triggers normal hot reload of that layer.
- Custom ports work via `--base-port` and `--current-port`.
- Ctrl+C fully cleans up processes and the worktree.

## Open Questions and Potential Conflicts

These questions arose during review of the source plan.

- **Worktree checkout (resolved).** Use `git worktree add --detach <path> <resolved-commit>` so local branches already checked out, remote refs, and tags can all be compared without moving a branch or disturbing dirty changes. Create the worktree in the system temp directory.
- **Dependency and environment setup (resolved).** Automatically install dependencies in the base worktree using its own package manager and lockfile. Install the current checkout's dependencies with its own package manager and lockfile when they are absent. Copy ignored `.env` and `.env.*` files from the current app directory into the base app directory, preserving any files already present in the base checkout.
- **Project detection.** Detect each version independently from its app directory. Honor the `packageManager` field first, then a single package manager's lockfiles, and default to npm when neither is present. Reject conflicting lockfiles without an explicit package manager. Detect direct development commands in `dev` or `start` scripts and give a clear error if neither is supported. Use the app in the current directory and the corresponding path in the base worktree; automatic monorepo app discovery remains unspecified.
- **Comparison page and injection (resolved).** Host the comparison page and two app proxies on automatically selected loopback ports. Each proxy forwards its app's HTTP and WebSocket traffic and injects the synchronization module into HTML responses; the app servers retain their requested ports and checked-out source files. The two full-size frames use the respective proxy origins, with the base on the left. Existing CSP and frame restrictions are preserved; apps that disallow embedding or same-origin scripts may require their own configuration changes. Live HMR behavior must still be verified.
- **Readiness (resolved).** Poll the root URL on each application's localhost port for HTTP 200, with a two-minute startup deadline and one-second timeout per request. Report early process exits or readiness timeout with the last observed status. Redirects and authentication responses do not count as HTTP 200.
- **Next.js support.** Route synchronization and Fast Refresh were verified in both App Router and Pages Router fixtures using Next.js 16.1.4 (webpack) on Node.js 24/Linux. Next.js emitted a warning about future `allowedDevOrigins` enforcement for proxied development resources. Broader version/platform compatibility remains to be verified.
- **Route synchronization.** Observe `pushState`, `replaceState`, history traversal, hash changes, and full-document navigations in either app. Mirror same-origin paths, queries and hash fragments, using a replacement navigation in the receiving frame to avoid duplicating browser history entries. Suppress the initial route echo from mirrored reloads. Missing routes retain the target app's own response, including its 404 or redirect.
- **Scroll synchronization.** Synchronize horizontal and vertical document scroll offsets in pixels, with a short debounce and suppression of mirrored scroll events. If the target document is shorter or narrower, let the browser clamp its offset without sending the clamped position back. Nested scroll containers remain outside the initial document-scroll implementation.
- **Interaction mirroring.** Match unique `data-testid` values or element IDs first, then a structural selector with matching element type and text. Skip missing or ambiguous targets. Mirror ordinary user clicks while excluding form submit buttons, external/download links, and form controls whose state is synchronized separately. The initial form scope excludes password and file inputs. Other state-changing application buttons follow ordinary click mirroring behavior.
- **Initial and restored comparison state.** Start at the root route with the base on the left, current on the right, and a 50% divider position. Full iframe reloads retain the URL and reinitialize synchronization through the injected module; ordinary app state and scroll restoration follow the browser and framework behavior. Subsequent interactions synchronize normally, while the comparison page and divider stay mounted.
- **Cleanup and recovery.** Worktrees created by the running tool are removed even when generated files are present. Dependency installs and development processes use dedicated process groups on POSIX systems, with graceful termination followed by forced termination when needed. SIGINT, SIGTERM, failed startup, or either app's exit shuts down the comparison and remaining processes before removing the worktree. Windows process-tree shutdown and recovery from prior uncleanly interrupted sessions remain to be verified or defined.
