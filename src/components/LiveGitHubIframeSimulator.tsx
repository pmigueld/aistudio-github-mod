import React, { useEffect, useRef, useState } from 'react';
import { createActor } from 'xstate';
import {
  Globe,
  RefreshCw,
  ExternalLink,
  Moon,
  Sun,
  AlertCircle,
  Loader2,
  Search,
} from 'lucide-react';
import { ExtensionConfig } from '../utils/extensionLogic';
import { parseGitHubPreviewTarget } from '../utils/githubFrameProxy';
import {
  liveIframeMachine,
  GitHubIframeTheme,
} from '../utils/liveIframeMachine';
import { FEATURED_PREVIEW_REPOS } from '../utils/repoConfig';

interface LiveGitHubIframeSimulatorProps {
  config: ExtensionConfig;
  repoSlug: string;
  onRepoSlugChange?: (slug: string) => void;
  defaultTheme: GitHubIframeTheme;
}

export const LiveGitHubIframeSimulator: React.FC<
  LiveGitHubIframeSimulatorProps
> = ({ config, repoSlug: propRepoSlug, onRepoSlugChange, defaultTheme }) => {
  const actorRef = useRef<ReturnType<typeof createActor<typeof liveIframeMachine>> | null>(
    null
  );
  if (!actorRef.current) {
    actorRef.current = createActor(liveIframeMachine, {
      input: { initialRepoSlug: propRepoSlug, initialTheme: defaultTheme },
    });
  }

  const [snapshot, setSnapshot] = useState(() => actorRef.current!.getSnapshot());
  const [repoInput, setRepoInput] = useState<string>(propRepoSlug);
  const [inputError, setInputError] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const latestConfigRef = useRef<ExtensionConfig>(config);
  const latestThemeRef = useRef<GitHubIframeTheme>(snapshot.context.theme);

  latestConfigRef.current = config;
  latestThemeRef.current = snapshot.context.theme;

  useEffect(() => {
    const actor = actorRef.current!;
    const sub = actor.subscribe((next) => {
      setSnapshot(next);
    });
    actor.start();
    return () => {
      sub.unsubscribe();
      actor.stop();
    };
  }, []);

  // Sync external repoSlug navigation (e.g., coming from Intro page)
  useEffect(() => {
    const currentSlug = actorRef.current?.getSnapshot().context.repoSlug;
    if (propRepoSlug && currentSlug && propRepoSlug !== currentSlug) {
      setRepoInput(propRepoSlug);
      setInputError(null);
      actorRef.current?.send({ type: 'LOAD_REPO', repoSlug: propRepoSlug });
    }
  }, [propRepoSlug]);

  // Follow the web app's effective Solarized theme (OS or user override) automatically
  useEffect(() => {
    actorRef.current?.send({ type: 'SET_THEME', theme: defaultTheme });
    const win = iframeRef.current?.contentWindow;
    if (win) {
      try {
        win.postMessage(
          { type: 'CF_SIM_THEME_UPDATE', theme: defaultTheme },
          window.location.origin
        );
      } catch {
        // Ignore transient navigation errors
      }
    }
  }, [defaultTheme]);

  const postConfigToIframe = (nextConfig: ExtensionConfig, nextTheme: GitHubIframeTheme) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(
        { type: 'CF_SIM_CONFIG_UPDATE', config: nextConfig },
        window.location.origin
      );
      win.postMessage(
        { type: 'CF_SIM_THEME_UPDATE', theme: nextTheme },
        window.location.origin
      );
    } catch {
      // Ignore transient cross-navigation postMessage errors
    }
  };

  // Listen for explicit ready/error signals from our same-origin iframe bridge
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.source !== iframeRef.current?.contentWindow) return;
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'CF_SIM_IFRAME_READY') {
        actorRef.current?.send({ type: 'IFRAME_READY' });
        postConfigToIframe(latestConfigRef.current, latestThemeRef.current);
      } else if (msg.type === 'CF_SIM_IFRAME_ERROR') {
        actorRef.current?.send({
          type: 'IFRAME_ERROR',
          message:
            typeof msg.message === 'string'
              ? msg.message
              : 'Unable to load live GitHub repository.',
        });
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  // Push live extension toggle & custom CSS updates instantaneously without reloading the iframe
  useEffect(() => {
    if (snapshot.matches('ready')) {
      postConfigToIframe(config, snapshot.context.theme);
    }
  }, [config, snapshot]);

  const handleSelectRepo = (slug: string) => {
    setInputError(null);
    setRepoInput(slug);
    actorRef.current?.send({ type: 'LOAD_REPO', repoSlug: slug });
    onRepoSlugChange?.(slug);
  };

  const handleSubmitRepo = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseGitHubPreviewTarget(repoInput);
    if (!parsed) {
      setInputError(
        'Enter a valid public GitHub repo or issue (e.g. owner/repo or owner/repo/issues/123).'
      );
      return;
    }
    setInputError(null);
    setRepoInput(parsed.slug);
    actorRef.current?.send({ type: 'LOAD_REPO', repoSlug: parsed.slug });
    onRepoSlugChange?.(parsed.slug);
  };

  const handleThemeSwitch = (theme: GitHubIframeTheme) => {
    actorRef.current?.send({ type: 'SET_THEME', theme });
    postConfigToIframe(config, theme);
  };

  const { repoSlug, theme, reloadKey, errorMessage } = snapshot.context;
  const iframeSrc = `/api/github-frame?repo=${encodeURIComponent(repoSlug)}&theme=${theme}${
    reloadKey > 0 ? `&refresh=1&v=${reloadKey}` : ''
  }`;
  const isLoading = snapshot.matches('loading');
  const isError = snapshot.matches('error');

  return (
    <div className="space-y-4">
      {/* Live Repository Selector & Theme Controls */}
      <div className="bg-[var(--sol-surface)] border border-[var(--sol-border)] rounded-xl p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <form onSubmit={handleSubmitRepo} className="flex items-center gap-2 flex-1 min-w-[240px]">
            <div className="relative flex-1 max-w-sm">
              <Search
                className="w-3.5 h-3.5 text-[var(--sol-fg-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                data-testid="live-iframe-repo-input"
                aria-label="Load live GitHub repository or issue in iframe"
                value={repoInput}
                onChange={(e) => setRepoInput(e.target.value)}
                placeholder="owner/repo or owner/repo/issues/123"
                className="w-full pl-8 pr-3 py-1.5 text-xs font-mono bg-[var(--sol-bg)] border border-[var(--sol-border-strong)] rounded-md text-[var(--sol-fg)] placeholder:text-[var(--sol-fg-muted)] focus:outline-none focus:border-[var(--sol-accent)]"
              />
            </div>
            <button
              type="submit"
              data-testid="live-iframe-load-btn"
              className="px-3 py-1.5 rounded-md text-xs font-semibold bg-[var(--sol-accent-bg)] hover:bg-[var(--sol-accent-hover)] text-[var(--sol-accent-fg)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Load Live
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div
              className="inline-flex items-center rounded-md border border-[var(--sol-border)] bg-[var(--sol-bg)] p-0.5"
              role="group"
              aria-label="GitHub preview theme"
            >
              <button
                type="button"
                data-testid="live-iframe-theme-dark"
                onClick={() => handleThemeSwitch('dark')}
                aria-pressed={theme === 'dark'}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  theme === 'dark'
                    ? 'bg-[var(--sol-surface)] text-[var(--sol-fg)]'
                    : 'text-[var(--sol-fg-muted)] hover:text-[var(--sol-fg)]'
                }`}
              >
                <Moon className="w-3 h-3" aria-hidden="true" />
                Dark
              </button>
              <button
                type="button"
                data-testid="live-iframe-theme-light"
                onClick={() => handleThemeSwitch('light')}
                aria-pressed={theme === 'light'}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  theme === 'light'
                    ? 'bg-[var(--sol-surface)] text-[var(--sol-fg)]'
                    : 'text-[var(--sol-fg-muted)] hover:text-[var(--sol-fg)]'
                }`}
              >
                <Sun className="w-3 h-3" aria-hidden="true" />
                Light
              </button>
            </div>

            <button
              type="button"
              data-testid="live-iframe-reload-btn"
              onClick={() => actorRef.current?.send({ type: 'RELOAD' })}
              title="Fetch fresh live HTML from GitHub"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-[var(--sol-bg)] hover:bg-[var(--sol-surface-hover)] text-[var(--sol-fg)] border border-[var(--sol-border)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh
            </button>

            <a
              href={`https://github.com/${repoSlug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-[var(--sol-bg)] hover:bg-[var(--sol-surface-hover)] text-[var(--sol-accent)] border border-[var(--sol-border)] transition-colors whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              GitHub
            </a>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-2 border-t border-[var(--sol-border)]/70 text-xs">
          <span className="inline-flex items-center gap-1.5 text-[var(--sol-fg-muted)]">
            <Globe className="w-3.5 h-3.5 text-[var(--sol-accent)]" aria-hidden="true" />
            Presets:
          </span>
          {FEATURED_PREVIEW_REPOS.map(({ slug, label }, idx) => {
            const isActive = repoSlug.toLowerCase() === slug.toLowerCase();
            return (
              <React.Fragment key={slug}>
                {idx > 0 && (
                  <span aria-hidden="true" className="text-[var(--sol-border-strong)]">
                    ·
                  </span>
                )}
                <button
                  type="button"
                  data-testid={`live-preset-${slug}`}
                  onClick={() => handleSelectRepo(slug)}
                  className={`font-mono transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-[var(--sol-accent)] font-semibold underline underline-offset-4'
                      : 'text-[var(--sol-fg-body)] hover:text-[var(--sol-fg)] hover:underline underline-offset-4'
                  }`}
                >
                  {label}
                </button>
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {inputError && (
        <div
          role="alert"
          className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[var(--sol-red-bg)] border border-[var(--sol-red-border)] text-xs text-[var(--sol-red)]"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{inputError}</span>
        </div>
      )}

      {/* Embedded Same-Origin Live GitHub Iframe Viewport */}
      <div
        className={`relative rounded-xl border border-[var(--sol-border)] overflow-hidden ${
          theme === 'light' ? 'bg-white' : 'bg-[#0d1117]'
        }`}
      >
        {/* Browser Chrome Bar */}
        <div className="flex items-center justify-between gap-3 px-4 py-2 bg-[var(--sol-surface)] border-b border-[var(--sol-border)] text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--sol-fg)] truncate">
              https://github.com/{repoSlug}
            </span>
          </div>
          <span className="text-[11px] text-[var(--sol-fg-muted)] whitespace-nowrap shrink-0">
            Live GitHub DOM · Real Extension CSS &amp; JS Injected
          </span>
        </div>

        {/* Explicit Loading Overlay */}
        {isLoading && (
          <div
            data-testid="live-iframe-loading"
            className="absolute inset-x-0 bottom-0 top-[37px] z-20 flex flex-col items-center justify-center gap-2.5 bg-[var(--sol-bg)]/90 backdrop-blur-xs text-[var(--sol-fg-body)]"
          >
            <Loader2 className="w-6 h-6 animate-spin text-[var(--sol-accent)]" aria-hidden="true" />
            <div className="text-xs font-medium">
              Fetching live GitHub HTML for{' '}
              <span className="font-mono text-[var(--sol-fg)]">{repoSlug}</span>…
            </div>
          </div>
        )}

        {/* Explicit Error Overlay */}
        {isError && (
          <div
            data-testid="live-iframe-error"
            role="alert"
            className="absolute inset-x-0 bottom-0 top-[37px] z-20 flex flex-col items-center justify-center gap-3 bg-[var(--sol-bg)]/95 p-6 text-center"
          >
            <AlertCircle className="w-7 h-7 text-[var(--sol-red)]" aria-hidden="true" />
            <div className="text-sm font-semibold text-[var(--sol-fg)]">
              Could not load live GitHub preview
            </div>
            <p className="text-xs text-[var(--sol-fg-body)] max-w-md">
              {errorMessage || 'GitHub returned an error or the repository may be private.'}
            </p>
            <button
              type="button"
              onClick={() => actorRef.current?.send({ type: 'RELOAD' })}
              className="px-3.5 py-1.5 rounded-md text-xs font-semibold bg-[var(--sol-accent-bg)] hover:bg-[var(--sol-accent-hover)] text-[var(--sol-accent-fg)] cursor-pointer"
            >
              Try Again
            </button>
          </div>
        )}

        <iframe
          ref={iframeRef}
          key={`${repoSlug}-${reloadKey}`}
          data-testid="live-github-iframe"
          title={`Live GitHub preview of ${repoSlug} with GitHub UI Mods injected`}
          src={iframeSrc}
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          className={`w-full h-[calc(100vh-305px)] min-h-[540px] max-h-[840px] border-0 block ${
            theme === 'light' ? 'bg-white' : 'bg-[#0d1117]'
          }`}
        />
      </div>
    </div>
  );
};
