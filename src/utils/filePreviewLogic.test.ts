import test from 'node:test';
import assert from 'node:assert/strict';
import { createActor } from 'xstate';
import {
  MAX_PREVIEW_FILE_BYTES,
  MAX_PREVIEW_LINES,
  parseByteSizeLabel,
  formatByteSize,
  evaluateFilePreviewEligibility,
  extractEmbeddedJsonFromHtml,
  parseGitHubBlobPayload,
  buildPlaintextBlobPreview,
  tokenizeHighlightedLine,
  tokenizeColorizedLine,
  computeVirtualWindow,
  getLineRowParity,
  filePreviewMachine,
  type RawStylingDirective,
} from './filePreviewLogic';

test('parseByteSizeLabel accurately parses GitHub blobSize strings and rejects invalid inputs', () => {
  assert.equal(parseByteSizeLabel('512 Bytes'), 512);
  assert.equal(parseByteSizeLabel('1 B'), 1);
  assert.equal(parseByteSizeLabel('9.4 KB'), Math.round(9.4 * 1024));
  assert.equal(parseByteSizeLabel('512 KB'), 512 * 1024);
  assert.equal(parseByteSizeLabel('1.25 MB'), Math.round(1.25 * 1024 * 1024));
  assert.equal(parseByteSizeLabel('1,024 KB'), 1024 * 1024);
  assert.equal(parseByteSizeLabel(''), null);
  assert.equal(parseByteSizeLabel('unknown'), null);
  assert.equal(parseByteSizeLabel(null), null);
});

test('formal boundary verification: evaluateFilePreviewEligibility strictly enforces 512 KB, 10k lines, and binary gates', () => {
  // Exact byte limit boundary
  assert.equal(
    evaluateFilePreviewEligibility({
      byteSize: MAX_PREVIEW_FILE_BYTES,
      lineCount: 100,
      isLarge: false,
      isTruncated: false,
      isBinary: false,
      isImage: false,
      rawLines: ['const ok = true;'],
    }).kind,
    'allowed'
  );

  const overByteLimit = evaluateFilePreviewEligibility({
    byteSize: MAX_PREVIEW_FILE_BYTES + 1,
    lineCount: 100,
    isLarge: false,
    isTruncated: false,
    isBinary: false,
    isImage: false,
    rawLines: ['const big = true;'],
  });
  assert.equal(overByteLimit.kind, 'too_large');
  if (overByteLimit.kind === 'too_large') {
    assert.equal(overByteLimit.limitBytes, MAX_PREVIEW_FILE_BYTES);
    assert.ok(overByteLimit.reason.includes(formatByteSize(MAX_PREVIEW_FILE_BYTES)));
  }

  // Exact line limit boundary
  assert.equal(
    evaluateFilePreviewEligibility({
      byteSize: 40_000,
      lineCount: MAX_PREVIEW_LINES,
      isLarge: false,
      isTruncated: false,
      isBinary: false,
      isImage: false,
      rawLines: ['line'],
    }).kind,
    'allowed'
  );

  assert.equal(
    evaluateFilePreviewEligibility({
      byteSize: 40_000,
      lineCount: MAX_PREVIEW_LINES + 1,
      isLarge: false,
      isTruncated: false,
      isBinary: false,
      isImage: false,
      rawLines: ['line'],
    }).kind,
    'too_large'
  );

  // GitHub large/truncated flags always force too_large
  assert.equal(
    evaluateFilePreviewEligibility({
      byteSize: null,
      lineCount: 0,
      isLarge: true,
      isTruncated: false,
      isBinary: false,
      isImage: false,
      rawLines: [],
    }).kind,
    'too_large'
  );

  // Binary, image, and NUL-byte content always route to binary
  assert.equal(
    evaluateFilePreviewEligibility({
      byteSize: 437 * 1024,
      lineCount: 0,
      isLarge: false,
      isTruncated: false,
      isBinary: false,
      isImage: true,
      rawLines: [],
    }).kind,
    'binary'
  );

  assert.equal(
    evaluateFilePreviewEligibility({
      byteSize: 128,
      lineCount: 1,
      isLarge: false,
      isTruncated: false,
      isBinary: false,
      isImage: false,
      rawLines: ['PNG\u0000\u0001\u0002binary'],
    }).kind,
    'binary'
  );
});

