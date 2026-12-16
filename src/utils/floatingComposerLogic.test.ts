import test from 'node:test';
import assert from 'node:assert/strict';
import { createActor } from 'xstate';
import {
  FLOATING_BAR_HEIGHT,
  FLOATING_VIEWPORT_MARGIN,
  clampFloatingPosition,
  computeDefaultFloatingRect,
  createFloatingComposerMachineForInput,
  formatMarkdownQuote,
  isIssueOrPrPath,
  type FloatingComposerMode,
} from './floatingComposerLogic';

test('isIssueOrPrPath matches GitHub Issue and PR conversation URLs and rejects repo front pages and sub-tabs', () => {
  assert.equal(isIssueOrPrPath('/newlogic/aware24-app/issues/288'), true);
  assert.equal(isIssueOrPrPath('/newlogic/aware24-app/issues/288/'), true);
  assert.equal(isIssueOrPrPath('/refined-github/refined-github/issues/7000#issuecomment-123'), true);
  assert.equal(isIssueOrPrPath('/owner/repo/pull/4210'), true);
  assert.equal(isIssueOrPrPath('/owner/repo/pull/4210?w=1'), true);

  // Reject non-conversation routes
  const rejected = [
    '/',
    '/owner/repo',
    '/owner/repo/issues',
    '/owner/repo/issues/new',
    '/owner/repo/pulls',
    '/owner/repo/pull/4210/files',
    '/owner/repo/pull/4210/commits',
    '/owner/repo/tree/main',
    '/owner/repo/releases/tag/v1.0.0',
  ];
  for (const p of rejected) {
    assert.equal(isIssueOrPrPath(p), false, `must reject non-issue/PR path "${p}"`);
  }
});

test('formal invariant: clampFloatingPosition keeps composer and drag bar inside viewport and is idempotent across arbitrary coordinates', () => {
  const viewports = [
    { width: 390, height: 844 },
    { width: 768, height: 600 },
    { width: 1280, height: 720 },
    { width: 1440, height: 900 },
    { width: 2560, height: 1440 },
  ];
  const testCoords = [-5000, -100, 0, 15, 16, 200, 700, 1500, 9999, Number.NaN, Number.POSITIVE_INFINITY];

  for (const viewport of viewports) {
    const rect = computeDefaultFloatingRect(viewport);
    const size = { width: rect.width, height: rect.height };

    for (const rawX of testCoords) {
      for (const rawY of testCoords) {
        const clamped = clampFloatingPosition(
          { x: rawX, y: rawY },
          size,
          viewport,
          FLOATING_BAR_HEIGHT,
          FLOATING_VIEWPORT_MARGIN
        );

        assert.equal(Number.isFinite(clamped.x), true, 'clamped x must always be finite');
        assert.equal(Number.isFinite(clamped.y), true, 'clamped y must always be finite');

        // Left & top bar invariants
        assert.ok(clamped.x >= FLOATING_VIEWPORT_MARGIN, 'x must respect left margin');
        assert.ok(
          clamped.y - FLOATING_BAR_HEIGHT >= FLOATING_VIEWPORT_MARGIN,
          'drag toolbar top must respect top margin'
        );

        // Right & bottom invariants (when viewport can fit box + margins)
        if (size.width + FLOATING_VIEWPORT_MARGIN * 2 <= viewport.width) {
          assert.ok(
            clamped.x + size.width <= viewport.width - FLOATING_VIEWPORT_MARGIN,
            'composer right edge must stay within viewport'
          );
        }
        if (size.height + FLOATING_BAR_HEIGHT + FLOATING_VIEWPORT_MARGIN * 2 <= viewport.height) {
          assert.ok(
            clamped.y + size.height <= viewport.height - FLOATING_VIEWPORT_MARGIN,
            'composer bottom edge must stay within viewport'
          );
        }

        // Formal idempotency: clamp(clamp(p)) === clamp(p)
        const twice = clampFloatingPosition(
          clamped,
          size,
          viewport,
          FLOATING_BAR_HEIGHT,
          FLOATING_VIEWPORT_MARGIN
        );
        assert.deepEqual(twice, clamped, 'clampFloatingPosition must be idempotent');
      }
    }
  }
});

