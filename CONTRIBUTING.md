# Contributing to GitHub UI Mods

Thank you for your interest in contributing to **GitHub UI Mods**.

This project starts from an opinionated set of personal GitHub UI defaults — putting `README.md` first, surfacing `Releases` above `About`, and replacing flat file tables with 3-column Miller browsing — while making it straightforward for anyone to contribute bug fixes, selector updates when GitHub changes its DOM, or custom mods.

## Prerequisites

- [Bun](https://bun.sh/) `1.2+` (used for dependency management, unit testing, and extension bundling)
- Google Chrome or Chromium-based browser for loading the unpacked Manifest V3 extension

## Local Development

```bash
# 1. Install dependencies
bun install

# 2. Run the live simulator & web app locally at http://localhost:3000
bun run dev

# 3. Run the unit & formal-invariant test suite
bun test

# 4. Type-check the TypeScript codebase
bun run lint

# 5. Build the Chrome Manifest V3 extension into dist-extension/
bun run build:ext
```

To test the extension directly on `github.com`:
1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select `dist-extension/`.
3. Visit any public or private repository on GitHub.

## Adding Your Own Mod

You have two paths depending on whether your customization is personal or meant to be shared:

1. **CSS-only overrides (no fork needed)**: Paste CSS into the **Custom User CSS** field inside the extension popup (stored in `chrome.storage.sync`) or test it live in the web simulator before downloading a custom `.zip`.
2. **Typed DOM mod (`registerCustomDomMod`)**: Register a mod in `extension/content.ts` (and mirror it in `src/utils/extensionLogic.ts` so `.zip` exports and the live iframe simulator stay in sync):

```ts
registerCustomDomMod({
  id: 'my-custom-mod',
  name: 'My Custom GitHub Mod',
  description: 'Runs automatically on initial load and Turbo/PJAX navigation',
  run: (meta) => {
    // meta contains { owner, repo, branch } on repository pages
  },
});
```

## Coding Conventions

- **Keep extension and simulator in sync**: `src/utils/extensionLogic.ts` generates the downloadable `.zip` and feeds the Live GitHub Iframe Simulator (`/api/github-frame`), while `extension/` contains the standalone MV3 source built by `bun run build:ext`. Keep DOM selectors and CSS rules aligned between both.
- **Minimize implicit state**: Prefer explicit finite state machines (`xstate`) and pure helper functions over scattered boolean flags.
- **Test every fix**: Add a regression test in `src/utils/*.test.ts` (including syntax/boot checks for injected scripts) before opening a pull request.
- **Non-destructive DOM rules**: Prefer CSS ordering and `data-cf-*` attributes over removing native GitHub DOM nodes so GitHub's React hydration and Turbo navigation keep working smoothly.

## Pull Request Checklist

- [ ] `bun test` passes with new or updated tests covering your change
- [ ] `bun run lint` passes with zero TypeScript errors
- [ ] `bun run build:ext` and `bun run build` both succeed cleanly
- [ ] Verified in the Live Simulator (or unpacked on `github.com`) in both Light and Dark themes
