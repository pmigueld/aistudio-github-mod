import type { ExtensionConfig } from './extensionLogic.ts';

export interface ParsedRepoSlug {
  owner: string;
  repo: string;
  slug: string;
}

export interface ParsedGitHubPreviewTarget extends ParsedRepoSlug {
  kind: 'repo' | 'issue' | 'pull';
  path: string;
  number?: number;
}

export interface LatestReleaseMeta {
  tag: string;
  name: string;
  publishedAt: string | null;
  relativeAge: string;
}

export interface TransformIframeOptions {
  owner: string;
  repo: string;
  targetPath?: string;
  targetSlug?: string;
  targetKind?: 'repo' | 'issue' | 'pull';
  issueNumber?: number;
  theme: 'dark' | 'light';
  extensionCss: string;
  extensionJs: string;
  initialConfig: ExtensionConfig;
  latestRelease?: LatestReleaseMeta | null;
}

const VALID_GITHUB_SEGMENT = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,98}[A-Za-z0-9])?$/;

/**
 * Strictly validates and normalizes a GitHub "owner/repo" slug (also accepts
 * a full https://github.com/owner/repo URL). Prevents SSRF and path traversal.
 */
export function parseGitHubRepoSlug(rawInput: string): ParsedRepoSlug | null {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) return null;

  let cleaned = trimmed;
  if (/^https?:\/\//i.test(cleaned)) {
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
      if (parsed.hostname.toLowerCase() !== 'github.com') return null;
      cleaned = parsed.pathname.replace(/^\/+|\/+$/g, '');
    } catch {
      return null;
    }
  } else {
    cleaned = cleaned.replace(/^\/+|\/+$/g, '');
  }

  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length < 2) return null;

  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, '');

  if (
    !VALID_GITHUB_SEGMENT.test(owner) ||
    !VALID_GITHUB_SEGMENT.test(repo) ||
    owner === '.' ||
    owner === '..' ||
    repo === '.' ||
    repo === '..' ||
    owner.includes('..') ||
    repo.includes('..')
  ) {
    return null;
  }

  return { owner, repo, slug: `${owner}/${repo}` };
}

/**
 * Strictly validates and normalizes a GitHub preview target:
 *   - Repository: "owner/repo" or "https://github.com/owner/repo"
 *   - Issue:      "owner/repo/issues/123" or "https://github.com/owner/repo/issues/123"
 *   - PR:         "owner/repo/pull/456" or "https://github.com/owner/repo/pull/456"
 * Prevents SSRF, path traversal, and arbitrary host/path injection.
 */
