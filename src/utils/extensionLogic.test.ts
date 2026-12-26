import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveMillerColumns,
  formatStackedLanguages,
  getRepositorySectionOrder,
  cleanReadmeUrl,
  parseInlineBackticks,
  resolveReleaseCompareRef,
  buildReleaseCompareUrl,
  auditManifestV3,
  buildExtensionZipEntries,
  createZipArchive,
  DEFAULT_EXTENSION_CONFIG,
  FileNode,
} from './extensionLogic';

const SAMPLE_TREE: FileNode[] = [
  {
    name: 'README.md',
    path: 'README.md',
    type: 'file',
    size: '4.2 KB',
    lastCommitMsg: 'docs: clarify architecture diagram',
    lastCommitAge: '2 hours ago',
    content: '# Github UI Mods\nPrioritize README context before code.',
  },
  {
    name: 'src',
    path: 'src',
    type: 'dir',
    lastCommitMsg: 'feat: implement miller column keyboard nav',
    lastCommitAge: '4 hours ago',
    children: [
      {
        name: 'extension',
        path: 'src/extension',
        type: 'dir',
        lastCommitMsg: 'perf: zero-reflow CSS injection',
        lastCommitAge: '5 hours ago',
        children: [
          {
            name: 'content.ts',
            path: 'src/extension/content.ts',
            type: 'file',
            size: '3.1 KB',
            lastCommitMsg: 'perf: MutationObserver fast path',
            lastCommitAge: '5 hours ago',
            content: 'export function runDomPass() {}',
          },
        ],
      },
      {
        name: 'index.ts',
        path: 'src/index.ts',
        type: 'file',
        size: '1.1 KB',
        lastCommitMsg: 'chore: initial entry',
        lastCommitAge: '2 days ago',
        content: 'console.log("ready");',
      },
    ],
  },
];

test('getRepositorySectionOrder prioritizes README when enabled', () => {
  assert.deepEqual(getRepositorySectionOrder(DEFAULT_EXTENSION_CONFIG), [
    'readme',
    'files',
  ]);
  assert.deepEqual(
    getRepositorySectionOrder({
      ...DEFAULT_EXTENSION_CONFIG,
      prioritizeReadme: false,
    }),
    ['files', 'readme']
  );
});

test('cleanReadmeUrl strips ?tab=readme-ov-file while preserving other params, hashes, and idempotency', () => {
  assert.equal(
    cleanReadmeUrl('https://github.com/mattpocock/skills?tab=readme-ov-file'),
    'https://github.com/mattpocock/skills'
  );
  assert.equal(
    cleanReadmeUrl('https://github.com/mattpocock/skills?tab=readme-ov-file#quick-start'),
    'https://github.com/mattpocock/skills#quick-start'
  );
  assert.equal(
    cleanReadmeUrl('https://github.com/mattpocock/skills?tab=readme-ov-file&ref=main#top'),
    'https://github.com/mattpocock/skills?ref=main#top'
  );
  // Preserves other tab values (e.g., ?tab=repositories or ?tab=MIT-1-ov-file)
  assert.equal(
    cleanReadmeUrl('https://github.com/mattpocock/skills?tab=MIT-1-ov-file'),
    'https://github.com/mattpocock/skills?tab=MIT-1-ov-file'
  );
  // Safe on malformed URLs
  assert.equal(cleanReadmeUrl('not-a-valid-url'), 'not-a-valid-url');

  // Idempotency invariant across test cases
  const samples = [
    'https://github.com/owner/repo?tab=readme-ov-file',
    'https://github.com/owner/repo?tab=readme-ov-file&foo=bar#sec',
    'https://github.com/owner/repo',
  ];
  for (const s of samples) {
    const once = cleanReadmeUrl(s);
    assert.equal(cleanReadmeUrl(once), once);
  }
});

test('parseInlineBackticks parses inline code spans safely and preserves text content', () => {
  assert.deepEqual(
    parseInlineBackticks('Straight from my `.claude` directory for `SKILL.md` workflows.'),
    [
      { type: 'text', value: 'Straight from my ' },
      { type: 'code', value: '.claude' },
      { type: 'text', value: ' directory for ' },
      { type: 'code', value: 'SKILL.md' },
      { type: 'text', value: ' workflows.' },
    ]
  );
  // Unclosed backtick stays plain text
  assert.deepEqual(parseInlineBackticks('No closing `backtick here'), [
    { type: 'text', value: 'No closing `backtick here' },
  ]);
  // Multiline span does not become inline code
  assert.deepEqual(parseInlineBackticks('line1 `a\nb` line2'), [
    { type: 'text', value: 'line1 `a\nb` line2' },
  ]);
  // Empty string returns empty array
  assert.deepEqual(parseInlineBackticks(''), []);
});

