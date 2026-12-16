# GitHub UI Mods

**GitHub UI Mods** is a fast, zero-reflow **Chrome Manifest V3** extension and **Live GitHub Simulator** built around opinionated personal preferences for how GitHub's repository UI should prioritize context and navigation — open-sourced so anyone can customize it with their own CSS or DOM hooks.

- **Try the Live Simulator**: [github-ui-mod.ai.studio](https://github-ui-mod.ai.studio/) — enter any public GitHub repository (`owner/repo` or URL) and toggle mods live against real GitHub HTML.
- **License**: [MIT](LICENSE) · **Runtime**: Manifest V3 (zero background service worker) · **Build & Test**: [Bun](https://bun.sh/) + esbuild

---

## Features & Personal UI Defaults

| Mod | What it changes on GitHub |
| :--- | :--- |
| **1. Prioritize README at Top** | Hoists `#readme` above the file table at `document_start` via Flexbox ordering (`order: -10`), strips `?tab=readme-ov-file` URL noise, and sets 4-space README code tabs. |
| **2. Prioritize Releases Above About** | Elevates **Releases** to the top of the right sidebar above **About** with a tightened release card, inline backtick rendering, and a uniform 2-column action bar (`Changelog` inline drawer + `Compare` branch diff). |
| **3. 3-Column Miller Columns File Browser** | Replaces the root file table with a Finder-style 3-column explorer (single-click folders to drill down, double-click to open), with integrated **Go to file** and **Add file** controls and full public/private repo support. |
| **4. Stacked Language Breakdown** | Turns the horizontal language list into a flush vertical stack (one language + tabular percentage per row) aligned horizontally beside the file browser. |
| **5. Header Code Button & List of Forks** | Moves the green **`<> Code`** button right next to **Star** and adds a direct **`List of forks`** link inside the Fork submenu. |
| **6. Floating Issue & PR Comment Box** | Floats the GitHub issue/PR comment box in place so you can read long checklists or agent questions and reply one by one without scrolling back and forth, with drag-to-reposition, one-click **Quote** selection, **Minimize** (draft preserved), and **Dock**. |
| **7. Repo Front-Page Polish** | Non-destructively trims redundant sidebar links and empty placeholders, shows the owner/org avatar beside the repo name, dims the footer until hover, pins sticky file headers, offers compact file rows, and collapses bot timeline noise. |
| **8. Custom User CSS & DOM Mods** | Add live CSS overrides right from the extension popup (`chrome.storage.sync`) or register typed DOM hooks via `registerCustomDomMod()`. |

---

## Quick Start & Installation

### Option A: Download Ready-to-Load `.zip` (Fastest)
1. Open [github-ui-mod.ai.studio](https://github-ui-mod.ai.studio/) (or run locally) and click **Download Extension (.zip)** in the header.
2. Unzip `github-ui-mods-mv3-extension.zip` to a local folder.
3. Open Chrome and go to `chrome://extensions`.
4. Enable **Developer mode** in the top-right corner.
5. Click **Load unpacked** and select the unzipped folder.

### Option B: Build from Source with Bun
```bash
# Install dependencies
bun install

# Run unit & invariant tests
bun test

# Build the Chrome MV3 extension into dist-extension/
bun run build:ext
```
Then open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select `dist-extension/`.

---

## Running the Live Simulator Web App Locally

The web app includes a Solarized Dark/Light interface (automatically following your OS dark mode setting) and an Express proxy that fetches real public GitHub repository HTML and injects the extension's CSS and JavaScript live.

```bash
# Start the full-stack server on http://localhost:3000
bun run dev

# Type-check with TypeScript
bun run lint

# Build the production frontend bundle
bun run build
```

The simulator opens [this repository](https://github.com/pmigueld/aistudio-github-mod) by default. Use `?autostart=1` to skip the intro or `?repo=owner/repo` to preview another public repository.

- `http://localhost:3000/?repo=pmigueld/aistudio-github-mod`
- `http://localhost:3000/?autostart=1`

---

## Adding Your Own Customizations

1. **Custom User CSS (Popup or Live Simulator)**:
   Paste custom CSS rules into the **Custom User CSS** box. Rules persist via `chrome.storage.sync`, preview live in the simulator, and are bundled automatically when downloading the `.zip`.
2. **Programmatic DOM Mods (`registerCustomDomMod`)**:
   Register typed hooks inside [`extension/content.ts`](extension/content.ts):
   ```ts
   registerCustomDomMod({
     id: 'my-custom-mod',
     name: 'My Custom GitHub Mod',
     description: 'Runs automatically on initial load and Turbo/PJAX navigation',
     run: (meta) => {
       // meta includes { owner, repo, branch } on repository pages
     },
   });
   ```

---

## Repository Structure

```text
├── .github/
│   ├── ISSUE_TEMPLATE/             # Bug report & mod request templates
│   └── workflows/
│       └── build-extension.yml     # Fast Bun GitHub Actions CI pipeline
├── docs/
│   └── ARCHITECTURE.md             # DOM selector, Miller Columns & Live Proxy architecture
├── extension/                      # Chrome Extension (Manifest V3) source files
│   ├── icons/                      # 16, 32, 48, 128px extension icons
│   ├── manifest.json               # MV3 manifest (document_start, storage permission)
│   ├── content.ts                  # Zero-reflow DOM observer & Miller Columns engine
│   ├── styles.css                  # Flexbox ordering, Releases bar, stacked languages & Miller styles
│   ├── popup.html                  # Extension popup UI
│   └── popup.ts                    # Popup controller synced with chrome.storage.sync
├── scripts/
│   └── build-extension.mjs         # Fast esbuild bundler (~30ms to dist-extension/)
├── src/                            # Intro Page, Live GitHub Simulator & ZIP Builder
│   ├── components/
│   │   ├── IntroPage.tsx           # Landing page with live GitHub repository launcher
│   │   ├── LiveGitHubIframeSimulator.tsx # Embedded live GitHub iframe + postMessage bridge
│   │   └── ThemeControl.tsx        # Solarized System / Light / Dark switcher
│   ├── utils/
│   │   ├── appShellMachine.ts      # XState machine for routing & Solarized theme resolution
│   │   ├── liveIframeMachine.ts    # XState machine for iframe loading/ready/error lifecycle
│   │   ├── extensionLogic.ts       # Pure extension CSS/JS generator & PKZIP builder
│   │   ├── githubFrameProxy.ts     # Pure URL validation, HTML sanitization & Releases hydration
│   │   └── repoConfig.ts           # Open-source repo & featured preview defaults
│   ├── App.tsx                     # App shell & live Extension Popup Controls sidebar
│   └── index.css                   # Canonical Solarized Light & Dark CSS tokens
├── server.ts                       # Express + Vite server (/api/github-frame & /api/github-proxy)
├── CONTRIBUTING.md                 # Development & contribution guidelines
├── LICENSE                         # MIT License
└── package.json
```

---

## Contributing & License

Contributions, selector fixes, and custom mod ideas are welcome! See [`CONTRIBUTING.md`](CONTRIBUTING.md) and [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) to get started.

Released under the [MIT License](LICENSE).
