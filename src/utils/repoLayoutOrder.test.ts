import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FILES_FLEX_ORDER,
  LATEST_COMMIT_FLEX_ORDER,
  README_FLEX_ORDER,
  resolveRepoMainLayout,
  selectFileBrowserAnchor,
  type AnchorCandidate,
} from './repoLayoutOrder';

test('resolveRepoMainLayout hoists latest commit above README and keeps files below when enabled', () => {
  const plan = resolveRepoMainLayout({
    prioritizeReadme: true,
    hasLatestCommitBar: true,
    hasReadme: true,
    hasDirectoryContent: true,
    isLatestCommitDistinctFromDirectory: true,
  });

  assert.equal(plan.state, 'hoisted_above_readme');
  assert.equal(plan.useDisplayContentsOnFilesBranch, true);
  assert.deepEqual(plan.visualOrder, ['latest_commit', 'readme', 'files']);
  assert.equal(plan.flexOrders.latest_commit, LATEST_COMMIT_FLEX_ORDER);
  assert.equal(plan.flexOrders.readme, README_FLEX_ORDER);
  assert.equal(plan.flexOrders.files, FILES_FLEX_ORDER);
  assert.ok(plan.flexOrders.latest_commit! < plan.flexOrders.readme!);
  assert.ok(plan.flexOrders.readme! < plan.flexOrders.files!);
});

test('formal truth-table verification: all 32 input combinations satisfy layout & safety invariants', () => {
  const bools = [false, true] as const;

  for (const prioritizeReadme of bools) {
    for (const hasLatestCommitBar of bools) {
      for (const hasReadme of bools) {
        for (const hasDirectoryContent of bools) {
          for (const isLatestCommitDistinctFromDirectory of bools) {
            const plan = resolveRepoMainLayout({
              prioritizeReadme,
              hasLatestCommitBar,
              hasReadme,
              hasDirectoryContent,
              isLatestCommitDistinctFromDirectory,
            });

            // Invariant 1: display: contents is enabled iff state === 'hoisted_above_readme'
            assert.equal(
              plan.useDisplayContentsOnFilesBranch,
              plan.state === 'hoisted_above_readme'
            );

            // Invariant 2: hoisted_above_readme holds iff ALL 5 safety prerequisites are true
            const expectedHoisted =
              prioritizeReadme &&
              hasLatestCommitBar &&
              hasReadme &&
              hasDirectoryContent &&
              isLatestCommitDistinctFromDirectory;
            assert.equal(plan.state === 'hoisted_above_readme', expectedHoisted);

            // Invariant 3: When disabled, zero flex orders are applied and native order is preserved
            if (!prioritizeReadme) {
              assert.equal(plan.state, 'disabled');
              assert.equal(plan.flexOrders.latest_commit, null);
              assert.equal(plan.flexOrders.readme, null);
              assert.equal(plan.flexOrders.files, null);
              if (hasLatestCommitBar && hasDirectoryContent) {
                assert.ok(
                  plan.visualOrder.indexOf('latest_commit') < plan.visualOrder.indexOf('files')
                );
              }
              if (hasDirectoryContent && hasReadme) {
                assert.ok(plan.visualOrder.indexOf('files') < plan.visualOrder.indexOf('readme'));
              }
            }

            // Invariant 4: When hoisted, strict order is latest_commit -> readme -> files
            if (plan.state === 'hoisted_above_readme') {
              assert.deepEqual(plan.visualOrder, ['latest_commit', 'readme', 'files']);
              assert.ok(
                (plan.flexOrders.latest_commit as number) < (plan.flexOrders.readme as number) &&
                  (plan.flexOrders.readme as number) < (plan.flexOrders.files as number)
              );
            }

            // Invariant 5: visualOrder contains each present section exactly once
            assert.equal(plan.visualOrder.includes('latest_commit'), hasLatestCommitBar);
            assert.equal(plan.visualOrder.includes('readme'), hasReadme);
            assert.equal(plan.visualOrder.includes('files'), hasDirectoryContent);
            assert.equal(new Set(plan.visualOrder).size, plan.visualOrder.length);
          }
        }
      }
    }
  }
});

test('selectFileBrowserAnchor never selects a display: contents wrapper and prefers visible file browser', () => {
  const candidates: AnchorCandidate[] = [
    {
      id: 'files-branch',
      kind: 'files_branch',
      connected: true,
      height: 0,
      usesDisplayContents: true,
    },
    {
      id: 'directory-content',
      kind: 'directory_content',
      connected: true,
      height: 410,
      usesDisplayContents: false,
    },
    {
      id: 'miller-wrapper',
      kind: 'miller_wrapper',
      connected: true,
      height: 390,
      usesDisplayContents: false,
    },
    {
      id: 'native-table',
      kind: 'native_table',
      connected: true,
      height: 0,
      usesDisplayContents: false,
    },
  ];

  // With Miller Columns enabled, selects the Miller wrapper
  assert.equal(selectFileBrowserAnchor(candidates)?.id, 'miller-wrapper');

  // With Miller Columns hidden (height 0), selects directory_content (native table container)
  const withoutMiller = candidates.map((c) =>
    c.kind === 'miller_wrapper' ? { ...c, height: 0 } : c
  );
  assert.equal(selectFileBrowserAnchor(withoutMiller)?.id, 'directory-content');

  // Never selects display: contents container even if it is the only connected candidate
  assert.equal(
    selectFileBrowserAnchor([
      {
        id: 'files-branch',
        kind: 'files_branch',
        connected: true,
        height: 0,
        usesDisplayContents: true,
      },
    ]),
    null
  );
});
