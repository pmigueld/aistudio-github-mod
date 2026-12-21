import React, { useEffect, useRef, useState } from 'react';
import { createActor } from 'xstate';
import {
  RotateCcw,
  Download,
  Sliders,
  Sparkles,
  Layers,
  CheckCircle2,
  ExternalLink,
} from 'lucide-react';
import {
  DEFAULT_EXTENSION_CONFIG,
  ExtensionConfig,
  buildExtensionZipEntries,
  createZipArchive,
} from './utils/extensionLogic';
import {
  createAppShellMachine,
  parseInitialAppLocation,
  parseStoredThemePreference,
  resolveEffectiveTheme,
  ThemePreference,
} from './utils/appShellMachine';
import { OPEN_SOURCE_REPO_SLUG, OPEN_SOURCE_REPO_URL } from './utils/repoConfig';
import { IntroPage } from './components/IntroPage';
import { LiveGitHubIframeSimulator } from './components/LiveGitHubIframeSimulator';
import { ThemeControl } from './components/ThemeControl';

const THEME_STORAGE_KEY = 'github-ui-mods-theme';

function readSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function readStoredThemePreference(): ThemePreference {
  try {
    return parseStoredThemePreference(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'system';
  }
}

export default function App() {
  const actorRef = useRef<ReturnType<
    typeof createActor<ReturnType<typeof createAppShellMachine>>
  > | null>(null);

  if (!actorRef.current) {
    const initialLocation = parseInitialAppLocation(
      typeof window !== 'undefined' ? window.location.search : ''
    );
    const machine = createAppShellMachine(initialLocation.initialRoute);
    actorRef.current = createActor(machine, {
      input: {
        initialRepoSlug: initialLocation.initialRepoSlug,
        initialThemePreference: readStoredThemePreference(),
        systemIsDark: readSystemPrefersDark(),
      },
    });
  }

  const [shellSnapshot, setShellSnapshot] = useState(() =>
    actorRef.current!.getSnapshot()
  );
  const [config, setConfig] = useState<ExtensionConfig>(DEFAULT_EXTENSION_CONFIG);
  const [downloadToast, setDownloadToast] = useState<string | null>(null);

  useEffect(() => {
    const actor = actorRef.current!;
    const sub = actor.subscribe((next) => {
      setShellSnapshot(next);
    });
    actor.start();
    return () => {
      sub.unsubscribe();
      actor.stop();
    };
  }, []);

  // Listen to OS prefers-color-scheme changes live
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e: MediaQueryListEvent) => {
      actorRef.current?.send({ type: 'SYSTEM_THEME_CHANGED', isDark: e.matches });
    };
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  const effectiveTheme = resolveEffectiveTheme(
    shellSnapshot.context.themePreference,
    shellSnapshot.context.systemIsDark
  );

  // Sync Solarized Dark / Light class and color-scheme on <html> + persist user choice
  useEffect(() => {
    const isDark = effectiveTheme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.style.colorScheme = effectiveTheme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, shellSnapshot.context.themePreference);
    } catch {
      // Ignore storage failures in private browsing contexts
    }
  }, [effectiveTheme, shellSnapshot.context.themePreference]);

  const isIntro = shellSnapshot.matches('intro');
  const isSimulator = shellSnapshot.matches('simulator');

  const handleToggle = (
    key: Exclude<keyof ExtensionConfig, 'customUserCss'>
  ) => {
    setConfig((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleResetDefaults = () => {
    setConfig(DEFAULT_EXTENSION_CONFIG);
  };

  const handleOpenIntro = () => {
    actorRef.current?.send({ type: 'OPEN_INTRO' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenSimulator = (repoSlug?: string) => {
    actorRef.current?.send({ type: 'OPEN_SIMULATOR', repoSlug });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleThemePreferenceChange = (preference: ThemePreference) => {
    actorRef.current?.send({ type: 'SET_THEME_PREFERENCE', preference });
  };

  const handleQuickDownloadZip = () => {
    const entries = buildExtensionZipEntries(config);
    const zipBytes = createZipArchive(entries);

    const blob = new Blob([zipBytes], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'github-ui-mods-mv3-extension.zip';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    setDownloadToast(
      `Downloaded github-ui-mods-mv3-extension.zip (${entries.map((e) => e.filename).join(', ')})`
    );
    setTimeout(() => setDownloadToast(null), 4000);
  };

  const activeFeatureCount = [
    config.prioritizeReadme,
    config.prioritizeReleases,
    config.stackedLanguages,
    config.millerColumns,
    config.floatingCommentBox,
    config.cleanRepoSidebar,
    config.repoHeaderAvatar,
    config.stickyFileHeader,
    config.compactFileRows,
    config.hideBotNoise,
    config.enableCustomUserMods,
  ].filter(Boolean).length;

  return (
    <div className="min-h-screen flex flex-col bg-[var(--sol-bg)] text-[var(--sol-fg)]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="flex items-center justify-between gap-4 md:gap-8 px-4 sm:px-6 py-3.5 border-b border-[var(--sol-border)] bg-[var(--sol-surface)]/95 backdrop-blur-xs sticky top-0 z-30">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            handleOpenIntro();
          }}
          className="text-base font-bold tracking-tight text-[var(--sol-fg)] whitespace-nowrap shrink-0"
        >
          GitHub UI Mods
        </a>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav
          aria-label="Primary navigation"
          className="flex items-center gap-4 md:gap-6 text-xs font-medium text-[var(--sol-fg-body)]"
        >
          <button
            type="button"
            data-testid="nav-overview"
            onClick={handleOpenIntro}
            className={`hover:text-[var(--sol-fg)] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isIntro ? 'text-[var(--sol-fg)] underline font-semibold' : ''
            }`}
          >
            Overview
          </button>
          <button
            type="button"
            data-testid="nav-live-simulator"
            onClick={() => handleOpenSimulator()}
            className={`hover:text-[var(--sol-fg)] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isSimulator ? 'text-[var(--sol-fg)] underline font-semibold' : ''
            }`}
          >
            Live Simulator
          </button>
          <a
            href={OPEN_SOURCE_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="nav-github-repo"
            className="hidden sm:inline-flex items-center gap-1 hover:text-[var(--sol-fg)] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            GitHub
            <ExternalLink className="w-3 h-3 opacity-75" aria-hidden="true" />
          </a>
        </nav>

        {/* Zone 3: 1 primary action button */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            data-testid="header-download-zip"
            onClick={handleQuickDownloadZip}
            className="inline-flex items-center gap-2 px-3 sm:px-3.5 py-2 text-xs font-semibold text-[var(--sol-accent-fg)] bg-[var(--sol-accent-bg)] rounded-lg hover:bg-[var(--sol-accent-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sol-accent)]"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Download Extension (.zip)</span>
            <span className="sm:hidden">Download</span>
          </button>
        </div>
      </header>

      {downloadToast && (
        <div
          role="status"
          className="bg-[var(--sol-green-bg)] border-b border-[var(--sol-green-border)] px-6 py-2 text-xs text-[var(--sol-fg)] flex items-center justify-between gap-4"
        >
          <span className="inline-flex items-center gap-2 font-mono">
            <CheckCircle2 className="w-4 h-4 text-[var(--sol-green)] shrink-0" aria-hidden="true" />
            {downloadToast} — Load unpacked in chrome://extensions
          </span>
          <button
            type="button"
            onClick={() => setDownloadToast(null)}
            className="text-[var(--sol-accent)] hover:underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {isIntro ? (
        <IntroPage
          initialRepoSlug={shellSnapshot.context.activeRepoSlug}
          onPreviewRepo={(slug) => handleOpenSimulator(slug)}
          onDownloadZip={handleQuickDownloadZip}
        />
      ) : (
        /* Live Simulator Workspace: Left Extension Popup Sidebar + Right Live GitHub Iframe */
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12">
          <aside
            aria-label="Chrome Extension Popup Controls"
            className="lg:col-span-3 xl:col-span-3 border-b lg:border-b-0 lg:border-r border-[var(--sol-border)] bg-[var(--sol-surface)]/75 p-5 space-y-6"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h1 className="text-sm font-bold text-[var(--sol-fg)] flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-[var(--sol-accent)]" aria-hidden="true" />
                  Extension Popup Controls
                </h1>
                <p className="text-xs text-[var(--sol-fg-muted)] mt-0.5 font-mono tabular-nums">
                  {activeFeatureCount} of 11 mods active · MV3
                </p>
              </div>
              <button
                type="button"
                onClick={handleResetDefaults}
                aria-label="Reset extension settings"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--sol-bg)] hover:bg-[var(--sol-surface-hover)] border border-[var(--sol-border)] text-[11px] font-medium text-[var(--sol-fg-body)] hover:text-[var(--sol-fg)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                Reset
              </button>
            </div>

            {/* Section 1: Personal UI Preferences */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--sol-fg)]">
                <Layers className="w-3.5 h-3.5 text-[var(--sol-accent)]" aria-hidden="true" />
                <span>Personal UI Preferences</span>
              </div>
              <p className="text-[11px] text-[var(--sol-fg-body)] leading-snug">
                Opinionated defaults built around personal preferences for how GitHub&apos;s UI
                should prioritize context and navigation:
              </p>

              {/* Toggle 1: Prioritize README */}
              <label
                htmlFor="toggle-prioritize-readme"
                className="flex items-start justify-between gap-3 p-3 rounded-lg bg-[var(--sol-bg)] border border-[var(--sol-border)] hover:border-[var(--sol-border-strong)] cursor-pointer transition-colors"
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-[var(--sol-fg)]">
                    Prioritize README at Top
                  </div>
                  <div className="text-[11px] text-[var(--sol-fg-body)] leading-snug">
                    Hoists <code className="text-[var(--sol-accent)]">#readme</code> above the file
                    tree at <code className="text-[var(--sol-accent)]">document_start</code>, strips{' '}
                    <code className="text-[var(--sol-accent)]">?tab=readme-ov-file</code> URL noise
                    &amp; sets 4-space README code tabs.
                  </div>
                </div>
                <input
                  id="toggle-prioritize-readme"
                  type="checkbox"
                  checked={config.prioritizeReadme}
                  onChange={() => handleToggle('prioritizeReadme')}
                  className="mt-0.5 h-4 w-4 rounded accent-[var(--sol-accent-bg)] shrink-0 cursor-pointer"
                />
              </label>

              {/* Toggle 2: Prioritize Releases Above About */}
              <label
                htmlFor="toggle-prioritize-releases"
                className="flex items-start justify-between gap-3 p-3 rounded-lg bg-[var(--sol-bg)] border border-[var(--sol-border)] hover:border-[var(--sol-border-strong)] cursor-pointer transition-colors"
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-[var(--sol-fg)]">
                    Prioritize Releases Above About
                  </div>
                  <div className="text-[11px] text-[var(--sol-fg-body)] leading-snug">
                    Moves <code className="text-[var(--sol-accent)]">Releases</code> above{' '}
                    <code className="text-[var(--sol-accent)]">About</code> with an inline{' '}
                    <code className="text-[var(--sol-accent)]">Changelog</code> drawer,{' '}
                    <code className="text-[var(--sol-accent)]">Compare</code> link &amp; inline
                    backticks.
                  </div>
                </div>
                <input
                  id="toggle-prioritize-releases"
                  type="checkbox"
                  checked={config.prioritizeReleases}
                  onChange={() => handleToggle('prioritizeReleases')}
                  className="mt-0.5 h-4 w-4 rounded accent-[var(--sol-accent-bg)] shrink-0 cursor-pointer"
                />
              </label>

              {/* Toggle 3: Stacked Language Breakdown */}
              <label
                htmlFor="toggle-stacked-languages"
                className="flex items-start justify-between gap-3 p-3 rounded-lg bg-[var(--sol-bg)] border border-[var(--sol-border)] hover:border-[var(--sol-border-strong)] cursor-pointer transition-colors"
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-[var(--sol-fg)]">
                    Stacked Language Breakdown
                  </div>
                  <div className="text-[11px] text-[var(--sol-fg-body)] leading-snug">
                    Full-width vertical language list (zero right gap, one language + tabular % per
                    line) aligned beside the file browser.
                  </div>
                </div>
                <input
                  id="toggle-stacked-languages"
                  type="checkbox"
                  checked={config.stackedLanguages}
                  onChange={() => handleToggle('stackedLanguages')}
                  className="mt-0.5 h-4 w-4 rounded accent-[var(--sol-accent-bg)] shrink-0 cursor-pointer"
                />
              </label>

              {/* Toggle 4: Miller Columns File Browser */}
              <label
                htmlFor="toggle-miller-columns"
                className="flex items-start justify-between gap-3 p-3 rounded-lg bg-[var(--sol-bg)] border border-[var(--sol-border)] hover:border-[var(--sol-border-strong)] cursor-pointer transition-colors"
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-[var(--sol-fg)]">
                    Miller Columns File Browser
                  </div>
                  <div className="text-[11px] text-[var(--sol-fg-body)] leading-snug">
                    Replaces the root file table with a 3-column Miller explorer (double-click any
                    file for a fast modal preview; in tree views, launch from the left sidebar).
                  </div>
                </div>
                <input
                  id="toggle-miller-columns"
                  type="checkbox"
                  checked={config.millerColumns}
                  onChange={() => handleToggle('millerColumns')}
                  className="mt-0.5 h-4 w-4 rounded accent-[var(--sol-accent-bg)] shrink-0 cursor-pointer"
                />
              </label>

              {/* Toggle 5: Floating Issue Comment Box */}
              <label
                htmlFor="toggle-floating-comment-box"
                className="flex items-start justify-between gap-3 p-3 rounded-lg bg-[var(--sol-bg)] border border-[var(--sol-border)] hover:border-[var(--sol-border-strong)] cursor-pointer transition-colors"
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-[var(--sol-fg)]">
                    Floating Issue Comment Box
                  </div>
                  <div className="text-[11px] text-[var(--sol-fg-body)] leading-snug">
                    Keeps the issue/PR reply box floating &amp; draggable while scrolling long
                    threads, with 1-click <code className="text-[var(--sol-accent)]">Quote</code>,
                    Minimize &amp; Dock.
                  </div>
                </div>
                <input
                  id="toggle-floating-comment-box"
                  type="checkbox"
                  checked={config.floatingCommentBox}
                  onChange={() => handleToggle('floatingCommentBox')}
                  className="mt-0.5 h-4 w-4 rounded accent-[var(--sol-accent-bg)] shrink-0 cursor-pointer"
                />
              </label>

              {/* Toggle 5: Clean Repo Sidebar & Footer */}
              <label
                htmlFor="toggle-clean-sidebar"
                className="flex items-start justify-between gap-3 p-3 rounded-lg bg-[var(--sol-bg)] border border-[var(--sol-border)] hover:border-[var(--sol-border-strong)] cursor-pointer transition-colors"
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-[var(--sol-fg)]">
                    Clean Repo Sidebar &amp; Footer
                  </div>
                  <div className="text-[11px] text-[var(--sol-fg-body)] leading-snug">
                    Hides redundant <code className="text-[var(--sol-accent)]">Readme</code>/empty
                    sidebar clutter on the repo front page, parses inline backticks &amp; dims the
                    footer until hover.
                  </div>
                </div>
                <input
                  id="toggle-clean-sidebar"
                  type="checkbox"
                  checked={config.cleanRepoSidebar}
                  onChange={() => handleToggle('cleanRepoSidebar')}
                  className="mt-0.5 h-4 w-4 rounded accent-[var(--sol-accent-bg)] shrink-0 cursor-pointer"
                />
              </label>

              {/* Toggle 6: Repo Header Owner Avatar */}
              <label
                htmlFor="toggle-repo-avatar"
                className="flex items-start justify-between gap-3 p-3 rounded-lg bg-[var(--sol-bg)] border border-[var(--sol-border)] hover:border-[var(--sol-border-strong)] cursor-pointer transition-colors"
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-[var(--sol-fg)]">
                    Repo Header Owner Avatar
                  </div>
                  <div className="text-[11px] text-[var(--sol-fg-body)] leading-snug">
                    Displays the owner or organization avatar beside the repository owner name on
                    the front page.
                  </div>
                </div>
                <input
                  id="toggle-repo-avatar"
                  type="checkbox"
                  checked={config.repoHeaderAvatar}
                  onChange={() => handleToggle('repoHeaderAvatar')}
                  className="mt-0.5 h-4 w-4 rounded accent-[var(--sol-accent-bg)] shrink-0 cursor-pointer"
                />
              </label>

              {/* Toggle 7: Sticky Headers & Sidebar */}
              <label
                htmlFor="toggle-sticky-header"
                className="flex items-start justify-between gap-3 p-3 rounded-lg bg-[var(--sol-bg)] border border-[var(--sol-border)] hover:border-[var(--sol-border-strong)] cursor-pointer transition-colors"
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-[var(--sol-fg)]">
                    Sticky Headers &amp; Sidebar
                  </div>
                  <div className="text-[11px] text-[var(--sol-fg-body)] leading-snug">
                    Pins <code className="text-[var(--sol-accent)]">.file-header</code> while
                    scrolling and makes the repo front-page sidebar sticky when it fits the
                    viewport.
                  </div>
                </div>
                <input
                  id="toggle-sticky-header"
                  type="checkbox"
                  checked={config.stickyFileHeader}
                  onChange={() => handleToggle('stickyFileHeader')}
                  className="mt-0.5 h-4 w-4 rounded accent-[var(--sol-accent-bg)] shrink-0 cursor-pointer"
                />
              </label>

              {/* Toggle 8: Compact File Browser Rows */}
              <label
                htmlFor="toggle-compact-rows"
                className="flex items-start justify-between gap-3 p-3 rounded-lg bg-[var(--sol-bg)] border border-[var(--sol-border)] hover:border-[var(--sol-border-strong)] cursor-pointer transition-colors"
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-[var(--sol-fg)]">
                    Compact File Browser Rows
                  </div>
                  <div className="text-[11px] text-[var(--sol-fg-body)] leading-snug">
                    Reduces vertical padding and font size in Miller Columns and file tables so more
                    entries fit without scrolling.
                  </div>
                </div>
                <input
                  id="toggle-compact-rows"
                  type="checkbox"
                  checked={config.compactFileRows}
                  onChange={() => handleToggle('compactFileRows')}
                  className="mt-0.5 h-4 w-4 rounded accent-[var(--sol-accent-bg)] shrink-0 cursor-pointer"
                />
              </label>

              {/* Toggle 9: Hide Bot & Reaction Noise */}
              <label
                htmlFor="toggle-hide-bots"
                className="flex items-start justify-between gap-3 p-3 rounded-lg bg-[var(--sol-bg)] border border-[var(--sol-border)] hover:border-[var(--sol-border-strong)] cursor-pointer transition-colors"
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-[var(--sol-fg)]">
                    Hide Bot &amp; Reaction Noise
                  </div>
                  <div className="text-[11px] text-[var(--sol-fg-body)] leading-snug">
                    Collapses automated bot comments (
                    <code className="text-[var(--sol-accent)]">.TimelineItem[data-bot-comment]</code>
                    ) in PR and issue timelines.
                  </div>
                </div>
                <input
                  id="toggle-hide-bots"
                  type="checkbox"
                  checked={config.hideBotNoise}
                  onChange={() => handleToggle('hideBotNoise')}
                  className="mt-0.5 h-4 w-4 rounded accent-[var(--sol-accent-bg)] shrink-0 cursor-pointer"
                />
              </label>
            </div>

            {/* Section 2: Open-Source User Customizations */}
            <div className="space-y-2.5 pt-3 border-t border-[var(--sol-border)]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--sol-fg)]">
                  <Sparkles className="w-3.5 h-3.5 text-[var(--sol-yellow)]" aria-hidden="true" />
                  <span>Your Custom Mods</span>
                </div>
                <span className="text-[11px] font-mono text-[var(--sol-cyan)]">
                  Open Source
                </span>
              </div>
              <p className="text-[11px] text-[var(--sol-fg-body)] leading-snug">
                Add custom CSS rules below to preview live and bundle inside your downloaded{' '}
                <code className="text-[var(--sol-accent)]">.zip</code>, or fork the repo to register{' '}
                <code className="text-[var(--sol-accent)]">registerCustomDomMod()</code> hooks.
              </p>

              <label
                htmlFor="toggle-custom-user-mods"
                className="flex items-start justify-between gap-3 p-2.5 rounded-lg bg-[var(--sol-bg)] border border-[var(--sol-border)] hover:border-[var(--sol-border-strong)] cursor-pointer transition-colors"
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-medium text-[var(--sol-fg)]">
                    Enable Custom User Mods
                  </div>
                  <div className="text-[11px] text-[var(--sol-fg-body)] leading-snug">
                    Injects your custom CSS &amp; runs registered{' '}
                    <code className="text-[var(--sol-accent)]">USER_CUSTOM_DOM_MODS</code> on
                    GitHub.
                  </div>
                </div>
                <input
                  id="toggle-custom-user-mods"
                  type="checkbox"
                  checked={config.enableCustomUserMods}
                  onChange={() => handleToggle('enableCustomUserMods')}
                  className="mt-0.5 h-4 w-4 rounded accent-[var(--sol-accent-bg)] shrink-0 cursor-pointer"
                />
              </label>

              <div className="p-2.5 rounded-lg bg-[var(--sol-bg)] border border-[var(--sol-border)] space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="custom-user-css-editor"
                    className="text-[11px] font-semibold text-[var(--sol-fg)]"
                  >
                    Custom User CSS
                  </label>
                  <span className="text-[10px] font-mono text-[var(--sol-fg-muted)]">
                    chrome.storage.sync
                  </span>
                </div>

                <textarea
                  id="custom-user-css-editor"
                  data-testid="custom-user-css-editor"
                  rows={4}
                  spellCheck={false}
                  value={config.customUserCss}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      customUserCss: e.target.value,
                    }))
                  }
                  placeholder="/* Write your own GitHub UI CSS rules here */"
                  className="w-full p-2 rounded bg-[var(--sol-surface-alt)] border border-[var(--sol-border)] text-[11px] font-mono text-[var(--sol-fg)] focus:outline-none focus:border-[var(--sol-accent)] leading-relaxed resize-y"
                />
              </div>
            </div>
          </aside>

          {/* Right Main Viewport */}
          <main className="lg:col-span-9 xl:col-span-9 p-5 md:p-6 space-y-5 overflow-x-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--sol-border)] pb-4">
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-[var(--sol-fg)] tracking-tight">
                  Live GitHub Simulator
                </h2>
                <p className="text-xs text-[var(--sol-fg-body)] mt-0.5">
                  Real public GitHub HTML with the extension CSS &amp; JS injected — toggles on the
                  left update live.
                </p>
              </div>

              <div className="shrink-0">
                <ThemeControl
                  preference={shellSnapshot.context.themePreference}
                  onChange={handleThemePreferenceChange}
                />
              </div>
            </div>

            <LiveGitHubIframeSimulator
              config={config}
              repoSlug={shellSnapshot.context.activeRepoSlug}
              onRepoSlugChange={(slug) =>
                actorRef.current?.send({ type: 'OPEN_SIMULATOR', repoSlug: slug })
              }
              defaultTheme={effectiveTheme}
            />
          </main>
        </div>
      )}

      {/* Quiet Footer */}
      <footer className="border-t border-[var(--sol-border)] bg-[var(--sol-surface)]/70">
        <div className="max-w-6xl mx-auto px-6 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[var(--sol-fg-muted)]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-semibold text-[var(--sol-fg)]">GitHub UI Mods</span>
            <span aria-hidden="true">·</span>
            <span>MIT License</span>
            <span aria-hidden="true">·</span>
            <a
              href={OPEN_SOURCE_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--sol-accent)] hover:underline underline-offset-4"
            >
              {OPEN_SOURCE_REPO_SLUG}
            </a>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[var(--sol-fg-muted)]">Solarized theme</span>
            <ThemeControl
              preference={shellSnapshot.context.themePreference}
              onChange={handleThemePreferenceChange}
            />
          </div>
        </div>
      </footer>
    </div>
  );
}
