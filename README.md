# react-version-slider

Compare your current React working tree with a Git branch, remote-tracking ref, or tag. A draggable vertical divider reveals both versions in the same viewport, with synchronized navigation, scrolling, and common interactions. The current app keeps its normal development-server hot reload behavior.

## Usage

Run from a React app directory in a Git repository. With the package available through npm:

```bash
npx react-version-slider main
npx react-version-slider origin/main --base-port 3000 --current-port 3001
npx react-version-slider v1.2.0 --no-open
```

To run a local checkout of this package:

```bash
node /path/to/react-version-slider/bin/cli.js main --no-open
```

The comparison URL is printed in the terminal and opened automatically by default. Drag the divider horizontally or focus it and use the arrow, Home, and End keys. Press Ctrl+C to stop both app servers and remove the temporary base worktree.

## CLI options

| Argument or option | Description | Default |
| --- | --- | --- |
| `<base-branch>` | Required Git branch, ref, or tag | |
| `--base-port <number>` | Base app server port | `5174` |
| `--current-port <number>` | Current app server port | `5173` |
| `--no-open` | Skip automatic browser launch | Browser opens |

The comparison page and its two injection proxies use additional automatically selected loopback ports. The configured app ports must be available.

## Supported setups

- Git, Node.js, and the app's package manager (npm, yarn, or pnpm) must be installed and available on `PATH`.
- Run in a directory with a React `package.json` and a supported direct `dev` or `start` script.
- Vite + React (`vite`), Create React App (`react-scripts start`), and Next.js (`next dev`). Both Next.js App Router and Pages Router were verified in basic webpack development setups.
- Framework navigation and Fast Refresh were tested on Node.js 24/Linux with React Router 7.18.8, Vite 7.3.8, react-scripts 5.0.1, and Next.js 16.1.4. npm installation and launch were exercised end to end, and yarn/pnpm commands were verified through detection tests.

Package-manager detection prefers the `packageManager` field, then the lockfile, and defaults to npm if neither is present. Conflicting lockfiles require an explicit package manager. The base app must exist at the corresponding path in the requested ref.

The tool creates a detached worktree in the system temporary directory and installs the base dependencies using its own package manager and lockfile. It installs current dependencies when they are missing. Ignored `.env` files in the current app directory are copied into the base without overwriting files already present there. Both app roots must return HTTP 200 before the comparison opens.

## Synchronization and limitations

- Routes synchronize across both frames, including path, query string, hash, and browser history. Mirroring a route uses a replacement navigation in the receiving frame, which can reload its app state.
- Document scroll offsets synchronize in both directions. Different document sizes may clamp the offset. Nested scroll containers are outside the initial implementation.
- Common clicks, simple text inputs, textareas, checkboxes, and selects are mirrored where a matching element is found. Matching uses a unique `data-testid` or ID when available, otherwise a structural selector and matching element metadata.
- Missing or ambiguous matches are skipped. Password and file inputs, form submission buttons, external/download links, and complex gestures such as drag-and-drop or canvas interactions are excluded. Ordinary mirrored clicks can execute actions in both app instances.
- The proxy preserves existing application security headers. Apps with frame restrictions, strict CSP, or development-origin checks may require their own configuration to allow the local comparison. Next.js 16.1.4 emitted an `allowedDevOrigins` warning during testing.
- Normal Fast Refresh keeps framework-managed component state where supported. Full document reloads follow the app's normal state restoration behavior, with subsequent interactions synchronized again.
- Process-tree cleanup was verified on Linux. Windows process-tree shutdown and broader framework/version compatibility remain unverified.