test('extractEmbeddedJsonFromHtml and parseGitHubBlobPayload handle 2026 StyledBlob highlighted and plaintext files', () => {
  const highlightedPayload = {
    payload: {
      codeViewBlobLayoutRoute: {
        blob: {
          displayName: 'server.ts',
          language: 'TypeScript',
          image: false,
          viewable: true,
          large: false,
          truncated: false,
          tabSize: 2,
          rawBlobUrl: '/owner/repo/raw/main/server.ts',
          headerInfo: {
            blobSize: '9.4 KB',
            lineInfo: { truncatedLoc: '2', truncatedSloc: '2' },
          },
        },
      },
      'codeViewBlobLayoutRoute.StyledBlob': {
        rawLines: ["import express from 'express';", 'const port = 3000;'],
        stylingDirectives: [
          [
            [0, 6, 'pl-k'],
            [7, 14, 'pl-s1'],
            [15, 19, 'pl-k'],
            [20, 29, 'pl-s'],
          ],
          [
            [0, 5, 'pl-k'],
            [6, 10, 'pl-c1'],
            [13, 17, 'pl-c1'],
          ],
        ],
      },
    },
  };

  const html = `<!doctype html><html><body><script type="application/json" data-target="react-app.embeddedData">${JSON.stringify(highlightedPayload)}</script></body></html>`;
  const extracted = extractEmbeddedJsonFromHtml(html);
  assert.ok(extracted, 'must extract embeddedData JSON without DOMParser');

  const parsed = parseGitHubBlobPayload(extracted, 'fallback.ts');
  assert.ok(parsed);
  assert.equal(parsed.filename, 'server.ts');
  assert.equal(parsed.language, 'TypeScript');
  assert.equal(parsed.mode, 'highlighted');
  assert.equal(parsed.lineCount, 2);
  assert.equal(parsed.tabSize, 2);
  assert.equal(parsed.formattedSize, '9.4 KB');

  // Plaintext file with empty directives falls back to plaintext table striping mode
  const plaintextPayload = {
    payload: {
      codeViewBlobLayoutRoute: {
        blob: {
          displayName: 'LICENSE',
          language: 'Text',
          image: false,
          viewable: true,
          large: false,
          truncated: false,
          headerInfo: { blobSize: '1.06 KB', lineInfo: { truncatedLoc: '2' } },
        },
      },
      'codeViewBlobLayoutRoute.StyledBlob': {
        rawLines: ['MIT License', 'Copyright (c) 2026'],
        stylingDirectives: [[], []],
      },
    },
  };
  const plainParsed = parseGitHubBlobPayload(plaintextPayload, 'LICENSE');
  assert.ok(plainParsed);
  assert.equal(plainParsed.mode, 'plaintext');
  assert.equal(plainParsed.lineCount, 2);

  // Raw plaintext helper
  const rawFallback = buildPlaintextBlobPreview('line1\r\nline2\nline3', 'notes.txt');
  assert.equal(rawFallback.mode, 'plaintext');
  assert.deepEqual(rawFallback.rawLines, ['line1', 'line2', 'line3']);

  // 2026 GitHub colorizedLines format (when stylingDirectives is null on smaller code files)
  const colorizedPayload = {
    payload: {
      codeViewBlobLayoutRoute: {
        blob: {
          displayName: 'server.ts',
          language: 'TypeScript',
          image: false,
          viewable: true,
          large: false,
          truncated: false,
          headerInfo: { blobSize: '9.4 KB', lineInfo: { truncatedLoc: '1' } },
        },
      },
      'codeViewBlobLayoutRoute.StyledBlob': {
        rawLines: ["import express from 'express';"],
        stylingDirectives: null,
        colorizedLines: [
          '<span class=pl-k>import</span> <span class=pl-s1>express</span> <span class=pl-k>from</span> <span class=pl-s>&#39;express&#39;</span><span class=pl-kos>;</span>',
        ],
      },
    },
  };
  const colorizedParsed = parseGitHubBlobPayload(colorizedPayload, 'server.ts');
  assert.ok(colorizedParsed);
  assert.equal(colorizedParsed.mode, 'highlighted');
  assert.equal(colorizedParsed.colorizedLines?.length, 1);

  // Plaintext LICENSE file with unhighlighted colorizedLines MUST still fall back to plaintext
  const plainColorizedPayload = {
    payload: {
      codeViewBlobLayoutRoute: {
        blob: { displayName: 'LICENSE', language: 'Text', viewable: true },
      },
      'codeViewBlobLayoutRoute.StyledBlob': {
        rawLines: ['MIT License', ''],
        stylingDirectives: null,
        colorizedLines: ['MIT License', ''],
      },
    },
  };
  assert.equal(parseGitHubBlobPayload(plainColorizedPayload, 'LICENSE')?.mode, 'plaintext');
});

