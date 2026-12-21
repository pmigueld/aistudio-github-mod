import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createActor } from 'xstate';
import {
  parseGitHubRepoSlug,
  parseGitHubPreviewTarget,
  validateGitHubSubresourcePath,
  sanitizeGitHubHtml,
  hydrateReleasesSkeletonHtml,
  hydrateIssueComposerForPreviewHtml,
  transformGitHubHtmlForIframe,
} from './githubFrameProxy';
import { liveIframeMachine } from './liveIframeMachine';
import {
  DEFAULT_EXTENSION_CONFIG,
  buildExtensionZipEntries,
} from './extensionLogic';

test('parseGitHubRepoSlug accepts valid owner/repo slugs and github.com URLs while blocking SSRF and traversal', () => {
  assert.deepEqual(parseGitHubRepoSlug('owner/repo'), {
    owner: 'owner',
    repo: 'repo',
    slug: 'owner/repo',
  });
  assert.deepEqual(parseGitHubRepoSlug('https://github.com/mattpocock/skills/'), {
    owner: 'mattpocock',
    repo: 'skills',
    slug: 'mattpocock/skills',
  });
  assert.deepEqual(parseGitHubRepoSlug('https://github.com/refined-github/refined-github.git'), {
    owner: 'refined-github',
    repo: 'refined-github',
    slug: 'refined-github/refined-github',
  });

  // SSRF, non-GitHub hosts, traversal, and malformed inputs must return null
  const invalidInputs = [
    '',
    'just-owner',
    'http://127.0.0.1/a/b',
    'http://localhost:3000/a/b',
    'http://169.254.169.254/latest/meta-data',
    'https://evil.com/owner/repo',
    'https://github.com.evil.com/owner/repo',
    '../etc/passwd',
    'owner/..',
    'owner/repo?tab=readme',
    'javascript:alert(1)/foo',
    'owner@host/repo',
  ];
  for (const bad of invalidInputs) {
    assert.equal(parseGitHubRepoSlug(bad), null, `must reject "${bad}"`);
  }
});

test('parseGitHubPreviewTarget accepts repos, issues, and PRs while blocking SSRF and invalid paths', () => {
  assert.deepEqual(parseGitHubPreviewTarget('owner/repo'), {
    owner: 'owner',
    repo: 'repo',
    slug: 'owner/repo',
    kind: 'repo',
    path: '/owner/repo',
  });
  assert.deepEqual(
    parseGitHubPreviewTarget('https://github.com/refined-github/refined-github/issues/7000'),
    {
      owner: 'refined-github',
      repo: 'refined-github',
      slug: 'refined-github/refined-github/issues/7000',
      kind: 'issue',
      number: 7000,
      path: '/refined-github/refined-github/issues/7000',
    }
  );
  assert.deepEqual(parseGitHubPreviewTarget('newlogic/aware24-app/pull/288'), {
    owner: 'newlogic',
    repo: 'aware24-app',
    slug: 'newlogic/aware24-app/pull/288',
    kind: 'pull',
    number: 288,
    path: '/newlogic/aware24-app/pull/288',
  });

  assert.equal(parseGitHubPreviewTarget('http://127.0.0.1/a/b/issues/1'), null);
  assert.equal(parseGitHubPreviewTarget('https://evil.com/a/b/issues/1'), null);
  assert.equal(parseGitHubPreviewTarget('a/b/issues/1?foo=bar'), null);
});

test('hydrateIssueComposerForPreviewHtml injects comment composer only when absent and HTML-escapes target', () => {
  const anonIssueHtml = '<html><body><main><div id="issue-timeline"><div>Sign in</div></div></main></body></html>';
  const hydrated = hydrateIssueComposerForPreviewHtml(anonIssueHtml, 'owner', 'repo', 42);
  assert.ok(hydrated.includes('data-testid="comment-composer"'));
  assert.ok(hydrated.includes('id="new_comment_field"'));
  assert.ok(hydrated.includes('owner/repo#42'));

  // Idempotent if composer already exists
  const alreadySignedIn = '<html><body><section data-testid="comment-composer"><textarea id="new_comment_field"></textarea></section></body></html>';
  assert.equal(hydrateIssueComposerForPreviewHtml(alreadySignedIn, 'owner', 'repo', 42), alreadySignedIn);
});

