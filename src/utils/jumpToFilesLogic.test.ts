import test from 'node:test';
import assert from 'node:assert/strict';
import { createActor } from 'xstate';
import {
  shouldShowJumpToFilesButton,
  resolveJumpInsertionStrategy,
  computeFilesScrollTarget,
  jumpToFilesMachine,
} from './jumpToFilesLogic';

test('formal truth-table verification: shouldShowJumpToFilesButton holds iff all 4 prerequisites are true', () => {
  const bools = [false, true];
  let trueCount = 0;

  for (const prioritizeReadme of bools) {
    for (const isRepoFrontPage of bools) {
      for (const hasReadmeHeader of bools) {
        for (const hasFilesSection of bools) {
          const result = shouldShowJumpToFilesButton({
            prioritizeReadme,
            isRepoFrontPage,
            hasReadmeHeader,
            hasFilesSection,
          });
          const expected =
            prioritizeReadme && isRepoFrontPage && hasReadmeHeader && hasFilesSection;
          assert.equal(result, expected);
          if (result) trueCount += 1;
        }
      }
    }
  }

  assert.equal(trueCount, 1, 'exactly 1 of 16 boolean combinations enables the button');
});

test('formal invariant: computeFilesScrollTarget always stays within [0, maxScrollY] and handles degenerate inputs', () => {
  const elementTops = [-1200, -10, 0, 64, 450, 2800, 99999, Number.NaN, Number.POSITIVE_INFINITY];
  const scrollYs = [-50, 0, 120, 1500, Number.NaN];
  const docHeights = [0, 600, 900, 4200];
  const viewportHeights = [0, 768, 900, 1200];
  const offsets = [-10, 0, 64, 120];

  for (const elementTop of elementTops) {
    for (const currentScrollY of scrollYs) {
      for (const documentHeight of docHeights) {
        for (const viewportHeight of viewportHeights) {
          for (const stickyHeaderOffset of offsets) {
            const target = computeFilesScrollTarget({
              elementTop,
              currentScrollY,
              stickyHeaderOffset,
              documentHeight,
              viewportHeight,
            });
            const maxScrollY = Math.max(0, documentHeight - viewportHeight);
            assert.equal(Number.isFinite(target), true, 'target must always be finite');
            assert.equal(Number.isInteger(target), true, 'target must be an integer pixel');
            assert.ok(target >= 0, `target ${target} must be >= 0`);
            assert.ok(target <= maxScrollY, `target ${target} must be <= maxScrollY ${maxScrollY}`);
          }
        }
      }
    }
  }

  // Concrete realistic case: files list starts at viewport y=1820 while at scrollY=0, 64px header clearance
  assert.equal(
    computeFilesScrollTarget({
      elementTop: 1820,
      currentScrollY: 0,
      stickyHeaderOffset: 64,
      documentHeight: 3200,
      viewportHeight: 900,
    }),
    1756
  );
});

test('resolveJumpInsertionStrategy enforces strict priority order across all 16 candidate combinations', () => {
  const bools = [false, true];
  for (const hasBranchRow of bools) {
    for (const hasRightActionButton of bools) {
      for (const hasReadmeHeaderSlot of bools) {
        for (const hasReadmeHeaderBar of bools) {
          const got = resolveJumpInsertionStrategy({
            hasBranchRow,
            hasRightActionButton,
            hasReadmeHeaderSlot,
            hasReadmeHeaderBar,
          });
          const expected = hasBranchRow
            ? 'branch_row_end'
            : hasRightActionButton
            ? 'before_right_actions'
            : hasReadmeHeaderSlot
            ? 'inside_readme_header_slot'
            : hasReadmeHeaderBar
            ? 'append_readme_header'
            : 'none';
          assert.equal(got, expected);
        }
      }
    }
  }
});

test('formal state-machine verification: jumpToFilesMachine enforces reachability, guard isolation, and clean teardown', () => {
  const actor = createActor(jumpToFilesMachine, { input: {} });
  actor.start();

  // Initial state is hidden; JUMP must be a no-op while hidden
  assert.equal(actor.getSnapshot().value, 'hidden');
  actor.send({ type: 'JUMP', targetY: 1200 });
  assert.equal(actor.getSnapshot().value, 'hidden');
  assert.equal(actor.getSnapshot().context.jumpCount, 0);

  // Partial prerequisites stay hidden
  actor.send({
    type: 'SYNC_CONTEXT',
    prioritizeReadme: false,
    isRepoFrontPage: true,
    hasReadmeHeader: true,
    hasFilesSection: true,
  });
  assert.equal(actor.getSnapshot().value, 'hidden');

  // All prerequisites met -> ready
  actor.send({
    type: 'SYNC_CONTEXT',
    prioritizeReadme: true,
    isRepoFrontPage: true,
    hasReadmeHeader: true,
    hasFilesSection: true,
  });
  assert.equal(actor.getSnapshot().value, 'ready');

  // Clicking Jump transitions to jumping and records sanitized scroll target
  actor.send({ type: 'JUMP', targetY: 1450.4 });
  assert.equal(actor.getSnapshot().value, 'jumping');
  assert.equal(actor.getSnapshot().context.jumpCount, 1);
  assert.equal(actor.getSnapshot().context.lastScrollTargetY, 1450);

  // Rapid second click while jumping stays in jumping and increments jumpCount
  actor.send({ type: 'JUMP', targetY: 1600 });
  assert.equal(actor.getSnapshot().value, 'jumping');
  assert.equal(actor.getSnapshot().context.jumpCount, 2);
  assert.equal(actor.getSnapshot().context.lastScrollTargetY, 1600);

  // Highlight timer finishes -> returns to ready
  actor.send({ type: 'HIGHLIGHT_DONE' });
  assert.equal(actor.getSnapshot().value, 'ready');

  // Turning off prioritizeReadme while jumping immediately transitions to hidden
  actor.send({ type: 'JUMP', targetY: 900 });
  assert.equal(actor.getSnapshot().value, 'jumping');
  actor.send({
    type: 'SYNC_CONTEXT',
    prioritizeReadme: false,
    isRepoFrontPage: true,
    hasReadmeHeader: true,
    hasFilesSection: true,
  });
  assert.equal(actor.getSnapshot().value, 'hidden');

  // Reset clears context cleanly
  actor.send({ type: 'RESET' });
  assert.equal(actor.getSnapshot().value, 'hidden');
  assert.equal(actor.getSnapshot().context.jumpCount, 0);
  assert.equal(actor.getSnapshot().context.lastScrollTargetY, null);

  actor.stop();
});