export function parseGitHubPreviewTarget(rawInput: string): ParsedGitHubPreviewTarget | null {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) return null;

  let cleaned = trimmed;
  if (/^https?:\/\//i.test(cleaned)) {
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
      if (parsed.hostname.toLowerCase() !== 'github.com') return null;
      cleaned = parsed.pathname.replace(/^\/+|\/+$/g, '');
    } catch {
      return null;
    }
  } else {
    if (cleaned.includes('?') || cleaned.includes('#')) return null;
    cleaned = cleaned.replace(/^\/+|\/+$/g, '');
  }

  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length < 2) return null;

  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, '');

  if (
    !VALID_GITHUB_SEGMENT.test(owner) ||
    !VALID_GITHUB_SEGMENT.test(repo) ||
    owner === '.' ||
    owner === '..' ||
    repo === '.' ||
    repo === '..' ||
    owner.includes('..') ||
    repo.includes('..')
  ) {
    return null;
  }

  if (parts.length >= 4 && (parts[2] === 'issues' || parts[2] === 'pull') && /^\d+$/.test(parts[3])) {
    const num = Number(parts[3]);
    if (!Number.isSafeInteger(num) || num <= 0) return null;
    const section = parts[2];
    const kind: 'issue' | 'pull' = section === 'issues' ? 'issue' : 'pull';
    const slug = `${owner}/${repo}/${section}/${num}`;
    return {
      owner,
      repo,
      slug,
      kind,
      number: num,
      path: `/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${section}/${num}`,
    };
  }

  return {
    owner,
    repo,
    slug: `${owner}/${repo}`,
    kind: 'repo',
    path: `/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
  };
}

/**
 * Strictly allowlists subresource paths proxied for in-iframe Miller Columns
 * directory navigation, quick file preview modal, and inline Releases changelog preview.
 */
export function validateGitHubSubresourcePath(rawPath: string): string | null {
  const trimmed = (rawPath || '').trim();
  if (!trimmed.startsWith('/')) return null;
  if (trimmed.includes('..') || trimmed.includes('\\') || trimmed.includes('//')) return null;
  if (/[\r\n\0\s]/.test(trimmed)) return null;
  if (trimmed.includes('?') || trimmed.includes('#')) return null;

  const match = trimmed.match(
    /^\/([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+)\/(tree|blob|releases\/tag)\/(.+)$/
  );
  if (!match) return null;

  const [, owner, repo, , tail] = match;
  if (!VALID_GITHUB_SEGMENT.test(owner) || !VALID_GITHUB_SEGMENT.test(repo)) {
    return null;
  }
  if (!tail || tail.length > 500) return null;

  return trimmed;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatRelativeAge(isoDate: string | null | undefined): string {
  if (!isoDate) return 'recently';
  const parsed = Date.parse(isoDate);
  if (Number.isNaN(parsed)) return 'recently';
  const diffMs = Math.max(0, Date.now() - parsed);
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return 'today';
  if (diffDays === 1) return 'yesterday';
  if (diffDays < 30) return `${diffDays} days ago`;
  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths === 1) return 'last month';
  if (diffMonths < 12) return `${diffMonths} months ago`;
  const diffYears = Math.floor(diffDays / 365);
  return diffYears === 1 ? 'last year' : `${diffYears} years ago`;
}

/**
 * Strips executable <script> tags (keeping inert application/json payloads like
 * react-app.embeddedData), strips CSP meta tags, and removes inline event handlers
 * so proxied GitHub HTML renders safely inside a same-origin iframe.
 */
export function sanitizeGitHubHtml(rawHtml: string): string {
  let html = rawHtml;

  // Remove any meta CSP tags and JS preload/modulepreload links from GitHub HTML
  html = html.replace(/<meta\b[^>]*http-equiv=["']?Content-Security-Policy["']?[^>]*>/gi, '');
  html = html.replace(/<link\b[^>]*rel=["']?modulepreload["']?[^>]*>/gi, '');
  html = html.replace(/<link\b[^>]*as=["']?script["']?[^>]*>/gi, '');

  // Strip executable <script> tags, preserving only passive type="application/json" data blocks
  html = html.replace(
    /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi,
    (fullMatch, attrs: string) => {
      if (/\btype\s*=\s*["']application\/json["']/i.test(attrs) && !/\bsrc\s*=/i.test(attrs)) {
        return fullMatch;
      }
      return '';
    }
  );

  // Strip inline event handler attributes (e.g. onclick=, onerror=)
  html = html.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Neutralize javascript: URLs in href/src attributes
  html = html.replace(
    /\b(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi,
    '$1=$2#$2'
  );

  return html;
}

/**
 * GitHub's 2025/2026 React SSR sends skeleton placeholders inside the Releases
 * sidebar section before client hydration. When a latest release is available,
 * replace those skeletons with authentic GitHub release card markup so the real
 * extension content script enhances Releases identically to a hydrated browser tab.
 */
export function hydrateReleasesSkeletonHtml(
  html: string,
  owner: string,
  repo: string,
  latestRelease: LatestReleaseMeta | null | undefined
): string {
  if (!latestRelease || !latestRelease.tag) return html;

  const encodedTag = latestRelease.tag
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  const tagHref = `/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases/tag/${encodedTag}`;
  const safeTag = escapeHtml(latestRelease.tag);
  const safeAge = escapeHtml(latestRelease.relativeAge || 'recently');

  const releaseCardHtml = [
    `<a href="${tagHref}" class="Link--primary d-flex no-underline" style="text-decoration:none;color:inherit;">`,
    `<svg aria-hidden="true" height="16" viewBox="0 0 16 16" version="1.1" width="16" class="octicon octicon-tag color-fg-open flex-shrink-0" fill="#3fb950"><path d="M1 7.775V2.75C1 1.784 1.784 1 2.75 1h5.025c.464 0 .91.184 1.238.513l6.25 6.25a1.75 1.75 0 0 1 0 2.474l-5.026 5.026a1.75 1.75 0 0 1-2.474 0l-6.25-6.25A1.752 1.752 0 0 1 1 7.775Zm1.5 0c0 .066.026.13.073.177l6.25 6.25a.25.25 0 0 0 .354 0l5.025-5.025a.25.25 0 0 0 0-.354l-6.25-6.25a.25.25 0 0 0-.177-.073H2.75a.25.25 0 0 0-.25.25ZM6 5a1 1 0 1 1 0 2 1 1 0 0 1 0-2Z"></path></svg>`,
    `<div style="min-width:0;flex:1 1 auto;">`,
    `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">`,
    `<span style="font-weight:600;font-size:14px;word-break:break-word;">${safeTag}</span>`,
    `<span style="font-size:12px;font-weight:500;padding:1px 7px;border-radius:999px;border:1px solid #3fb950;color:#3fb950;line-height:18px;">Latest</span>`,
    `</div>`,
    `<div style="font-size:12px;opacity:0.75;margin-top:2px;">${safeAge}</div>`,
    `</div>`,
    `</a>`,
  ].join('');

  // Replace skeleton placeholders immediately following the Releases heading
  return html.replace(
    /(<h2\b[^>]*>\s*(?:<a\b[^>]*>)?\s*<span>\s*Releases\s*<\/span>(?:<\/a>)?\s*<\/h2>)\s*(?:<div\b[^>]*data-component="SkeletonText"[^>]*><\/div>\s*)+/i,
    `$1${releaseCardHtml}`
  );
}