test('resolveReleaseCompareRef rejects commit SHAs and whitespace, falling back cleanly to HEAD', () => {
  // Full 40-char commit SHA (e.g. detached commit view on owner/repo)
  assert.deepEqual(resolveReleaseCompareRef('d55f3cfc456d1b7bc7db3a4b70fbf602ddc8647d'), {
    ref: 'HEAD',
    displayTarget: 'the default branch',
    isCommitSha: true,
  });
  // Short 7-char and uppercase hex SHAs
  assert.deepEqual(resolveReleaseCompareRef('d55f3cf'), {
    ref: 'HEAD',
    displayTarget: 'the default branch',
    isCommitSha: true,
  });
  assert.deepEqual(resolveReleaseCompareRef('ABCDEF123456'), {
    ref: 'HEAD',
    displayTarget: 'the default branch',
    isCommitSha: true,
  });
  // Empty or whitespace-containing strings
  assert.deepEqual(resolveReleaseCompareRef(''), {
    ref: 'HEAD',
    displayTarget: 'the default branch',
    isCommitSha: false,
  });
  assert.deepEqual(resolveReleaseCompareRef('   '), {
    ref: 'HEAD',
    displayTarget: 'the default branch',
    isCommitSha: false,
  });
  assert.deepEqual(resolveReleaseCompareRef('branch with space'), {
    ref: 'HEAD',
    displayTarget: 'the default branch',
    isCommitSha: false,
  });
  // Valid branch names are preserved
  assert.deepEqual(resolveReleaseCompareRef('main'), {
    ref: 'main',
    displayTarget: 'main',
    isCommitSha: false,
  });
  assert.deepEqual(resolveReleaseCompareRef('release/v5'), {
    ref: 'release/v5',
    displayTarget: 'release/v5',
    isCommitSha: false,
  });

  // Invariant: resolved ref never contains whitespace and is never a 7-40 char hex SHA
  const inputs = [
    '',
    ' ',
    'main',
    'master',
    'release/v5',
    'd55f3cf',
    'd55f3cfc456d1b7bc7db3a4b70fbf602ddc8647d',
    'feat branch',
  ];
  for (const input of inputs) {
    const resolved = resolveReleaseCompareRef(input);
    assert.equal(/\s/.test(resolved.ref), false, `ref must not contain whitespace for "${input}"`);
    assert.equal(
      /^[0-9a-f]{7,40}$/i.test(resolved.ref),
      false,
      `ref must never be a raw commit SHA for "${input}"`
    );
  }
});

test('buildReleaseCompareUrl encodes scoped tags while preserving path slashes and never leaks commit SHAs', () => {
  const shaUrl = buildReleaseCompareUrl(
    'owner',
    'repo',
    '@scope/package@5.0.50',
    'd55f3cfc456d1b7bc7db3a4b70fbf602ddc8647d'
  );
  assert.equal(shaUrl, '/owner/repo/compare/%40scope/package%405.0.50...HEAD');
  assert.equal(shaUrl.includes('d55f3cfc'), false);

  const branchUrl = buildReleaseCompareUrl('mattpocock', 'skills', 'v1.4.0', 'main');
  assert.equal(branchUrl, '/mattpocock/skills/compare/v1.4.0...main');

  const slashBranchUrl = buildReleaseCompareUrl('acme', 'core', 'v2.0.0', 'release/v2');
  assert.equal(slashBranchUrl, '/acme/core/compare/v2.0.0...release/v2');
});

test('formatStackedLanguages sorts descending and formats 1-decimal tabular percentages', () => {
  const formatted = formatStackedLanguages([
    { name: 'CSS', bytes: 1500, color: '#563d7c' },
    { name: 'TypeScript', bytes: 8000, color: '#3178c6' },
    { name: 'HTML', bytes: 500, color: '#e34c26' },
  ]);

  assert.equal(formatted.length, 3);
  assert.equal(formatted[0].name, 'TypeScript');
  assert.equal(formatted[0].formattedPercentage, '80.0%');
  assert.equal(formatted[1].name, 'CSS');
  assert.equal(formatted[1].formattedPercentage, '15.0%');
  assert.equal(formatted[2].name, 'HTML');
  assert.equal(formatted[2].formattedPercentage, '5.0%');
});

