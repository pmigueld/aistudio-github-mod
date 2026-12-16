# GitHub UI Mods — Technical Architecture

This document explains how **GitHub UI Mods** transforms GitHub's live React + Primer CSS Modules DOM under Chrome Manifest V3, how the **Live GitHub Iframe Simulator** renders real public repositories with the extension injected, and how the Solarized web application organizes state with XState.

---

## 1. Chrome Manifest V3 Execution Model

- **Injection Timing (`run_at: "document_start"`)**:
  `styles.css` and `content.js` are injected before GitHub's initial paint across `https://github.com/*`. Root `<html>` data attributes (`data-cf-repo-frontpage`, `data-cf-readme-top`, `data-cf-releases-top`, `data-cf-stacked-langs`, `data-cf-miller-columns`, `data-cf-clean-sidebar`, `data-cf-repo-avatar`, `data-cf-sticky-header`, `data-cf-compact-rows`, `data-cf-hide-bots`, `data-cf-custom-mods`) are applied immediately so CSS rules take effect without a flash of un-reordered content. Front-page-only rules are scoped to `html[data-cf-repo-frontpage="true"]`.
- **Zero Background Service Worker**:
  All transformations are purely declarative CSS + lightweight DOM passes triggered on `DOMContentLoaded`, `turbo:load`, `pjax:end`, and a `requestAnimationFrame`-throttled `MutationObserver`.
- **Minimal Permissions**:
  Requires only `storage` (`chrome.storage.sync`) and `host_permissions` for `github.com` and `api.github.com`, with `16/32/48/128` PNG icons in `extension/icons/`.

---

## 2. Live GitHub DOM Selectors (React & Primer CSS Modules)

GitHub uses hashed Primer CSS Module class names on modern repository pages. GitHub UI Mods targets stable semantic attributes and substring selectors instead of brittle full hashes:

| Feature | Target Selector(s) | Transformation Strategy |
| :--- | :--- | :--- |
| **README Container** | `article.markdown-body`, `[data-testid="readme"]`, `#readme` | Walks up ancestor chain to find Lowest Common Ancestor (`[data-cf-lca-container="true"]`) shared with the file table. |
| **File Table** | `table[aria-labelledby="folders-and-files"]`, `#folders-and-files` | Tagged with `[data-cf-files-branch="true"]` (`order: 5`) while README branch gets `[data-cf-readme-branch="true"]` (`order: -10`). |
| **Releases Sidebar** | `[data-cf-releases-section="true"]`, `[data-cf-about-section="true"]`, `[data-cf-release-card="true"]` | Tags `Releases` (`order: -20`, `padding-top: 20px`) and `About` (`order: -10`) inside `[data-cf-sidebar-grid="true"]`, tightly aligns `[data-cf-release-card="true"]`, and mounts a uniform 2-column action bar (`Changelog` inline drawer with `Full release & assets ↗` + `Compare` link with SHA-to-`HEAD` fallback). |
| **Fork Submenu** | `#fork-button`, `[data-testid="fork-button"]`, `#my-forks-menu`, `details-menu[src*="my_forks"]`, `[role="menuitem"]` | Ensures the submenu beside the Fork button has a direct `List of forks (<count>)` link to `/<owner>/<repo>/forks` and replaces any redundant `"Create a new fork"` item. |
| **Green Code Button** | `ul[data-testid="repo-header-actions"]`, `button[data-variant="primary"]:has(.octicon-code)` | Moves the green `Code` button into a `<li class="cf-header-code-li">` immediately to the right of `Star` in the repository header. |
| **File Browser Controls** | `.cf-miller-header-controls`, `input[aria-label="Go to file"]`, `Add file` button | Relocates `"Go to file"` search and `"Add file"` controls directly into the Miller Columns file browser header. |
| **Language List** | `ul[class*="languageList"]`, `ul:has(> li [itemprop="keywords"])`, `[data-cf-lang-list="true"]` | Converted to `flex-direction: column` with `margin-right: 0 !important; flex: 1 1 100% !important; width: 100% !important` and dynamically aligned beside `[data-cf-files-branch="true"]`. |
| **Tree View Sidebar** | `[data-testid="repos-file-tree-container"]`, `#repos-file-tree`, `nav[aria-label="File Tree Navigation"]` | Detects Tree/Blob view and mounts `.cf-sidebar-root-miller-btn` at the top of the file tree sidebar. |
| **Repo Front-Page Polish** | `html[data-cf-repo-frontpage="true"]`, `[data-cf-sidebar-clutter="true"]`, `.cf-repo-owner-avatar`, `.cf-inline-backtick`, `[data-cf-sticky-sidebar-fits="true"]` | Non-destructively tags redundant sidebar clutter & dims `.footer > .d-flex`, injects owner avatar, parses inline backticks in About/Releases, cleans `?tab=readme-ov-file`, sets 4-space README tabs, and sticks sidebar only when it fits the viewport. |
| **Custom User Mods** | `style#cf-user-custom-css`, `USER_CUSTOM_DOM_MODS` | Injects user-defined `customUserCss` from `chrome.storage.sync` and executes registered `CustomDomMod` hooks on every DOM pass. |

