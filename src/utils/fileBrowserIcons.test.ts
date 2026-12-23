import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_GITHUB_FILE_ICON_KINDS,
  GITHUB_OCTICON_SPECS,
  normalizeTreeEntryContentType,
  resolveFileBrowserIconKind,
  type TreeEntryContentType,
} from './fileBrowserIcons';

test('resolveFileBrowserIconKind maps directories, files, submodules, and symlinks deterministically', () => {
  assert.equal(resolveFileBrowserIconKind({ type: 'dir' }, false), 'directory');
  assert.equal(resolveFileBrowserIconKind({ type: 'dir' }, true), 'directory_open');
  assert.equal(
    resolveFileBrowserIconKind({ type: 'dir', contentType: 'directory' }, true),
    'directory_open'
  );
  assert.equal(resolveFileBrowserIconKind({ type: 'file' }, false), 'file');
  assert.equal(resolveFileBrowserIconKind({ type: 'file' }, true), 'file');
  assert.equal(
    resolveFileBrowserIconKind({ type: 'dir', contentType: 'submodule' }, false),
    'submodule'
  );
  assert.equal(
    resolveFileBrowserIconKind({ type: 'dir', contentType: 'submodule' }, true),
    'submodule'
  );
  assert.equal(
    resolveFileBrowserIconKind({ type: 'dir', contentType: 'symlink_directory' }, false),
    'symlink_directory'
  );
  assert.equal(
    resolveFileBrowserIconKind({ type: 'file', contentType: 'symlink_file' }, false),
    'symlink_file'
  );
  // Unknown contentType falls back safely to structural type
  assert.equal(
    resolveFileBrowserIconKind({ type: 'dir', contentType: 'unknown_kind' }, false),
    'directory'
  );
  assert.equal(
    resolveFileBrowserIconKind({ type: 'file', contentType: undefined }, true),
    'file'
  );
});

test('formal invariants: exhaustive icon mapping & Octicon spec integrity', () => {
  const entryTypes: Array<'dir' | 'file'> = ['dir', 'file'];
  const contentTypes: Array<TreeEntryContentType | string | undefined> = [
    undefined,
    'directory',
    'file',
    'submodule',
    'symlink_directory',
    'symlink_file',
    'custom-unknown',
  ];
  const selections = [false, true];

  // Invariant 1: Totality across the entire Cartesian product of inputs
  for (const type of entryTypes) {
    for (const contentType of contentTypes) {
      const normalized = normalizeTreeEntryContentType(contentType, type);
      assert.ok(
        ['directory', 'file', 'submodule', 'symlink_directory', 'symlink_file'].includes(
          normalized
        ),
        `normalized contentType must belong to closed union (got ${normalized})`
      );
      for (const isSelected of selections) {
        const iconKind = resolveFileBrowserIconKind({ type, contentType }, isSelected);
        assert.ok(
          iconKind in GITHUB_OCTICON_SPECS,
          `resolved icon kind "${iconKind}" must exist in GITHUB_OCTICON_SPECS`
        );
        // Only plain directories switch to directory_open when selected
        if (iconKind === 'directory_open') {
          assert.equal(normalized, 'directory');
          assert.equal(isSelected, true);
        }
      }
    }
  }

  // Invariant 2: Every Octicon spec has valid GitHub DOM selectors, 16x16 viewBox, and safe SVG path data
  const emojiRegex = /[\u{1F300}-\u{1FAFF}]/u;
  const safePathRegex = /^[MmLlHhVvCcSsQqTtAaZz0-9.,\s+-]+$/;

  for (const kind of ALL_GITHUB_FILE_ICON_KINDS) {
    const spec = GITHUB_OCTICON_SPECS[kind];
    assert.ok(spec, `spec must exist for ${kind}`);
    assert.equal(spec.kind, kind);
    assert.equal(spec.viewBox, '0 0 16 16');
    assert.ok(
      spec.octiconClass.startsWith('octicon-'),
      `octiconClass for ${kind} must start with octicon-`
    );
    assert.ok(
      spec.domSelectors.length >= 1,
      `spec for ${kind} must declare at least one GitHub DOM selector to reuse existing icons`
    );
    for (const sel of spec.domSelectors) {
      assert.ok(
        sel.startsWith('svg.octicon-'),
        `DOM selector "${sel}" must target a GitHub Octicon SVG`
      );
    }
    assert.ok(
      spec.fallbackPaths.length >= 1,
      `spec for ${kind} must define at least one fallback Octicon path`
    );
    for (const d of spec.fallbackPaths) {
      assert.ok(d.length > 20, `fallback path for ${kind} must be non-trivial`);
      assert.equal(emojiRegex.test(d), false, `fallback path for ${kind} must never contain emoji`);
      assert.ok(
        safePathRegex.test(d),
        `fallback path for ${kind} must contain only valid SVG path commands and numbers`
      );
    }
  }
});