test('resolveMillerColumns drills down nested directories and selects leaf file', () => {
  const resolved = resolveMillerColumns(SAMPLE_TREE, 'src/extension/content.ts');
  assert.equal(resolved.columns.length, 3);
  // Root column sorts directories ('src') before files ('README.md')
  assert.equal(resolved.columns[0].items[0].name, 'src');
  assert.equal(resolved.columns[1].parentPath, 'src');
  assert.equal(resolved.columns[2].parentPath, 'src/extension');
  assert.ok(resolved.activeFile);
  assert.equal(resolved.activeFile?.name, 'content.ts');
  assert.deepEqual(resolved.breadcrumbs, ['src', 'extension', 'content.ts']);
});

test('auditManifestV3 validates strict MV3 and Chrome Web Store compliance', () => {
  const validAudit = auditManifestV3({
    manifest_version: 3,
    name: 'GitHub UI Mods',
    description:
      'Opinionated GitHub UI preferences: top README & Releases, 3-column Miller file browser, stacked languages & custom user mods.',
    icons: {
      '16': 'icons/icon16.png',
      '32': 'icons/icon32.png',
      '48': 'icons/icon48.png',
      '128': 'icons/icon128.png',
    },
    permissions: ['storage'],
    host_permissions: ['https://github.com/*', 'https://api.github.com/*'],
    content_scripts: [
      {
        matches: ['https://github.com/*'],
        run_at: 'document_start',
      },
    ],
  });
  assert.equal(validAudit.valid, true);
  assert.equal(validAudit.usesDocumentStart, true);
  assert.equal(validAudit.minimalPermissions, true);
  assert.equal(validAudit.descriptionLengthValid, true);
  assert.equal(validAudit.hasRequiredIcons, true);

  const invalidAudit = auditManifestV3({
    manifest_version: 2,
    description: 'A'.repeat(145),
    permissions: ['tabs', '<all_urls>'],
    content_scripts: [{ run_at: 'document_idle' }],
  });
  assert.equal(invalidAudit.valid, false);
  assert.ok(invalidAudit.issues.length >= 4);
});

test('createZipArchive outputs valid PKZIP binary header with expected entries', () => {
  const zipBytes = createZipArchive([
    { filename: 'manifest.json', content: '{"manifest_version":3}' },
    { filename: 'styles.css', content: 'body { margin: 0; }' },
  ]);

  // Verify PK\x03\x04 signature
  assert.equal(zipBytes[0], 0x50); // 'P'
  assert.equal(zipBytes[1], 0x4b); // 'K'
  assert.equal(zipBytes[2], 0x03);
  assert.equal(zipBytes[3], 0x04);
  assert.ok(zipBytes.length > 100);
});