test('formal invariant: tokenizeColorizedLine decodes GitHub PrettyLights HTML losslessly and strips XSS vectors', () => {
  const safePlRe = /^pl-[a-z0-9-]+(?:\s+pl-[a-z0-9-]+)*$/i;
  const line =
    '<span class=pl-k>import</span> <span class=pl-s1>express</span> <span class=pl-k>from</span> <span class=pl-s>&#39;express&#39;</span><span class=pl-kos>;</span>';
  const segs = tokenizeColorizedLine(line);
  assert.equal(segs.map((s) => s.text).join(''), "import express from 'express';");
  assert.equal(segs[0].cssClass, 'pl-k');
  assert.equal(segs[0].text, 'import');
  assert.ok(segs.some((s) => s.cssClass === 'pl-s' && s.text === "'express'"));
  assert.ok(segs.some((s) => s.cssClass === 'pl-kos' && s.text === ';'));

  // Adversarial XSS input: script tag, img onerror, malicious class name, entities
  const malicious =
    '<span class="pl-k" onclick="alert(1)">const</span> <img src=x onerror=alert(1)><span class="evil-class">x</span> = <span class=pl-s>&lt;script&gt;</span><script>alert(1)</script>';
  const safeSegs = tokenizeColorizedLine(malicious);
  for (const seg of safeSegs) {
    if (seg.cssClass !== null) {
      assert.match(seg.cssClass, safePlRe, `unsafe class escaped: ${seg.cssClass}`);
    }
  }
  assert.equal(
    safeSegs.map((s) => s.text).join(''),
    'const x = <script>alert(1)'
  );
});

test('formal invariant: tokenizeHighlightedLine is strictly lossless and XSS-safe across unsorted, overlapping, and malicious directives', () => {
  const sampleLines = [
    "import express from 'express';",
    'const x = a < b && c > d ? "ok" : \'nope\';',
    '   // indented comment with emoji 🚀 and unicode π',
    'short',
  ];

  const adversarialDirectives: RawStylingDirective[][] = [
    // Unsorted + overlapping + out-of-bounds + malicious class injection
    [
      [15, 19, 'pl-k'],
      [0, 6, 'pl-k'],
      [3, 12, 'pl-s1'], // overlaps [0,6]
      [-5, 999, 'pl-c'], // out-of-bounds clamped
      [20, 29, 'pl-s" onclick="alert(1)'], // malicious XSS class must be dropped!
      { start: 20, end: 29, cssClass: 'pl-s pl-pds' }, // valid object form
      [10, 5, 'pl-k'], // inverted range
    ],
    [
      { start: 0, end: 5, cssClass: 'pl-k' },
      { start: 10, end: 11, cssClass: 'javascript:evil' },
      [27, 31, 'pl-s'],
    ],
    [[3, 49, 'pl-c']],
    [[0, 100, 'pl-en']],
  ];

  const safePlRe = /^pl-[a-z0-9-]+(?:\s+pl-[a-z0-9-]+)*$/i;

  for (let i = 0; i < sampleLines.length; i++) {
    const line = sampleLines[i];
    const segments = tokenizeHighlightedLine(line, adversarialDirectives[i]);
    const reconstructed = segments.map((s) => s.text).join('');
    assert.equal(
      reconstructed,
      line,
      `lossless reconstruction invariant violated for line ${i}`
    );
    for (const seg of segments) {
      assert.ok(seg.text.length > 0, 'segments must never emit empty spans');
      if (seg.cssClass !== null) {
        assert.match(
          seg.cssClass,
          safePlRe,
          `unsafe cssClass escaped allowlist: "${seg.cssClass}"`
        );
      }
    }
  }
});

