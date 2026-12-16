import React, { useState } from 'react';
import {
  ArrowRight,
  AlertCircle,
  Download,
  ExternalLink,
  Search,
} from 'lucide-react';
import { parseGitHubPreviewTarget } from '../utils/githubFrameProxy';
import {
  DEFAULT_PREVIEW_REPO,
  FEATURED_PREVIEW_REPOS,
  OPEN_SOURCE_REPO_SLUG,
  OPEN_SOURCE_REPO_URL,
} from '../utils/repoConfig';

interface IntroPageProps {
  initialRepoSlug: string;
  onPreviewRepo: (slug: string) => void;
  onDownloadZip: () => void;
}

export const IntroPage: React.FC<IntroPageProps> = ({
  initialRepoSlug,
  onPreviewRepo,
  onDownloadZip,
}) => {
  const [repoInput, setRepoInput] = useState<string>(initialRepoSlug || DEFAULT_PREVIEW_REPO);
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseGitHubPreviewTarget(repoInput);
    if (!parsed) {
      setValidationError(
        'Enter a public GitHub repo or issue such as owner/repo or owner/repo/issues/123.'
      );
      return;
    }
    setValidationError(null);
    onPreviewRepo(parsed.slug);
  };

  return (
    <main className="flex-1">
      {/* Hero Section */}
      <section className="max-w-6xl mx-auto px-6 pt-12 pb-16 md:pt-16 md:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          {/* Hero Proposition + Live Repo Form */}
          <div className="lg:col-span-7 flex flex-col justify-between space-y-8">
            <div className="space-y-5">
              <p className="text-xs font-medium text-[var(--sol-fg-muted)] flex flex-wrap items-center gap-2">
                <span>Chrome Manifest V3</span>
                <span aria-hidden="true">·</span>
                <span>Zero-reflow document_start</span>
                <span aria-hidden="true">·</span>
                <span>MIT Open Source</span>
              </p>

              <h1
                className="font-bold tracking-tight text-[var(--sol-fg)] leading-[1.12]"
                style={{
                  fontSize: 'clamp(2.25rem, 3.8vw, 3.35rem)',
                  textWrap: 'balance',
                }}
              >
                Read the README first. Navigate GitHub without the clutter.
              </h1>

              <p className="text-base text-[var(--sol-fg-body)] leading-relaxed max-w-2xl">
                Built around personal preferences for GitHub repository pages — hoisting{' '}
                <code className="text-[0.9em] text-[var(--sol-accent)]">README.md</code> above the
                file table, elevating Releases above About, and replacing flat directory lists with
                3-column Miller browsing. Open source so you can plug in your own CSS and DOM mods.
              </p>
            </div>

            {/* Dominant Interactive Anchor: Live GitHub Preview Launcher */}
            <div className="rounded-xl border border-[var(--sol-border)] bg-[var(--sol-surface)] p-5 space-y-4">
              <div className="space-y-1">
                <label
                  htmlFor="intro-repo-input"
                  className="block text-sm font-semibold text-[var(--sol-fg)]"
                >
                  Preview any public GitHub repository or issue live
                </label>
                <p className="text-xs text-[var(--sol-fg-body)]">
                  Loads real GitHub HTML in an embedded iframe with the actual extension CSS and JS injected.
                </p>
              </div>

              <form
                onSubmit={handleSubmit}
                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
                noValidate
              >
                <div className="relative flex-1">
                  <Search
                    className="w-4 h-4 text-[var(--sol-fg-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="intro-repo-input"
                    data-testid="intro-repo-input"
                    type="text"
                    value={repoInput}
                    onChange={(e) => {
                      setRepoInput(e.target.value);
                      if (validationError) setValidationError(null);
                    }}
                    placeholder="owner/repo or owner/repo/issues/123"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm font-mono rounded-lg bg-[var(--sol-bg)] border border-[var(--sol-border-strong)] text-[var(--sol-fg)] placeholder:text-[var(--sol-fg-muted)] focus:outline-none focus:border-[var(--sol-accent)] transition-colors"
                  />
                </div>
                <button
                  type="submit"
                  data-testid="intro-preview-btn"
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-[var(--sol-accent-bg)] hover:bg-[var(--sol-accent-hover)] text-[var(--sol-accent-fg)] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sol-accent)]"
                >
                  Preview Live
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </form>

              {validationError && (
                <div
                  role="alert"
                  data-testid="intro-repo-error"
                  className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[var(--sol-red-bg)] border border-[var(--sol-red-border)] text-xs text-[var(--sol-red)]"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{validationError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-xs">
                <span className="text-[var(--sol-fg-muted)]">Try live:</span>
                {FEATURED_PREVIEW_REPOS.map((preset) => (
                  <button
                    key={preset.slug}
                    type="button"
                    data-testid={`intro-preset-${preset.slug}`}
                    onClick={() => onPreviewRepo(preset.slug)}
                    className="font-mono text-[var(--sol-accent)] hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: Architectural Layout Blueprint (Solarized Schematic) */}
          <div className="lg:col-span-5 flex flex-col rounded-xl border border-[var(--sol-border)] bg-[var(--sol-surface)] p-5 justify-between">
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--sol-border)] pb-3">
                <span className="text-xs font-semibold text-[var(--sol-fg)]">
                  Reordered Repository Layout
                </span>
                <span className="text-xs font-mono text-[var(--sol-fg-muted)]">
                  document_start
                </span>
              </div>

              {/* Schematic Header Row */}
              <div className="rounded-lg border border-[var(--sol-border)] bg-[var(--sol-bg)] p-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-5 h-5 rounded bg-[var(--sol-accent-soft)] border border-[var(--sol-border)] shrink-0" aria-hidden="true" />
                  <span className="text-xs font-mono text-[var(--sol-fg)] truncate">
                    owner / repository
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] font-mono shrink-0">
                  <span className="text-[var(--sol-fg-muted)]">Forks</span>
                  <span aria-hidden="true" className="text-[var(--sol-border-strong)]">/</span>
                  <span className="text-[var(--sol-fg-muted)]">Star</span>
                  <span aria-hidden="true" className="text-[var(--sol-border-strong)]">/</span>
                  <span className="text-[var(--sol-green)] font-semibold">Code</span>
                </div>
              </div>

              {/* Schematic Two-Column Repo Body */}
              <div className="grid grid-cols-12 gap-3 flex-1">
                {/* Main 8-col Stack */}
                <div className="col-span-8 flex flex-col gap-3">
                  <div className="rounded-lg border border-[var(--sol-accent)]/45 bg-[var(--sol-bg)] p-3.5 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="font-semibold text-[var(--sol-accent)]">
                        1. README.md
                      </span>
                      <span className="text-[var(--sol-fg-muted)]">order: -10</span>
                    </div>
                    <p className="text-xs text-[var(--sol-fg-body)] leading-relaxed">
                      Context, setup, and architecture appear immediately above the fold — with 4-space code tabs and clean URLs.
                    </p>
                  </div>

                  <div className="rounded-lg border border-[var(--sol-border)] bg-[var(--sol-bg)] p-3.5 space-y-2.5 flex-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                      <span className="font-semibold text-[var(--sol-fg)] whitespace-nowrap">
                        2. Miller Columns
                      </span>
                      <span className="text-[var(--sol-fg-muted)] whitespace-nowrap">
                        3-column browse
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 font-mono text-[10px] text-[var(--sol-fg-body)]">
                      <div className="rounded border border-[var(--sol-border)] p-2 bg-[var(--sol-surface-alt)] space-y-1 min-w-0">
                        <div className="text-[var(--sol-accent)] font-semibold truncate">src/</div>
                        <div className="truncate">docs/</div>
                        <div className="truncate">ext/</div>
                      </div>
                      <div className="rounded border border-[var(--sol-border)] p-2 bg-[var(--sol-surface-alt)] space-y-1 min-w-0">
                        <div className="text-[var(--sol-accent)] font-semibold truncate">utils/</div>
                        <div className="truncate">ui/</div>
                        <div className="truncate">App.tsx</div>
                      </div>
                      <div className="rounded border border-[var(--sol-border)] p-2 bg-[var(--sol-surface-alt)] space-y-1 min-w-0">
                        <div className="text-[var(--sol-fg)] truncate">index.ts</div>
                        <div className="truncate">proxy.ts</div>
                        <div className="truncate">theme.css</div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Sidebar 4-col Stack */}
                <div className="col-span-4 flex flex-col gap-3">
                  <div className="rounded-lg border border-[var(--sol-cyan)]/50 bg-[var(--sol-bg)] p-3 space-y-1.5">
                    <div className="text-[11px] font-mono font-semibold text-[var(--sol-cyan)]">
                      Releases
                    </div>
                    <div className="text-[11px] font-mono text-[var(--sol-fg)]">v2.4.0</div>
                    <div className="text-[10px] text-[var(--sol-fg-body)] leading-snug">
                      Changelog · Compare
                    </div>
                  </div>

                  <div className="rounded-lg border border-[var(--sol-border)] bg-[var(--sol-bg)] p-3 space-y-1">
                    <div className="text-[11px] font-mono font-semibold text-[var(--sol-fg)]">
                      About
                    </div>
                    <div className="text-[10px] text-[var(--sol-fg-muted)] leading-snug">
                      Clutter trimmed, inline backticks formatted
                    </div>
                  </div>

                  <div className="rounded-lg border border-[var(--sol-border)] bg-[var(--sol-bg)] p-3 space-y-1.5 flex-1">
                    <div className="text-[11px] font-mono font-semibold text-[var(--sol-fg)]">
                      Languages
                    </div>
                    <div className="text-[10px] font-mono text-[var(--sol-fg-body)] space-y-1 tabular-nums">
                      <div className="flex justify-between">
                        <span>TypeScript</span>
                        <span>78.4%</span>
                      </div>
                      <div className="flex justify-between">
                        <span>CSS</span>
                        <span>15.2%</span>
                      </div>
                      <div className="flex justify-between">
                        <span>HTML</span>
                        <span>6.4%</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-4 mt-4 border-t border-[var(--sol-border)] flex items-center justify-between text-xs text-[var(--sol-fg-muted)]">
              <span>Toggle any mod live in the simulator</span>
              <span className="font-mono tabular-nums">11 toggles</span>
            </div>
          </div>
        </div>
      </section>

      {/* Editorial Feature Breakdown */}
      <section className="border-t border-[var(--sol-border)] bg-[var(--sol-surface)]/55">
        <div className="max-w-6xl mx-auto px-6 py-16 space-y-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-[var(--sol-fg)]">
                Opinionated defaults, open for your own tweaks
              </h2>
              <p className="text-sm text-[var(--sol-fg-body)] leading-relaxed">
                Every modification runs via lightweight CSS ordering and targeted DOM hooks with zero background service worker overhead.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onPreviewRepo(DEFAULT_PREVIEW_REPO)}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--sol-accent)] hover:underline underline-offset-4 cursor-pointer whitespace-nowrap shrink-0"
            >
              Open Live Simulator
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Asymmetric Bento Grid */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
            <article className="md:col-span-7 rounded-xl border border-[var(--sol-border)] bg-[var(--sol-bg)] p-6 space-y-2.5">
              <div className="text-xs font-mono text-[var(--sol-fg-muted)]">
                01. Context First · Flexbox Ordering
              </div>
              <h3 className="text-lg font-semibold text-[var(--sol-fg)]">
                README hoisted above the file browser
              </h3>
              <p className="text-sm text-[var(--sol-fg-body)] leading-relaxed">
                Finds the lowest common ancestor between the README container and repository file table, applying <code className="text-[var(--sol-accent)]">order: -10</code> before first paint while stripping <code className="text-[var(--sol-accent)]">?tab=readme-ov-file</code> URL clutter and setting 4-space code tabs.
              </p>
            </article>

            <article className="md:col-span-5 rounded-xl border border-[var(--sol-border)] bg-[var(--sol-bg)] p-6 space-y-2.5">
              <div className="text-xs font-mono text-[var(--sol-fg-muted)]">
                02. Release Clarity · Sidebar Hoist
              </div>
              <h3 className="text-lg font-semibold text-[var(--sol-fg)]">
                Releases elevated above About
              </h3>
              <p className="text-sm text-[var(--sol-fg-body)] leading-relaxed">
                Surfaces the latest release card at the top of the right rail with a uniform 2-column action bar: an inline <code className="text-[var(--sol-accent)]">Changelog</code> drawer and a clean <code className="text-[var(--sol-accent)]">Compare</code> link.
              </p>
            </article>

            <article className="md:col-span-5 rounded-xl border border-[var(--sol-border)] bg-[var(--sol-bg)] p-6 space-y-2.5">
              <div className="text-xs font-mono text-[var(--sol-fg-muted)]">
                03. Finder-Style Navigation · Public &amp; Private Repos
              </div>
              <h3 className="text-lg font-semibold text-[var(--sol-fg)]">
                3-Column Miller Columns file browser
              </h3>
              <p className="text-sm text-[var(--sol-fg-body)] leading-relaxed">
                Single-click folders to drill across columns, double-click any file or directory to open it, and access Go to file and Add file right in the browser header.
              </p>
            </article>

            <article className="md:col-span-7 rounded-xl border border-[var(--sol-border)] bg-[var(--sol-bg)] p-6 space-y-2.5">
              <div className="text-xs font-mono text-[var(--sol-fg-muted)]">
                04. Long Issues &amp; Sidebar Polish · Floating Replies
              </div>
              <h3 className="text-lg font-semibold text-[var(--sol-fg)]">
                Floating Issue Comment Box, stacked languages &amp; cleaner chrome
              </h3>
              <p className="text-sm text-[var(--sol-fg-body)] leading-relaxed">
                Floats the GitHub issue &amp; PR comment box with drag-anywhere positioning, 1-click{' '}
                <code className="text-[var(--sol-accent)]">Quote</code>, Minimize, and Dock so you can answer long checklists without scrolling back and forth — alongside stacked languages, header Code button, and trimmed sidebar chrome.
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* Open Source & Quick Install */}
      <section className="border-t border-[var(--sol-border)]">
        <div className="max-w-6xl mx-auto px-6 py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Open Source Extensibility */}
          <div className="lg:col-span-6 space-y-4">
            <div className="text-xs font-mono text-[var(--sol-fg-muted)]">
              Open-Source Repository · MIT License
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-[var(--sol-fg)]">
              Built to be forked and extended
            </h2>
            <p className="text-sm text-[var(--sol-fg-body)] leading-relaxed">
              Add quick CSS overrides straight from the extension popup or live simulator sidebar, or register typed DOM transforms in{' '}
              <code className="text-[var(--sol-accent)]">extension/content.ts</code> when building from source.
            </p>

            <pre className="rounded-xl border border-[var(--sol-border)] bg-[var(--sol-surface)] p-4 text-xs font-mono text-[var(--sol-fg)] overflow-x-auto leading-relaxed">
{`registerCustomDomMod({
  id: 'my-repo-tweak',
  name: 'Custom Repo Tweak',
  description: 'Runs on initial load and Turbo navigation',
  run: (meta) => {
    // Customize live GitHub DOM for meta.owner / meta.repo
  },
});`}
            </pre>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <a
                href={OPEN_SOURCE_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="intro-github-repo-link"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold border border-[var(--sol-border-strong)] bg-[var(--sol-surface)] hover:bg-[var(--sol-surface-hover)] text-[var(--sol-fg)] transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[var(--sol-accent)]" aria-hidden="true" />
                View {OPEN_SOURCE_REPO_SLUG} on GitHub
              </a>
              <button
                type="button"
                onClick={onDownloadZip}
                className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--sol-accent)] hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Download MV3 .zip bundle
              </button>
            </div>
          </div>

          {/* Install Steps */}
          <div className="lg:col-span-6 rounded-xl border border-[var(--sol-border)] bg-[var(--sol-surface)] p-6 space-y-5">
            <h3 className="text-base font-semibold text-[var(--sol-fg)]">
              Install in Chrome in under a minute
            </h3>

            <ol className="space-y-3.5 text-sm text-[var(--sol-fg-body)]">
              <li className="flex gap-3">
                <span className="font-mono text-xs font-semibold text-[var(--sol-accent)] pt-0.5 tabular-nums">
                  01.
                </span>
                <span>
                  Click <strong className="text-[var(--sol-fg)]">Download Extension (.zip)</strong>{' '}
                  in the header or clone the GitHub repo and run{' '}
                  <code className="text-[var(--sol-accent)]">bun run build:ext</code>.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="font-mono text-xs font-semibold text-[var(--sol-accent)] pt-0.5 tabular-nums">
                  02.
                </span>
                <span>
                  Open <code className="text-[var(--sol-accent)]">chrome://extensions</code> and
                  enable <strong className="text-[var(--sol-fg)]">Developer mode</strong>.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="font-mono text-xs font-semibold text-[var(--sol-accent)] pt-0.5 tabular-nums">
                  03.
                </span>
                <span>
                  Select <strong className="text-[var(--sol-fg)]">Load unpacked</strong> and choose
                  the unzipped folder (or <code className="text-[var(--sol-accent)]">dist-extension/</code>).
                </span>
              </li>
            </ol>

            <div className="pt-3 border-t border-[var(--sol-border)]">
              <pre className="rounded-lg bg-[var(--sol-bg)] border border-[var(--sol-border)] p-3 text-xs font-mono text-[var(--sol-fg)] overflow-x-auto leading-relaxed">
{`bun install
bun test
bun run build:ext`}
              </pre>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
};