test('buildExtensionZipEntries includes all files referenced in manifest.json and popup.html', () => {
  const entries = buildExtensionZipEntries(DEFAULT_EXTENSION_CONFIG);
  const fileMap = new Map(entries.map((e) => [e.filename, e.content]));

  assert.ok(fileMap.has('manifest.json'), 'manifest.json must exist in zip');
  const manifest = JSON.parse(String(fileMap.get('manifest.json')!));
  assert.equal(manifest.version, '1.3.0', 'manifest.json version must match bumped extension version 1.3.0');

  // Verify Chrome Web Store description limit (<= 132 characters)
  assert.ok(
    typeof manifest.description === 'string' && manifest.description.length <= 132,
    `manifest.description must be <= 132 chars for Chrome Web Store (found ${manifest.description?.length})`
  );

  // Verify 16, 32, 48, and 128px PNG icons exist in manifest and ZIP archive
  for (const size of ['16', '32', '48', '128']) {
    const iconPath = manifest.icons?.[size];
    assert.equal(iconPath, `icons/icon${size}.png`);
    assert.ok(fileMap.has(iconPath), `${iconPath} must exist in zip`);
    const iconBytes = fileMap.get(iconPath) as Uint8Array;
    assert.ok(iconBytes instanceof Uint8Array, `${iconPath} must be binary Uint8Array`);
    assert.equal(iconBytes[0], 0x89, `${iconPath} must have valid PNG magic byte 0x89`);
    assert.equal(iconBytes[1], 0x50, `${iconPath} must have valid PNG magic byte 'P'`);
  }

  // Verify unused raw.githubusercontent.com host permission is removed
  assert.ok(
    !manifest.host_permissions.includes('https://raw.githubusercontent.com/*'),
    'manifest.host_permissions must not include unused raw.githubusercontent.com'
  );

  // Verify default_popup exists
  const defaultPopup = manifest.action?.default_popup;
  assert.equal(defaultPopup, 'popup.html');
  assert.ok(fileMap.has(defaultPopup), `default_popup (${defaultPopup}) must exist in zip`);

  // Verify popup.js and built-in mod checkboxes + Custom User Mods controls referenced in popup.html exist
  const popupHtml = String(fileMap.get('popup.html')!);
  assert.ok(popupHtml.includes('<script src="popup.js"></script>'));
  assert.ok(popupHtml.includes('id="prioritizeReleases"'), 'popup.html must include prioritizeReleases checkbox');
  assert.ok(popupHtml.includes('id="floatingCommentBox"'), 'popup.html must include floatingCommentBox checkbox');
  assert.ok(popupHtml.includes('id="cleanRepoSidebar"'), 'popup.html must include cleanRepoSidebar checkbox');
  assert.ok(popupHtml.includes('id="repoHeaderAvatar"'), 'popup.html must include repoHeaderAvatar checkbox');
  assert.ok(popupHtml.includes('id="stickyFileHeader"'), 'popup.html must include stickyFileHeader checkbox in main mods list');
  assert.ok(popupHtml.includes('id="compactFileRows"'), 'popup.html must include compactFileRows checkbox in main mods list');
  assert.ok(popupHtml.includes('id="hideBotNoise"'), 'popup.html must include hideBotNoise checkbox in main mods list');
  assert.ok(popupHtml.includes('id="enableCustomUserMods"'), 'popup.html must include enableCustomUserMods checkbox');
  assert.ok(popupHtml.includes('id="customUserCss"'), 'popup.html must include customUserCss textarea');
  assert.ok(!popupHtml.includes('data-snippet='), 'popup.html must not contain Custom User CSS preset buttons');
  assert.ok(!popupHtml.includes('Community Requested UI Pack'), 'popup.html must replace Community Requested UI Pack with Custom User Mods');
  // Personal mods #1-#5 must appear before Refined GitHub front-page additions
  assert.ok(
    popupHtml.indexOf('id="millerColumns"') < popupHtml.indexOf('id="floatingCommentBox"') &&
      popupHtml.indexOf('id="floatingCommentBox"') < popupHtml.indexOf('id="cleanRepoSidebar"'),
    'personal preferences must remain ordered above Refined GitHub front-page mods in popup.html'
  );
  assert.ok(fileMap.has('popup.js'), 'popup.js must exist in zip');
  const popupJs = String(fileMap.get('popup.js')!);
  assert.ok(
    popupJs.includes('"floatingCommentBox"') &&
      popupJs.includes('"cleanRepoSidebar"') &&
      popupJs.includes('"repoHeaderAvatar"') &&
      popupJs.includes('"stickyFileHeader"') &&
      popupJs.includes('"compactFileRows"') &&
      popupJs.includes('"hideBotNoise"'),
    'popup.js must sync floatingCommentBox, cleanRepoSidebar, repoHeaderAvatar, stickyFileHeader, compactFileRows, and hideBotNoise checkboxes'
  );
  assert.ok(!popupJs.includes('data-snippet'), 'popup.js must not wire up removed preset snippet buttons');

  // Verify content_scripts css and js files exist and are valid JS (no TS export interface)
  for (const cs of manifest.content_scripts) {
    for (const cssFile of cs.css || []) {
      assert.ok(fileMap.has(cssFile), `content_script CSS ${cssFile} must exist in zip`);
      const cssContent = String(fileMap.get(cssFile)!);
      assert.ok(
        cssContent.includes('ul[class*="languageList"]'),
        'styles.css must target modern GitHub languageList selector'
      );
      assert.ok(
        cssContent.includes('margin-right: 0 !important') &&
          cssContent.includes('flex: 1 1 100% !important'),
        'styles.css must strip right margin on language links so stacked language items fill 100% width'
      );
      assert.ok(
        cssContent.includes('data-cf-releases-top="true"') &&
          cssContent.includes('data-cf-releases-section="true"') &&
          cssContent.includes('[data-cf-release-card="true"]') &&
          cssContent.includes('justify-content: flex-start !important') &&
          cssContent.includes('grid-template-columns: repeat(2, minmax(0, 1fr))') &&
          cssContent.includes('.cf-release-action-btn') &&
          cssContent.includes('data-cf-drawer-state="closed"'),
        'styles.css must scope Latest Release card tightly to [data-cf-release-card="true"] with flex-start and uniform 2-column action buttons'
      );
      const releasesSectionBlockMatch = cssContent.match(
        /html\[data-cf-releases-top="true"\]\s+\[data-cf-releases-section="true"\]\s*\{([^}]*)\}/
      );
      assert.ok(
        releasesSectionBlockMatch &&
          releasesSectionBlockMatch[1].includes('padding-top: 20px !important'),
        'styles.css must give [data-cf-releases-section="true"] 20px top padding to align Releases with the branch row'
      );
      const releaseCardBlockMatch = cssContent.match(
        /\[data-cf-release-card="true"\]\s*\{([^}]*)\}/
      );
      assert.ok(releaseCardBlockMatch, 'styles.css must define an explicit [data-cf-release-card="true"] rule block');
      assert.ok(
        !releaseCardBlockMatch![1].includes('space-between') &&
          !cssContent.includes('[data-cf-releases-section="true"] a[href*="/releases/tag/"]'),
        'styles.css must not space-between the tag icon or leak card styles onto generic /releases/tag/ links'
      );
      assert.ok(
        cssContent.includes('data-cf-repo-frontpage="true"') &&
          cssContent.includes('tab-size: 4 !important') &&
          cssContent.includes('data-cf-clean-sidebar="true"') &&
          cssContent.includes('data-cf-repo-avatar="false"') &&
          cssContent.includes('data-cf-sticky-sidebar-fits="true"'),
        'styles.css must include front-page scoped rules for README tab-size, clean sidebar/footer, owner avatar, and sticky sidebar'
      );
      assert.ok(
        cssContent.includes('data-cf-sticky-header="true"') &&
          cssContent.includes('data-cf-compact-rows="true"') &&
          cssContent.includes('data-cf-hide-bots="true"'),
        'styles.css must include built-in rules for Sticky Headers & Sidebar, Compact Rows, and Hide Bot Noise'
      );
      assert.ok(
        cssContent.includes('style#cf-user-custom-css'),
        'styles.css must include Custom User Mods style toggle rule'
      );
      assert.ok(
        cssContent.includes('data-cf-lca-container') &&
          cssContent.includes('data-cf-has-latest-commit="true"') &&
          cssContent.includes('display: contents !important') &&
          cssContent.includes('data-cf-latest-commit-bar="true"') &&
          cssContent.includes('order: -20 !important'),
        'styles.css must target LCA README hoisting and React-safe latest-commit-bar hoisting above README'
      );
    }
    for (const jsFile of cs.js || []) {
      assert.ok(fileMap.has(jsFile), `content_script JS ${jsFile} must exist in zip`);
      const jsContent = String(fileMap.get(jsFile)!);
      assert.ok(!jsContent.includes('export interface'), `${jsFile} must be compiled JS, not TS`);
      assert.ok(
        jsContent.includes('data-cf-lca-container') &&
          jsContent.includes('data-cf-has-latest-commit') &&
          jsContent.includes('data-cf-latest-commit-bar') &&
          jsContent.includes('data-cf-directory-content') &&
          jsContent.includes('findVisibleFileBrowserAnchor'),
        'content.js must include LCA README hoisting, latest-commit-bar tagging, and display:contents-safe file browser anchor lookup'
      );
      assert.ok(
        jsContent.includes('enhanceReleasesSection') &&
          jsContent.includes('data-cf-releases-section') &&
          jsContent.includes('data-cf-release-card') &&
          jsContent.includes('resolveReleaseCompareRef') &&
          jsContent.includes('Changelog') &&
          jsContent.includes('<span>Compare</span>') &&
          jsContent.includes('Full release & assets') &&
          jsContent.includes('data-cf-drawer-state'),
        'content.js must include redesigned enhanceReleasesSection with explicit drawer state, Changelog, Compare, and SHA-safe compare resolution'
      );
      assert.ok(
        !jsContent.includes('Release Notes ↗') && !jsContent.includes('Diff vs.'),
        'content.js must not emit redundant Release Notes button or overflowing Diff vs. label'
      );
      assert.ok(
        jsContent.includes('replaceForkSubmenuCreateWithForksList') &&
          jsContent.includes('data-cf-forks-list-link') &&
          jsContent.includes('/forks'),
        'content.js must replace the redundant Create New Fork submenu button with a link to the list of forks'
      );
      assert.ok(
        jsContent.includes('moveGreenCodeButtonBesideStar') &&
          jsContent.includes('cf-header-code-li') &&
          jsContent.includes('data-cf-header-code-btn'),
        'content.js must move the green Code button to the right of the Star button'
      );
      assert.ok(
        jsContent.includes('moveFileControlsIntoFileBrowser') &&
          jsContent.includes('cf-miller-header-controls') &&
          jsContent.includes('Go to file') &&
          jsContent.includes('Add file'),
        'content.js must move the Go to file search box and Add file button into the file browser header'
      );
      assert.ok(
        jsContent.includes('alignLanguagesWithFileBrowser') &&
          jsContent.includes('data-cf-lang-section'),
        'content.js must include alignLanguagesWithFileBrowser to align Languages beside the File Browser'
      );
      assert.ok(
        jsContent.includes('isRepoFrontPage') &&
          jsContent.includes('cleanReadmeFrontPageUrl') &&
          jsContent.includes('enhanceRepoSidebarClutter') &&
          jsContent.includes('parseBackticksInFrontPage') &&
          jsContent.includes('injectRepoHeaderOwnerAvatar') &&
          jsContent.includes('updateStickySidebarEligibility'),
        'content.js must include front-page scoped Refined GitHub enhancements'
      );
      assert.ok(
        jsContent.includes('data-cf-floating-comment') &&
          jsContent.includes('enhanceFloatingCommentComposer') &&
          jsContent.includes('cf-floating-composer-bar') &&
          jsContent.includes('cf-floating-composer-fab') &&
          jsContent.includes('setTextareaValueReactSafe'),
        'content.js must include React-safe Floating Issue Comment Box logic and chrome'
      );
      assert.ok(
        jsContent.includes('data-cf-clean-sidebar') &&
          jsContent.includes('data-cf-repo-avatar') &&
          jsContent.includes('data-cf-sticky-header') &&
          jsContent.includes('data-cf-compact-rows') &&
          jsContent.includes('data-cf-hide-bots') &&
          jsContent.includes('tagBotTimelineItems'),
        'content.js must map cleanRepoSidebar, repoHeaderAvatar, stickyFileHeader, compactFileRows, hideBotNoise attributes and tag bot timeline items'
      );
      assert.ok(
        jsContent.includes('applyCustomUserMods') &&
          jsContent.includes('registerCustomDomMod') &&
          jsContent.includes('cf-user-custom-css'),
        'content.js must include applyCustomUserMods and registerCustomDomMod for user customizations'
      );
      assert.ok(
        jsContent.includes('cf-miller-wrapper'),
        'content.js must mount Miller Columns DOM wrapper'
      );
      assert.ok(
        jsContent.includes('fetchDirectoryChildren') &&
          jsContent.includes('credentials: "same-origin"'),
        'content.js must use same-origin credentials for private & public repo Miller Columns navigation'
      );
      assert.ok(
        !/["'][\w-]+ Miller Columns["']/.test(jsContent),
        'content.js must not inject a branded Miller Columns heading'
      );
      assert.ok(
        !jsContent.includes('File Inspector') && !jsContent.includes('Copy path'),
        'content.js must not include File Inspector or Copy path button'
      );
      assert.ok(
        jsContent.includes('dblclick') &&
          jsContent.includes('cf-sidebar-root-miller-btn') &&
          jsContent.includes('isInTreeView'),
        'content.js must use double-click to open files and provide the left sidebar root button in tree views'
      );
      assert.ok(
        jsContent.includes('isReactAppHydrating') &&
          jsContent.includes('observer.observe(document') &&
          jsContent.includes('removeMillerWrapperSafely') &&
          jsContent.includes('data-cf-repo-key'),
        'content.js must wait for React 18 SSR hydration, attach MutationObserver to document at document_start, and preserve moved controls across transitions'
      );
      assert.ok(
        !jsContent.includes('injectUnlinkedIssuesButton') &&
          !jsContent.includes('cf-unlinked-issues-btn'),
        'content.js must not inject buttons into the top repository navigation bar'
      );
    }
  }
});