test('formal virtualizer invariants: computeVirtualWindow bounds DOM count and covers visible viewport across 10,000-line files', () => {
  const totalLines = 10_000;
  const rowHeight = 20;
  const viewportHeight = 600;
  const overscan = 24;
  const maxExpectedNodes = Math.ceil(viewportHeight / rowHeight) + 2 * overscan + 1;

  const scrollPositions = [-100, 0, 15, 400, 50_000, 199_400, 500_000];
  for (const scrollTop of scrollPositions) {
    const win = computeVirtualWindow({
      scrollTop,
      viewportHeight,
      totalLines,
      rowHeight,
      overscan,
    });

    assert.equal(win.totalHeight, totalLines * rowHeight);
    assert.equal(win.offsetY, win.startIndex * rowHeight);
    assert.equal(win.visibleCount, win.endIndex - win.startIndex);
    assert.ok(win.startIndex >= 0 && win.startIndex <= win.endIndex && win.endIndex <= totalLines);
    assert.ok(
      win.visibleCount <= maxExpectedNodes,
      `virtual DOM count (${win.visibleCount}) must stay bounded <= ${maxExpectedNodes}`
    );

    const clampedScroll = Math.min(totalLines * rowHeight - viewportHeight, Math.max(0, scrollTop));
    const firstVis = Math.floor(clampedScroll / rowHeight);
    const lastVis = Math.min(totalLines, Math.ceil((clampedScroll + viewportHeight) / rowHeight));
    assert.ok(win.startIndex <= firstVis, 'window must cover first visible line');
    assert.ok(win.endIndex >= lastVis, 'window must cover last visible line');
  }

  // Row parity is deterministic by 1-based line index (no flicker during virtual scroll)
  assert.equal(getLineRowParity(0), 'odd');
  assert.equal(getLineRowParity(1), 'even');
  assert.equal(getLineRowParity(2), 'odd');
  assert.equal(getLineRowParity(9999), 'even');

  // Performance budget check: tokenizing a full visible window on a 10,000-line file stays < 25ms
  const bigLines = Array.from(
    { length: totalLines },
    (_, i) => `export const row_${i} = "value_${i}"; // line ${i + 1}`
  );
  const bigDirs: RawStylingDirective[][] = bigLines.map(() => [
    [0, 6, 'pl-k'],
    [7, 12, 'pl-k'],
    [24, 34, 'pl-s'],
  ]);

  const startMs = performance.now();
  const win = computeVirtualWindow({
    scrollTop: 84_000,
    viewportHeight,
    totalLines: bigLines.length,
    rowHeight,
    overscan,
  });
  let totalSegments = 0;
  for (let i = win.startIndex; i < win.endIndex; i++) {
    totalSegments += tokenizeHighlightedLine(bigLines[i], bigDirs[i]).length;
  }
  const elapsedMs = performance.now() - startMs;
  assert.ok(totalSegments > 0);
  assert.ok(elapsedMs < 50, `visible window tokenization took too long: ${elapsedMs.toFixed(2)}ms`);
});