test('validateGitHubSubresourcePath strictly allowlists tree, blob, and release tag paths only', () => {
  assert.equal(
    validateGitHubSubresourcePath('/owner/repo/tree/main/packages/core'),
    '/owner/repo/tree/main/packages/core'
  );
  assert.equal(
    validateGitHubSubresourcePath('/owner/repo/blob/main/src/utils/extensionLogic.ts'),
    '/owner/repo/blob/main/src/utils/extensionLogic.ts'
  );
  assert.equal(
    validateGitHubSubresourcePath('/owner/repo/releases/tag/%40scope/package%405.0.50'),
    '/owner/repo/releases/tag/%40scope/package%405.0.50'
  );

  const disallowed = [
    'https://github.com/owner/repo/tree/main',
    '//evil.com/owner/repo/tree/main',
    '/owner/repo/tree/main/../../etc/passwd',
    '/owner/repo/blob/main/../../etc/passwd',
    '/owner/repo/settings',
    '/owner/repo/releases/tag/v1?foo=bar',
    '/owner/repo/tree/main#hash',
    '/owner/repo/tree/main\r\nX-Injected: 1',
  ];
  for (const bad of disallowed) {
    assert.equal(validateGitHubSubresourcePath(bad), null, `must reject "${bad}"`);
  }
});

test('sanitizeGitHubHtml strips executable scripts and inline handlers while preserving embeddedData JSON', () => {
  const raw = [
    '<meta http-equiv="Content-Security-Policy" content="default-src none">',
    '<link rel="modulepreload" href="https://github.githubassets.com/assets/chunk.js" />',
    '<link rel="preload" as="script" href="https://github.githubassets.com/assets/boot.js" />',
    '<script src="https://github.githubassets.com/app.js"></script>',
    '<script>alert("xss")</script>',
    '<script type="application/json" data-target="react-app.embeddedData">{"payload":{"refInfo":{"name":"main"}}}</script>',
    '<a href="javascript:alert(1)" onclick="steal()">Bad Link</a>',
    '<img src="https://avatars.githubusercontent.com/u/1" onerror="boom()">',
  ].join('\n');

  const clean = sanitizeGitHubHtml(raw);
  assert.equal(clean.includes('Content-Security-Policy'), false);
  assert.equal(clean.includes('modulepreload'), false);
  assert.equal(clean.includes('boot.js'), false);
  assert.equal(clean.includes('app.js'), false);
  assert.equal(clean.includes('alert("xss")'), false);
  assert.equal(clean.includes('onclick='), false);
  assert.equal(clean.includes('onerror='), false);
  assert.equal(clean.includes('javascript:alert'), false);
  assert.equal(
    clean.includes('data-target="react-app.embeddedData"'),
    true,
    'must preserve passive application/json embeddedData payload'
  );
});

test('hydrateReleasesSkeletonHtml replaces SSR skeletons and HTML-escapes release metadata', () => {
  const ssrHtml =
    '<div class="sidebarSection"><h2 class="sectionHeading" data-component="Heading"><span>Releases</span></h2>' +
    '<div data-component="SkeletonText"></div><div data-component="SkeletonText"></div></div>';

  const hydrated = hydrateReleasesSkeletonHtml(ssrHtml, 'owner', 'repo', {
    tag: 'v5.0.0<script>x</script>',
    name: 'v5.0.0',
    publishedAt: null,
    relativeAge: '2 days ago',
  });

  assert.equal(hydrated.includes('SkeletonText'), false);
  assert.equal(hydrated.includes('/owner/repo/releases/tag/'), true);
  assert.equal(hydrated.includes('<script>x</script>'), false);
  assert.equal(hydrated.includes('&lt;script&gt;x&lt;/script&gt;'), true);
  assert.equal(hydrated.includes('2 days ago'), true);
});