/**
 * Anonymous public GitHub Issue/PR HTML omits the signed-in comment textarea and shows
 * a sign-in CTA instead. Inside the Live Simulator iframe, hydrate an authentic Primer-styled
 * comment composer at the bottom of the issue timeline so the real extension content script
 * floats, drags, quotes, minimizes, and docks it identically to a signed-in GitHub tab.
 */
export function hydrateIssueComposerForPreviewHtml(
  html: string,
  owner: string,
  repo: string,
  issueNumber?: number
): string {
  if (/<textarea\b[^>]*id=["']new_comment_field["']/i.test(html) || /data-testid=["']comment-composer["']/i.test(html)) {
    return html;
  }

  const labelTarget = issueNumber ? `${escapeHtml(owner)}/${escapeHtml(repo)}#${issueNumber}` : `${escapeHtml(owner)}/${escapeHtml(repo)}`;
  const composerHtml = [
    `<section data-testid="comment-composer" id="issue-comment-box" class="cf-sim-preview-composer" style="max-width:860px;margin:20px auto 32px;border:1px solid var(--borderColor-default,#30363d);border-radius:8px;background:var(--bgColor-default,#0d1117);padding:12px;">`,
    `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;font-size:12px;color:var(--fgColor-muted,#8b949e);">`,
    `<strong style="color:var(--fgColor-default,#e6edf3);font-size:13px;">Add a comment</strong>`,
    `<span style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;">${labelTarget}</span>`,
    `</div>`,
    `<textarea id="new_comment_field" name="comment[body]" aria-label="Markdown value" placeholder="Add your comment here... (Tip: highlight any question above and click Quote)" style="width:100%;min-height:112px;padding:10px 12px;border-radius:6px;border:1px solid var(--borderColor-default,#30363d);background:var(--bgColor-inset,var(--bgColor-muted,#161b22));color:var(--fgColor-default,#e6edf3);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-size:13px;line-height:1.5;box-sizing:border-box;resize:vertical;"></textarea>`,
    `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:10px;">`,
    `<span style="font-size:11px;color:var(--fgColor-muted,#8b949e);">Markdown supported · Live preview composer</span>`,
    `<button type="button" data-variant="primary" class="btn-primary" data-testid="cf-sim-comment-submit" style="padding:5px 14px;border-radius:6px;border:1px solid rgba(240,246,252,0.1);background:#238636;color:#ffffff;font-size:12.5px;font-weight:600;cursor:pointer;">Comment</button>`,
    `</div>`,
    `</section>`,
  ].join('');

  if (/<\/main>/i.test(html)) {
    return html.replace(/<\/main>/i, `${composerHtml}</main>`);
  }
  return html.replace(/<\/body>/i, `${composerHtml}</body>`);
}

/**
 * Safely encodes inline script text so closing </script tags inside JS strings
 * can never break out of the injected <script> element.
 */
function escapeInlineScript(code: string): string {
  return code.replace(/<\/script/gi, '<\\/script');
}

/**
 * Builds the complete, ready-to-embed live GitHub HTML document with the real
 * GitHub UI Mods CSS + content script and a same-origin postMessage bridge so
 * sidebar toggles update the live GitHub DOM instantaneously.
 */
export function transformGitHubHtmlForIframe(
  rawHtml: string,
  options: TransformIframeOptions
): string {
  const {
    owner,
    repo,
    targetPath,
    targetSlug,
    targetKind = 'repo',
    issueNumber,
    theme,
    extensionCss,
    extensionJs,
    initialConfig,
    latestRelease,
  } = options;
  let html = sanitizeGitHubHtml(rawHtml);

  // Force requested GitHub color theme on <html>
  if (/data-color-mode="[^"]*"/i.test(html)) {
    html = html.replace(/data-color-mode="[^"]*"/i, `data-color-mode="${theme}"`);
  } else {
    html = html.replace(/<html\b/i, `<html data-color-mode="${theme}"`);
  }

  // Mark SSR <react-app> as hydrated so our extension mounts Miller Columns without 900ms delay
  html = html.replace(
    /<react-app\b([^>]*)>/gi,
    (_m, attrs: string) => {
      if (/\bclass="/i.test(attrs)) {
        return `<react-app${attrs.replace(/\bclass="/i, 'class="loaded ')}>`;
      }
      return `<react-app class="loaded"${attrs}>`;
    }
  );

  // Hydrate SSR Releases skeleton on repo pages, or interactive comment composer on Issue/PR pages
  if (targetKind === 'issue' || targetKind === 'pull') {
    html = hydrateIssueComposerForPreviewHtml(html, owner, repo, issueNumber);
  } else {
    html = hydrateReleasesSkeletonHtml(html, owner, repo, latestRelease);
  }

  const effectivePath = targetPath || `/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const effectiveSlug = targetSlug || `${owner}/${repo}`;
  const serializedConfig = JSON.stringify(initialConfig).replace(/</g, '\\u003c');
  const serializedRepoPath = JSON.stringify(effectivePath);
  const serializedSlug = JSON.stringify(effectiveSlug);

  const bridgeScript = `(() => {
  "use strict";
  const REPO_PATH = ${serializedRepoPath};
  const REPO_SLUG = ${serializedSlug};
  const PARENT_ORIGIN = window.location.origin;

  // Must pass absolute PARENT_ORIGIN + REPO_PATH because <base href="https://github.com/">
  // would otherwise resolve a relative path cross-origin and throw a SecurityError.
  try {
    window.history.replaceState(null, "", PARENT_ORIGIN + REPO_PATH);
  } catch (e) {}

  // Proxy relative GitHub tree & release fetches through our same-origin allowlisted endpoint
  // (Must use absolute PARENT_ORIGIN because <base href="https://github.com/"> rewrites relative URLs)
  const nativeFetch = window.fetch.bind(window);
  window.fetch = function(input, init) {
    try {
      const rawUrl = typeof input === "string" ? input : (input && input.url ? input.url : "");
      if (rawUrl && rawUrl.startsWith("/") && !rawUrl.startsWith("/api/")) {
        const cleanPath = rawUrl.split("?")[0].split("#")[0];
        const proxied = PARENT_ORIGIN + "/api/github-proxy?path=" + encodeURIComponent(cleanPath);
        return nativeFetch(proxied, init);
      }
    } catch (e) {}
    return nativeFetch(input, init);
  };

  // Live chrome.storage.sync shim synced in real time via same-origin postMessage
  let liveSettings = Object.assign({}, ${serializedConfig});
  const listeners = [];

  window.chrome = window.chrome || {};
  window.chrome.storage = {
    sync: {
      get: function(defaults, cb) {
        const merged = Object.assign({}, defaults || {}, liveSettings);
        if (typeof cb === "function") cb(merged);
        return Promise.resolve(merged);
      },
      set: function(next, cb) {
        liveSettings = Object.assign({}, liveSettings, next || {});
        if (typeof cb === "function") cb();
        return Promise.resolve();
      }
    },
    onChanged: {
      addListener: function(fn) {
        if (typeof fn === "function") listeners.push(fn);
      }
    }
  };

  window.addEventListener("message", function(event) {
    if (event.origin !== PARENT_ORIGIN) return;
    const msg = event.data;
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "CF_SIM_CONFIG_UPDATE" && msg.config && typeof msg.config === "object") {
      const prev = liveSettings;
      liveSettings = Object.assign({}, liveSettings, msg.config);
      const changes = {};
      Object.keys(liveSettings).forEach(function(k) {
        if (prev[k] !== liveSettings[k]) {
          changes[k] = { oldValue: prev[k], newValue: liveSettings[k] };
        }
      });
      if (Object.keys(changes).length > 0) {
        listeners.forEach(function(fn) {
          try { fn(changes, "sync"); } catch (e) {}
        });
      }
    } else if (msg.type === "CF_SIM_THEME_UPDATE" && (msg.theme === "dark" || msg.theme === "light")) {
      document.documentElement.setAttribute("data-color-mode", msg.theme);
    }
  });

  // Keep external links opening safely in new tabs, while letting in-page #anchors scroll smoothly
  document.addEventListener("click", function(e) {
    const anchor = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!anchor) return;
    const href = anchor.getAttribute("href") || "";
    if (href.startsWith("#")) return;
    anchor.setAttribute("target", "_blank");
    anchor.setAttribute("rel", "noopener noreferrer");
  }, true);

  function notifyReady() {
    try {
      window.parent.postMessage({ type: "CF_SIM_IFRAME_READY", repo: REPO_SLUG }, PARENT_ORIGIN);
    } catch (e) {}
  }

  if (document.readyState === "loading") {
    window.addEventListener("DOMContentLoaded", notifyReady);
  } else {
    notifyReady();
  }
  window.addEventListener("load", notifyReady);
})();`;

  const headInjection = [
    `<base href="https://github.com/" target="_blank">`,
    `<style id="cf-extension-styles">${extensionCss}</style>`,
    `<style id="cf-iframe-sim-polish">html, body { overflow-x: hidden !important; } .AppHeader, header.Header-old { position: relative !important; }</style>`,
    `<script id="cf-iframe-bridge">${escapeInlineScript(bridgeScript)}</script>`,
    `<script id="cf-extension-content">${escapeInlineScript(extensionJs)}</script>`,
  ].join('\n');

  if (/<head\b[^>]*>/i.test(html)) {
    html = html.replace(/<head\b[^>]*>/i, (match) => `${match}\n${headInjection}`);
  } else {
    html = `<!doctype html><html><head>${headInjection}</head><body>${html}</body></html>`;
  }

  return html;
}
