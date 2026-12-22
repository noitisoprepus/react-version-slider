# react-version-slider

Compare a React app in your working tree with a Git branch, ref, or tag. A draggable divider shows both versions side by side, with synchronized routes, scrolling, and common interactions.

<img width="1280" height="643" alt="demo_react-version-slider" src="https://github.com/user-attachments/assets/950b5b9b-5f5d-4051-9235-dcdfaa72cb7f" />

Sample use case: Review a redesign before committing changes. Compare your current working tree with the release branch and move through the same pages and interactions in both versions.

## Requirements

- Git and Node.js
- A React app with a supported Vite, Create React App, or Next.js `dev` or `start` script

## Usage

Run from your React app's directory:

```bash
# Compare your current local changes with the main branch
npx react-version-slider main
```

The comparison opens in your browser. Drag the divider to compare versions. Press Ctrl+C in the terminal to stop the servers and clean up the temporary worktree.

```bash
# Compare origin/main using custom app ports
npx react-version-slider origin/main --base-port 3000 --current-port 3001

# Compare with a tag without opening a browser
npx react-version-slider v1.2.0 --no-open
```

Options:

- `--base-port <number>` sets the base app port (default `5174`).
- `--current-port <number>` sets the current app port (default `5173`).
- `--no-open` prints the comparison URL without opening a browser.

The base ref must contain the app at the same relative path. The tool creates a temporary Git worktree, installs dependencies as needed, and copies ignored `.env` files from the current app directory into the base worktree without overwriting existing files. Only compare refs you trust, since dependency installation can run package scripts and environment files may contain secrets.

## Limitations

Routes and document scrolling synchronize. Common clicks and simple form inputs synchronize when a unique matching element is found; unsupported or ambiguous interactions are skipped. Mirrored clicks may run actions in both app instances. Frame restrictions, strict CSP, or development-origin checks can prevent the comparison from working without app configuration changes.

## Contributing

Contributions are welcome. Open an issue or pull request with a clear description of the change. This project is licensed under the MIT License.

## AI Usage

This project was created with the help of AI agents.