test('GitHub Actions workflow uses Bun (oven-sh/setup-bun@v2) for fast CI builds and tests', async () => {
  const fs = await import('node:fs');
  const workflowYaml = fs.readFileSync('.github/workflows/build-extension.yml', 'utf8');
  assert.ok(
    workflowYaml.includes('oven-sh/setup-bun@v2'),
    'workflow must use official oven-sh/setup-bun@v2 action'
  );
  assert.ok(
    workflowYaml.includes("hashFiles('bun.lock', 'bun.lockb', 'package.json')"),
    'workflow should cache ~/.bun/install/cache keyed on bun.lock or package.json'
  );
  assert.ok(
    workflowYaml.includes('bun install') &&
      workflowYaml.includes('run: bun test') &&
      workflowYaml.includes('bun run build:ext'),
    'workflow must install, test, and build using Bun'
  );
});

test('all generated extension JS files parse cleanly as valid JavaScript (prevents Chrome load SyntaxError)', async () => {
  const vm = await import('node:vm');
  const configs = [
    DEFAULT_EXTENSION_CONFIG,
    {
      ...DEFAULT_EXTENSION_CONFIG,
      customUserCss:
        '/* edge cases: `backtick` ${template} "quotes" \\backslash */\nbody::after { content: "a/b\\\\c"; }\n',
    },
  ];

  for (const cfg of configs) {
    const entries = buildExtensionZipEntries(cfg);
    const jsEntries = entries.filter(
      (e): e is { filename: string; content: string } =>
        e.filename.endsWith('.js') && typeof e.content === 'string'
    );
    assert.ok(jsEntries.length >= 2, 'must emit both content.js and popup.js');

    for (const entry of jsEntries) {
      assert.doesNotThrow(
        () => {
          new vm.Script(entry.content, { filename: entry.filename });
          new Function(entry.content);
        },
        `${entry.filename} must be syntactically valid JavaScript when loaded by Chrome`
      );
    }

    const contentJs = jsEntries.find((e) => e.filename === 'content.js')!.content;
    assert.ok(
      contentJs.includes('/^\\/[^/]+\\/[^/]+\\/blob\\//') &&
        contentJs.includes('/^https?:\\/\\/github\\.com/') &&
        contentJs.includes('/^\\/([^/]+)\\/([^/]+)\\/(tree|blob)\\/(.+)$/'),
      'content.js must preserve escaped slashes and dots in regex literals inside template strings'
    );
  }
});

