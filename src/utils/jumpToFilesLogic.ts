import { assign, setup } from 'xstate';

export type JumpToFilesState = 'hidden' | 'ready' | 'jumping';

export interface JumpToFilesVisibilityInput {
  prioritizeReadme: boolean;
  isRepoFrontPage: boolean;
  hasReadmeHeader: boolean;
  hasFilesSection: boolean;
}

export interface FilesScrollGeometryInput {
  elementTop: number;
  currentScrollY: number;
  stickyHeaderOffset?: number;
  documentHeight: number;
  viewportHeight: number;
}

export type JumpInsertionStrategy =
  | 'branch_row_end'
  | 'before_right_actions'
  | 'inside_readme_header_slot'
  | 'append_readme_header'
  | 'none';

export interface JumpInsertionCandidates {
  hasBranchRow: boolean;
  hasRightActionButton: boolean;
  hasReadmeHeaderSlot: boolean;
  hasReadmeHeaderBar: boolean;
}

export interface JumpToFilesContext {
  prioritizeReadme: boolean;
  isRepoFrontPage: boolean;
  hasReadmeHeader: boolean;
  hasFilesSection: boolean;
  jumpCount: number;
  lastScrollTargetY: number | null;
}

export type JumpToFilesEvent =
  | ({ type: 'SYNC_CONTEXT' } & JumpToFilesVisibilityInput)
  | { type: 'JUMP'; targetY: number }
  | { type: 'HIGHLIGHT_DONE' }
  | { type: 'RESET' };

/**
 * Pure visibility predicate: the Jump-to-Files button is shown iff the README
 * is hoisted above the files list on a repository front page with both sections present.
 */
export function shouldShowJumpToFilesButton(input: JumpToFilesVisibilityInput): boolean {
  return Boolean(
    input.prioritizeReadme &&
      input.isRepoFrontPage &&
      input.hasReadmeHeader &&
      input.hasFilesSection
  );
}

/**
 * Pure deterministic insertion placement priority:
 *  1. Far right end of the branch dropdown / Branches / Tags row above the README
 *  2. Fallback to GitHub's README header bar if the branch row is unavailable
 */
export function resolveJumpInsertionStrategy(
  candidates: JumpInsertionCandidates
): JumpInsertionStrategy {
  if (candidates.hasBranchRow) return 'branch_row_end';
  if (candidates.hasRightActionButton) return 'before_right_actions';
  if (candidates.hasReadmeHeaderSlot) return 'inside_readme_header_slot';
  if (candidates.hasReadmeHeaderBar) return 'append_readme_header';
  return 'none';
}

/**
 * Computes a safely clamped vertical scroll target so the files section lands
 * just below GitHub's sticky header without ever returning negative, NaN, or
 * out-of-bounds coordinates.
 */
export function computeFilesScrollTarget(input: FilesScrollGeometryInput): number {
  const safeElementTop = Number.isFinite(input.elementTop) ? input.elementTop : 0;
  const safeCurrentScrollY = Number.isFinite(input.currentScrollY)
    ? Math.max(0, input.currentScrollY)
    : 0;
  const safeOffset = Number.isFinite(input.stickyHeaderOffset ?? 64)
    ? Math.max(0, input.stickyHeaderOffset ?? 64)
    : 64;
  const safeDocHeight = Number.isFinite(input.documentHeight)
    ? Math.max(0, input.documentHeight)
    : 0;
  const safeViewportHeight = Number.isFinite(input.viewportHeight)
    ? Math.max(0, input.viewportHeight)
    : 0;

  const maxScrollY = Math.max(0, safeDocHeight - safeViewportHeight);
  const rawTarget = Math.round(safeElementTop + safeCurrentScrollY - safeOffset);
  return Math.min(maxScrollY, Math.max(0, rawTarget));
}

/**
 * Explicit XState v5 state machine eliminating implicit UI flags for the
 * above-the-fold Jump-to-Files action.
 *
 * States:
 *  - hidden:  button is hidden because README isn't hoisted above files or page isn't a repo front page
 *  - ready:   button is visible in the README header row and ready to jump
 *  - jumping: user triggered scroll to files and the files section is briefly highlighted
 */
export const jumpToFilesMachine = setup({
  types: {
    context: {} as JumpToFilesContext,
    events: {} as JumpToFilesEvent,
    input: {} as Partial<JumpToFilesVisibilityInput> | undefined,
  },
  guards: {
    canShow: ({ event }) => {
      if (event.type !== 'SYNC_CONTEXT') return false;
      return shouldShowJumpToFilesButton(event);
    },
    cannotShow: ({ event }) => {
      if (event.type !== 'SYNC_CONTEXT') return false;
      return !shouldShowJumpToFilesButton(event);
    },
  },
  actions: {
    syncContext: assign(({ context, event }) => {
      if (event.type !== 'SYNC_CONTEXT') return context;
      return {
        prioritizeReadme: Boolean(event.prioritizeReadme),
        isRepoFrontPage: Boolean(event.isRepoFrontPage),
        hasReadmeHeader: Boolean(event.hasReadmeHeader),
        hasFilesSection: Boolean(event.hasFilesSection),
      };
    }),
    recordJump: assign(({ context, event }) => {
      if (event.type !== 'JUMP') return context;
      const sanitizedY = Number.isFinite(event.targetY) ? Math.max(0, Math.round(event.targetY)) : 0;
      return {
        jumpCount: context.jumpCount + 1,
        lastScrollTargetY: sanitizedY,
      };
    }),
    resetContext: assign(() => ({
      prioritizeReadme: false,
      isRepoFrontPage: false,
      hasReadmeHeader: false,
      hasFilesSection: false,
      jumpCount: 0,
      lastScrollTargetY: null,
    })),
  },
}).createMachine({
  id: 'jumpToFiles',
  initial: 'hidden',
  context: ({ input }) => ({
    prioritizeReadme: Boolean(input?.prioritizeReadme),
    isRepoFrontPage: Boolean(input?.isRepoFrontPage),
    hasReadmeHeader: Boolean(input?.hasReadmeHeader),
    hasFilesSection: Boolean(input?.hasFilesSection),
    jumpCount: 0,
    lastScrollTargetY: null,
  }),
  states: {
    hidden: {
      on: {
        SYNC_CONTEXT: [
          { guard: 'canShow', target: 'ready', actions: 'syncContext' },
          { actions: 'syncContext' },
        ],
        RESET: { actions: 'resetContext' },
      },
    },
    ready: {
      on: {
        SYNC_CONTEXT: [
          { guard: 'cannotShow', target: 'hidden', actions: 'syncContext' },
          { actions: 'syncContext' },
        ],
        JUMP: {
          target: 'jumping',
          actions: 'recordJump',
        },
        RESET: {
          target: 'hidden',
          actions: 'resetContext',
        },
      },
    },
    jumping: {
      on: {
        SYNC_CONTEXT: [
          { guard: 'cannotShow', target: 'hidden', actions: 'syncContext' },
          { actions: 'syncContext' },
        ],
        JUMP: {
          target: 'jumping',
          actions: 'recordJump',
        },
        HIGHLIGHT_DONE: {
          target: 'ready',
        },
        RESET: {
          target: 'hidden',
          actions: 'resetContext',
        },
      },
    },
  },
});