---

## 3. Miller Columns Architecture

### Root View vs. Tree View Behavior
1. **Repository Root (`/owner/repo` or `/owner/repo/tree/<branch>`)**:
   When no left file-tree sidebar (`#repos-file-tree`) is present, the root `table[aria-labelledby="folders-and-files"]` is hidden via `[data-cf-miller-hidden="true"]` and replaced in-place by the 3-column `.cf-miller-wrapper` browser.
2. **Subdirectory Tree & File Blob Views (`/owner/repo/tree/<branch>/<path>`)**:
   When `[data-testid="repos-file-tree-container"]` is present, clicking directories preserves GitHub's native view and mounts a **"View from Root (Miller Columns)"** button at the top of the left sidebar file tree.

### 3-Tier Directory Fetching Pipeline (Public & Private Repos)
1. **Same-Origin GitHub JSON Tree Endpoint (`credentials: 'same-origin'`)**: Fetches `/<owner>/<repo>/tree/<branch>/<path>` with `Accept: application/json`.
2. **Same-Origin HTML Embedded Payload / Table Scrape**: Parses `<script data-target="react-app.embeddedData">` or scrapes `table[aria-labelledby="folders-and-files"] tbody tr`.
3. **Public GitHub Contents REST API Fallback**: Falls back to `https://api.github.com/repos/<owner>/<repo>/contents/<path>?ref=<branch>`.

---

## 4. Live GitHub Iframe Simulator (`server.ts` & `githubFrameProxy.ts`)

Instead of relying on static mocks, the web app renders live public GitHub repositories inside a same-origin sandboxed `<iframe>`:

- **`GET /api/github-frame?repo=<owner>/<repo>&theme=<dark|light>`**:
  1. Validates the repository slug strictly with `parseGitHubRepoSlug` (GitHub-only, zero SSRF).
  2. Fetches live HTML from `https://github.com/<owner>/<repo>` with a short TTL cache (`?refresh=1` bypasses cache).
  3. Hydrates GitHub's `<include-fragment>` Releases skeleton server-side when needed so the latest release card renders immediately.
  4. Strips external GitHub runtime scripts and CSP `<meta>` tags, adds `<base href="https://github.com/" target="_blank">`, and injects the exact extension CSS, `content.js`, and a same-origin `postMessage` bridge (`CF_SIM_CONFIG_UPDATE`, `CF_SIM_THEME_UPDATE`, `CF_SIM_IFRAME_READY`).
- **`GET /api/github-proxy?path=<allowlisted-path>`**:
  Strictly allowlists `tree/` and `releases/tag/` subpaths on `https://github.com/` so Miller Columns directory drilling and the Releases `Changelog` drawer work live inside the embedded iframe using `PARENT_ORIGIN + '/api/github-proxy?path=...'`.

---

## 5. Web App State & Solarized Theme Architecture

- **Explicit XState Finite State Machines**:
  - `src/utils/appShellMachine.ts`: Governs top-level routing (`intro` | `simulator`), active preview repository, and Solarized theme preference (`system` | `light` | `dark`) with exhaustive unit tests verifying `resolveEffectiveTheme(preference, systemIsDark)`.
  - `src/utils/liveIframeMachine.ts`: Governs iframe lifecycle (`loading` | `ready` | `error`) with zero overlapping boolean flags.
- **OS-Following Solarized Dark / Light**:
  - Pre-paint inline script in `index.html` applies `.dark` on `<html>` before first render based on `prefers-color-scheme` (or user override) to eliminate flash of wrong theme.
  - All components reference canonical Ethan Schoonover Solarized semantic CSS custom properties (`--sol-bg`, `--sol-surface`, `--sol-border`, `--sol-fg`, `--sol-fg-body`, `--sol-accent`) defined in `src/index.css`.
