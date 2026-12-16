import { setup, assign } from 'xstate';
import { parseGitHubPreviewTarget } from './githubFrameProxy';
import { DEFAULT_PREVIEW_REPO } from './repoConfig';

export type AppRoute = 'intro' | 'simulator';
export type ThemePreference = 'system' | 'light' | 'dark';
export type EffectiveTheme = 'light' | 'dark';

export interface AppShellContext {
  activeRepoSlug: string;
  themePreference: ThemePreference;
  systemIsDark: boolean;
}

export type AppShellEvent =
  | { type: 'OPEN_INTRO' }
  | { type: 'OPEN_SIMULATOR'; repoSlug?: string }
  | { type: 'SET_THEME_PREFERENCE'; preference: ThemePreference }
  | { type: 'SYSTEM_THEME_CHANGED'; isDark: boolean };

export interface AppShellInput {
  initialRoute?: AppRoute;
  initialRepoSlug?: string;
  initialThemePreference?: ThemePreference;
  systemIsDark?: boolean;
}

/**
 * Pure total function resolving the active visual theme from user preference and OS dark mode.
 */
export function resolveEffectiveTheme(
  preference: ThemePreference,
  systemIsDark: boolean
): EffectiveTheme {
  if (preference === 'dark') return 'dark';
  if (preference === 'light') return 'light';
  return systemIsDark ? 'dark' : 'light';
}

/**
 * Sanitizes any persisted storage value into an explicit ThemePreference.
 */
export function parseStoredThemePreference(raw: string | null | undefined): ThemePreference {
  if (raw === 'dark' || raw === 'light' || raw === 'system') {
    return raw;
  }
  return 'system';
}

/**
 * Resolves initial route and repository from URL query parameters:
 * - `?repo=owner/repo` opens the simulator directly on that repo
 * - `?autostart=1` or `?view=simulator` opens the simulator directly on the default repo
 * - Otherwise lands on the Intro page
 */
export function parseInitialAppLocation(search: string): {
  initialRoute: AppRoute;
  initialRepoSlug: string;
} {
  const params = new URLSearchParams(search);
  const rawRepo = params.get('repo');
  const parsedRepo = rawRepo ? parseGitHubPreviewTarget(rawRepo) : null;
  const autostart = params.get('autostart') === '1' || params.get('view') === 'simulator';

  if (parsedRepo) {
    return {
      initialRoute: 'simulator',
      initialRepoSlug: parsedRepo.slug,
    };
  }

  return {
    initialRoute: autostart ? 'simulator' : 'intro',
    initialRepoSlug: DEFAULT_PREVIEW_REPO,
  };
}

/**
 * Explicit XState machine factory governing app navigation ('intro' | 'simulator'),
 * active preview repository, and Solarized OS-following theme preference.
 * Minimizes implicit states by making routes explicit finite states.
 */
export function createAppShellMachine(initialRoute: AppRoute) {
  return setup({
    types: {
      context: {} as AppShellContext,
      events: {} as AppShellEvent,
      input: {} as Omit<AppShellInput, 'initialRoute'>,
    },
  }).createMachine({
    id: 'appShell',
    initial: initialRoute,
    context: ({ input }) => ({
      activeRepoSlug: input.initialRepoSlug ?? DEFAULT_PREVIEW_REPO,
      themePreference: input.initialThemePreference ?? 'system',
      systemIsDark: input.systemIsDark ?? false,
    }),
    on: {
      SET_THEME_PREFERENCE: {
        actions: assign({
          themePreference: ({ event }) => event.preference,
        }),
      },
      SYSTEM_THEME_CHANGED: {
        actions: assign({
          systemIsDark: ({ event }) => event.isDark,
        }),
      },
    },
    states: {
      intro: {
        on: {
          OPEN_SIMULATOR: {
            target: 'simulator',
            actions: assign({
              activeRepoSlug: ({ context, event }) =>
                event.repoSlug && event.repoSlug.trim()
                  ? event.repoSlug.trim()
                  : context.activeRepoSlug,
            }),
          },
        },
      },
      simulator: {
        on: {
          OPEN_INTRO: {
            target: 'intro',
          },
          OPEN_SIMULATOR: {
            actions: assign({
              activeRepoSlug: ({ context, event }) =>
                event.repoSlug && event.repoSlug.trim()
                  ? event.repoSlug.trim()
                  : context.activeRepoSlug,
            }),
          },
        },
      },
    },
  });
}
