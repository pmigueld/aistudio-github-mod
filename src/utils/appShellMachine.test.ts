import test from 'node:test';
import assert from 'node:assert/strict';
import { createActor } from 'xstate';
import {
  createAppShellMachine,
  resolveEffectiveTheme,
  parseStoredThemePreference,
  parseInitialAppLocation,
  ThemePreference,
} from './appShellMachine';
import { DEFAULT_PREVIEW_REPO, OPEN_SOURCE_REPO_URL, FEATURED_PREVIEW_REPOS } from './repoConfig';

test('resolveEffectiveTheme exhaustively satisfies OS-following and override invariants', () => {
  // Formal exhaustive verification over the full finite domain:
  // ThemePreference (3) x systemIsDark (2) = 6 states
  const preferences: ThemePreference[] = ['system', 'light', 'dark'];
  const osStates: boolean[] = [false, true];

  for (const pref of preferences) {
    for (const systemIsDark of osStates) {
      const resolved = resolveEffectiveTheme(pref, systemIsDark);
      assert.ok(resolved === 'light' || resolved === 'dark');

      if (pref === 'system') {
        assert.equal(resolved, systemIsDark ? 'dark' : 'light');
      } else {
        assert.equal(resolved, pref);
      }
    }
  }
});

test('parseStoredThemePreference sanitizes invalid values safely to system', () => {
  assert.equal(parseStoredThemePreference('dark'), 'dark');
  assert.equal(parseStoredThemePreference('light'), 'light');
  assert.equal(parseStoredThemePreference('system'), 'system');
  assert.equal(parseStoredThemePreference(null), 'system');
  assert.equal(parseStoredThemePreference(undefined), 'system');
  assert.equal(parseStoredThemePreference('solarized-neon'), 'system');
});

test('the default demo and first preset point to the project repository', () => {
  assert.equal(OPEN_SOURCE_REPO_URL, 'https://github.com/pmigueld/aistudio-github-mod');
  assert.equal(DEFAULT_PREVIEW_REPO, 'pmigueld/aistudio-github-mod');
  assert.equal(FEATURED_PREVIEW_REPOS[0].slug, DEFAULT_PREVIEW_REPO);
  assert.equal(parseInitialAppLocation('?view=simulator').initialRepoSlug, DEFAULT_PREVIEW_REPO);
});

test('parseInitialAppLocation handles intro default, autostart, and direct repo query params', () => {
  assert.deepEqual(parseInitialAppLocation(''), {
    initialRoute: 'intro',
    initialRepoSlug: DEFAULT_PREVIEW_REPO,
  });

  assert.deepEqual(parseInitialAppLocation('?autostart=1'), {
    initialRoute: 'simulator',
    initialRepoSlug: DEFAULT_PREVIEW_REPO,
  });

  assert.deepEqual(parseInitialAppLocation('?repo=mattpocock/skills'), {
    initialRoute: 'simulator',
    initialRepoSlug: 'mattpocock/skills',
  });

  assert.deepEqual(
    parseInitialAppLocation('?repo=https%3A%2F%2Fgithub.com%2Frefined-github%2Frefined-github'),
    {
      initialRoute: 'simulator',
      initialRepoSlug: 'refined-github/refined-github',
    }
  );

  // Invalid repo param falls back to intro cleanly
  assert.deepEqual(parseInitialAppLocation('?repo=not-a-repo'), {
    initialRoute: 'intro',
    initialRepoSlug: DEFAULT_PREVIEW_REPO,
  });
});

test('createAppShellMachine transitions cleanly between intro and simulator while preserving theme', () => {
  const machine = createAppShellMachine('intro');
  const actor = createActor(machine, {
    input: {
      initialRepoSlug: 'owner/repo',
      initialThemePreference: 'system',
      systemIsDark: true,
    },
  });
  actor.start();

  assert.equal(actor.getSnapshot().value, 'intro');
  assert.equal(
    resolveEffectiveTheme(
      actor.getSnapshot().context.themePreference,
      actor.getSnapshot().context.systemIsDark
    ),
    'dark'
  );

  // OS switches to light mode -> system preference follows automatically
  actor.send({ type: 'SYSTEM_THEME_CHANGED', isDark: false });
  assert.equal(
    resolveEffectiveTheme(
      actor.getSnapshot().context.themePreference,
      actor.getSnapshot().context.systemIsDark
    ),
    'light'
  );

  // Launching simulator with a custom repo transitions route and updates activeRepoSlug
  actor.send({ type: 'OPEN_SIMULATOR', repoSlug: 'mattpocock/skills' });
  assert.equal(actor.getSnapshot().value, 'simulator');
  assert.equal(actor.getSnapshot().context.activeRepoSlug, 'mattpocock/skills');

  // Explicit theme override persists across route changes
  actor.send({ type: 'SET_THEME_PREFERENCE', preference: 'dark' });
  actor.send({ type: 'OPEN_INTRO' });
  assert.equal(actor.getSnapshot().value, 'intro');
  assert.equal(actor.getSnapshot().context.themePreference, 'dark');
  assert.equal(
    resolveEffectiveTheme(
      actor.getSnapshot().context.themePreference,
      actor.getSnapshot().context.systemIsDark
    ),
    'dark'
  );

  actor.stop();
});