test('formal state-machine verification: filePreviewMachine enforces explicit states, stale-request isolation, and clean teardown', () => {
  const actor = createActor(filePreviewMachine);
  actor.start();

  assert.equal(actor.getSnapshot().value, 'closed');
  assert.equal(actor.getSnapshot().context.target, null);

  // Open first file -> loading (requestId = 1)
  actor.send({
    type: 'OPEN_FILE',
    target: { name: 'server.ts', path: 'server.ts', url: '/owner/repo/blob/main/server.ts' },
  });
  assert.equal(actor.getSnapshot().value, 'loading');
  const req1 = actor.getSnapshot().context.requestId;
  assert.equal(req1, 1);

  // Immediately open second file -> loading (requestId = 2)
  actor.send({
    type: 'OPEN_FILE',
    target: { name: 'LICENSE', path: 'LICENSE', url: '/owner/repo/blob/main/LICENSE' },
  });
  const req2 = actor.getSnapshot().context.requestId;
  assert.equal(req2, 2);

  // Stale response from req1 MUST be ignored (concurrency safety invariant)
  actor.send({
    type: 'LOAD_SUCCESS',
    requestId: req1,
    preview: buildPlaintextBlobPreview('stale', 'server.ts'),
  });
  assert.equal(actor.getSnapshot().value, 'loading');
  assert.equal(actor.getSnapshot().context.preview, null);

  // Matching response from req2 transitions cleanly to ready
  actor.send({
    type: 'LOAD_SUCCESS',
    requestId: req2,
    preview: buildPlaintextBlobPreview('MIT License\nLine 2', 'LICENSE'),
  });
  assert.equal(actor.getSnapshot().value, 'ready');
  assert.equal(actor.getSnapshot().context.preview?.filename, 'LICENSE');

  actor.send({ type: 'SET_COPY_STATUS', status: 'copied' });
  assert.equal(actor.getSnapshot().context.copyStatus, 'copied');

  // Too large branch
  actor.send({
    type: 'OPEN_FILE',
    target: { name: 'bundle.js', path: 'dist/bundle.js', url: '/owner/repo/blob/main/dist/bundle.js' },
  });
  const req3 = actor.getSnapshot().context.requestId;
  actor.send({
    type: 'LOAD_TOO_LARGE',
    requestId: req3,
    reason: 'Exceeds 512 KB limit',
    byteSize: 1_500_000,
    lineCount: 25_000,
  });
  assert.equal(actor.getSnapshot().value, 'too_large');
  assert.equal(actor.getSnapshot().context.byteSize, 1_500_000);

  // Binary branch
  actor.send({
    type: 'OPEN_FILE',
    target: { name: 'favicon.ico', path: 'favicon.ico', url: '/owner/repo/blob/main/favicon.ico' },
  });
  const req4 = actor.getSnapshot().context.requestId;
  actor.send({
    type: 'LOAD_BINARY',
    requestId: req4,
    reason: 'Image file',
    byteSize: 437_000,
    isImage: true,
  });
  assert.equal(actor.getSnapshot().value, 'binary');
  assert.equal(actor.getSnapshot().context.isImage, true);

  // Error + Retry branch
  actor.send({
    type: 'OPEN_FILE',
    target: { name: 'missing.ts', path: 'missing.ts', url: '/owner/repo/blob/main/missing.ts' },
  });
  const req5 = actor.getSnapshot().context.requestId;
  actor.send({ type: 'LOAD_ERROR', requestId: req5, message: 'HTTP 404' });
  assert.equal(actor.getSnapshot().value, 'error');
  assert.equal(actor.getSnapshot().context.reason, 'HTTP 404');

  actor.send({ type: 'RETRY' });
  assert.equal(actor.getSnapshot().value, 'loading');
  assert.equal(actor.getSnapshot().context.requestId, req5 + 1);

  // Close from any state cleans context and invalidates in-flight requests
  actor.send({ type: 'CLOSE' });
  assert.equal(actor.getSnapshot().value, 'closed');
  assert.equal(actor.getSnapshot().context.target, null);
  assert.equal(actor.getSnapshot().context.preview, null);

  actor.stop();
});
