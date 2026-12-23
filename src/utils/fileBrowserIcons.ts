/**
 * Pure GitHub Octicon resolution and specification module for the Miller Columns
 * file browser and file preview modal.
 *
 * Minimizes implicit state by mapping every (entry, isSelected) tuple to an
 * explicit `GitHubFileIconKind` discriminated union and declaring exact
 * GitHub page DOM reuse selectors alongside canonical 16x16 Octicon SVG fallbacks.
 */

export type TreeEntryContentType =
  | 'directory'
  | 'file'
  | 'submodule'
  | 'symlink_directory'
  | 'symlink_file';

export type GitHubFileIconKind =
  | 'directory'
  | 'directory_open'
  | 'file'
  | 'submodule'
  | 'symlink_directory'
  | 'symlink_file'
  | 'chevron_right'
  | 'link_external'
  | 'repo';

export type IconSourceKind = 'github_dom' | 'fallback';

export interface GitHubOcticonSpec {
  readonly kind: GitHubFileIconKind;
  readonly octiconClass: string;
  readonly roleClass: string;
  readonly viewBox: '0 0 16 16';
  /** Selectors tried in order to reuse an existing Octicon already rendered on the GitHub page. */
  readonly domSelectors: readonly string[];
  /** Canonical GitHub Primer Octicon 16x16 path(s) used when no matching SVG is on the page. */
  readonly fallbackPaths: readonly string[];
}

export const GITHUB_OCTICON_SPECS: Readonly<Record<GitHubFileIconKind, GitHubOcticonSpec>> = {
  directory: {
    kind: 'directory',
    octiconClass: 'octicon-file-directory-fill',
    roleClass: 'icon-directory cf-miller-icon-dir',
    viewBox: '0 0 16 16',
    domSelectors: ['svg.octicon-file-directory-fill', 'svg.octicon-file-directory'],
    fallbackPaths: [
      'M1.75 1A1.75 1.75 0 0 0 0 2.75v10.5C0 14.216.784 15 1.75 15h12.5A1.75 1.75 0 0 0 16 13.25v-8.5A1.75 1.75 0 0 0 14.25 3H7.5a.25.25 0 0 1-.2-.1l-.9-1.2C6.07 1.26 5.55 1 5 1H1.75Z',
    ],
  },
  directory_open: {
    kind: 'directory_open',
    octiconClass: 'octicon-file-directory-open-fill',
    roleClass: 'icon-directory cf-miller-icon-dir',
    viewBox: '0 0 16 16',
    domSelectors: ['svg.octicon-file-directory-open-fill'],
    fallbackPaths: [
      'M.513 1.513A1.75 1.75 0 0 1 1.75 1h3.5c.55 0 1.07.26 1.4.7l.9 1.2a.25.25 0 0 0 .2.1H13a1 1 0 0 1 1 1v.5H2.75a.75.75 0 0 0 0 1.5h11.978a1 1 0 0 1 .994 1.117L15 13.25A1.75 1.75 0 0 1 13.25 15H1.75A1.75 1.75 0 0 1 0 13.25V2.75c0-.464.184-.91.513-1.237Z',
    ],
  },
  file: {
    kind: 'file',
    octiconClass: 'octicon-file',
    roleClass: 'color-fg-muted cf-miller-icon-file',
    viewBox: '0 0 16 16',
    domSelectors: ['svg.octicon-file'],
    fallbackPaths: [
      'M2 1.75C2 .784 2.784 0 3.75 0h6.586c.464 0 .909.184 1.237.513l2.914 2.914c.329.328.513.773.513 1.237v9.586A1.75 1.75 0 0 1 13.25 16h-9.5A1.75 1.75 0 0 1 2 14.25Zm1.75-.25a.25.25 0 0 0-.25.25v12.5c0 .138.112.25.25.25h9.5a.25.25 0 0 0 .25-.25V6h-2.75A1.75 1.75 0 0 1 9 4.25V1.5Zm6.75.062V4.25c0 .138.112.25.25.25h2.688l-.011-.013-2.914-2.914-.013-.011Z',
    ],
  },
  submodule: {
    kind: 'submodule',
    octiconClass: 'octicon-file-submodule',
    roleClass: 'icon-directory cf-miller-icon-dir',
    viewBox: '0 0 16 16',
    domSelectors: ['svg.octicon-file-submodule'],
    fallbackPaths: [
      'M0 2.75C0 1.784.784 1 1.75 1H5c.55 0 1.07.26 1.4.7l.9 1.2a.25.25 0 0 0 .2.1h6.75c.966 0 1.75.784 1.75 1.75v8.5A1.75 1.75 0 0 1 14.25 15H1.75A1.75 1.75 0 0 1 0 13.25Zm9.42 9.36 2.883-2.677a.25.25 0 0 0 0-.366L9.42 6.39a.249.249 0 0 0-.42.183V8.5H4.75a.75.75 0 0 0 0 1.5H9v1.927c0 .218.26.331.42.183Z',
    ],
  },
  symlink_directory: {
    kind: 'symlink_directory',
    octiconClass: 'octicon-file-symlink-directory',
    roleClass: 'icon-directory cf-miller-icon-dir',
    viewBox: '0 0 16 16',
    domSelectors: ['svg.octicon-file-symlink-directory', 'svg.octicon-file-directory-symlink'],
    fallbackPaths: [
      'M1.75 1A1.75 1.75 0 0 0 0 2.75v10.5C0 14.216.784 15 1.75 15h12.5A1.75 1.75 0 0 0 16 13.25v-8.5A1.75 1.75 0 0 0 14.25 3H7.5a.25.25 0 0 1-.2-.1l-.9-1.2C6.07 1.26 5.55 1 5 1H1.75Zm4 11a.75.75 0 0 1-.75-.75v-1.5a.75.75 0 0 1 1.5 0v.69l1.72-1.72a.75.75 0 1 1 1.06 1.06L7.56 11.5h.69a.75.75 0 0 1 0 1.5h-2.5Z',
    ],
  },
  symlink_file: {
    kind: 'symlink_file',
    octiconClass: 'octicon-file-symlink-file',
    roleClass: 'color-fg-muted cf-miller-icon-file',
    viewBox: '0 0 16 16',
    domSelectors: ['svg.octicon-file-symlink-file'],
    fallbackPaths: [
      'M2 1.75C2 .784 2.784 0 3.75 0h6.586c.464 0 .909.184 1.237.513l2.914 2.914c.329.328.513.773.513 1.237v9.586A1.75 1.75 0 0 1 13.25 16h-9.5A1.75 1.75 0 0 1 2 14.25Zm1.75-.25a.25.25 0 0 0-.25.25v12.5c0 .138.112.25.25.25h9.5a.25.25 0 0 0 .25-.25V6h-2.75A1.75 1.75 0 0 1 9 4.25V1.5Zm6.75.062V4.25c0 .138.112.25.25.25h2.688l-.011-.013-2.914-2.914-.013-.011ZM5.75 12a.75.75 0 0 1-.75-.75v-1.5a.75.75 0 0 1 1.5 0v.69l1.72-1.72a.75.75 0 1 1 1.06 1.06L7.56 11.5h.69a.75.75 0 0 1 0 1.5h-2.5Z',
    ],
  },
  chevron_right: {
    kind: 'chevron_right',
    octiconClass: 'octicon-chevron-right',
    roleClass: 'cf-miller-chevron',
    viewBox: '0 0 16 16',
    domSelectors: ['svg.octicon-chevron-right'],
    fallbackPaths: [
      'M6.22 3.22a.75.75 0 0 1 1.06 0l4.25 4.25a.75.75 0 0 1 0 1.06l-4.25 4.25a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L9.94 8 6.22 4.28a.75.75 0 0 1 0-1.06Z',
    ],
  },
  link_external: {
    kind: 'link_external',
    octiconClass: 'octicon-link-external',
    roleClass: 'cf-miller-open-icon',
    viewBox: '0 0 16 16',
    domSelectors: ['svg.octicon-link-external'],
    fallbackPaths: [
      'M3.75 2h3.5a.75.75 0 0 1 0 1.5h-3.5a.25.25 0 0 0-.25.25v8.5c0 .138.112.25.25.25h8.5a.25.25 0 0 0 .25-.25v-3.5a.75.75 0 0 1 1.5 0v3.5A1.75 1.75 0 0 1 12.25 14h-8.5A1.75 1.75 0 0 1 2 12.25v-8.5C2 2.784 2.784 2 3.75 2Zm6.854-1h4.146a.25.25 0 0 1 .25.25v4.146a.25.25 0 0 1-.427.177L13.03 4.03 9.28 7.78a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042l3.75-3.75-1.543-1.543A.25.25 0 0 1 10.604 1Z',
    ],
  },
  repo: {
    kind: 'repo',
    octiconClass: 'octicon-repo',
    roleClass: 'cf-miller-repo-icon',
    viewBox: '0 0 16 16',
    domSelectors: ['svg.octicon-repo'],
    fallbackPaths: [
      'M2 2.5A2.5 2.5 0 0 1 4.5 0h8.75a.75.75 0 0 1 .75.75v12.5a.75.75 0 0 1-.75.75h-2.5a.75.75 0 0 1 0-1.5h1.75v-2h-8a1 1 0 0 0-.714 1.7.75.75 0 1 1-1.072 1.05A2.495 2.495 0 0 1 2 11.5Zm10.5-1h-8a1 1 0 0 0-1 1v6.708A2.486 2.486 0 0 1 4.5 9h8ZM5 12.25a.25.25 0 0 1 .25-.25h3.5a.25.25 0 0 1 .25.25v3.25a.25.25 0 0 1-.4.2l-1.45-1.087a.249.249 0 0 0-.3 0L5.4 15.7a.25.25 0 0 1-.4-.2Z',
    ],
  },
};

