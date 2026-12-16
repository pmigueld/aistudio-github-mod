import { setup, assign } from 'xstate';

export type GitHubIframeTheme = 'dark' | 'light';

export interface LiveIframeContext {
  repoSlug: string;
  theme: GitHubIframeTheme;
  reloadKey: number;
  errorMessage: string | null;
}

export type LiveIframeEvent =
  | { type: 'LOAD_REPO'; repoSlug: string }
  | { type: 'IFRAME_READY' }
  | { type: 'IFRAME_ERROR'; message: string }
  | { type: 'SET_THEME'; theme: GitHubIframeTheme }
  | { type: 'RELOAD' };

/**
 * Explicit finite state machine for the Live GitHub Iframe Simulator.
 * Eliminates implicit boolean flag combinations (e.g. loading + error + ready).
 */
export const liveIframeMachine = setup({
  types: {
    context: {} as LiveIframeContext,
    events: {} as LiveIframeEvent,
    input: {} as { initialRepoSlug: string; initialTheme?: GitHubIframeTheme },
  },
}).createMachine({
  id: 'liveGitHubIframe',
  initial: 'loading',
  context: ({ input }) => ({
    repoSlug: input.initialRepoSlug,
    theme: input.initialTheme ?? 'dark',
    reloadKey: 0,
    errorMessage: null,
  }),
  states: {
    loading: {
      on: {
        IFRAME_READY: {
          target: 'ready',
          actions: assign({ errorMessage: null }),
        },
        IFRAME_ERROR: {
          target: 'error',
          actions: assign({
            errorMessage: ({ event }) => event.message,
          }),
        },
        LOAD_REPO: {
          target: 'loading',
          reenter: true,
          actions: assign({
            repoSlug: ({ event }) => event.repoSlug,
            reloadKey: ({ context }) => context.reloadKey + 1,
            errorMessage: null,
          }),
        },
        SET_THEME: {
          actions: assign({
            theme: ({ event }) => event.theme,
          }),
        },
        RELOAD: {
          target: 'loading',
          reenter: true,
          actions: assign({
            reloadKey: ({ context }) => context.reloadKey + 1,
            errorMessage: null,
          }),
        },
      },
    },
    ready: {
      on: {
        LOAD_REPO: {
          target: 'loading',
          actions: assign({
            repoSlug: ({ event }) => event.repoSlug,
            reloadKey: ({ context }) => context.reloadKey + 1,
            errorMessage: null,
          }),
        },
        SET_THEME: {
          actions: assign({
            theme: ({ event }) => event.theme,
          }),
        },
        RELOAD: {
          target: 'loading',
          actions: assign({
            reloadKey: ({ context }) => context.reloadKey + 1,
            errorMessage: null,
          }),
        },
        IFRAME_ERROR: {
          target: 'error',
          actions: assign({
            errorMessage: ({ event }) => event.message,
          }),
        },
      },
    },
    error: {
      on: {
        LOAD_REPO: {
          target: 'loading',
          actions: assign({
            repoSlug: ({ event }) => event.repoSlug,
            reloadKey: ({ context }) => context.reloadKey + 1,
            errorMessage: null,
          }),
        },
        RELOAD: {
          target: 'loading',
          actions: assign({
            reloadKey: ({ context }) => context.reloadKey + 1,
            errorMessage: null,
          }),
        },
        SET_THEME: {
          actions: assign({
            theme: ({ event }) => event.theme,
          }),
        },
      },
    },
  },
});