test('transformGitHubHtmlForIframe injects valid bridge + extension scripts and hydrates react-app', () => {
  const entries = buildExtensionZipEntries(DEFAULT_EXTENSION_CONFIG);
  const extensionCss = String(entries.find((e) => e.filename === 'styles.css')?.content);
  const extensionJs = String(entries.find((e) => e.filename === 'content.js')?.content);

  const sampleGitHubHtml = `<!doctype html>
<html lang="en" data-color-mode="auto">
  <head><title>owner/repo</title></head>
  <body>
    <react-app app-name="code-view" data-ssr="true"></react-app>
  </body>
</html>`;

  const out = transformGitHubHtmlForIframe(sampleGitHubHtml, {
    owner: 'owner',
    repo: 'repo',
    theme: 'dark',
    extensionCss,
    extensionJs,
    initialConfig: DEFAULT_EXTENSION_CONFIG,
  });

  assert.ok(out.includes('data-color-mode="dark"'));
  assert.ok(out.includes('<base href="https://github.com/" target="_blank">'));
  assert.ok(out.includes('<react-app class="loaded"'));
  assert.ok(out.includes('<style id="cf-extension-styles">'));

  // Extract injected bridge script and verify syntax with vm.Script + absolute PARENT_ORIGIN URLs
  const bridgeMatch = out.match(/<script id="cf-iframe-bridge">([\s\S]*?)<\/script>/);
  assert.ok(bridgeMatch, 'bridge script must be injected');
  assert.ok(
    bridgeMatch![1].includes('window.history.replaceState(null, "", PARENT_ORIGIN + REPO_PATH)'),
    'bridge history.replaceState must use PARENT_ORIGIN + REPO_PATH so <base href="https://github.com/"> does not trigger cross-origin SecurityError'
  );
  assert.ok(
    bridgeMatch![1].includes('PARENT_ORIGIN + "/api/github-proxy?path="'),
    'bridge fetch wrapper must resolve proxy URL against PARENT_ORIGIN rather than <base>'
  );
  assert.doesNotThrow(() => {
    new vm.Script(bridgeMatch![1], { filename: 'cf-iframe-bridge.js' });
  });
});

test('liveIframeMachine enforces explicit loading/ready/error states without implicit flags', () => {
  const actor = createActor(liveIframeMachine, {
    input: { initialRepoSlug: 'owner/repo', initialTheme: 'dark' },
  });
  actor.start();

  assert.equal(actor.getSnapshot().value, 'loading');
  assert.equal(actor.getSnapshot().context.repoSlug, 'owner/repo');
  assert.equal(actor.getSnapshot().context.errorMessage, null);

  actor.send({ type: 'IFRAME_READY' });
  assert.equal(actor.getSnapshot().value, 'ready');

  actor.send({ type: 'SET_THEME', theme: 'light' });
  assert.equal(actor.getSnapshot().value, 'ready');
  assert.equal(actor.getSnapshot().context.theme, 'light');

  actor.send({ type: 'LOAD_REPO', repoSlug: 'mattpocock/skills' });
  assert.equal(actor.getSnapshot().value, 'loading');
  assert.equal(actor.getSnapshot().context.repoSlug, 'mattpocock/skills');
  assert.equal(actor.getSnapshot().context.reloadKey, 1);

  actor.send({ type: 'IFRAME_ERROR', message: 'GitHub returned HTTP 404' });
  assert.equal(actor.getSnapshot().value, 'error');
  assert.equal(actor.getSnapshot().context.errorMessage, 'GitHub returned HTTP 404');

  actor.send({ type: 'RELOAD' });
  assert.equal(actor.getSnapshot().value, 'loading');
  assert.equal(actor.getSnapshot().context.errorMessage, null);
  assert.equal(actor.getSnapshot().context.reloadKey, 2);

  actor.stop();
});

test('server.ts avoids blocking nested AI Studio/published iframes and uses native Node 22 .ts imports', async () => {
  const fs = await import('node:fs');
  const serverSource = fs.readFileSync('server.ts', 'utf8');
  assert.equal(
    serverSource.includes("frame-ancestors 'self'"),
    false,
    'server.ts must not emit frame-ancestors self, which blocks nested iframes inside AI Studio preview'
  );
  assert.equal(
    serverSource.includes('X-Frame-Options'),
    false,
    'server.ts must not emit X-Frame-Options on /api/github-frame'
  );
  assert.ok(
    serverSource.includes("./src/utils/extensionLogic.ts") &&
      serverSource.includes("./src/utils/githubFrameProxy.ts"),
    'server.ts must use explicit .ts relative import extensions for production node server.ts execution'
  );
});