export const ALL_GITHUB_FILE_ICON_KINDS: readonly GitHubFileIconKind[] = [
  'directory',
  'directory_open',
  'file',
  'submodule',
  'symlink_directory',
  'symlink_file',
  'chevron_right',
  'link_external',
  'repo',
];

/**
 * Normalizes a raw GitHub tree payload `contentType` or fallback entry type
 * into a closed `TreeEntryContentType` union.
 */
export function normalizeTreeEntryContentType(
  rawContentType: string | undefined | null,
  fallbackType: 'dir' | 'file'
): TreeEntryContentType {
  switch (rawContentType) {
    case 'directory':
      return 'directory';
    case 'submodule':
      return 'submodule';
    case 'symlink_directory':
      return 'symlink_directory';
    case 'symlink_file':
      return 'symlink_file';
    case 'file':
      return 'file';
    default:
      return fallbackType === 'dir' ? 'directory' : 'file';
  }
}

/**
 * Pure total mapper from a file browser entry and its explicit selection state
 * to the corresponding GitHub Octicon kind.
 */
export function resolveFileBrowserIconKind(
  entry: { type: 'dir' | 'file'; contentType?: string | null },
  isSelected: boolean
): GitHubFileIconKind {
  const normalized = normalizeTreeEntryContentType(entry.contentType, entry.type);
  switch (normalized) {
    case 'submodule':
      return 'submodule';
    case 'symlink_directory':
      return 'symlink_directory';
    case 'symlink_file':
      return 'symlink_file';
    case 'directory':
      return isSelected ? 'directory_open' : 'directory';
    case 'file':
      return 'file';
  }
}