test('generated content.js executes cleanly at document_start without throwing runtime errors', async () => {
  const vm = await import('node:vm');
  const entries = buildExtensionZipEntries(DEFAULT_EXTENSION_CONFIG);
  const contentJs = String(entries.find((e) => e.filename === 'content.js')?.content);

  const rootAttrs = new Map<string, string>();
  const appendedStyles: Array<{ id: string; textContent: string }> = [];
  let observerAttached = false;
  let storageListenerRegistered = false;

  const mockDocumentElement = {
    setAttribute: (k: string, v: string) => rootAttrs.set(k, v),
    getAttribute: (k: string) => rootAttrs.get(k) ?? null,
    removeAttribute: (k: string) => rootAttrs.delete(k),
    hasAttribute: (k: string) => rootAttrs.has(k),
    appendChild: (node: { id?: string; textContent?: string }) => {
      appendedStyles.push({ id: node.id || '', textContent: node.textContent || '' });
      return node;
    },
  };

  const docListeners = new Map<string, Array<() => void>>();

  const mockDocument = {
    readyState: 'loading',
    documentElement: mockDocumentElement,
    head: null,
    body: null,
    getElementById: (id: string) => appendedStyles.find((s) => s.id === id) ?? null,
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: (tag: string) => ({
      tagName: tag.toUpperCase(),
      id: '',
      textContent: '',
      style: {},
      setAttribute: () => {},
      getAttribute: () => null,
      appendChild: () => {},
      addEventListener: () => {},
    }),
    addEventListener: (event: string, fn: () => void) => {
      const list = docListeners.get(event) ?? [];
      list.push(fn);
      docListeners.set(event, list);
    },
  };

  const mockWindow: Record<string, unknown> = {
    location: {
      href: 'https://github.com/owner/repo',
      pathname: '/owner/repo',
      search: '',
      hash: '',
    },
    history: { replaceState: () => {} },
    innerHeight: 900,
    scrollY: 0,
    addEventListener: () => {},
    getComputedStyle: () => ({ marginTop: '0px' }),
  };

  const sandbox: Record<string, unknown> = {
    window: mockWindow,
    document: mockDocument,
    URL,
    console,
    setTimeout,
    clearTimeout,
    requestAnimationFrame: () => 0,
    MutationObserver: class {
      observe() {
        observerAttached = true;
      }
      disconnect() {}
    },
    chrome: {
      storage: {
        sync: {
          get: (_defaults: unknown, cb: (res: unknown) => void) => cb(DEFAULT_EXTENSION_CONFIG),
        },
        onChanged: {
          addListener: () => {
            storageListenerRegistered = true;
          },
        },
      },
    },
  };
  mockWindow.window = mockWindow;
  sandbox.globalThis = sandbox;

  assert.doesNotThrow(() => {
    vm.runInNewContext(contentJs, sandbox, { filename: 'content.js' });
  }, 'content.js must boot cleanly at document_start without throwing');

  assert.equal(rootAttrs.get('data-cf-readme-top'), 'true');
  assert.equal(rootAttrs.get('data-cf-releases-top'), 'true');
  assert.equal(observerAttached, true, 'MutationObserver must attach at document_start');
  assert.equal(storageListenerRegistered, true, 'chrome.storage.onChanged listener must register');

  // Fire DOMContentLoaded to verify runDomPass() executes cleanly without throwing
  const domReadyHandlers = docListeners.get('DOMContentLoaded') ?? [];
  assert.ok(domReadyHandlers.length >= 1, 'content.js must register a DOMContentLoaded handler');
  assert.doesNotThrow(() => {
    mockDocument.readyState = 'interactive';
    domReadyHandlers.forEach((fn) => fn());
  }, 'runDomPass() must execute cleanly on DOMContentLoaded');
  assert.equal(rootAttrs.get('data-cf-repo-frontpage'), 'true');
  assert.equal(rootAttrs.get('data-cf-jump-files-state'), 'hidden');

  const stylesCss = String(entries.find((e) => e.filename === 'styles.css')?.content ?? '');
  assert.ok(stylesCss.includes('.cf-jump-files-btn'), 'generated styles.css must style the Jump-to-Files button');
  assert.ok(contentJs.includes('enhanceJumpToFilesButton'), 'generated content.js must include enhanceJumpToFilesButton');
  assert.ok(
    stylesCss.includes('.cf-file-modal-backdrop') &&
      stylesCss.includes('.cf-file-modal-viewport') &&
      stylesCss.includes('.cf-file-modal-markdown-viewport') &&
      stylesCss.includes('.cf-file-modal-view-toggle') &&
      stylesCss.includes('data-row-parity="even"'),
    'generated styles.css must include virtualized file preview modal, rendered Markdown viewport, segmented toggle, and striped plaintext rules'
  );
  assert.ok(
    contentJs.includes('openFilePreviewModal') &&
      contentJs.includes('renderVirtualFileSlice') &&
      contentJs.includes('findOnPageRenderedReadme') &&
      contentJs.includes('buildSanitizedMarkdownFragment') &&
      contentJs.includes('setFilePreviewViewMode') &&
      contentJs.includes('CF_MAX_PREVIEW_BYTES'),
    'generated content.js must include virtualized file preview modal controller, on-page README reuse, DOM Markdown sanitizer, and Rendered/Raw toggle'
  );
  assert.ok(
    !contentJs.includes('📁') && !contentJs.includes('📄'),
    'generated content.js must not use emoji folder/file icons in the file browser'
  );
  assert.ok(
    contentJs.includes('createGitHubOcticon') &&
      contentJs.includes('octicon-file-directory-fill') &&
      contentJs.includes('octicon-file-directory-open-fill') &&
      contentJs.includes('octicon-file-submodule') &&
      contentJs.includes('octicon-file-symlink-file') &&
      contentJs.includes('octicon-chevron-right') &&
      contentJs.includes('octicon-link-external') &&
      contentJs.includes('data-cf-icon-source'),
    'generated content.js must reuse GitHub Octicons with canonical fallbacks and explicit source tagging'
  );
  assert.ok(
    stylesCss.includes('.cf-miller-icon') &&
      stylesCss.includes('.cf-miller-item-name') &&
      stylesCss.includes('.cf-miller-chevron') &&
      stylesCss.includes('.cf-miller-open-link'),
    'generated styles.css must style GitHub Octicon file browser icons, truncation, chevron, and external link'
  );
  assert.ok(
    stylesCss.includes('.cf-code-popover') &&
      stylesCss.includes('.cf-agents-panel') &&
      stylesCss.includes('data-cf-code-active-tab="agents"'),
    'generated styles.css must style the Code dropdown Agents tab and T3 Code prompt link form'
  );
  assert.ok(
    contentJs.includes('enhanceCodeDropdownAgents') &&
      contentJs.includes('https://app.t3.codes/new') &&
      contentJs.includes('cfIsAllowedExternalAgentUrl') &&
      contentJs.includes('"antigravity"') &&
      contentJs.includes('"grok"') &&
      contentJs.includes('"opencode"') &&
      !contentJs.includes('Agent shortcuts') &&
      contentJs.includes('noopener noreferrer'),
    'generated content.js must include the hardened T3 Code prompt builder with Antigravity, Grok, and OpenCode providers and no Agent shortcuts section'
  );
});
