/**
 * Pure decoupled logic & explicit XState v5 state machine for the
 * Floating Issue/PR Comment Composer mod (`floatingCommentBox`).
 *
 * Explicit Finite States (zero overlapping boolean flags):
 *  - 'disabled'  : Mod disabled or not on a GitHub Issue / PR page (native DOM untouched)
 *  - 'floating'  : Composer fixed in viewport at clamped (x, y), draggable with Quote/Minimize/Dock bar
 *  - 'minimized' : Composer collapsed to a compact floating "Reply" pill (draft text preserved in DOM)
 *  - 'docked'    : Composer restored inline at bottom of timeline with a quiet "Float composer" button
 */

import { assign, setup } from 'xstate';

export type FloatingComposerMode = 'disabled' | 'floating' | 'minimized' | 'docked';

export interface FloatingPoint {
  x: number;
  y: number;
}

export interface FloatingSize {
  width: number;
  height: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export interface FloatingComposerContext {
  x: number;
  y: number;
  width: number;
  height: number;
  viewport: ViewportSize;
  hasCustomPosition: boolean;
}

export interface FloatingComposerInput {
  enabled: boolean;
  isIssueOrPrPage: boolean;
  viewport: ViewportSize;
  composerHeight?: number;
}

export type FloatingComposerEvent =
  | { type: 'SYNC_AVAILABILITY'; enabled: boolean; isIssueOrPrPage: boolean }
  | { type: 'FLOAT' }
  | { type: 'DOCK' }
  | { type: 'MINIMIZE' }
  | { type: 'RESTORE' }
  | { type: 'DRAG_MOVE'; x: number; y: number }
  | { type: 'RESIZE_VIEWPORT'; viewport: ViewportSize; composerHeight?: number }
  | { type: 'RESET_POSITION' };

export const FLOATING_BAR_HEIGHT = 36;
export const FLOATING_VIEWPORT_MARGIN = 16;
export const FLOATING_DEFAULT_MAX_WIDTH = 560;
export const FLOATING_MIN_WIDTH = 300;
export const FLOATING_DEFAULT_HEIGHT = 270;

/**
 * Returns true strictly for GitHub Issue and Pull Request conversation pages:
 *   /<owner>/<repo>/issues/<number>
 *   /<owner>/<repo>/pull/<number>
 * Rejects repository front pages, issue lists, new issue forms, and PR sub-tabs (/files, /commits).
 */
export function isIssueOrPrPath(pathname: string): boolean {
  const cleanPath = (pathname || '').split('?')[0].split('#')[0];
  return /^\/[^/]+\/[^/]+\/(?:issues|pull)\/\d+\/?$/.test(cleanPath);
}

/**
 * Clamps a floating composer's top-left corner (where the composer body begins,
 * directly beneath the attached drag toolbar of height `barHeight`) so neither
 * the drag bar nor the composer body can escape the visible viewport.
 */
export function clampFloatingPosition(
  pos: FloatingPoint,
  size: FloatingSize,
  viewport: ViewportSize,
  barHeight: number = FLOATING_BAR_HEIGHT,
  margin: number = FLOATING_VIEWPORT_MARGIN
): FloatingPoint {
  const safeVw = Math.max(1, Number.isFinite(viewport.width) ? viewport.width : 1280);
  const safeVh = Math.max(1, Number.isFinite(viewport.height) ? viewport.height : 800);
  const safeW = Math.max(1, Number.isFinite(size.width) ? size.width : FLOATING_MIN_WIDTH);
  const safeH = Math.max(1, Number.isFinite(size.height) ? size.height : FLOATING_DEFAULT_HEIGHT);
  const safeBar = Math.max(0, Number.isFinite(barHeight) ? barHeight : FLOATING_BAR_HEIGHT);
  const safeMargin = Math.max(0, Number.isFinite(margin) ? margin : FLOATING_VIEWPORT_MARGIN);

  const minX = safeMargin;
  const maxX = Math.max(minX, safeVw - safeW - safeMargin);

  const minY = safeMargin + safeBar;
  const maxY = Math.max(minY, safeVh - safeH - safeMargin);

  const rawX = Number.isFinite(pos.x) ? pos.x : maxX;
  const rawY = Number.isFinite(pos.y) ? pos.y : maxY;

  return {
    x: Math.round(Math.min(maxX, Math.max(minX, rawX))),
    y: Math.round(Math.min(maxY, Math.max(minY, rawY))),
  };
}

/**
 * Computes the default bottom-right floating rectangle sized cleanly for the viewport,
 * leaving the left issue reading column unobstructed while keeping the box reachable.
 */
export function computeDefaultFloatingRect(
  viewport: ViewportSize,
  composerHeight: number = FLOATING_DEFAULT_HEIGHT,
  barHeight: number = FLOATING_BAR_HEIGHT,
  margin: number = FLOATING_VIEWPORT_MARGIN
): { x: number; y: number; width: number; height: number } {
  const safeVw = Math.max(320, Number.isFinite(viewport.width) ? viewport.width : 1280);
  const safeVh = Math.max(320, Number.isFinite(viewport.height) ? viewport.height : 800);
  const availableWidth = Math.max(260, safeVw - margin * 2);
  const width = Math.round(
    Math.min(FLOATING_DEFAULT_MAX_WIDTH, Math.max(Math.min(FLOATING_MIN_WIDTH, availableWidth), Math.min(availableWidth, Math.round(safeVw * 0.44))))
  );
  const maxBodyHeight = Math.max(160, safeVh - barHeight - margin * 2);
  const height = Math.round(Math.min(Math.max(180, composerHeight), maxBodyHeight));

  const clamped = clampFloatingPosition(
    {
      x: safeVw - width - margin,
      y: safeVh - height - margin,
    },
    { width, height },
    { width: safeVw, height: safeVh },
    barHeight,
    margin
  );

  return {
    x: clamped.x,
    y: clamped.y,
    width,
    height,
  };
}

/**
 * Formats selected issue text as a clean Markdown blockquote appended to the user's draft.
 * Collapses surrounding blank lines, prefixes every line with `> `, and preserves existing text.
 */
export function formatMarkdownQuote(selectedText: string, existingDraft: string): string {
  const normalized = (selectedText || '')
    .replace(/\r\n?/g, '\n')
    .trim();
  if (!normalized) {
    return existingDraft || '';
  }

  const quotedBlock = normalized
    .split('\n')
    .map((line) => (line.trim().length > 0 ? `> ${line}` : '>'))
    .join('\n');

  const current = existingDraft || '';
  if (!current.trim()) {
    return `${quotedBlock}\n\n`;
  }

  const separator = current.endsWith('\n\n')
    ? ''
    : current.endsWith('\n')
      ? '\n'
      : '\n\n';
  return `${current}${separator}${quotedBlock}\n\n`;
}

/**
 * Explicit XState v5 machine governing the Floating Comment Composer lifecycle.
 */
export const floatingComposerMachine = setup({
  types: {
    context: {} as FloatingComposerContext,
    events: {} as FloatingComposerEvent,
    input: {} as FloatingComposerInput,
  },
  guards: {
    isAvailable: ({ event }) =>
      event.type === 'SYNC_AVAILABILITY' && event.enabled && event.isIssueOrPrPage,
    isUnavailable: ({ event }) =>
      event.type === 'SYNC_AVAILABILITY' && (!event.enabled || !event.isIssueOrPrPage),
  },
  actions: {
    moveWithinBounds: assign(({ context, event }) => {
      if (event.type !== 'DRAG_MOVE') return {};
      const clamped = clampFloatingPosition(
        { x: event.x, y: event.y },
        { width: context.width, height: context.height },
        context.viewport
      );
      return {
        x: clamped.x,
        y: clamped.y,
        hasCustomPosition: true,
      };
    }),
    handleViewportResize: assign(({ context, event }) => {
      if (event.type !== 'RESIZE_VIEWPORT') return {};
      const nextHeight = event.composerHeight ?? context.height;
      const defaultRect = computeDefaultFloatingRect(event.viewport, nextHeight);
      if (!context.hasCustomPosition) {
        return {
          viewport: event.viewport,
          x: defaultRect.x,
          y: defaultRect.y,
          width: defaultRect.width,
          height: defaultRect.height,
        };
      }
      const clamped = clampFloatingPosition(
        { x: context.x, y: context.y },
        { width: defaultRect.width, height: defaultRect.height },
        event.viewport
      );
      return {
        viewport: event.viewport,
        x: clamped.x,
        y: clamped.y,
        width: defaultRect.width,
        height: defaultRect.height,
      };
    }),
    resetToDefaultPosition: assign(({ context }) => {
      const rect = computeDefaultFloatingRect(context.viewport, context.height);
      return {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        hasCustomPosition: false,
      };
    }),
  },
}).createMachine({
  id: 'floatingComposer',
  context: ({ input }) => {
    const rect = computeDefaultFloatingRect(input.viewport, input.composerHeight);
    return {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      viewport: input.viewport,
      hasCustomPosition: false,
    };
  },
  initial: 'boot',
  states: {
    boot: {
      always: [
        {
          guard: ({ context }) => Boolean(context),
          target: 'disabled',
        },
      ],
    },
    disabled: {
      on: {
        SYNC_AVAILABILITY: {
          guard: 'isAvailable',
          target: 'floating',
          actions: 'resetToDefaultPosition',
        },
        RESIZE_VIEWPORT: {
          actions: 'handleViewportResize',
        },
      },
    },
    floating: {
      on: {
        SYNC_AVAILABILITY: {
          guard: 'isUnavailable',
          target: 'disabled',
        },
        DOCK: 'docked',
        MINIMIZE: 'minimized',
        DRAG_MOVE: {
          actions: 'moveWithinBounds',
        },
        RESIZE_VIEWPORT: {
          actions: 'handleViewportResize',
        },
        RESET_POSITION: {
          actions: 'resetToDefaultPosition',
        },
      },
    },
    minimized: {
      on: {
        SYNC_AVAILABILITY: {
          guard: 'isUnavailable',
          target: 'disabled',
        },
        RESTORE: 'floating',
        FLOAT: 'floating',
        DOCK: 'docked',
        RESIZE_VIEWPORT: {
          actions: 'handleViewportResize',
        },
      },
    },
    docked: {
      on: {
        SYNC_AVAILABILITY: {
          guard: 'isUnavailable',
          target: 'disabled',
        },
        FLOAT: 'floating',
        RESTORE: 'floating',
        RESIZE_VIEWPORT: {
          actions: 'handleViewportResize',
        },
      },
    },
  },
});

export function createFloatingComposerMachineForInput(input: FloatingComposerInput) {
  const initialState: FloatingComposerMode =
    input.enabled && input.isIssueOrPrPage ? 'floating' : 'disabled';
  return setup({
    types: {
      context: {} as FloatingComposerContext,
      events: {} as FloatingComposerEvent,
    },
    guards: {
      isAvailable: ({ event }) =>
        event.type === 'SYNC_AVAILABILITY' && event.enabled && event.isIssueOrPrPage,
      isUnavailable: ({ event }) =>
        event.type === 'SYNC_AVAILABILITY' && (!event.enabled || !event.isIssueOrPrPage),
    },
    actions: {
      moveWithinBounds: assign(({ context, event }) => {
        if (event.type !== 'DRAG_MOVE') return {};
        const clamped = clampFloatingPosition(
          { x: event.x, y: event.y },
          { width: context.width, height: context.height },
          context.viewport
        );
        return {
          x: clamped.x,
          y: clamped.y,
          hasCustomPosition: true,
        };
      }),
      handleViewportResize: assign(({ context, event }) => {
        if (event.type !== 'RESIZE_VIEWPORT') return {};
        const nextHeight = event.composerHeight ?? context.height;
        const defaultRect = computeDefaultFloatingRect(event.viewport, nextHeight);
        if (!context.hasCustomPosition) {
          return {
            viewport: event.viewport,
            x: defaultRect.x,
            y: defaultRect.y,
            width: defaultRect.width,
            height: defaultRect.height,
          };
        }
        const clamped = clampFloatingPosition(
          { x: context.x, y: context.y },
          { width: defaultRect.width, height: defaultRect.height },
          event.viewport
        );
        return {
          viewport: event.viewport,
          x: clamped.x,
          y: clamped.y,
          width: defaultRect.width,
          height: defaultRect.height,
        };
      }),
      resetToDefaultPosition: assign(({ context }) => {
        const rect = computeDefaultFloatingRect(context.viewport, context.height);
        return {
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
          hasCustomPosition: false,
        };
      }),
    },
  }).createMachine({
    id: 'floatingComposer',
    initial: initialState,
    context: () => {
      const rect = computeDefaultFloatingRect(input.viewport, input.composerHeight);
      return {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        viewport: input.viewport,
        hasCustomPosition: false,
      };
    },
    states: {
      disabled: {
        on: {
          SYNC_AVAILABILITY: {
            guard: 'isAvailable',
            target: 'floating',
            actions: 'resetToDefaultPosition',
          },
          RESIZE_VIEWPORT: {
            actions: 'handleViewportResize',
          },
        },
      },
      floating: {
        on: {
          SYNC_AVAILABILITY: {
            guard: 'isUnavailable',
            target: 'disabled',
          },
          DOCK: 'docked',
          MINIMIZE: 'minimized',
          DRAG_MOVE: {
            actions: 'moveWithinBounds',
          },
          RESIZE_VIEWPORT: {
            actions: 'handleViewportResize',
          },
          RESET_POSITION: {
            actions: 'resetToDefaultPosition',
          },
        },
      },
      minimized: {
        on: {
          SYNC_AVAILABILITY: {
            guard: 'isUnavailable',
            target: 'disabled',
          },
          RESTORE: 'floating',
          FLOAT: 'floating',
          DOCK: 'docked',
          RESIZE_VIEWPORT: {
            actions: 'handleViewportResize',
          },
        },
      },
      docked: {
        on: {
          SYNC_AVAILABILITY: {
            guard: 'isUnavailable',
            target: 'disabled',
          },
          FLOAT: 'floating',
          RESTORE: 'floating',
          RESIZE_VIEWPORT: {
            actions: 'handleViewportResize',
          },
        },
      },
    },
  });
}