test('formatMarkdownQuote preserves existing draft text and cleanly formats multi-line quotes', () => {
  assert.equal(
    formatMarkdownQuote('1. A profile update could be written to another member record', ''),
    '> 1. A profile update could be written to another member record\n\n'
  );

  assert.equal(
    formatMarkdownQuote('Line A\n\nLine B', 'Point 1: Looks good.'),
    'Point 1: Looks good.\n\n> Line A\n>\n> Line B\n\n'
  );

  assert.equal(formatMarkdownQuote('   ', 'Existing text'), 'Existing text');
});

test('formal state-machine verification: floatingComposerMachine satisfies reachability, isolation, and viewport invariants across all transitions', () => {
  const validStates = new Set<FloatingComposerMode>(['disabled', 'floating', 'minimized', 'docked']);

  // Boot directly on an issue page with mod enabled -> floating
  const machine = createFloatingComposerMachineForInput({
    enabled: true,
    isIssueOrPrPage: true,
    viewport: { width: 1440, height: 900 },
  });
  const actor = createActor(machine);
  actor.start();

  const assertInvariants = () => {
    const snap = actor.getSnapshot();
    const mode = snap.value as FloatingComposerMode;
    assert.ok(validStates.has(mode), `state "${String(mode)}" must be an explicit finite mode`);
    const ctx = snap.context;
    assert.ok(ctx.x >= FLOATING_VIEWPORT_MARGIN);
    assert.ok(ctx.y >= FLOATING_VIEWPORT_MARGIN + FLOATING_BAR_HEIGHT);
    assert.ok(ctx.x + ctx.width <= ctx.viewport.width - FLOATING_VIEWPORT_MARGIN);
    assert.ok(ctx.y + ctx.height <= ctx.viewport.height - FLOATING_VIEWPORT_MARGIN);
  };

  assert.equal(actor.getSnapshot().value, 'floating');
  assertInvariants();

  // Dragging to extreme negative coordinates clamps cleanly & marks custom position
  actor.send({ type: 'DRAG_MOVE', x: -400, y: -200 });
  assert.equal(actor.getSnapshot().value, 'floating');
  assert.equal(actor.getSnapshot().context.hasCustomPosition, true);
  assert.equal(actor.getSnapshot().context.x, FLOATING_VIEWPORT_MARGIN);
  assert.equal(actor.getSnapshot().context.y, FLOATING_VIEWPORT_MARGIN + FLOATING_BAR_HEIGHT);
  assertInvariants();

  // Minimize -> Restore preserves custom dragged position
  actor.send({ type: 'MINIMIZE' });
  assert.equal(actor.getSnapshot().value, 'minimized');
  // DRAG_MOVE while minimized is ignored (state isolation)
  actor.send({ type: 'DRAG_MOVE', x: 500, y: 500 });
  assert.equal(actor.getSnapshot().context.x, FLOATING_VIEWPORT_MARGIN);
  actor.send({ type: 'RESTORE' });
  assert.equal(actor.getSnapshot().value, 'floating');
  assert.equal(actor.getSnapshot().context.x, FLOATING_VIEWPORT_MARGIN);
  assertInvariants();

  // Dock -> Float -> Reset Position
  actor.send({ type: 'DOCK' });
  assert.equal(actor.getSnapshot().value, 'docked');
  actor.send({ type: 'FLOAT' });
  assert.equal(actor.getSnapshot().value, 'floating');
  actor.send({ type: 'RESET_POSITION' });
  assert.equal(actor.getSnapshot().context.hasCustomPosition, false);
  assertInvariants();

  // Viewport shrink re-clamps safely
  actor.send({ type: 'DRAG_MOVE', x: 1200, y: 700 });
  actor.send({ type: 'RESIZE_VIEWPORT', viewport: { width: 800, height: 600 } });
  assertInvariants();

  // Disabling mod or leaving issue page from ANY active state transitions deterministically to 'disabled'
  for (const activeTarget of ['floating', 'minimized', 'docked'] as const) {
    actor.send({ type: 'SYNC_AVAILABILITY', enabled: true, isIssueOrPrPage: true });
    if (activeTarget === 'minimized') actor.send({ type: 'MINIMIZE' });
    if (activeTarget === 'docked') actor.send({ type: 'DOCK' });
    assert.equal(actor.getSnapshot().value, activeTarget);

    actor.send({ type: 'SYNC_AVAILABILITY', enabled: false, isIssueOrPrPage: true });
    assert.equal(actor.getSnapshot().value, 'disabled');
    assertInvariants();
  }

  actor.stop();
});
