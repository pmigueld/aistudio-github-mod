import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildExtensionZipEntries,
  DEFAULT_EXTENSION_CONFIG,
} from './src/utils/extensionLogic.ts';
import {
  parseGitHubPreviewTarget,
  validateGitHubSubresourcePath,
  formatRelativeAge,
  sanitizeGitHubHtml,
  transformGitHubHtmlForIframe,
} from './src/utils/githubFrameProxy.ts';
import type {
  LatestReleaseMeta,
  ParsedGitHubPreviewTarget,
} from './src/utils/githubFrameProxy.ts';
import {
  MAX_NETWORK_ENVELOPE_BYTES,
  extractEmbeddedJsonFromHtml,
} from './src/utils/filePreviewLogic.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);

interface CachedGitHubPage {
  html: string;
  latestRelease: LatestReleaseMeta | null;
  fetchedAt: number;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 20;
const githubPageCache = new Map<string, CachedGitHubPage>();

const GITHUB_FETCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

/**
 * Fetches from https://github.com only, manually checking redirects so no
 * redirect can ever leave github.com (SSRF defense).
 */
async function fetchGitHubStrict(
  targetPath: string,
  acceptHeader: string,
  timeoutMs = 10000
): Promise<Response> {
  let currentUrl = new URL(targetPath, 'https://github.com');
  for (let hop = 0; hop < 3; hop++) {
    if (currentUrl.protocol !== 'https:' || currentUrl.hostname !== 'github.com') {
      throw new Error('Blocked non-GitHub redirect target');
    }
    const res = await fetch(currentUrl.toString(), {
      headers: {
        ...GITHUB_FETCH_HEADERS,
        Accept: acceptHeader,
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) return res;
      const nextUrl = new URL(location, currentUrl);
      if (nextUrl.protocol !== 'https:' || nextUrl.hostname !== 'github.com') {
        throw new Error('Blocked redirect outside github.com');
      }
      currentUrl = nextUrl;
      continue;
    }

    return res;
  }
  throw new Error('Too many GitHub redirects');
}

async function fetchLatestReleaseMeta(
  owner: string,
  repo: string
): Promise<LatestReleaseMeta | null> {
  try {
    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases/latest`;
    const res = await fetch(apiUrl, {
      headers: {
        'User-Agent': GITHUB_FETCH_HEADERS['User-Agent'],
        Accept: 'application/vnd.github+json',
      },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      tag_name?: string;
      name?: string;
      published_at?: string;
    };
    if (!data.tag_name) return null;
    return {
      tag: String(data.tag_name),
      name: String(data.name || data.tag_name),
      publishedAt: data.published_at ? String(data.published_at) : null,
      relativeAge: formatRelativeAge(data.published_at),
    };
  } catch {
    return null;
  }
}

async function getCachedGitHubTargetPage(
  target: ParsedGitHubPreviewTarget,
  forceRefresh = false
): Promise<CachedGitHubPage> {
  const key = target.slug.toLowerCase();
  const cached = githubPageCache.get(key);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached;
  }

  const [pageRes, latestRelease] = await Promise.all([
    fetchGitHubStrict(target.path, GITHUB_FETCH_HEADERS.Accept, 10000),
    target.kind === 'repo'
      ? fetchLatestReleaseMeta(target.owner, target.repo)
      : Promise.resolve(null),
  ]);

  if (!pageRes.ok) {
    throw new Error(`GitHub returned HTTP ${pageRes.status} for ${target.slug}`);
  }

  const html = await pageRes.text();
  const entry: CachedGitHubPage = {
    html,
    latestRelease,
    fetchedAt: Date.now(),
  };

  if (githubPageCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = githubPageCache.keys().next().value;
    if (oldestKey) githubPageCache.delete(oldestKey);
  }
  githubPageCache.set(key, entry);
  return entry;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  // Pre-build extension assets from the exact same generator used for the .zip download
  const extEntries = buildExtensionZipEntries(DEFAULT_EXTENSION_CONFIG);
  const extensionCss = String(
    extEntries.find((e) => e.filename === 'styles.css')?.content || ''
  );
  const extensionJs = String(
    extEntries.find((e) => e.filename === 'content.js')?.content || ''
  );

  // Route 1: Same-origin live GitHub repository / issue / PR iframe proxy with real extension injection
  app.get('/api/github-frame', async (req, res) => {
    const rawRepo = typeof req.query.repo === 'string' ? req.query.repo : '';
    const parsed = parseGitHubPreviewTarget(rawRepo);
    if (!parsed) {
      res
        .status(400)
        .json({ error: 'Invalid GitHub target. Expected "owner/repo" or "owner/repo/issues/123".' });
      return;
    }

    const theme: 'dark' | 'light' = req.query.theme === 'light' ? 'light' : 'dark';
    const forceRefresh = req.query.refresh === '1';

    try {
      const { html: rawHtml, latestRelease } = await getCachedGitHubTargetPage(
        parsed,
        forceRefresh
      );

      const transformedHtml = transformGitHubHtmlForIframe(rawHtml, {
        owner: parsed.owner,
        repo: parsed.repo,
        targetPath: parsed.path,
        targetSlug: parsed.slug,
        targetKind: parsed.kind,
        issueNumber: parsed.number,
        theme,
        extensionCss,
        extensionJs,
        initialConfig: DEFAULT_EXTENSION_CONFIG,
        latestRelease,
      });

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader(
        'Content-Security-Policy',
        [
          "default-src 'none'",
          "style-src 'unsafe-inline' https://github.githubassets.com https://github.com",
          "font-src https://github.githubassets.com data:",
          "img-src https: data:",
          "script-src 'unsafe-inline'",
          "connect-src 'self'",
          "base-uri https://github.com",
        ].join('; ')
      );
      res.status(200).send(transformedHtml);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to load live GitHub repository page.';
      const safeMsgJson = JSON.stringify(message).replace(/</g, '\\u003c');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(502).send(
        `<!doctype html><html><body style="background:#0d1117;color:#e6edf3;font-family:system-ui,sans-serif;padding:24px;"><p id="err"></p><script>const m=${safeMsgJson};document.getElementById("err").textContent=m;try{window.parent.postMessage({type:"CF_SIM_IFRAME_ERROR",message:m},window.location.origin);}catch(e){}</script></body></html>`
      );
    }
  });

  // Route 2: Strictly allowlisted subresource proxy for in-iframe Miller Columns, File Preview Modal & Changelog preview
  app.get('/api/github-proxy', async (req, res) => {
    const rawPath = typeof req.query.path === 'string' ? req.query.path : '';
    const validPath = validateGitHubSubresourcePath(rawPath);
    if (!validPath) {
      res.status(400).json({ error: 'Invalid or disallowed GitHub subresource path.' });
      return;
    }

    const isBlobPath = /^\/[^/]+\/[^/]+\/blob\//.test(validPath);
    const wantsJson =
      !isBlobPath && String(req.headers.accept || '').includes('application/json');
    try {
      const upstream = await fetchGitHubStrict(
        validPath,
        wantsJson ? 'application/json' : GITHUB_FETCH_HEADERS.Accept,
        10000
      );

      if (!upstream.ok) {
        res.status(upstream.status).json({ error: `Upstream GitHub HTTP ${upstream.status}` });
        return;
      }

      const contentLength = Number(upstream.headers.get('content-length') || '0');
      if (contentLength > MAX_NETWORK_ENVELOPE_BYTES) {
        await upstream.body?.cancel().catch(() => {});
        res.status(413).json({
          error: 'File exceeds the quick-preview size limit. Open the original view on GitHub.',
          tooLarge: true,
        });
        return;
      }

      // Stream-read with hard byte cap so oversized files never exhaust server memory
      let body = '';
      if (upstream.body) {
        const reader = upstream.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let totalBytes = 0;
        const chunks: string[] = [];
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          totalBytes += value.byteLength;
          if (totalBytes > MAX_NETWORK_ENVELOPE_BYTES) {
            await reader.cancel().catch(() => {});
            res.status(413).json({
              error: 'File exceeds the quick-preview size limit. Open the original view on GitHub.',
              tooLarge: true,
            });
            return;
          }
          chunks.push(decoder.decode(value, { stream: true }));
        }
        chunks.push(decoder.decode());
        body = chunks.join('');
      } else {
        body = await upstream.text();
      }

      const contentType = upstream.headers.get('content-type') || '';
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'no-referrer');

      if (contentType.includes('application/json')) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.status(200).send(body);
        return;
      }

      // For /blob/ previews, extract only the passive react-app.embeddedData JSON when present
      // to keep payload small and avoid shipping 300KB+ of redundant GitHub page chrome to the iframe.
      if (isBlobPath) {
        const embedded = extractEmbeddedJsonFromHtml(body);
        if (embedded) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.status(200).send(JSON.stringify(embedded));
          return;
        }
      }

      // Sanitize HTML responses (used by inline Changelog preview and Miller table fallback)
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.status(200).send(sanitizeGitHubHtml(body));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to fetch GitHub subresource.';
      res.status(502).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GitHub UI Mods server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
