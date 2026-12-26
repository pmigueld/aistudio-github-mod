/**
 * Pure layout-ordering model for the repository front page main column.
 *
 * Minimizes implicit state via an explicit `LatestCommitHoistState` union so
 * the Latest Commit / History bar stays hoisted above the README while the
 * file browser remains below the README, using zero-DOM-mutation CSS
 * `display: contents` only when all structural safety prerequisites hold.
 */

export type RepoMainSectionId = 'latest_commit' | 'readme' | 'files';

export type LatestCommitHoistState =
  | 'disabled'
  | 'hoisted_above_readme'
  | 'inline_with_files';

export interface RepoMainLayoutInput {
  readonly prioritizeReadme: boolean;
  readonly hasLatestCommitBar: boolean;
  readonly hasReadme: boolean;
  readonly hasDirectoryContent: boolean;
  readonly isLatestCommitDistinctFromDirectory: boolean;
}

export interface RepoMainLayoutPlan {
  readonly state: LatestCommitHoistState;
  readonly useDisplayContentsOnFilesBranch: boolean;
  readonly visualOrder: readonly RepoMainSectionId[];
  readonly flexOrders: Readonly<Record<RepoMainSectionId, number | null>>;
}

export const LATEST_COMMIT_FLEX_ORDER = -20;
export const README_FLEX_ORDER = -10;
export const FILES_FLEX_ORDER = 5;

/**
 * Pure total resolver computing the explicit hoisting state, whether
 * `display: contents` is safe to enable on `[data-cf-files-branch="true"]`,
 * and the exact visual section order.
 */
export function resolveRepoMainLayout(input: RepoMainLayoutInput): RepoMainLayoutPlan {
  const {
    prioritizeReadme,
    hasLatestCommitBar,
    hasReadme,
    hasDirectoryContent,
    isLatestCommitDistinctFromDirectory,
  } = input;

  if (!prioritizeReadme) {
    const visualOrder: RepoMainSectionId[] = [];
    if (hasLatestCommitBar) visualOrder.push('latest_commit');
    if (hasDirectoryContent) visualOrder.push('files');
    if (hasReadme) visualOrder.push('readme');

    return {
      state: 'disabled',
      useDisplayContentsOnFilesBranch: false,
      visualOrder,
      flexOrders: {
        latest_commit: null,
        readme: null,
        files: null,
      },
    };
  }

  const canHoistLatestCommit =
    hasLatestCommitBar &&
    hasReadme &&
    hasDirectoryContent &&
    isLatestCommitDistinctFromDirectory;

  if (canHoistLatestCommit) {
    return {
      state: 'hoisted_above_readme',
      useDisplayContentsOnFilesBranch: true,
      visualOrder: ['latest_commit', 'readme', 'files'],
      flexOrders: {
        latest_commit: LATEST_COMMIT_FLEX_ORDER,
        readme: README_FLEX_ORDER,
        files: FILES_FLEX_ORDER,
      },
    };
  }

  const visualOrder: RepoMainSectionId[] = [];
  if (hasReadme) visualOrder.push('readme');
  if (hasLatestCommitBar) visualOrder.push('latest_commit');
  if (hasDirectoryContent) visualOrder.push('files');

  return {
    state: 'inline_with_files',
    useDisplayContentsOnFilesBranch: false,
    visualOrder,
    flexOrders: {
      latest_commit: hasLatestCommitBar ? FILES_FLEX_ORDER : null,
      readme: hasReadme ? README_FLEX_ORDER : null,
      files: hasDirectoryContent ? FILES_FLEX_ORDER : null,
    },
  };
}

export interface AnchorCandidate {
  readonly id: string;
  readonly kind: 'miller_wrapper' | 'directory_content' | 'files_branch' | 'native_table' | 'heading';
  readonly connected: boolean;
  readonly height: number;
  readonly usesDisplayContents: boolean;
}

/**
 * Selects the best visible file-browser anchor for Jump-to-Files scrolling and
 * sidebar Languages alignment, never selecting a zero-box `display: contents` container.
 */
export function selectFileBrowserAnchor(
  candidates: readonly AnchorCandidate[]
): AnchorCandidate | null {
  const priorityOrder: readonly AnchorCandidate['kind'][] = [
    'miller_wrapper',
    'directory_content',
    'native_table',
    'files_branch',
    'heading',
  ];

  // Pass 1: First connected, non-display-contents candidate with positive rendered height
  for (const kind of priorityOrder) {
    const match = candidates.find(
      (c) => c.kind === kind && c.connected && !c.usesDisplayContents && c.height > 0
    );
    if (match) return match;
  }

  // Pass 2: Fallback to first connected non-display-contents candidate
  for (const kind of priorityOrder) {
    const match = candidates.find(
      (c) => c.kind === kind && c.connected && !c.usesDisplayContents
    );
    if (match) return match;
  }

  return null;
}
