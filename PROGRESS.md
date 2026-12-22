# Implementation Progress

Each checkbox represents one independently testable commit. Complete steps in order, include the corresponding verification, and update the checkbox in the same commit. Use temporary repositories, isolated fixtures, and small browser checks where appropriate. Resolve relevant [open questions in PLAN.md](PLAN.md#open-questions-and-potential-conflicts) before implementing the affected behavior.

Use the user's React project at `/mnt/2c7b60ed-34d4-4abb-9402-1afec55c8962/Development/React/hows-your-day-site` for later real-world verification.

## Planning and repository setup

- [x] Transcribe `plan.pdf` into `PLAN.md` and record ambiguities. **Verify** all seven pages, including the architecture, requirements, implementation steps, exclusions and success criteria, are represented.
- [x] Create `PROGRESS.md` and a Node.js project `.gitignore`. **Verify** each implementation step has an observable acceptance check and generated project files are ignored.
- [x] Initialize the Git repository and commit the planning files and source PDF. **Verify** `git log -1` shows the initial commit and `git status --short` is clean.
  - Initialized Git on `main` using approved access and verified the ignore rules. Initial commit contains the source plan, planning documents, and `.gitignore`. Next, scaffold the npm package.

## Package and CLI

- [x] Scaffold the npm package with `package.json`, a bin entry and an executable `bin/cli.js`. Keep dependencies minimal. **Verify** `npm pack --dry-run` includes the CLI and the local executable can be invoked.
  - Added npm metadata, an explicit package file list, and the executable CLI. Direct invocation and `npm pack --dry-run` passed. Next, parse CLI arguments.
- [x] Parse the required base ref and `--base-port`, `--current-port`, `--no-open`. **Verify** defaults (5174 base, 5173 current), custom ports, browser-open flag, and clear failures for missing ref or invalid arguments.
  - Added argument parsing and usage errors using Node.js's built-in parser. All four CLI tests passed with approved access (the sandbox denied subprocess execution). Next, validate the Git repository and base ref.

## Git worktree (`src/git.js`)

- [x] Validate repository and base ref. **Verify** a temporary Git repository accepts local branches, remote-tracking refs and tags, and reports clear errors for missing refs and non-repositories.
  - Added Git working-tree validation and commit resolution. Tests passed for local branches, remote refs, tags, commit IDs, and missing or invalid refs and directories. Next, create the isolated worktree.
- [x] Create an isolated temporary base worktree safely. **Verify** the checked-out snapshot matches the requested ref and the original checkout, including dirty changes, remains intact. Cover an already checked-out base branch according to the resolved worktree decision.
  - Used a detached worktree in system temp at the resolved commit, with the decision recorded in `PLAN.md`. Six tests passed, including preservation of dirty and untracked files on an already checked-out branch. Next, remove worktrees safely.
- [x] Remove the tool-created worktree safely. **Verify** removal clears its path and Git worktree registration without affecting the original checkout, including a repeated cleanup call.
  - Added idempotent removal restricted to worktrees created by the running tool, including generated files. All seven tests passed. Next, detect React projects.

## React project detection (`src/detect.js`)

- [x] Read package metadata and recognize React projects. **Verify** valid React metadata is accepted and missing or non-React projects produce a clear error.
  - Read and validate `package.json` in the selected app directory, accepting React in dependencies or devDependencies. All eight tests passed. Next, detect the package manager.
- [x] Detect npm, yarn and pnpm. **Verify** fixtures for each package manager select the correct command according to the agreed detection rules.
  - Added package-manager detection using explicit metadata, lockfiles, and an npm default. Conflicting lockfiles and unsupported managers report errors. All nine tests passed. Next, detect the Vite start command.
- [x] Detect the Vite React start script and port invocation. **Verify** common Vite package scripts resolve to the requested dev server command.
  - Detects direct Vite development scripts and forwards port and strict-port arguments for npm, yarn, and pnpm. All ten tests passed. Next, detect CRA start commands.
- [x] Detect the Create React App start script and port invocation. **Verify** a CRA fixture resolves to the correct script and requested port.
  - Added CRA script detection, using `PORT` and `BROWSER=none` for the development process. All eleven tests passed. Next, detect Next.js development commands.
- [x] Detect the Next.js dev script and port invocation within the agreed basic support scope. **Verify** a Next.js fixture selects the correct command and port.
  - Added direct `next dev` command detection for npm, yarn and pnpm, passing the specified port. All twelve tests passed. Next, prepare both checkouts and their dependencies.
- [x] Prepare both checkouts to run using the agreed dependency and environment setup. **Verify** a fresh base worktree and the current checkout are runnable, including different dependency versions.
  - Added locked installs for the base and when the current checkout lacks dependencies, and copied ignored app-level environment files without overwriting base files. All fifteen tests passed, including offline npm installs of different local dependency versions in real checkouts. Next, check port availability.

## Server management (`src/server.js`)

- [x] Check requested ports for availability. **Verify** a listening socket and duplicate app ports produce clear errors and free ports are accepted.
  - Added checks for duplicate and occupied ports using temporary listening sockets. All sixteen tests passed after retrying a timed-out permission review. Next, launch both dev servers.
- [x] Launch the two dev servers in their respective directories using the detected package managers and scripts. **Verify** fixture servers confirm their working directories and default/custom ports.
  - Added server launch using independently detected commands and environments. All seventeen tests passed, including two fixture servers on default and dynamic custom ports. Next, implement HTTP readiness.
- [x] Wait for HTTP 200 from both servers. **Verify** delayed readiness succeeds, and a failed or non-ready server reports an error according to the agreed timeout behavior.
  - Added bounded HTTP polling, requiring HTTP 200 from each root URL and reporting exit or timeout details. All eighteen tests passed, including delayed readiness and HTTP 503 timeout. Next, shut down both server process trees.
- [x] Stop the two server processes and their child processes. **Verify** previously bound ports are released on repeated shutdown and after a partial startup failure.
  - Added idempotent POSIX process-group termination, including forced termination after a grace period and cleanup after failed partial launch. All nineteen tests passed; repeated shutdown and startup failure released the ports. Next, host the comparison page.

## Comparison UI (`src/comparison/`)

- [x] Serve the comparison HTML with two full-viewport layers pointed at the chosen app ports. **Verify** a browser loads both fixture apps with the same viewport dimensions.
  - Hosted the comparison HTML on an ephemeral loopback port, with both frames filling the viewport. All twenty tests passed; Playwright loaded both fixture apps at 1280×720. Next, implement the draggable wipe divider.
- [x] Implement the vertical wipe using `clip-path` or a mask and a single horizontally draggable divider. **Verify** dragging to each edge and the middle reveals the expected portions without resizing either app. Check keyboard access to the divider and that interactions can reach either visible layer.
  - Added the accessible wipe divider and fixed cross-origin drag interruption by disabling iframe hit testing during the gesture. All twenty Node tests and Playwright drag, keyboard, frame-size, and visible-layer click checks passed. Next, inject the synchronization script.
- [x] Inject `injector.js` into both apps through the agreed injection mechanism. **Verify** it runs inside both app frames on initial load and after page navigation.
  - Added independent loopback proxies that inject the module into HTML, forward HTTP and WebSocket traffic, and preserve app headers. All twenty-one Node tests passed. Playwright received injector readiness messages from both frames initially and after navigation. Next, implement the parent bridge.

## Synchronization (`src/sync/`)

- [x] Implement the parent `postMessage` bridge and frame message handlers. **Verify** a test message travels in both directions, only the intended frames can participate, and relayed messages do not echo indefinitely.
  - Added frame-origin and window identity validation, separate outgoing and applied messages, and synchronous echo suppression. All twenty-one Node tests passed. Playwright confirmed both directions, ignored a third iframe and self-posted message, and suppressed attempted replay echoes. Next, synchronize routes.
- [x] Synchronize path and query string for route changes in either frame, including client-side navigation and browser history. **Verify** React Router and supported Next.js navigation fixtures reach equivalent paths and queries on both sides without loops.
  - Added History API and full-document navigation sync, including queries, hashes, and echo suppression. All twenty-one Node tests passed; Playwright verified bidirectional link navigation, rendered routes, back and forward in actual React Router 7.18.8/Vite 7.3.8 and Next.js 16.1.4 App Router/Pages Router fixtures after the user-approved temporary installation resolved missing SWC. Next, synchronize scrolling.
- [x] Synchronize vertical scroll and horizontal scroll where relevant with a short debounce. **Verify** scrolling either frame updates the other and both settle without bouncing.
  - Added debounced document scroll mirroring and suppression of applied offsets. All twenty-one Node tests and Playwright wheel tests passed in both directions, including clamping on a shorter page without bouncing. Next, mirror basic clicks.
- [x] Mirror basic clicks using captured and serialized events. **Verify** matching buttons work in both directions, an absent matching element is handled according to the agreed rules, and replayed clicks do not repeat indefinitely.
  - Added delegated trusted-click capture, stable-ID or structural target matching, and replay without echo. All twenty-one Node tests and real React browser checks passed for both directions, nested click targets, missing elements, and no duplicate events. Form submissions are skipped by default and verified to occur only in the active frame. Next, mirror simple text inputs.
- [x] Mirror simple text field inputs. **Verify** values and corresponding React input handling update in both directions without feedback loops.
  - Added native value-setter and input-event replay for text fields and textareas, including React-controlled inputs. All twenty-one Node tests and browser checks passed in both directions, with password inputs excluded. Next, mirror checkboxes and selects.
- [x] Mirror checkbox and select changes. **Verify** checked and selected states update React-managed components on both sides without duplicate events.
  - Added state-based checkbox replay and select-value synchronization. All twenty-one Node tests passed; React browser checks passed with real clicks and keyboard selections, producing exactly two change events per control in each frame. Playwright's synthetic select helper was correctly ignored. Next, verify framework HMR.

## Hot reload resilience

- [x] Preserve native HMR/Fast Refresh for the current working tree through the comparison and injection mechanisms. **Verify** an edit appears in the current layer of Vite, CRA and supported Next.js fixtures while the base snapshot and slider remain usable.
  - Verified native Fast Refresh through the existing HTTP/WebSocket proxies in actual Vite 7.3.8 with React plugin, CRA react-scripts 5.0.1, and Next.js 16.1.4 App Router and Pages Router fixtures on Node.js 24/Linux. All four browser tests preserved React state, the original iframe documents, the base snapshot, and slider position after a current-source edit. Dependencies were installed only in temporary fixtures. No implementation changes were needed. Next, verify synchronization after repeated refreshes and full reloads.
- [x] Recover synchronization after current-frame reloads or Fast Refresh, using event delegation where possible. **Verify** repeated updates and full reloads retain working route, scroll and interaction sync without duplicate listeners.
  - Verified two successive Fast Refresh edits and two full current-frame reloads in a real React Router/Vite fixture. Clicks occurred once per frame, route and scroll mirroring resumed, and subsequent text input worked both ways. The existing injected modules and delegated listeners handled the reloads without code changes. Next, wire the CLI orchestration.

## CLI orchestration and cleanup (`src/index.js`, `bin/cli.js`)

- [x] Wire validation, worktree creation, app preparation, startup, readiness and comparison page hosting into the CLI. **Verify** a dirty React fixture launches both versions with the correct ports and renders the comparison page.
  - Connected the executable to validation, isolated worktree creation, dependency preparation, both dev servers, readiness, and comparison hosting. Added session cleanup and signal-aware startup so the newly connected CLI can exit safely. All twenty-two tests passed, including a dirty Git fixture with different base/current content on custom ports, injected comparison frames, and SIGTERM cleanup. Next, open the comparison in the browser automatically.
- [x] Open the comparison URL automatically unless `--no-open` is passed. **Verify** the browser opens after readiness with the default behavior and is suppressed with `--no-open`; the comparison URL remains accessible.
  - Added native platform browser launch after comparison startup, with manual URL output if the opener fails. All twenty-two tests passed; a temporary Linux opener stub received the ready comparison URL and confirmed HTTP 200, while `--no-open` caused no invocation. Next, verify all session cleanup paths.
- [x] Register cleanup for `SIGINT`, `SIGTERM`, normal exit and failed startup according to the agreed recovery rules. **Verify** each exit path terminates both app processes, stops comparison hosting, clears any tool-created artifacts and removes the temporary worktree without altering the original files.
  - Verified the existing cleanup handlers for Ctrl+C/SIGINT (130), SIGTERM (143), normal app exit (0), failed base-server startup (1), and SIGINT during a live dependency installation. All twenty-two tests passed; app/install ports and comparison hosting were released, the temporary worktree was removed, and the dirty checkout remained intact. Next, document supported usage and limitations.

## Documentation and end-to-end verification

- [x] Write `README.md` with usage examples, supported React setups, all CLI options, setup requirements and interaction-mirroring limitations. **Verify** the documented commands and options match the executable.
  - Added usage, CLI flags, supported and tested setups, worktree preparation, and synchronization limitations. Verified example arguments against the actual parser and confirmed the README and runtime files are included in `npm pack --dry-run`. Next, verify the packed package through npx.
- [x] Verify the packed npm package via the `npx react-version-slider main` entry point in a temporary fixture. **Verify** both instances start, the comparison UI opens, and the default and custom ports work; repeat with `--no-open`.
  - Packed version 0.1.0 and ran the local tarball through `npx --package <tarball> react-version-slider main` in a dirty real React/Vite Git fixture. Default ports 5173/5174 and custom ports 3000/3001 both worked; the browser opener stub received HTTP 200 by default and was suppressed with `--no-open`. Playwright loaded both versions and verified the divider. Ctrl+C released ports and removed the worktree. Next, verify the complete comparison flow and the user's React project.
- [x] Verify the complete comparison flow in supported React fixtures. **Verify** slider, bidirectional routes, scroll, clicks, form inputs, current-layer hot reload and Ctrl+C cleanup against all success criteria in `PLAN.md`.
  - Verified the packed CLI end to end in a dirty React Router/Vite fixture: dragged to both edges, navigated both ways, synchronized scroll, clicks, text, checkbox and select values, and preserved the current React state and base snapshot through Fast Refresh. Ctrl+C released the ports and removed the worktree. Also ran the actual `hows-your-day-site` Vite 8.3.8 checkout against `HEAD~1` (2468186), verified the committed hero layout difference, theme toggle in both directions, docs/home routing, and document scrolling. A scroll check on a fully clipped frame timed out; revealing that frame and scrolling with the mouse passed. The user's Git checkout was clean afterward, with only its original worktree and both app ports released. All twenty-two final Node tests passed. Checklist complete; the npm package has been verified locally.
