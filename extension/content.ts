/**
 * GitHub UI Mods — High-Speed Content Script (MV3)
 * Built around opinionated personal preferences for the GitHub UI, with an open-source
 * custom CSS & DOM mod architecture so users can add their own customizations.
 */

export interface ExtensionSettings {
  prioritizeReadme: boolean;
  prioritizeReleases: boolean;
  stackedLanguages: boolean;
  millerColumns: boolean;
  floatingCommentBox: boolean;
  cleanRepoSidebar: boolean;
  repoHeaderAvatar: boolean;
  stickyFileHeader: boolean;
  compactFileRows: boolean;
  hideBotNoise: boolean;
  enableCustomUserMods: boolean;
  customUserCss: string;
}

export const DEFAULT_CUSTOM_USER_CSS = `/* Add your own custom GitHub UI CSS rules here (synced via chrome.storage.sync) */
.cf-miller-item[aria-selected="true"] {
  box-shadow: inset 2px 0 0 #38bdf8;
}`;

export const DEFAULT_SETTINGS: ExtensionSettings = {
  prioritizeReadme: true,
  prioritizeReleases: true,
  stackedLanguages: true,
  millerColumns: true,
  floatingCommentBox: true,
  cleanRepoSidebar: true,
  repoHeaderAvatar: true,
  stickyFileHeader: false,
  compactFileRows: false,
  hideBotNoise: false,
  enableCustomUserMods: true,
  customUserCss: DEFAULT_CUSTOM_USER_CSS,
};

export interface CustomDomMod {
  id: string;
  name: string;
  description: string;
  run: (meta: { owner: string; repo: string; branch: string } | null) => void;
}

/**
 * Open-Source Custom DOM Mod Registry.
 * Users forking or extending GitHub UI Mods can register custom DOM transforms here.
 */
export const USER_CUSTOM_DOM_MODS: CustomDomMod[] = [];

export function registerCustomDomMod(mod: CustomDomMod): void {
  const idx = USER_CUSTOM_DOM_MODS.findIndex((m) => m.id === mod.id);
  if (idx >= 0) {
    USER_CUSTOM_DOM_MODS[idx] = mod;
  } else {
    USER_CUSTOM_DOM_MODS.push(mod);
  }
}

const ATTR_MAP: Record<Exclude<keyof ExtensionSettings, 'customUserCss'>, string> = {
  prioritizeReadme: 'data-cf-readme-top',
  prioritizeReleases: 'data-cf-releases-top',
  stackedLanguages: 'data-cf-stacked-langs',
  millerColumns: 'data-cf-miller-columns',
  floatingCommentBox: 'data-cf-floating-comment',
  cleanRepoSidebar: 'data-cf-clean-sidebar',
  repoHeaderAvatar: 'data-cf-repo-avatar',
  stickyFileHeader: 'data-cf-sticky-header',
  compactFileRows: 'data-cf-compact-rows',
  hideBotNoise: 'data-cf-hide-bots',
  enableCustomUserMods: 'data-cf-custom-mods',
};

type TreeEntryContentType =
  | 'directory'
  | 'file'
  | 'submodule'
  | 'symlink_directory'
  | 'symlink_file';

interface TreeEntry {
  name: string;
  path: string;
  type: 'dir' | 'file';
  contentType?: TreeEntryContentType;
  url: string;
}

type GitHubFileIconKind =
  | 'directory'
  | 'directory_open'
  | 'file'
  | 'submodule'
  | 'symlink_directory'
  | 'symlink_file'
  | 'chevron_right'
  | 'link_external'
  | 'repo';

interface GitHubOcticonSpec {
  octiconClass: string;
  roleClass: string;
  domSelectors: readonly string[];
  fallbackPaths: readonly string[];
}

const GITHUB_OCTICON_SPECS: Record<GitHubFileIconKind, GitHubOcticonSpec> = {
  directory: {
    octiconClass: 'octicon-file-directory-fill',
    roleClass: 'icon-directory cf-miller-icon-dir',
    domSelectors: ['svg.octicon-file-directory-fill', 'svg.octicon-file-directory'],
    fallbackPaths: [
      'M1.75 1A1.75 1.75 0 0 0 0 2.75v10.5C0 14.216.784 15 1.75 15h12.5A1.75 1.75 0 0 0 16 13.25v-8.5A1.75 1.75 0 0 0 14.25 3H7.5a.25.25 0 0 1-.2-.1l-.9-1.2C6.07 1.26 5.55 1 5 1H1.75Z',
    ],
  },
  directory_open: {
    octiconClass: 'octicon-file-directory-open-fill',
    roleClass: 'icon-directory cf-miller-icon-dir',
    domSelectors: ['svg.octicon-file-directory-open-fill'],
    fallbackPaths: [
      'M.513 1.513A1.75 1.75 0 0 1 1.75 1h3.5c.55 0 1.07.26 1.4.7l.9 1.2a.25.25 0 0 0 .2.1H13a1 1 0 0 1 1 1v.5H2.75a.75.75 0 0 0 0 1.5h11.978a1 1 0 0 1 .994 1.117L15 13.25A1.75 1.75 0 0 1 13.25 15H1.75A1.75 1.75 0 0 1 0 13.25V2.75c0-.464.184-.91.513-1.237Z',
    ],
  },
  file: {
    octiconClass: 'octicon-file',
    roleClass: 'color-fg-muted cf-miller-icon-file',
    domSelectors: ['svg.octicon-file'],
    fallbackPaths: [
      'M2 1.75C2 .784 2.784 0 3.75 0h6.586c.464 0 .909.184 1.237.513l2.914 2.914c.329.328.513.773.513 1.237v9.586A1.75 1.75 0 0 1 13.25 16h-9.5A1.75 1.75 0 0 1 2 14.25Zm1.75-.25a.25.25 0 0 0-.25.25v12.5c0 .138.112.25.25.25h9.5a.25.25 0 0 0 .25-.25V6h-2.75A1.75 1.75 0 0 1 9 4.25V1.5Zm6.75.062V4.25c0 .138.112.25.25.25h2.688l-.011-.013-2.914-2.914-.013-.011Z',
    ],
  },
  submodule: {
    octiconClass: 'octicon-file-submodule',
    roleClass: 'icon-directory cf-miller-icon-dir',
    domSelectors: ['svg.octicon-file-submodule'],
    fallbackPaths: [
      'M0 2.75C0 1.784.784 1 1.75 1H5c.55 0 1.07.26 1.4.7l.9 1.2a.25.25 0 0 0 .2.1h6.75c.966 0 1.75.784 1.75 1.75v8.5A1.75 1.75 0 0 1 14.25 15H1.75A1.75 1.75 0 0 1 0 13.25Zm9.42 9.36 2.883-2.677a.25.25 0 0 0 0-.366L9.42 6.39a.249.249 0 0 0-.42.183V8.5H4.75a.75.75 0 0 0 0 1.5H9v1.927c0 .218.26.331.42.183Z',
    ],
  },
  symlink_directory: {
    octiconClass: 'octicon-file-symlink-directory',
    roleClass: 'icon-directory cf-miller-icon-dir',
    domSelectors: ['svg.octicon-file-symlink-directory', 'svg.octicon-file-directory-symlink'],
    fallbackPaths: [
      'M1.75 1A1.75 1.75 0 0 0 0 2.75v10.5C0 14.216.784 15 1.75 15h12.5A1.75 1.75 0 0 0 16 13.25v-8.5A1.75 1.75 0 0 0 14.25 3H7.5a.25.25 0 0 1-.2-.1l-.9-1.2C6.07 1.26 5.55 1 5 1H1.75Zm4 11a.75.75 0 0 1-.75-.75v-1.5a.75.75 0 0 1 1.5 0v.69l1.72-1.72a.75.75 0 1 1 1.06 1.06L7.56 11.5h.69a.75.75 0 0 1 0 1.5h-2.5Z',
    ],
  },
  symlink_file: {
    octiconClass: 'octicon-file-symlink-file',
    roleClass: 'color-fg-muted cf-miller-icon-file',
    domSelectors: ['svg.octicon-file-symlink-file'],
    fallbackPaths: [
      'M2 1.75C2 .784 2.784 0 3.75 0h6.586c.464 0 .909.184 1.237.513l2.914 2.914c.329.328.513.773.513 1.237v9.586A1.75 1.75 0 0 1 13.25 16h-9.5A1.75 1.75 0 0 1 2 14.25Zm1.75-.25a.25.25 0 0 0-.25.25v12.5c0 .138.112.25.25.25h9.5a.25.25 0 0 0 .25-.25V6h-2.75A1.75 1.75 0 0 1 9 4.25V1.5Zm6.75.062V4.25c0 .138.112.25.25.25h2.688l-.011-.013-2.914-2.914-.013-.011ZM5.75 12a.75.75 0 0 1-.75-.75v-1.5a.75.75 0 0 1 1.5 0v.69l1.72-1.72a.75.75 0 1 1 1.06 1.06L7.56 11.5h.69a.75.75 0 0 1 0 1.5h-2.5Z',
    ],
  },
  chevron_right: {
    octiconClass: 'octicon-chevron-right',
    roleClass: 'cf-miller-chevron',
    domSelectors: ['svg.octicon-chevron-right'],
    fallbackPaths: [
      'M6.22 3.22a.75.75 0 0 1 1.06 0l4.25 4.25a.75.75 0 0 1 0 1.06l-4.25 4.25a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L9.94 8 6.22 4.28a.75.75 0 0 1 0-1.06Z',
    ],
  },
  link_external: {
    octiconClass: 'octicon-link-external',
    roleClass: 'cf-miller-open-icon',
    domSelectors: ['svg.octicon-link-external'],
    fallbackPaths: [
      'M3.75 2h3.5a.75.75 0 0 1 0 1.5h-3.5a.25.25 0 0 0-.25.25v8.5c0 .138.112.25.25.25h8.5a.25.25 0 0 0 .25-.25v-3.5a.75.75 0 0 1 1.5 0v3.5A1.75 1.75 0 0 1 12.25 14h-8.5A1.75 1.75 0 0 1 2 12.25v-8.5C2 2.784 2.784 2 3.75 2Zm6.854-1h4.146a.25.25 0 0 1 .25.25v4.146a.25.25 0 0 1-.427.177L13.03 4.03 9.28 7.78a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042l3.75-3.75-1.543-1.543A.25.25 0 0 1 10.604 1Z',
    ],
  },
  repo: {
    octiconClass: 'octicon-repo',
    roleClass: 'cf-miller-repo-icon',
    domSelectors: ['svg.octicon-repo'],
    fallbackPaths: [
      'M2 2.5A2.5 2.5 0 0 1 4.5 0h8.75a.75.75 0 0 1 .75.75v12.5a.75.75 0 0 1-.75.75h-2.5a.75.75 0 0 1 0-1.5h1.75v-2h-8a1 1 0 0 0-.714 1.7.75.75 0 1 1-1.072 1.05A2.495 2.495 0 0 1 2 11.5Zm10.5-1h-8a1 1 0 0 0-1 1v6.708A2.486 2.486 0 0 1 4.5 9h8ZM5 12.25a.25.25 0 0 1 .25-.25h3.5a.25.25 0 0 1 .25.25v3.25a.25.25 0 0 1-.4.2l-1.45-1.087a.249.249 0 0 0-.3 0L5.4 15.7a.25.25 0 0 1-.4-.2Z',
    ],
  },
};

const SVG_NS = 'http://www.w3.org/2000/svg';
const SAFE_SVG_TAGS = new Set(['path', 'circle', 'rect', 'polygon', 'polyline', 'line', 'ellipse', 'g']);
const SAFE_SVG_ATTRS = new Set([
  'd',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'x',
  'y',
  'width',
  'height',
  'points',
  'x1',
  'y1',
  'x2',
  'y2',
  'fill-rule',
  'clip-rule',
  'transform',
]);

const githubDomOcticonCache = new Map<GitHubFileIconKind, SVGSVGElement>();

function normalizeTreeEntryContentType(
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

function detectTableRowContentType(
  row: Element,
  fallbackType: 'dir' | 'file'
): TreeEntryContentType {
  if (row.querySelector('svg.octicon-file-submodule')) return 'submodule';
  if (row.querySelector('svg.octicon-file-symlink-directory, svg.octicon-file-directory-symlink')) {
    return 'symlink_directory';
  }
  if (row.querySelector('svg.octicon-file-symlink-file')) return 'symlink_file';
  return fallbackType === 'dir' ? 'directory' : 'file';
}

function resolveFileBrowserIconKind(
  entry: { type: 'dir' | 'file'; contentType?: TreeEntryContentType },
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

function cloneSafeSvgGeometry(source: Element, target: Element): boolean {
  let copiedAny = false;
  for (const child of Array.from(source.children)) {
    const tag = child.tagName.toLowerCase();
    if (!SAFE_SVG_TAGS.has(tag)) continue;
    const cloned = document.createElementNS(SVG_NS, tag);
    for (const attr of Array.from(child.attributes)) {
      const name = attr.name.toLowerCase();
      if (SAFE_SVG_ATTRS.has(name)) {
        cloned.setAttribute(name, attr.value);
      }
    }
    if (tag === 'g') {
      if (cloneSafeSvgGeometry(child, cloned)) {
        target.appendChild(cloned);
        copiedAny = true;
      }
    } else {
      target.appendChild(cloned);
      copiedAny = true;
    }
  }
  return copiedAny;
}

/**
 * Creates a crisp GitHub Octicon SVG, reusing an existing Octicon already rendered
 * on the live GitHub page DOM whenever available, and falling back to the exact
 * canonical Primer Octicon path otherwise.
 */
function createGitHubOcticon(kind: GitHubFileIconKind, size = 16): SVGSVGElement {
  const spec = GITHUB_OCTICON_SPECS[kind];
  let template = githubDomOcticonCache.get(kind) || null;
  let source: 'github_dom' | 'fallback' = template ? 'github_dom' : 'fallback';

  if (!template) {
    for (const selector of spec.domSelectors) {
      const candidates = Array.from(document.querySelectorAll<SVGSVGElement>(selector));
      const nativeSvg = candidates.find(
        (el) => !el.closest('.cf-miller-wrapper, .cf-file-modal-backdrop, .cf-sidebar-miller-bar')
      );
      if (!nativeSvg) continue;
      const cleanTemplate = document.createElementNS(SVG_NS, 'svg');
      cleanTemplate.setAttribute('viewBox', nativeSvg.getAttribute('viewBox') || '0 0 16 16');
      if (cloneSafeSvgGeometry(nativeSvg, cleanTemplate)) {
        githubDomOcticonCache.set(kind, cleanTemplate);
        template = cleanTemplate;
        source = 'github_dom';
        break;
      }
    }
  }

  const svg = template
    ? (template.cloneNode(true) as SVGSVGElement)
    : (() => {
        const fallbackSvg = document.createElementNS(SVG_NS, 'svg');
        fallbackSvg.setAttribute('viewBox', '0 0 16 16');
        for (const d of spec.fallbackPaths) {
          const path = document.createElementNS(SVG_NS, 'path');
          path.setAttribute('d', d);
          fallbackSvg.appendChild(path);
        }
        return fallbackSvg;
      })();

  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('class', `octicon ${spec.octiconClass} cf-miller-icon ${spec.roleClass}`);
  svg.setAttribute('data-cf-icon-kind', kind);
  svg.setAttribute('data-cf-icon-source', source);
  return svg;
}

let currentSettings: ExtensionSettings = { ...DEFAULT_SETTINGS };
let readmeResizeObserver: ResizeObserver | null = null;
let observedReadmeBranch: HTMLElement | null = null;
let observedLatestCommitBar: HTMLElement | null = null;

function applyRootAttributes(settings: ExtensionSettings): void {
  const root = document.documentElement;
  if (!root) return;
  (Object.keys(ATTR_MAP) as Array<keyof typeof ATTR_MAP>).forEach((key) => {
    root.setAttribute(ATTR_MAP[key], String(Boolean(settings[key])));
  });
}

function findDirectChildUnder(el: HTMLElement | null, ancestor: HTMLElement): HTMLElement | null {
  let cur: HTMLElement | null = el;
  while (cur && cur.parentElement && cur.parentElement !== ancestor) {
    cur = cur.parentElement;
  }
  return cur && cur.parentElement === ancestor ? cur : null;
}

function findLatestCommitBarInFilesBranch(
  filesBranch: HTMLElement,
  directoryContent: HTMLElement | null
): HTMLElement | null {
  const candidates: HTMLElement[] = [];

  const testIdSelectors = [
    '[data-testid="latest-commit-details"]',
    '[data-testid="latest-commit"]',
    'a[href*="/commits/"]',
  ];
  for (const selector of testIdSelectors) {
    const match = filesBranch.querySelector<HTMLElement>(selector);
    if (match) candidates.push(match);
  }

  const headings = filesBranch.querySelectorAll<HTMLElement>('h2');
  for (let i = 0; i < headings.length; i++) {
    const text = (headings[i].textContent || '').trim().toLowerCase();
    if (text === 'latest commit' || text === 'history') {
      candidates.push(headings[i]);
    }
  }

  for (const match of candidates) {
    const directChild = findDirectChildUnder(match, filesBranch);
    if (!directChild) continue;
    if (directChild === directoryContent) continue;
    if (directoryContent && (directChild.contains(directoryContent) || directoryContent.contains(directChild))) {
      continue;
    }
    if (
      directChild.classList.contains('cf-miller-wrapper') ||
      Boolean(directChild.querySelector('table[aria-labelledby="folders-and-files"], .cf-miller-wrapper'))
    ) {
      continue;
    }
    return directChild;
  }

  return null;
}

/**
 * Finds the Lowest Common Ancestor (LCA) between the README article (`article.markdown-body`)
 * and the Folders & Files table (`#folders-and-files` or `table[aria-labelledby="folders-and-files"]`)
 * and tags their direct branches plus the Latest Commit bar and Directory Content sub-branches
 * so CSS Flexbox ordering hoists Latest Commit -> README -> File Browser with zero DOM reparenting.
 */
function tagReadmeAndFileBranches(): void {
  const md = document.querySelector<HTMLElement>(
    'article.markdown-body, #readme, [data-testid="readme"]'
  );
  const folders =
    document.getElementById('folders-and-files') ||
    document.querySelector<HTMLElement>(
      'table[aria-labelledby="folders-and-files"], [aria-labelledby="folders-and-files"]'
    );

  if (!md || !folders) return;

  const mdAncestors = new Set<HTMLElement>();
  let cur: HTMLElement | null = md;
  while (cur) {
    mdAncestors.add(cur);
    cur = cur.parentElement;
  }

  let lca: HTMLElement | null = folders;
  while (lca && !mdAncestors.has(lca)) {
    lca = lca.parentElement;
  }

  if (!lca || lca === document.body) return;

  const mdBranch = findDirectChildUnder(md, lca);
  const foldersBranch = findDirectChildUnder(folders, lca);

  if (mdBranch && foldersBranch && mdBranch !== foldersBranch) {
    lca.setAttribute('data-cf-lca-container', 'true');
    mdBranch.setAttribute('data-cf-readme-branch', 'true');
    foldersBranch.setAttribute('data-cf-files-branch', 'true');

    const rawDirectoryContent = foldersBranch.querySelector<HTMLElement>(
      '[data-testid="directory-content"], table[aria-labelledby="folders-and-files"], .cf-miller-wrapper'
    );
    const directoryContent = findDirectChildUnder(rawDirectoryContent, foldersBranch);
    const latestCommitBar = findLatestCommitBarInFilesBranch(foldersBranch, directoryContent);

    const canHoistLatestCommit = Boolean(
      latestCommitBar &&
        directoryContent &&
        latestCommitBar !== directoryContent &&
        !latestCommitBar.contains(mdBranch) &&
        !latestCommitBar.contains(directoryContent) &&
        !directoryContent.contains(latestCommitBar)
    );

    Array.from(foldersBranch.children).forEach((child) => {
      if (!(child instanceof HTMLElement)) return;
      if (canHoistLatestCommit && child === latestCommitBar) {
        child.setAttribute('data-cf-latest-commit-bar', 'true');
      } else if (child.hasAttribute('data-cf-latest-commit-bar')) {
        child.removeAttribute('data-cf-latest-commit-bar');
      }

      if (directoryContent && child === directoryContent) {
        child.setAttribute('data-cf-directory-content', 'true');
      } else if (child.hasAttribute('data-cf-directory-content')) {
        child.removeAttribute('data-cf-directory-content');
      }
    });

    foldersBranch.setAttribute(
      'data-cf-has-latest-commit',
      canHoistLatestCommit ? 'true' : 'false'
    );

    if (
      typeof ResizeObserver !== 'undefined' &&
      (observedReadmeBranch !== mdBranch ||
        observedLatestCommitBar !== (canHoistLatestCommit ? latestCommitBar : null))
    ) {
      readmeResizeObserver?.disconnect();
      readmeResizeObserver = new ResizeObserver(() => {
        alignLanguagesWithFileBrowser(currentSettings);
      });
      readmeResizeObserver.observe(mdBranch);
      if (canHoistLatestCommit && latestCommitBar) {
        readmeResizeObserver.observe(latestCommitBar);
      }
      observedReadmeBranch = mdBranch;
      observedLatestCommitBar = canHoistLatestCommit ? latestCommitBar : null;
    }
  }
}

type JumpFilesUiState = 'hidden' | 'ready' | 'jumping';
let jumpFilesUiState: JumpFilesUiState = 'hidden';
let jumpFilesHighlightTimer: number | null = null;
let jumpFilesHighlightedEl: HTMLElement | null = null;

function setJumpFilesUiState(nextState: JumpFilesUiState): void {
  jumpFilesUiState = nextState;
  if (document.documentElement) {
    document.documentElement.setAttribute('data-cf-jump-files-state', nextState);
  }
}

function clearJumpFilesHighlight(): void {
  if (jumpFilesHighlightTimer !== null) {
    window.clearTimeout(jumpFilesHighlightTimer);
    jumpFilesHighlightTimer = null;
  }
  if (jumpFilesHighlightedEl) {
    jumpFilesHighlightedEl.removeAttribute('data-cf-files-highlight');
    jumpFilesHighlightedEl = null;
  }
}

function isElementDisplayContents(el: HTMLElement): boolean {
  try {
    return window.getComputedStyle(el).display === 'contents';
  } catch {
    return false;
  }
}

function findVisibleFileBrowserAnchor(): HTMLElement | null {
  const candidates = [
    document.querySelector<HTMLElement>('.cf-miller-wrapper'),
    document.querySelector<HTMLElement>('[data-cf-directory-content="true"]'),
    document.querySelector<HTMLElement>('table[aria-labelledby="folders-and-files"]'),
    document.querySelector<HTMLElement>('[data-cf-files-branch="true"]'),
    document.getElementById('folders-and-files'),
  ];
  for (const el of candidates) {
    if (
      el &&
      el.isConnected &&
      !isElementDisplayContents(el) &&
      el.getBoundingClientRect().height > 0
    ) {
      return el;
    }
  }
  return (
    candidates.find((el) => Boolean(el && el.isConnected && !isElementDisplayContents(el))) ||
    candidates.find((el) => Boolean(el && el.isConnected)) ||
    null
  );
}

function findFilesScrollTarget(): HTMLElement | null {
  return findVisibleFileBrowserAnchor();
}

function computeClampedFilesScrollY(targetEl: HTMLElement, stickyOffset = 64): number {
  const rect = targetEl.getBoundingClientRect();
  const currentScrollY = Math.max(0, window.scrollY || window.pageYOffset || 0);
  const docHeight = Math.max(
    document.documentElement?.scrollHeight || 0,
    document.body?.scrollHeight || 0
  );
  const viewportHeight = Math.max(0, window.innerHeight || 0);
  const maxScrollY = Math.max(0, docHeight - viewportHeight);
  const rawTarget = Math.round(rect.top + currentScrollY - stickyOffset);
  return Math.min(maxScrollY, Math.max(0, rawTarget));
}

interface JumpButtonMount {
  container: HTMLElement;
  insertBeforeEl: ChildNode | null;
  placement: 'branch' | 'readme';
  pushRight: boolean;
}

function hasVisibleInteractiveChild(el: HTMLElement): boolean {
  const controls = el.querySelectorAll<HTMLElement>('button, a, input, summary, select');
  for (let i = 0; i < controls.length; i++) {
    const c = controls[i];
    if (c.hasAttribute('data-cf-jump-files') || c.hasAttribute('data-cf-hidden-dup')) continue;
    const r = c.getBoundingClientRect();
    if (r.width > 4 && r.height > 4) return true;
  }
  return false;
}

function findBranchRowActionMount(): JumpButtonMount | null {
  const branchBtn =
    document.getElementById('ref-picker-repos-header-ref-selector') ||
    document.querySelector<HTMLElement>(
      'button[data-telemetry-action="code_view.ref_selector.open"], #branch-select-menu, .branch-select-menu'
    );
  if (!branchBtn) return null;

  const branchesOrTagsLink = document.querySelector<HTMLElement>(
    'a[aria-label="Go to Branches page"], a[aria-label="Go to Tags page"], a[href$="/branches"], a[href$="/tags"]'
  );

  let leftGroup: HTMLElement | null = branchBtn.parentElement;
  if (branchesOrTagsLink) {
    const branchAncestors = new Set<HTMLElement>();
    let cur: HTMLElement | null = branchBtn;
    while (cur && cur !== document.body) {
      branchAncestors.add(cur);
      cur = cur.parentElement;
    }
    let lca: HTMLElement | null = branchesOrTagsLink;
    while (lca && !branchAncestors.has(lca)) {
      lca = lca.parentElement;
    }
    if (lca && lca !== document.body && !lca.hasAttribute('data-cf-lca-container')) {
      leftGroup = lca;
    }
  }
  if (!leftGroup) return null;

  // Classic GitHub uses .file-navigation directly as the full-width flex row;
  // modern React GitHub wraps the left branch/tag group and right controls in a parent horizontal flex row.
  let rowContainer: HTMLElement = leftGroup;
  if (!leftGroup.classList.contains('file-navigation')) {
    const parent = leftGroup.parentElement;
    if (
      parent &&
      parent !== document.body &&
      !parent.hasAttribute('data-cf-lca-container') &&
      !parent.classList.contains('Layout-main')
    ) {
      const parentStyle = window.getComputedStyle(parent);
      const isHorizontalRow =
        (parentStyle.display === 'flex' || parentStyle.display === 'inline-flex') &&
        parentStyle.flexDirection !== 'column';
      if (isHorizontalRow) {
        rowContainer = parent;
      }
    }
  }

  // If a right-side sibling container still holds visible controls (e.g. Go to file / Add file when Miller Columns is off),
  // append at the end of that horizontal group so justify-content: space-between never splits it into the center.
  if (rowContainer !== leftGroup) {
    const siblings = Array.from(rowContainer.children) as HTMLElement[];
    for (let i = siblings.length - 1; i >= 0; i--) {
      const sib = siblings[i];
      if (sib === leftGroup || sib.hasAttribute('data-cf-jump-files')) continue;
      if (hasVisibleInteractiveChild(sib)) {
        const sibStyle = window.getComputedStyle(sib);
        if (
          (sibStyle.display === 'flex' || sibStyle.display === 'inline-flex') &&
          sibStyle.flexDirection !== 'column'
        ) {
          return {
            container: sib,
            insertBeforeEl: null,
            placement: 'branch',
            pushRight: false,
          };
        }
        return {
          container: rowContainer,
          insertBeforeEl: null,
          placement: 'branch',
          pushRight: false,
        };
      }
    }
  }

  return {
    container: rowContainer,
    insertBeforeEl: null,
    placement: 'branch',
    pushRight: true,
  };
}

function findReadmeHeaderActionMount(): JumpButtonMount | null {
  const readmeRoot =
    document.querySelector<HTMLElement>('[data-cf-readme-branch="true"]') ||
    document.getElementById('readme') ||
    document.querySelector<HTMLElement>('[data-testid="readme"]') ||
    document.querySelector<HTMLElement>('article.markdown-body')?.parentElement?.parentElement;
  if (!readmeRoot) return null;

  const outlineBtn = readmeRoot.querySelector<HTMLElement>(
    'button[data-telemetry-action="repo.overview.open_outline_menu"], button[aria-label="Outline"], button[aria-label="Table of contents"], summary[aria-label="Table of Contents"]'
  );
  const editBtn = readmeRoot.querySelector<HTMLElement>(
    'a[aria-label="Edit file"], a[aria-label="Edit this file"], button[aria-label="Edit file"]'
  );
  const copilotBtn = readmeRoot.querySelector<HTMLElement>(
    'button[aria-label*="Copilot" i], button[data-testid*="copilot" i]'
  );
  const slotEl = readmeRoot.querySelector<HTMLElement>('[class*="readmeHeaderSlot"]');

  const headerRow =
    slotEl?.parentElement ||
    readmeRoot.querySelector<HTMLElement>('nav[aria-label="Repository files"]')?.parentElement ||
    outlineBtn?.closest<HTMLElement>('.Box-header, [itemtype="https://schema.org/abstract"]') ||
    outlineBtn?.parentElement ||
    readmeRoot.querySelector<HTMLElement>('.Box-header, .js-sticky');

  if (!headerRow) return null;

  const rightActionCandidates = [editBtn, copilotBtn, outlineBtn].filter(
    (el): el is HTMLElement => Boolean(el && headerRow.contains(el))
  );

  if (rightActionCandidates.length > 0) {
    const directChildren = Array.from(headerRow.children);
    let earliestChild: HTMLElement | null = null;
    let earliestIdx = Number.POSITIVE_INFINITY;

    for (const candidate of rightActionCandidates) {
      let node: HTMLElement | null = candidate;
      while (node && node.parentElement !== headerRow) {
        node = node.parentElement;
      }
      if (!node) continue;
      if (slotEl && node === slotEl) {
        return { container: slotEl, insertBeforeEl: slotEl.firstChild, placement: 'readme', pushRight: false };
      }
      const idx = directChildren.indexOf(node);
      if (idx >= 0 && idx < earliestIdx) {
        earliestIdx = idx;
        earliestChild = node;
      }
    }
    if (earliestChild) {
      return { container: headerRow, insertBeforeEl: earliestChild, placement: 'readme', pushRight: false };
    }
  }

  if (slotEl) {
    return { container: slotEl, insertBeforeEl: null, placement: 'readme', pushRight: false };
  }

  return { container: headerRow, insertBeforeEl: null, placement: 'readme', pushRight: false };
}

function handleJumpToFilesClick(): void {
  const filesTarget = findFilesScrollTarget();
  if (!filesTarget) return;

  const targetY = computeClampedFilesScrollY(filesTarget, 64);
  const prefersReducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  window.scrollTo({
    top: targetY,
    behavior: prefersReducedMotion ? 'auto' : 'smooth',
  });

  clearJumpFilesHighlight();
  const highlightTarget =
    document.querySelector<HTMLElement>('.cf-miller-wrapper') || filesTarget;
  if (highlightTarget && highlightTarget.getBoundingClientRect().height > 0) {
    highlightTarget.setAttribute('data-cf-files-highlight', 'true');
    jumpFilesHighlightedEl = highlightTarget;
  }
  setJumpFilesUiState('jumping');

  jumpFilesHighlightTimer = window.setTimeout(() => {
    clearJumpFilesHighlight();
    if (jumpFilesUiState === 'jumping') {
      setJumpFilesUiState('ready');
    }
  }, 1500);
}

/**
 * Adds a compact Primer-styled "Files" jump button at the right end of the
 * branch dropdown / Branches / Tags row above the README (falling back to the
 * README header bar if no branch row exists) whenever README is prioritized at the top.
 */
function enhanceJumpToFilesButton(): void {
  const filesTarget = findFilesScrollTarget();
  const mount = findBranchRowActionMount() || findReadmeHeaderActionMount();
  const shouldShow = Boolean(
    currentSettings.prioritizeReadme && isRepoFrontPage() && filesTarget && mount
  );

  const existingBtns = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-cf-jump-files="true"]')
  );

  if (!shouldShow || !mount) {
    existingBtns.forEach((btn) => btn.remove());
    clearJumpFilesHighlight();
    if (jumpFilesUiState !== 'hidden') {
      setJumpFilesUiState('hidden');
    } else if (document.documentElement && !document.documentElement.hasAttribute('data-cf-jump-files-state')) {
      setJumpFilesUiState('hidden');
    }
    return;
  }

  // Keep a single button instance cleanly mounted in the target row
  let activeBtn = existingBtns.find((btn) => btn.parentElement === mount.container) || null;
  existingBtns.forEach((btn) => {
    if (btn !== activeBtn) btn.remove();
  });

  if (!activeBtn) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cf-jump-files-btn';
    btn.setAttribute('data-cf-jump-files', 'true');
    btn.setAttribute('data-testid', 'cf-jump-to-files-btn');
    btn.setAttribute('aria-label', 'Jump to files list');
    btn.title = 'Scroll down to repository files';
    btn.innerHTML =
      '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M1.75 1A1.75 1.75 0 0 0 0 2.75v10.5C0 14.216.784 15 1.75 15h12.5A1.75 1.75 0 0 0 16 13.25v-8.5A1.75 1.75 0 0 0 14.25 3H7.5a.25.25 0 0 1-.2-.1l-.9-1.2C6.07 1.26 5.55 1 5 1H1.75Z"></path></svg>' +
      '<span>Files</span>' +
      '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M13.03 8.22a.75.75 0 0 1 0 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L3.47 9.28a.751.751 0 0 1 .018-1.042.751.751 0 0 1 1.042-.018l2.97 2.97V3.75a.75.75 0 0 1 1.5 0v7.44l2.97-2.97a.75.75 0 0 1 1.06 0Z"></path></svg>';
    btn.addEventListener('click', handleJumpToFilesClick);

    if (mount.insertBeforeEl && mount.insertBeforeEl.parentElement === mount.container) {
      mount.container.insertBefore(btn, mount.insertBeforeEl);
    } else {
      mount.container.appendChild(btn);
    }
    activeBtn = btn;
  }

  activeBtn.setAttribute('data-cf-jump-placement', mount.placement);
  activeBtn.setAttribute('data-cf-push-right', String(mount.pushRight));

  if (jumpFilesUiState === 'hidden') {
    setJumpFilesUiState('ready');
  }
}

/**
 * Tags the sidebar Languages <ul> so both CSS Modules (`ul[class*="languageList"]`)
 * and older GitHub markup stack one language and its percentage per row without right gaps.
 */
function enhanceStackedLanguages(): void {
  const headings = Array.from(document.querySelectorAll<HTMLElement>('h2, h3'));
  const langHeading = headings.find(
    (el) => el.textContent?.trim() === 'Languages'
  );
  const section =
    langHeading?.closest<HTMLElement>('[class*="sidebarSection"], .BorderGrid-row, .BorderGrid-cell') ||
    langHeading?.parentElement;

  if (!section) return;
  section.setAttribute('data-cf-lang-section', 'true');

  const list = section.querySelector<HTMLElement>('ul');
  if (list && !list.hasAttribute('data-cf-lang-list')) {
    list.setAttribute('data-cf-lang-list', 'true');
  }
}

/**
 * Aligns the sidebar Languages section horizontally beside the File Browser
 * when the README is prioritized above the File Browser on desktop two-column layouts.
 */
function clearAllAlignedFileAnchors(): void {
  document.querySelectorAll<HTMLElement>('[data-cf-files-aligned="true"]').forEach((el) => {
    el.style.marginTop = '';
    el.removeAttribute('data-cf-files-aligned');
  });
}

function alignLanguagesWithFileBrowser(settings: ExtensionSettings): void {
  const langSection = document.querySelector<HTMLElement>('[data-cf-lang-section="true"]');
  const filesAnchor = findVisibleFileBrowserAnchor();

  if (!langSection || !filesAnchor) return;

  if (!settings.prioritizeReadme) {
    if (langSection.hasAttribute('data-cf-lang-aligned')) {
      langSection.style.marginTop = '';
      langSection.removeAttribute('data-cf-lang-aligned');
    }
    clearAllAlignedFileAnchors();
    return;
  }

  document.querySelectorAll<HTMLElement>('[data-cf-files-aligned="true"]').forEach((el) => {
    if (el !== filesAnchor) {
      el.style.marginTop = '';
      el.removeAttribute('data-cf-files-aligned');
    }
  });

  const currentLangMargin =
    parseFloat(window.getComputedStyle(langSection).marginTop || '0') || 0;
  const currentFilesMargin =
    parseFloat(window.getComputedStyle(filesAnchor).marginTop || '0') || 0;

  const langRect = langSection.getBoundingClientRect();
  const filesRect = filesAnchor.getBoundingClientRect();

  // Only align when sidebar and main column are side-by-side (desktop two-column layout)
  if (
    filesRect.height === 0 ||
    langRect.height === 0 ||
    Math.abs(langRect.left - filesRect.left) < 80
  ) {
    if (langSection.hasAttribute('data-cf-lang-aligned')) {
      langSection.style.marginTop = '';
      langSection.removeAttribute('data-cf-lang-aligned');
    }
    clearAllAlignedFileAnchors();
    return;
  }

  const naturalLangTop = langRect.top + window.scrollY - currentLangMargin;
  const naturalFilesTop = filesRect.top + window.scrollY - currentFilesMargin;
  const delta = Math.round(naturalFilesTop - naturalLangTop);

  if (delta >= 0) {
    clearAllAlignedFileAnchors();
    if (Math.abs(currentLangMargin - delta) > 2) {
      langSection.style.marginTop = `${delta}px`;
      langSection.setAttribute('data-cf-lang-aligned', 'true');
    }
  } else {
    const absDelta = Math.abs(delta);
    if (langSection.hasAttribute('data-cf-lang-aligned')) {
      langSection.style.marginTop = '';
      langSection.removeAttribute('data-cf-lang-aligned');
    }
    if (Math.abs(currentFilesMargin - absDelta) > 2) {
      filesAnchor.style.marginTop = `${absDelta}px`;
      filesAnchor.setAttribute('data-cf-files-aligned', 'true');
    }
  }
}

function resolveReleaseCompareRef(branch: string | null | undefined): {
  ref: string;
  displayTarget: string;
} {
  const trimmed = (branch || '').trim();
  const isCommitSha = /^[0-9a-f]{7,40}$/i.test(trimmed);
  if (!trimmed || isCommitSha || /\s/.test(trimmed)) {
    return { ref: 'HEAD', displayTarget: 'the default branch' };
  }
  return { ref: trimmed, displayTarget: trimmed };
}

/**
 * Tags the sidebar Releases & About sections so `html[data-cf-releases-top="true"]`
 * hoists Releases above About at the very top of the right sidebar, and attaches
 * two clear, uniform actions directly beneath the Latest Release card:
 *   1. Changelog (inline expandable preview + quiet link to full release & assets)
 *   2. Compare (compare commits landed since this release tag)
 */
function enhanceReleasesSection(): void {
  const headings = Array.from(document.querySelectorAll<HTMLElement>('h2, h3'));
  const aboutHeading = headings.find((el) => el.textContent?.trim() === 'About');
  const releasesHeading = headings.find((el) => {
    const txt = el.textContent?.trim() || '';
    return txt === 'Releases' || txt.startsWith('Releases ') || Boolean(el.querySelector('a[href$="/releases"]'));
  });

  const aboutSection =
    aboutHeading?.closest<HTMLElement>('[class*="sidebarSection"], .BorderGrid-row, .BorderGrid-cell') ||
    aboutHeading?.parentElement;
  const releasesSection =
    releasesHeading?.closest<HTMLElement>('[class*="sidebarSection"], .BorderGrid-row, .BorderGrid-cell') ||
    releasesHeading?.parentElement;

  if (!releasesSection || !releasesSection.parentElement) return;

  const sidebarGrid = releasesSection.parentElement;
  sidebarGrid.setAttribute('data-cf-sidebar-grid', 'true');
  releasesSection.setAttribute('data-cf-releases-section', 'true');
  if (aboutSection && aboutSection.parentElement === sidebarGrid) {
    aboutSection.setAttribute('data-cf-about-section', 'true');
  }

  const tagLink = releasesSection.querySelector<HTMLAnchorElement>(
    'a[href*="/releases/tag/"]:not(.cf-release-notes-full-link)'
  );
  if (!tagLink) return;

  tagLink.setAttribute('data-cf-release-card', 'true');

  if (releasesSection.querySelector('.cf-release-enhancements')) return;

  const tagHref = tagLink.getAttribute('href') || '';
  const tagMatch = tagHref.match(/^\/([^/]+)\/([^/]+)\/releases\/tag\/(.+)$/);
  if (!tagMatch) return;

  const owner = tagMatch[1];
  const repo = tagMatch[2];
  const rawTag = decodeURIComponent(tagMatch[3]);
  const meta = resolveRepoMetadata();
  const compareTarget = resolveReleaseCompareRef(meta?.branch);
  const encodedRef = compareTarget.ref.split('/').map(encodeURIComponent).join('/');
  const encodedTag = rawTag.split('/').map(encodeURIComponent).join('/');

  const enhancements = document.createElement('div');
  enhancements.className = 'cf-release-enhancements';

  const changelogBtn = document.createElement('button');
  changelogBtn.type = 'button';
  changelogBtn.className = 'cf-release-action-btn';
  changelogBtn.setAttribute('data-testid', 'cf-release-notes-toggle');
  changelogBtn.setAttribute('aria-expanded', 'false');
  changelogBtn.title = `Preview changelog for ${rawTag}`;
  const notesIconSvg =
    '<svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="currentColor"><path d="M0 1.75A.75.75 0 0 1 .75 1h4.253c1.227 0 2.317.59 3 1.501A3.743 3.743 0 0 1 11.006 1h4.245a.75.75 0 0 1 .75.75v10.5a.75.75 0 0 1-.75.75h-4.507a2.25 2.25 0 0 0-1.591.659l-.622.621a.75.75 0 0 1-1.06 0l-.622-.621A2.25 2.25 0 0 0 5.258 13H.75a.75.75 0 0 1-.75-.75Zm7.251 10.324.004-5.073-.002-2.253A2.25 2.25 0 0 0 5.003 2.5H1.5v9h3.757a3.75 3.75 0 0 1 1.994.574ZM8.755 4.75l-.004 7.322a3.752 3.752 0 0 1 1.992-.572H14.5v-9h-3.495a2.25 2.25 0 0 0-2.25 2.25Z"></path></svg>';
  const changelogLabel = document.createElement('span');
  changelogLabel.textContent = 'Changelog';
  changelogBtn.innerHTML = notesIconSvg;
  changelogBtn.appendChild(changelogLabel);

  const compareLink = document.createElement('a');
  compareLink.className = 'cf-release-action-btn';
  compareLink.setAttribute('data-testid', 'cf-release-compare-link');
  compareLink.href = `/${owner}/${repo}/compare/${encodedTag}...${encodedRef}`;
  compareLink.title = `Compare commits on ${compareTarget.displayTarget} since ${rawTag}`;
  compareLink.innerHTML =
    '<svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="currentColor"><path d="M9.573.677 7.177 3.073a.25.25 0 0 0 0 .354l2.396 2.396A.25.25 0 0 0 10 5.646V4h1a1 1 0 0 1 1 1v5.628a2.251 2.251 0 1 0 1.5 0V5A2.5 2.5 0 0 0 11 2.5h-1V.854a.25.25 0 0 0-.427-.177ZM6 12v-1.646a.25.25 0 0 1 .427-.177l2.396 2.396a.25.25 0 0 1 0 .354l-2.396 2.396A.25.25 0 0 1 6 15.146V13.5H5A2.5 2.5 0 0 1 2.5 11V5.372a2.25 2.25 0 1 1 1.5 0V11a1 1 0 0 0 1 1Zm6.75 0a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5ZM4 3.25a.75.75 0 1 0-1.5 0 .75.75 0 0 0 1.5 0Z"></path></svg><span>Compare</span>';

  const drawer = document.createElement('div');
  drawer.className = 'cf-release-notes-drawer';
  drawer.setAttribute('data-testid', 'cf-release-notes-drawer');
  drawer.setAttribute('data-cf-drawer-state', 'closed');

  const drawerBody = document.createElement('div');
  drawerBody.className = 'cf-release-notes-body';

  const drawerFooter = document.createElement('div');
  drawerFooter.className = 'cf-release-notes-footer';
  const fullReleaseLink = document.createElement('a');
  fullReleaseLink.className = 'cf-release-notes-full-link';
  fullReleaseLink.href = tagHref;
  fullReleaseLink.textContent = 'Full release & assets ↗';
  drawerFooter.appendChild(fullReleaseLink);

  drawer.appendChild(drawerBody);
  drawer.appendChild(drawerFooter);

  type DrawerState = 'closed' | 'loading' | 'open';
  const drawerMachine: { state: DrawerState; cachedSummary: string | null } = {
    state: 'closed',
    cachedSummary: null,
  };

  const getDrawerState = (): DrawerState => drawerMachine.state;

  const setDrawerState = (next: DrawerState): void => {
    drawerMachine.state = next;
    drawer.setAttribute('data-cf-drawer-state', next);
    const isExpanded = next !== 'closed';
    changelogBtn.setAttribute('aria-expanded', String(isExpanded));
    changelogBtn.setAttribute('aria-label', isExpanded ? 'Hide changelog' : 'Show changelog');
    changelogLabel.textContent = 'Changelog';
  };

  changelogBtn.addEventListener('click', async () => {
    if (getDrawerState() !== 'closed') {
      setDrawerState('closed');
      requestAnimationFrame(() => alignLanguagesWithFileBrowser(currentSettings));
      return;
    }

    if (drawerMachine.cachedSummary !== null) {
      drawerBody.textContent = drawerMachine.cachedSummary;
      setDrawerState('open');
      requestAnimationFrame(() => alignLanguagesWithFileBrowser(currentSettings));
      return;
    }

    drawerBody.textContent = `Loading changelog for ${rawTag}…`;
    setDrawerState('loading');

    try {
      const res = await fetch(tagHref, { credentials: 'same-origin' });
      if (res.ok) {
        const html = await res.text();
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const mdBody = doc.querySelector('.markdown-body');
        const text = mdBody?.textContent?.trim();
        drawerMachine.cachedSummary = text
          ? text.slice(0, 600) + (text.length > 600 ? '…' : '')
          : `No inline notes found for ${rawTag}.`;
      } else {
        drawerMachine.cachedSummary = `Could not preview notes for ${rawTag}.`;
      }
    } catch {
      drawerMachine.cachedSummary = `Could not preview notes for ${rawTag}.`;
    }

    if (getDrawerState() === 'loading') {
      drawerBody.textContent = drawerMachine.cachedSummary;
      setDrawerState('open');
      requestAnimationFrame(() => alignLanguagesWithFileBrowser(currentSettings));
    }
  });

  enhancements.appendChild(changelogBtn);
  enhancements.appendChild(compareLink);

  // Place controls + drawer immediately beneath the Latest Release card (above "+ N releases")
  tagLink.insertAdjacentElement('afterend', enhancements);
  enhancements.insertAdjacentElement('afterend', drawer);
}

/**
 * In the Fork submenu beside the Fork button, ensures there is always a direct link
 * to the repository's list of forks (`/<owner>/<repo>/forks`) instead of going all the way
 * to the About section, and replaces any redundant "Create a new fork" item.
 */
function replaceForkSubmenuCreateWithForksList(): void {
  const meta = resolveRepoMetadata();
  if (!meta) return;

  const forksUrl = `/${meta.owner}/${meta.repo}/forks`;

  const forkBtn = document.querySelector<HTMLElement>(
    '#fork-button, [data-testid="fork-button"], a[href$="/fork"].btn-with-count'
  );
  const counterEl =
    forkBtn?.querySelector<HTMLElement>('[data-component="CounterLabel"], .Counter') ||
    document.querySelector<HTMLElement>(
      '#repo-network-counter, a[href$="/forks"] strong, a[href$="/network/members"] strong'
    );
  const forkCount = counterEl?.textContent?.trim() || '';
  const forksLabel = forkCount ? `List of forks (${forkCount})` : 'List of forks';

  const createForksListItemElement = (existingClassName?: string): HTMLAnchorElement => {
    const link = document.createElement('a');
    link.className = existingClassName
      ? `${existingClassName} cf-fork-submenu-item`
      : 'SelectMenu-item wb-break-word cf-fork-submenu-item';
    link.href = forksUrl;
    link.setAttribute('role', 'menuitem');
    link.setAttribute('data-cf-forks-list-link', 'true');
    link.setAttribute('data-testid', 'cf-forks-list-submenu-link');
    link.title = `View list of forks for ${meta.owner}/${meta.repo}`;

    const iconSpan = document.createElement('span');
    iconSpan.className = 'cf-fork-submenu-icon';
    iconSpan.innerHTML =
      '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M5 5.372v.878c0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75v-.878a2.25 2.25 0 1 1 1.5 0v.878a2.25 2.25 0 0 1-2.25 2.25h-1.5v2.128a2.251 2.251 0 1 1-1.5 0V8.5h-1.5A2.25 2.25 0 0 1 3.5 6.25v-.878a2.25 2.25 0 1 1 1.5 0ZM5 3.25a.75.75 0 1 0-1.5 0 .75.75 0 0 0 1.5 0Zm6.75.75a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Zm-3 8.75a.75.75 0 1 0-1.5 0 .75.75 0 0 0 1.5 0Z"></path></svg>';

    const textCol = document.createElement('span');
    textCol.className = 'cf-fork-submenu-text';

    const titleSpan = document.createElement('span');
    titleSpan.className = 'cf-fork-submenu-title';
    titleSpan.textContent = forksLabel;

    const subSpan = document.createElement('span');
    subSpan.className = 'cf-fork-submenu-sub';
    subSpan.textContent = `Browse all forks of ${meta.owner}/${meta.repo}`;

    textCol.appendChild(titleSpan);
    textCol.appendChild(subSpan);
    link.appendChild(iconSpan);
    link.appendChild(textCol);

    // Use capture phase so React/Primer menu handlers cannot intercept or prevent navigation
    link.addEventListener(
      'click',
      (e) => {
        e.stopPropagation();
        window.location.href = forksUrl;
      },
      true
    );

    return link;
  };

  // 1. Replace any redundant "Create a new fork" / "Create new fork" item inside GitHub's Fork submenu
  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>(
      [
        'details a[href$="/fork"]',
        'details a[href*="/fork?"]',
        'details-menu a[href$="/fork"]',
        'details-menu a[href*="/fork?"]',
        '.SelectMenu a[href$="/fork"]',
        '.SelectMenu a[href*="/fork?"]',
        '[role="menu"] a[href$="/fork"]',
        '[role="menu"] a[href*="/fork?"]',
        'a[role="menuitem"]',
        'button[role="menuitem"]',
        '.SelectMenu-item',
        '[class*="ActionList"] a',
        '[class*="ActionList"] button',
        '#my-forks-menu a',
        '#my-forks-menu button',
      ].join(', ')
    )
  );

  for (const el of candidates) {
    if (
      el.id === 'fork-button' ||
      el.getAttribute('data-testid') === 'fork-button' ||
      el.closest('#fork-button, [data-testid="fork-button"]')
    ) {
      continue;
    }
    if (el.hasAttribute('data-cf-forks-list-link') || el.closest('[data-cf-forks-list-link="true"]')) {
      continue;
    }

    const rawText = (el.textContent || '').replace(/\s+/g, ' ').trim();
    const href = el.getAttribute('href') || '';
    const isCreateForkText = /create\s+(a\s+)?new\s+fork/i.test(rawText);
    const isForkHrefInMenu =
      Boolean(
        el.closest('details, details-menu, .SelectMenu, [role="menu"], [class*="ActionList"]')
      ) && /\/fork(\?|$)/.test(href);

    if (!isCreateForkText && !isForkHrefInMenu) {
      continue;
    }

    const menuContainer = el.closest<HTMLElement>(
      '.SelectMenu-modal, details-menu, [role="menu"], [class*="ActionList"], .cf-fork-submenu-dropdown'
    );
    if (menuContainer?.querySelector('[data-cf-forks-list-link="true"]')) {
      el.remove();
      continue;
    }

    const replacement = createForksListItemElement(el.className);
    el.replaceWith(replacement);
  }

  // 2. Also ensure any native Fork submenu container (#my-forks-menu, details-menu[src*="my_forks"],
  // or overlay controlled by the Fork caret button) always contains the "List of forks" link even before
  // <include-fragment> finishes loading or if GitHub didn't render a "Create a new fork" item.
  const forkParent = (forkBtn?.parentElement || forkBtn?.closest<HTMLElement>('li')) ?? null;
  const nativeTriggers = forkParent
    ? Array.from(
        forkParent.querySelectorAll<HTMLElement>(
          'details:not(.cf-fork-submenu-details), summary:not(.cf-fork-submenu-summary), button[aria-haspopup], [data-component="IconButton"]'
        )
      ).filter((el) => el !== forkBtn && !forkBtn?.contains(el))
    : [];

  const nativeMenus = new Set<HTMLElement>();
  document
    .querySelectorAll<HTMLElement>(
      '#my-forks-menu .SelectMenu-modal, details-menu[src*="my_forks"] .SelectMenu-modal, details-menu[src*="my_forks"]'
    )
    .forEach((m) => nativeMenus.add(m));

  nativeTriggers.forEach((trigger) => {
    if (!trigger.hasAttribute('data-cf-fork-trigger-bound')) {
      trigger.setAttribute('data-cf-fork-trigger-bound', 'true');
      trigger.addEventListener('click', () => {
        setTimeout(replaceForkSubmenuCreateWithForksList, 20);
        setTimeout(replaceForkSubmenuCreateWithForksList, 100);
        setTimeout(replaceForkSubmenuCreateWithForksList, 250);
      });
    }
    const controlsId = trigger.getAttribute('aria-controls');
    if (controlsId) {
      const controlledEl = document.getElementById(controlsId);
      if (controlledEl) {
        const list =
          controlledEl.querySelector<HTMLElement>('[role="menu"], [class*="ActionList"], .SelectMenu-modal') ||
          controlledEl;
        nativeMenus.add(list);
      }
    }
    const parentDetails = trigger.closest('details');
    if (parentDetails) {
      const modal =
        parentDetails.querySelector<HTMLElement>('.SelectMenu-modal, details-menu, [role="menu"]');
      if (modal) nativeMenus.add(modal);
    }
  });

  nativeMenus.forEach((menuEl) => {
    if (!menuEl.querySelector('[data-cf-forks-list-link="true"]')) {
      const item = createForksListItemElement();
      if (menuEl.tagName.toLowerCase() === 'ul') {
        const li = document.createElement('li');
        li.setAttribute('role', 'none');
        li.appendChild(item);
        menuEl.appendChild(li);
      } else {
        menuEl.appendChild(item);
      }
    }
  });

  // 3. If the Fork button has NO separate submenu trigger beside it (e.g., signed-out view or when
  // the user has 0 existing forks of the repo), mount a split-button submenu caret right beside the Fork button.
  if (!forkBtn || !forkParent || nativeTriggers.length > 0) return;

  let customDetails = forkParent.querySelector<HTMLDetailsElement>('.cf-fork-submenu-details');
  if (!customDetails) {
    forkParent.setAttribute('data-cf-fork-split', 'true');

    customDetails = document.createElement('details');
    customDetails.className = 'cf-fork-submenu-details';
    customDetails.setAttribute('data-testid', 'cf-fork-submenu');

    const summary = document.createElement('summary');
    summary.className = 'cf-fork-submenu-summary';
    summary.setAttribute('aria-label', 'Fork submenu');
    summary.title = 'Open Fork submenu';
    summary.innerHTML =
      '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="m4.427 7.427 3.396 3.396a.25.25 0 0 0 .354 0l3.396-3.396A.25.25 0 0 0 11.396 7H4.604a.25.25 0 0 0-.177.427Z"></path></svg>';

    const dropdown = document.createElement('div');
    dropdown.className = 'cf-fork-submenu-dropdown';
    dropdown.setAttribute('role', 'menu');

    dropdown.appendChild(createForksListItemElement('cf-fork-submenu-item'));

    customDetails.appendChild(summary);
    customDetails.appendChild(dropdown);
    forkBtn.after(customDetails);
  } else {
    const existingLink = customDetails.querySelector<HTMLAnchorElement>(
      'a[data-cf-forks-list-link="true"]'
    );
    if (existingLink) {
      existingLink.href = forksUrl;
      const titleSpan = existingLink.querySelector<HTMLElement>('.cf-fork-submenu-title');
      if (titleSpan) titleSpan.textContent = forksLabel;
    }
  }
}

const originalControlLocation = new WeakMap<
  HTMLElement,
  { parent: HTMLElement; nextSibling: Node | null }
>();

function rememberOriginalLocation(el: HTMLElement): void {
  if (!originalControlLocation.has(el) && el.parentElement) {
    originalControlLocation.set(el, {
      parent: el.parentElement,
      nextSibling: el.nextSibling,
    });
  }
}

function restoreMovedControlsFromWrapper(wrapper: Element): void {
  const movedNodes = Array.from(
    wrapper.querySelectorAll<HTMLElement>('[data-cf-moved-gotofile="true"], [data-cf-moved-addfile="true"]')
  );
  for (const node of movedNodes) {
    const loc = originalControlLocation.get(node);
    if (loc && loc.parent.isConnected) {
      if (loc.nextSibling && loc.nextSibling.parentNode === loc.parent) {
        loc.parent.insertBefore(node, loc.nextSibling);
      } else {
        loc.parent.appendChild(node);
      }
    }
  }
}

function removeMillerWrapperSafely(wrapper: Element): void {
  restoreMovedControlsFromWrapper(wrapper);
  wrapper.remove();
}

let hydrationFallbackTimer: ReturnType<typeof setTimeout> | null = null;
let hydrationTimedOut = false;

/**
 * Checks whether GitHub's `<react-app app-name="code-view">` is still in the middle
 * of initial SSR hydration (before it adds `class="loaded"`). Mutating DOM nodes inside
 * `<react-app>` before hydration completes causes React 18 to discard and re-render the
 * subtree. Waiting ~100ms for `class="loaded"` keeps React fibers and event handlers intact.
 */
function isReactAppHydrating(): boolean {
  if (hydrationTimedOut) return false;
  const reactApp = document.querySelector<HTMLElement>(
    'react-app[app-name="code-view"], react-app[data-ssr="true"]'
  );
  if (!reactApp) return false;
  if (reactApp.classList.contains('loaded')) return false;

  const dirContent = document.querySelector<HTMLElement>('[data-testid="directory-content"]');
  if (dirContent && Object.keys(dirContent).some((k) => k.startsWith('__reactFiber$'))) {
    return false;
  }

  if (!hydrationFallbackTimer) {
    hydrationFallbackTimer = setTimeout(() => {
      hydrationTimedOut = true;
      hydrationFallbackTimer = null;
      runDomPass();
    }, 900);
  }
  return true;
}

/**
 * Moves the green "Code" button to the right of the "Star" button in the repository header actions bar.
 */
function moveGreenCodeButtonBesideStar(): void {
  if (isReactAppHydrating()) return;

  const actionsUl = document.querySelector<HTMLElement>(
    'ul[data-testid="repo-header-actions"], ul.pagehead-actions, #repository-details-container ul, ul[class*="Actions"]'
  );
  if (!actionsUl) return;

  const starEl = actionsUl.querySelector<HTMLElement>(
    '[data-testid="star-button"], .starring-container, button[aria-label*="star" i], a[aria-label*="star" i], form.starred, form.unstarred'
  );
  const starLi =
    starEl?.closest<HTMLElement>('li') ||
    (actionsUl.querySelector<HTMLElement>('li:last-of-type') ?? null);
  if (!starLi) return;

  // Find the green primary "Code" button in the main repository view
  const codeBtn =
    Array.from(
      document.querySelectorAll<HTMLElement>(
        'button[data-variant="primary"], button.btn-primary, button[class*="Button--primary"], summary.btn-primary'
      )
    ).find((el) => {
      if (el.closest('.cf-header-code-li')) return false;
      const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
      return txt === 'Code' || txt.startsWith('Code ') || Boolean(el.querySelector('.octicon-code'));
    }) ||
    document.querySelector<HTMLElement>('get-repo:not(.cf-header-code-li get-repo)');

  if (!codeBtn) return;

  const codeNodeToMove =
    codeBtn.closest<HTMLElement>('get-repo, details') || codeBtn;

  if (codeNodeToMove.closest('.cf-header-code-li')) return;

  let codeLi = actionsUl.querySelector<HTMLElement>('.cf-header-code-li');
  if (!codeLi) {
    codeLi = document.createElement('li');
    codeLi.className = 'cf-header-code-li';
    codeLi.setAttribute('data-testid', 'cf-header-code-li');
  } else {
    codeLi.innerHTML = '';
  }

  if (codeBtn.tagName.toLowerCase() === 'button') {
    codeBtn.setAttribute('data-size', 'small');
  }

  codeLi.appendChild(codeNodeToMove);
  starLi.after(codeLi);
}

// ============================================================================
// Secure Code Dropdown — "Agents" Section (T3 Code Prompt Link Builder)
// ============================================================================

const CF_T3_PROMPT_BASE_URL = 'https://app.t3.codes/new';
const CF_T3_PROMPT_MAX_LENGTH = 8000;
const CF_T3_MODEL_MAX_LENGTH = 80;
const CF_ALLOWED_AGENT_HOSTS = new Set<string>(['app.t3.codes']);
const CF_ALLOWED_T3_PROVIDERS = new Set<string>([
  '',
  'codex',
  'claude',
  'antigravity',
  'grok',
  'opencode',
]);
const CF_BIDI_TROJAN_RE = /[\u202A-\u202E\u2066-\u2069\u200E\u200F\u061C\uFEFF]/g;
const CF_CTRL_MULTILINE_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
const CF_CTRL_SINGLELINE_RE = /[\u0000-\u001F\u007F-\u009F]/g;
const CF_GH_OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const CF_GH_REPO_RE = /^[A-Za-z0-9._-]{1,100}$/;
const CF_GIT_BRANCH_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/;
const CF_MODEL_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,79}$/;
const CF_PR_NUM_RE = /^[1-9][0-9]{0,7}$/;

const CF_AGENT_PRESETS: ReadonlyArray<{ id: string; label: string; prompt: string }> = [
  {
    id: 'architecture',
    label: 'Explain architecture',
    prompt: 'Map out the architecture, key entry points, and data flow of this repository.',
  },
  {
    id: 'security',
    label: 'Security review',
    prompt: 'Audit this repository for security risks, untrusted input boundaries, and unsafe defaults.',
  },
  {
    id: 'bugs',
    label: 'Find bugs & gaps',
    prompt: 'Review the core logic for edge-case bugs, race conditions, and missing test coverage.',
  },
  {
    id: 'onboard',
    label: 'Quickstart guide',
    prompt: 'Summarize how to run, test, and safely make changes in this codebase.',
  },
];

function cfSanitizeAgentText(raw: string, multiline: boolean, maxLen: number): string {
  const normalized = (raw || '').replace(/\r\n?/g, '\n');
  const stripped = normalized
    .replace(CF_BIDI_TROJAN_RE, '')
    .replace(multiline ? CF_CTRL_MULTILINE_RE : CF_CTRL_SINGLELINE_RE, '');
  return stripped.length > maxLen ? stripped.slice(0, maxLen) : stripped;
}

function cfValidateRepoSlug(owner: string, repo: string): string | null {
  const o = (owner || '').trim();
  const r = (repo || '').trim();
  if (!CF_GH_OWNER_RE.test(o) || !CF_GH_REPO_RE.test(r)) return null;
  if (r === '.' || r === '..' || r.includes('..')) return null;
  return `${o}/${r}`;
}

function cfValidateGitBranch(branch: string | null | undefined): string | null {
  const b = (branch || '').trim();
  if (!b) return null;
  if (b.startsWith('-') || b.startsWith('/') || b.endsWith('/')) return null;
  if (b.includes('..') || b.includes('//') || b.includes('@{')) return null;
  if (!CF_GIT_BRANCH_RE.test(b)) return null;
  return b;
}

function cfIsAllowedExternalAgentUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (!CF_ALLOWED_AGENT_HOSTS.has(host)) return false;
    if (host === 'app.t3.codes' && parsed.pathname !== '/new') return false;
    return true;
  } catch {
    return false;
  }
}

function cfBuildT3PromptLink(input: {
  prompt: string;
  owner: string;
  repo: string;
  includeRepo: boolean;
  provider: string;
  model: string;
  prNumber: string;
}): { status: 'ready'; url: string; charCount: number } | { status: 'invalid'; message: string; charCount: number } {
  const cleanedPrompt = (input.prompt || '')
    .replace(/\r\n?/g, '\n')
    .replace(CF_BIDI_TROJAN_RE, '')
    .replace(CF_CTRL_MULTILINE_RE, '')
    .trim();
  const charCount = cleanedPrompt.length;

  if (charCount > CF_T3_PROMPT_MAX_LENGTH) {
    return {
      status: 'invalid',
      message: `Prompt exceeds T3 Code's ${CF_T3_PROMPT_MAX_LENGTH.toLocaleString()} character limit.`,
      charCount,
    };
  }

  const slug = cfValidateRepoSlug(input.owner, input.repo);
  if (input.includeRepo && !slug) {
    return { status: 'invalid', message: 'Repository name could not be validated safely.', charCount };
  }

  const rawPr = (input.prNumber || '').trim().replace(/^#/, '');
  let formattedPr: string | null = null;
  if (rawPr) {
    if (!CF_PR_NUM_RE.test(rawPr) || !slug) {
      return { status: 'invalid', message: 'PR number must be a positive integer.', charCount };
    }
    formattedPr = `${slug}/${rawPr}`;
  }

  if (!cleanedPrompt && !formattedPr) {
    return { status: 'invalid', message: 'Enter a prompt or PR number to create a T3 Code link.', charCount };
  }

  const cleanProvider = (input.provider || '').trim().toLowerCase();
  if (!CF_ALLOWED_T3_PROVIDERS.has(cleanProvider)) {
    return { status: 'invalid', message: 'Select a supported T3 Code provider.', charCount };
  }

  const cleanModel = cfSanitizeAgentText(input.model || '', false, CF_T3_MODEL_MAX_LENGTH + 1).trim();
  if (cleanModel && (cleanModel.length > CF_T3_MODEL_MAX_LENGTH || !CF_MODEL_ID_RE.test(cleanModel))) {
    return {
      status: 'invalid',
      message: 'Model ID may only use letters, numbers, ".", "_", ":", "/", and "-".',
      charCount,
    };
  }

  const url = new URL(CF_T3_PROMPT_BASE_URL);
  if (cleanedPrompt) url.searchParams.set('prompt', cleanedPrompt);
  if (input.includeRepo && slug) url.searchParams.set('repo', slug);
  if (formattedPr) url.searchParams.set('pr', formattedPr);
  if (cleanProvider) url.searchParams.set('provider', cleanProvider);
  if (cleanModel) url.searchParams.set('model', cleanModel);

  const finalUrl = url.toString();
  if (!cfIsAllowedExternalAgentUrl(finalUrl)) {
    return { status: 'invalid', message: 'Generated link failed URL safety validation.', charCount };
  }
  return { status: 'ready', url: finalUrl, charCount };
}

function cfDetectCurrentPrNumber(): string {
  const m = window.location.pathname.match(/^\/[^/]+\/[^/]+\/pull\/([1-9][0-9]{0,7})(?:\/|$)/);
  return m ? m[1] : '';
}

function cfCopyTextSafely(text: string): Promise<boolean> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    return navigator.clipboard.writeText(text).then(
      () => true,
      () => cfCopyTextFallback(text)
    );
  }
  return Promise.resolve(cfCopyTextFallback(text));
}

function cfCopyTextFallback(text: string): boolean {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'true');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return Boolean(ok);
  } catch {
    return false;
  }
}

function cfCreateStaticSvgIcon(pathD: string, size = 14): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', pathD);
  svg.appendChild(p);
  return svg;
}

const CF_SVG_SPARKLE =
  'M7.53 1.282a.5.5 0 0 1 .94 0l1.148 3.21a2.5 2.5 0 0 0 1.509 1.509l3.21 1.148a.5.5 0 0 1 0 .94l-3.21 1.148a2.5 2.5 0 0 0-1.509 1.509l-1.148 3.21a.5.5 0 0 1-.94 0l-1.148-3.21a2.5 2.5 0 0 0-1.509-1.509L1.663 8.089a.5.5 0 0 1 0-.94l3.21-1.148a2.5 2.5 0 0 0 1.509-1.509Z';
const CF_SVG_COPY =
  'M0 6.75C0 5.784.784 5 1.75 5h1.5a.75.75 0 0 1 0 1.5h-1.5a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 0 0 .25-.25v-1.5a.75.75 0 0 1 1.5 0v1.5A1.75 1.75 0 0 1 9.25 16h-7.5A1.75 1.75 0 0 1 0 14.25ZM5 1.75C5 .784 5.784 0 6.75 0h7.5C15.216 0 16 .784 16 1.75v7.5A1.75 1.75 0 0 1 14.25 11h-7.5A1.75 1.75 0 0 1 5 9.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z';
const CF_SVG_EXTERNAL =
  'M3.75 2h3.5a.75.75 0 0 1 0 1.5h-3.5a.25.25 0 0 0-.25.25v8.5c0 .138.112.25.25.25h8.5a.25.25 0 0 0 .25-.25v-3.5a.75.75 0 0 1 1.5 0v3.5A1.75 1.75 0 0 1 12.25 14h-8.5A1.75 1.75 0 0 1 2 12.25v-8.5C2 2.784 2.784 2 3.75 2Zm6.854-1h4.146a.25.25 0 0 1 .25.25v4.146a.25.25 0 0 1-.427.177L13.03 4.03 9.28 7.78a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042l3.75-3.75-1.543-1.543A.25.25 0 0 1 10.604 1Z';
const CF_SVG_TERMINAL =
  'M0 2.75C0 1.784.784 1 1.75 1h12.5c.966 0 1.75.784 1.75 1.75v10.5A1.75 1.75 0 0 1 14.25 15H1.75A1.75 1.75 0 0 1 0 13.25Zm1.75-.25a.25.25 0 0 0-.25.25v10.5c0 .138.112.25.25.25h12.5a.25.25 0 0 0 .25-.25V2.75a.25.25 0 0 0-.25-.25ZM7.25 8a.749.749 0 0 1-.22.53l-2.25 2.25a.749.749 0 0 1-1.275-.326.749.749 0 0 1 .215-.734L5.44 8 3.72 6.28a.749.749 0 0 1 .326-1.275.749.749 0 0 1 .734.215l2.25 2.25c.141.14.22.331.22.53Zm1.5 1.5h3a.75.75 0 0 1 0 1.5h-3a.75.75 0 0 1 0-1.5Z';
const CF_SVG_FILE =
  'M2 1.75C2 .784 2.784 0 3.75 0h6.586c.464 0 .909.184 1.237.513l2.914 2.914c.329.328.513.773.513 1.237v9.586A1.75 1.75 0 0 1 13.25 16h-9.5A1.75 1.75 0 0 1 2 14.25Zm1.75-.25a.25.25 0 0 0-.25.25v12.5c0 .138.112.25.25.25h9.5a.25.25 0 0 0 .25-.25V6h-2.75A1.75 1.75 0 0 1 9 4.25V1.5Zm6.75.062V4.25c0 .138.112.25.25.25h2.688l-.011-.013-2.914-2.914-.013-.011Z';

function stopGitHubHotkeysInsideForm(el: HTMLElement): void {
  const stopIfNotEscape = (e: Event) => {
    const ke = e as KeyboardEvent;
    if (ke.key !== 'Escape') {
      e.stopPropagation();
    }
  };
  el.addEventListener('keydown', stopIfNotEscape);
  el.addEventListener('keypress', stopIfNotEscape);
  el.addEventListener('keyup', stopIfNotEscape);
}

function createAgentsPanelElement(meta: { owner: string; repo: string; branch: string }): HTMLElement {
  const panel = document.createElement('div');
  panel.className = 'cf-agents-panel';
  panel.setAttribute('data-cf-agents-panel', 'true');
  panel.setAttribute('data-testid', 'cf-agents-panel');
  panel.setAttribute('role', 'tabpanel');
  panel.setAttribute('aria-label', 'Agents');

  // Prevent GitHub global shortcuts while interacting inside the panel
  stopGitHubHotkeysInsideForm(panel);

  const slug = cfValidateRepoSlug(meta.owner, meta.repo);

  // Header
  const header = document.createElement('div');
  header.className = 'cf-agents-header';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'cf-agents-title-wrap';
  titleWrap.appendChild(cfCreateStaticSvgIcon(CF_SVG_SPARKLE, 15));
  const titleSpan = document.createElement('span');
  titleSpan.textContent = 'T3 Code prompt link';
  titleWrap.appendChild(titleSpan);

  const trustNote = document.createElement('span');
  trustNote.className = 'cf-agents-trust-note';
  trustNote.textContent = 'Draft only · never auto-runs';

  header.appendChild(titleWrap);
  header.appendChild(trustNote);
  panel.appendChild(header);

  // Quick Prompt Presets
  const presetsWrap = document.createElement('div');
  presetsWrap.className = 'cf-agents-presets';
  presetsWrap.setAttribute('aria-label', 'Prompt presets');

  // Form
  const form = document.createElement('form');
  form.noValidate = true;
  form.className = 'cf-agents-field';
  form.style.gap = '10px';
  form.addEventListener('submit', (e) => e.preventDefault());

  // Prompt textarea
  const promptField = document.createElement('div');
  promptField.className = 'cf-agents-field';
  const promptLabelRow = document.createElement('div');
  promptLabelRow.className = 'cf-agents-label-row';
  const promptLabel = document.createElement('label');
  const promptId = 'cf-t3-prompt-input';
  promptLabel.htmlFor = promptId;
  promptLabel.textContent = 'Prompt';
  const counterEl = document.createElement('span');
  counterEl.className = 'cf-agents-counter';
  counterEl.textContent = `0 / ${CF_T3_PROMPT_MAX_LENGTH.toLocaleString()}`;
  promptLabelRow.appendChild(promptLabel);
  promptLabelRow.appendChild(counterEl);

  const promptTextarea = document.createElement('textarea');
  promptTextarea.id = promptId;
  promptTextarea.className = 'cf-agents-textarea';
  promptTextarea.placeholder = 'Describe the task for T3 Code (creates a shareable draft link)...';
  promptTextarea.setAttribute('data-testid', 'cf-t3-prompt-input');
  promptTextarea.maxLength = CF_T3_PROMPT_MAX_LENGTH + 50;

  promptField.appendChild(promptLabelRow);
  promptField.appendChild(promptTextarea);

  // Provider + Model row
  const grid = document.createElement('div');
  grid.className = 'cf-agents-grid';

  const providerField = document.createElement('div');
  providerField.className = 'cf-agents-field';
  const providerLabel = document.createElement('label');
  providerLabel.htmlFor = 'cf-t3-provider-select';
  providerLabel.className = 'cf-agents-label-row';
  providerLabel.textContent = 'Provider';
  const providerSelect = document.createElement('select');
  providerSelect.id = 'cf-t3-provider-select';
  providerSelect.className = 'cf-agents-select';
  providerSelect.setAttribute('data-testid', 'cf-t3-provider-select');
  [
    { value: '', label: 'Default' },
    { value: 'codex', label: 'Codex' },
    { value: 'claude', label: 'Claude' },
    { value: 'antigravity', label: 'Antigravity' },
    { value: 'grok', label: 'Grok' },
    { value: 'opencode', label: 'OpenCode' },
  ].forEach((opt) => {
    const option = document.createElement('option');
    option.value = opt.value;
    option.textContent = opt.label;
    providerSelect.appendChild(option);
  });
  providerField.appendChild(providerLabel);
  providerField.appendChild(providerSelect);

  const modelField = document.createElement('div');
  modelField.className = 'cf-agents-field';
  const modelLabel = document.createElement('label');
  modelLabel.htmlFor = 'cf-t3-model-input';
  modelLabel.className = 'cf-agents-label-row';
  modelLabel.textContent = 'Model (optional)';
  const modelInput = document.createElement('input');
  modelInput.id = 'cf-t3-model-input';
  modelInput.type = 'text';
  modelInput.className = 'cf-agents-input';
  modelInput.placeholder = 'e.g. gpt-5.4';
  modelInput.maxLength = CF_T3_MODEL_MAX_LENGTH;
  modelInput.autocomplete = 'off';
  modelInput.spellcheck = false;
  modelInput.setAttribute('data-testid', 'cf-t3-model-input');
  modelField.appendChild(modelLabel);
  modelField.appendChild(modelInput);

  grid.appendChild(providerField);
  grid.appendChild(modelField);

  // Include repo checkbox + optional PR number
  const metaRow = document.createElement('div');
  metaRow.className = 'cf-agents-meta-row';

  const repoCheckboxLabel = document.createElement('label');
  repoCheckboxLabel.className = 'cf-agents-checkbox-label';
  const repoCheckbox = document.createElement('input');
  repoCheckbox.type = 'checkbox';
  repoCheckbox.checked = Boolean(slug);
  repoCheckbox.disabled = !slug;
  repoCheckbox.setAttribute('data-testid', 'cf-t3-include-repo');
  const repoCheckboxText = document.createElement('span');
  repoCheckboxText.textContent = slug ? `Attach ${slug}` : 'Attach repo';
  repoCheckboxLabel.appendChild(repoCheckbox);
  repoCheckboxLabel.appendChild(repoCheckboxText);

  const prWrap = document.createElement('label');
  prWrap.className = 'cf-agents-pr-wrap';
  const prText = document.createElement('span');
  prText.textContent = 'PR #';
  const prInput = document.createElement('input');
  prInput.type = 'text';
  prInput.inputMode = 'numeric';
  prInput.className = 'cf-agents-input cf-agents-pr-input';
  prInput.placeholder = 'optional';
  prInput.maxLength = 8;
  prInput.value = cfDetectCurrentPrNumber();
  prInput.setAttribute('aria-label', 'Pull request number');
  prInput.setAttribute('data-testid', 'cf-t3-pr-input');
  prWrap.appendChild(prText);
  prWrap.appendChild(prInput);

  metaRow.appendChild(repoCheckboxLabel);
  metaRow.appendChild(prWrap);

  // Readonly generated URL preview
  const previewInput = document.createElement('input');
  previewInput.type = 'text';
  previewInput.readOnly = true;
  previewInput.className = 'cf-code-readonly-input';
  previewInput.setAttribute('aria-label', 'Generated T3 Code prompt link');
  previewInput.setAttribute('data-testid', 'cf-t3-url-preview');
  previewInput.placeholder = 'https://app.t3.codes/new?prompt=...';

  // Status / validation feedback
  const statusEl = document.createElement('div');
  statusEl.className = 'cf-agents-status';
  statusEl.setAttribute('role', 'status');
  statusEl.setAttribute('data-testid', 'cf-t3-status');

  // Action buttons
  const actionsRow = document.createElement('div');
  actionsRow.className = 'cf-agents-actions';

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'cf-agents-btn-secondary';
  copyBtn.setAttribute('data-testid', 'cf-t3-copy-btn');
  copyBtn.appendChild(cfCreateStaticSvgIcon(CF_SVG_COPY, 13));
  const copyBtnText = document.createElement('span');
  copyBtnText.textContent = 'Copy link';
  copyBtn.appendChild(copyBtnText);

  const openLink = document.createElement('a');
  openLink.className = 'cf-agents-btn-primary';
  openLink.target = '_blank';
  openLink.rel = 'noopener noreferrer';
  openLink.setAttribute('data-testid', 'cf-t3-open-link');
  openLink.appendChild(cfCreateStaticSvgIcon(CF_SVG_EXTERNAL, 13));
  const openLinkText = document.createElement('span');
  openLinkText.textContent = 'Open in T3 Code';
  openLink.appendChild(openLinkText);

  actionsRow.appendChild(copyBtn);
  actionsRow.appendChild(openLink);

  let latestValidUrl: string | null = null;
  let copyTimer: number | null = null;

  const syncT3LinkState = () => {
    const res = cfBuildT3PromptLink({
      prompt: promptTextarea.value,
      owner: meta.owner,
      repo: meta.repo,
      includeRepo: repoCheckbox.checked,
      provider: providerSelect.value,
      model: modelInput.value,
      prNumber: prInput.value,
    });

    counterEl.textContent = `${res.charCount.toLocaleString()} / ${CF_T3_PROMPT_MAX_LENGTH.toLocaleString()}`;

    if (res.status === 'ready') {
      latestValidUrl = res.url;
      previewInput.value = res.url;
      statusEl.setAttribute('data-cf-t3-status', 'ready');
      statusEl.textContent = 'Verified https://app.t3.codes/new link ready.';
      copyBtn.disabled = false;
      openLink.href = res.url;
      openLink.removeAttribute('aria-disabled');
    } else {
      latestValidUrl = null;
      previewInput.value = '';
      const isUntouchedEmpty =
        !promptTextarea.value.trim() && !prInput.value.trim() && !modelInput.value.trim();
      statusEl.setAttribute('data-cf-t3-status', isUntouchedEmpty ? 'idle' : 'invalid');
      statusEl.textContent = isUntouchedEmpty
        ? 'Pick a preset or enter a prompt / PR # to generate a link.'
        : res.message;
      copyBtn.disabled = true;
      openLink.removeAttribute('href');
      openLink.setAttribute('aria-disabled', 'true');
    }
  };

  CF_AGENT_PRESETS.forEach((preset) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'cf-agents-preset-btn';
    chip.textContent = preset.label;
    chip.setAttribute('data-cf-preset-id', preset.id);
    chip.addEventListener('click', () => {
      promptTextarea.value = preset.prompt;
      syncT3LinkState();
      promptTextarea.focus();
    });
    presetsWrap.appendChild(chip);
  });

  copyBtn.addEventListener('click', () => {
    if (!latestValidUrl || !cfIsAllowedExternalAgentUrl(latestValidUrl)) return;
    void cfCopyTextSafely(latestValidUrl).then((ok) => {
      if (!ok) return;
      copyBtnText.textContent = 'Copied!';
      if (copyTimer !== null) window.clearTimeout(copyTimer);
      copyTimer = window.setTimeout(() => {
        copyBtnText.textContent = 'Copy link';
        copyTimer = null;
      }, 1800);
    });
  });

  promptTextarea.addEventListener('input', syncT3LinkState);
  providerSelect.addEventListener('change', syncT3LinkState);
  modelInput.addEventListener('input', syncT3LinkState);
  repoCheckbox.addEventListener('change', syncT3LinkState);
  prInput.addEventListener('input', syncT3LinkState);

  form.appendChild(presetsWrap);
  form.appendChild(promptField);
  form.appendChild(grid);
  form.appendChild(metaRow);
  form.appendChild(previewInput);
  form.appendChild(statusEl);
  form.appendChild(actionsRow);
  panel.appendChild(form);

  syncT3LinkState();

  return panel;
}

function findNativeCodeOverlay(): HTMLElement | null {
  const overlays = document.querySelectorAll<HTMLElement>(
    '[class*="AnchoredOverlay"], .Overlay, [role="dialog"], get-repo details[open] .dropdown-menu, get-repo [data-target="get-repo.modal"]'
  );
  for (let i = 0; i < overlays.length; i++) {
    const el = overlays[i];
    if (el.classList.contains('cf-code-popover')) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 120 || rect.height < 80) continue;
    const text = el.textContent || '';
    if (
      (text.includes('Clone') && (text.includes('HTTPS') || text.includes('SSH') || text.includes('GitHub CLI'))) ||
      text.includes('Download ZIP')
    ) {
      return el;
    }
  }
  return null;
}

function enhanceNativeCodeOverlay(overlay: HTMLElement, meta: { owner: string; repo: string; branch: string }): void {
  if (overlay.getAttribute('data-cf-code-overlay') === 'true') return;
  overlay.setAttribute('data-cf-code-overlay', 'true');
  overlay.setAttribute('data-cf-code-active-tab', 'native');

  const agentsPanel = createAgentsPanelElement(meta);

  // Check if GitHub rendered a native Local / Codespaces tablist
  const nativeTabs = Array.from(overlay.querySelectorAll<HTMLElement>('[role="tab"], button, a')).filter((el) => {
    const t = (el.textContent || '').trim();
    return t === 'Local' || t === 'Codespaces';
  });

  if (nativeTabs.length >= 2) {
    const tabList = nativeTabs[0].closest<HTMLElement>('[role="tablist"], ul, nav') || nativeTabs[0].parentElement;
    if (tabList) {
      const host = tabList.parentElement === overlay ? tabList : tabList.closest<HTMLElement>(':scope > *') || tabList;
      if (host && host.parentElement === overlay) {
        host.setAttribute('data-cf-code-tabs-host', 'true');
      }

      const agentsTabBtn = document.createElement('button');
      agentsTabBtn.type = 'button';
      agentsTabBtn.className = 'cf-code-tab-btn';
      agentsTabBtn.setAttribute('role', 'tab');
      agentsTabBtn.setAttribute('aria-selected', 'false');
      agentsTabBtn.setAttribute('data-cf-code-agents-tab', 'true');
      agentsTabBtn.setAttribute('data-testid', 'cf-code-tab-agents');
      agentsTabBtn.textContent = 'Agents';

      const activateAgents = () => {
        overlay.setAttribute('data-cf-code-active-tab', 'agents');
        agentsTabBtn.setAttribute('aria-selected', 'true');
        nativeTabs.forEach((nt) => nt.setAttribute('aria-selected', 'false'));
        Array.from(overlay.children).forEach((child) => {
          if (
            child instanceof HTMLElement &&
            child !== agentsPanel &&
            !child.contains(tabList) &&
            !child.classList.contains('sentinel')
          ) {
            child.setAttribute('data-cf-native-tabpanel-hidden', 'true');
          }
        });
      };

      const activateNative = () => {
        overlay.setAttribute('data-cf-code-active-tab', 'native');
        agentsTabBtn.setAttribute('aria-selected', 'false');
        overlay.querySelectorAll<HTMLElement>('[data-cf-native-tabpanel-hidden="true"]').forEach((el) => {
          el.removeAttribute('data-cf-native-tabpanel-hidden');
        });
      };

      agentsTabBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        activateAgents();
      });

      nativeTabs.forEach((nt) => {
        nt.addEventListener('click', activateNative);
      });

      if (tabList.tagName.toLowerCase() === 'ul') {
        const li = document.createElement('li');
        li.setAttribute('role', 'presentation');
        li.appendChild(agentsTabBtn);
        tabList.appendChild(li);
      } else {
        tabList.appendChild(agentsTabBtn);
      }

      overlay.appendChild(agentsPanel);
      return;
    }
  }

  // Logged-out GitHub overlay (no native Local/Codespaces bar): inject a clean Local | Agents tab bar
  const tabBar = document.createElement('div');
  tabBar.className = 'cf-code-tabs';
  tabBar.setAttribute('role', 'tablist');
  tabBar.setAttribute('data-cf-code-tabs-host', 'true');

  const localTab = document.createElement('button');
  localTab.type = 'button';
  localTab.className = 'cf-code-tab-btn';
  localTab.setAttribute('role', 'tab');
  localTab.setAttribute('aria-selected', 'true');
  localTab.setAttribute('data-testid', 'cf-code-tab-local');
  localTab.textContent = 'Local';

  const agentsTab = document.createElement('button');
  agentsTab.type = 'button';
  agentsTab.className = 'cf-code-tab-btn';
  agentsTab.setAttribute('role', 'tab');
  agentsTab.setAttribute('aria-selected', 'false');
  agentsTab.setAttribute('data-cf-code-agents-tab', 'true');
  agentsTab.setAttribute('data-testid', 'cf-code-tab-agents');
  agentsTab.textContent = 'Agents';

  localTab.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    overlay.setAttribute('data-cf-code-active-tab', 'native');
    localTab.setAttribute('aria-selected', 'true');
    agentsTab.setAttribute('aria-selected', 'false');
  });

  agentsTab.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    overlay.setAttribute('data-cf-code-active-tab', 'agents');
    localTab.setAttribute('aria-selected', 'false');
    agentsTab.setAttribute('aria-selected', 'true');
  });

  tabBar.appendChild(localTab);
  tabBar.appendChild(agentsTab);

  const firstNonSentinel = Array.from(overlay.children).find(
    (c) => !(c instanceof HTMLElement && c.classList.contains('sentinel'))
  );
  if (firstNonSentinel) {
    overlay.insertBefore(tabBar, firstNonSentinel);
  } else {
    overlay.prepend(tabBar);
  }
  overlay.appendChild(agentsPanel);
}

let activeFallbackCodePopover: HTMLElement | null = null;
let activeFallbackCodeTrigger: HTMLElement | null = null;
let fallbackCodeDismissBound = false;

function closeFallbackCodePopover(): void {
  if (activeFallbackCodePopover) {
    activeFallbackCodePopover.remove();
    activeFallbackCodePopover = null;
  }
  if (activeFallbackCodeTrigger) {
    activeFallbackCodeTrigger.setAttribute('aria-expanded', 'false');
    activeFallbackCodeTrigger = null;
  }
}

function buildFallbackCodePopover(meta: { owner: string; repo: string; branch: string }): HTMLElement {
  const slug = cfValidateRepoSlug(meta.owner, meta.repo) || `${meta.owner}/${meta.repo}`;
  const safeBranch = cfValidateGitBranch(meta.branch) || 'main';

  const pop = document.createElement('div');
  pop.className = 'cf-code-popover';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', 'Code options');
  pop.setAttribute('data-testid', 'cf-code-popover');
  pop.addEventListener('click', (e) => e.stopPropagation());

  const tabBar = document.createElement('div');
  tabBar.className = 'cf-code-tabs';
  tabBar.setAttribute('role', 'tablist');

  const localTab = document.createElement('button');
  localTab.type = 'button';
  localTab.className = 'cf-code-tab-btn';
  localTab.setAttribute('role', 'tab');
  localTab.setAttribute('aria-selected', 'true');
  localTab.setAttribute('data-testid', 'cf-code-tab-local');
  localTab.textContent = 'Local';

  const csTab = document.createElement('button');
  csTab.type = 'button';
  csTab.className = 'cf-code-tab-btn';
  csTab.setAttribute('role', 'tab');
  csTab.setAttribute('aria-selected', 'false');
  csTab.setAttribute('data-testid', 'cf-code-tab-codespaces');
  csTab.textContent = 'Codespaces';

  const agentsTab = document.createElement('button');
  agentsTab.type = 'button';
  agentsTab.className = 'cf-code-tab-btn';
  agentsTab.setAttribute('role', 'tab');
  agentsTab.setAttribute('aria-selected', 'false');
  agentsTab.setAttribute('data-cf-code-agents-tab', 'true');
  agentsTab.setAttribute('data-testid', 'cf-code-tab-agents');
  agentsTab.textContent = 'Agents';

  tabBar.appendChild(localTab);
  tabBar.appendChild(csTab);
  tabBar.appendChild(agentsTab);
  pop.appendChild(tabBar);

  // Local panel
  const localPanel = document.createElement('div');
  localPanel.className = 'cf-code-local-panel';
  localPanel.setAttribute('role', 'tabpanel');

  const cloneTitle = document.createElement('div');
  cloneTitle.className = 'cf-code-section-title';
  cloneTitle.appendChild(cfCreateStaticSvgIcon(CF_SVG_TERMINAL, 14));
  const cloneTitleText = document.createElement('span');
  cloneTitleText.textContent = 'Clone';
  cloneTitle.appendChild(cloneTitleText);

  const cloneUrls: Record<'https' | 'ssh' | 'cli', string> = {
    https: `https://github.com/${slug}.git`,
    ssh: `git@github.com:${slug}.git`,
    cli: `gh repo clone ${slug}`,
  };

  const seg = document.createElement('div');
  seg.className = 'cf-code-segmented';
  const cloneInput = document.createElement('input');
  cloneInput.type = 'text';
  cloneInput.readOnly = true;
  cloneInput.className = 'cf-code-readonly-input';
  cloneInput.value = cloneUrls.https;
  cloneInput.setAttribute('aria-label', 'Clone URL');

  const segBtns: Array<{ key: 'https' | 'ssh' | 'cli'; btn: HTMLButtonElement }> = [];
  ([
    { key: 'https' as const, label: 'HTTPS' },
    { key: 'ssh' as const, label: 'SSH' },
    { key: 'cli' as const, label: 'GitHub CLI' },
  ]).forEach((item, idx) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cf-code-seg-btn';
    b.textContent = item.label;
    b.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
    b.addEventListener('click', () => {
      cloneInput.value = cloneUrls[item.key];
      segBtns.forEach((s) => s.btn.setAttribute('aria-pressed', s.key === item.key ? 'true' : 'false'));
    });
    segBtns.push({ key: item.key, btn: b });
    seg.appendChild(b);
  });

  const copyRow = document.createElement('div');
  copyRow.className = 'cf-code-copy-row';
  const copyCloneBtn = document.createElement('button');
  copyCloneBtn.type = 'button';
  copyCloneBtn.className = 'cf-code-icon-btn';
  copyCloneBtn.setAttribute('aria-label', 'Copy clone URL');
  copyCloneBtn.textContent = 'Copy';
  copyCloneBtn.addEventListener('click', () => {
    void cfCopyTextSafely(cloneInput.value).then((ok) => {
      if (!ok) return;
      copyCloneBtn.textContent = 'Copied';
      window.setTimeout(() => {
        copyCloneBtn.textContent = 'Copy';
      }, 1500);
    });
  });
  copyRow.appendChild(cloneInput);
  copyRow.appendChild(copyCloneBtn);

  const localDivider = document.createElement('div');
  localDivider.className = 'cf-code-divider';

  const zipLink = document.createElement('a');
  zipLink.className = 'cf-code-action-link';
  const encodedBranch = safeBranch.split('/').map(encodeURIComponent).join('/');
  const zipHref = `https://github.com/${slug}/archive/refs/heads/${encodedBranch}.zip`;
  if (cfIsAllowedExternalAgentUrl(zipHref)) {
    zipLink.href = zipHref;
  }
  zipLink.target = '_blank';
  zipLink.rel = 'noopener noreferrer';
  zipLink.appendChild(cfCreateStaticSvgIcon(CF_SVG_FILE, 14));
  const zipText = document.createElement('span');
  zipText.textContent = 'Download ZIP';
  zipLink.appendChild(zipText);

  localPanel.appendChild(cloneTitle);
  localPanel.appendChild(seg);
  localPanel.appendChild(copyRow);
  localPanel.appendChild(localDivider);
  localPanel.appendChild(zipLink);

  // Codespaces panel
  const csPanel = document.createElement('div');
  csPanel.className = 'cf-code-codespaces-panel';
  csPanel.setAttribute('role', 'tabpanel');
  csPanel.style.display = 'none';
  const csLink = document.createElement('a');
  csLink.className = 'cf-agents-btn-secondary';
  const csHref = `https://github.com/codespaces/new?hide_repo_select=true&ref=${encodeURIComponent(safeBranch)}`;
  if (cfIsAllowedExternalAgentUrl(csHref)) {
    csLink.href = csHref;
  }
  csLink.target = '_blank';
  csLink.rel = 'noopener noreferrer';
  csLink.textContent = 'Open GitHub Codespaces ↗';
  csPanel.appendChild(csLink);

  // Agents panel
  const agentsPanel = createAgentsPanelElement(meta);
  agentsPanel.style.display = 'none';

  const setActiveTab = (tab: 'local' | 'codespaces' | 'agents') => {
    localTab.setAttribute('aria-selected', tab === 'local' ? 'true' : 'false');
    csTab.setAttribute('aria-selected', tab === 'codespaces' ? 'true' : 'false');
    agentsTab.setAttribute('aria-selected', tab === 'agents' ? 'true' : 'false');
    localPanel.style.display = tab === 'local' ? 'flex' : 'none';
    csPanel.style.display = tab === 'codespaces' ? 'flex' : 'none';
    agentsPanel.style.display = tab === 'agents' ? 'flex' : 'none';
  };

  localTab.addEventListener('click', () => setActiveTab('local'));
  csTab.addEventListener('click', () => setActiveTab('codespaces'));
  agentsTab.addEventListener('click', () => setActiveTab('agents'));

  pop.appendChild(localPanel);
  pop.appendChild(csPanel);
  pop.appendChild(agentsPanel);
  return pop;
}

function enhanceCodeDropdownAgents(): void {
  const meta = resolveRepoMetadata();
  if (!meta) return;

  // 1. Enhance GitHub's native Code overlay whenever it opens on github.com
  const nativeOverlay = findNativeCodeOverlay();
  if (nativeOverlay) {
    closeFallbackCodePopover();
    enhanceNativeCodeOverlay(nativeOverlay, meta);
  }

  // 2. Wire fallback popover on the green Code button (activates only when GitHub's own JS does not open a native overlay)
  const codeBtn =
    document.querySelector<HTMLElement>('.cf-header-code-li button, .cf-header-code-li summary') ||
    document.querySelector<HTMLElement>('[data-cf-header-code-btn="true"]');

  if (codeBtn && codeBtn.getAttribute('data-cf-agents-trigger-bound') !== 'true') {
    codeBtn.setAttribute('data-cf-agents-trigger-bound', 'true');
    codeBtn.addEventListener('click', (e) => {
      if (activeFallbackCodePopover) {
        e.stopPropagation();
        closeFallbackCodePopover();
        return;
      }
      window.requestAnimationFrame(() => {
        const liveNative = findNativeCodeOverlay();
        if (liveNative) {
          const latestMeta = resolveRepoMetadata();
          if (latestMeta) enhanceNativeCodeOverlay(liveNative, latestMeta);
          return;
        }
        if (codeBtn.getAttribute('aria-expanded') === 'true') return;
        const latestMeta = resolveRepoMetadata();
        if (!latestMeta) return;
        const hostLi = codeBtn.closest<HTMLElement>('.cf-header-code-li') || codeBtn.parentElement;
        if (!hostLi) return;
        const pop = buildFallbackCodePopover(latestMeta);
        hostLi.appendChild(pop);
        codeBtn.setAttribute('aria-expanded', 'true');
        activeFallbackCodePopover = pop;
        activeFallbackCodeTrigger = codeBtn;
      });
    });
  }

  if (!fallbackCodeDismissBound) {
    fallbackCodeDismissBound = true;
    document.addEventListener('click', (e) => {
      if (!activeFallbackCodePopover) return;
      const target = e.target as Node | null;
      if (
        target &&
        (activeFallbackCodePopover.contains(target) ||
          (activeFallbackCodeTrigger && activeFallbackCodeTrigger.contains(target)))
      ) {
        return;
      }
      closeFallbackCodePopover();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && activeFallbackCodePopover) {
        closeFallbackCodePopover();
      }
    });
  }
}

/**
 * Moves the "Go to file" search box and the "Add file" button into our Miller Columns file browser header.
 */
function moveFileControlsIntoFileBrowser(): void {
  if (isReactAppHydrating()) return;

  const millerHeaderControls = document.querySelector<HTMLElement>(
    '.cf-miller-wrapper .cf-miller-header-controls'
  );
  if (!millerHeaderControls) return;

  const meta = resolveRepoMetadata();

  // 1. Move GitHub's native "Go to file" search box into .cf-miller-header-controls
  const goToFileInput = document.querySelector<HTMLInputElement>(
    'input[aria-label*="Go to file" i], input[placeholder*="Go to file" i], [data-testid="file-finder-input"]'
  );

  if (goToFileInput && !millerHeaderControls.contains(goToFileInput)) {
    const goToFileWidget =
      goToFileInput.closest<HTMLElement>('[class*="FileResultsList"]') ||
      goToFileInput.closest<HTMLElement>('[class*="FilesSearchBox"]') ||
      goToFileInput.closest<HTMLElement>('[data-component="TextInput"]') ||
      goToFileInput.parentElement;

    if (goToFileWidget) {
      rememberOriginalLocation(goToFileWidget);
      millerHeaderControls.querySelector('.cf-fallback-gotofile')?.remove();
      goToFileWidget.setAttribute('data-cf-moved-gotofile', 'true');
      millerHeaderControls.insertBefore(goToFileWidget, millerHeaderControls.firstChild);
    }
  } else if (!goToFileInput && !millerHeaderControls.querySelector('[data-cf-moved-gotofile], .cf-fallback-gotofile') && meta) {
    const fallbackBox = document.createElement('div');
    fallbackBox.className = 'cf-fallback-gotofile';
    fallbackBox.setAttribute('data-testid', 'cf-fallback-gotofile');

    const input = document.createElement('input');
    input.type = 'search';
    input.placeholder = 'Go to file';
    input.setAttribute('aria-label', 'Go to file');
    input.className = 'cf-gotofile-input';
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const encodedBranch = meta.branch.split('/').map(encodeURIComponent).join('/');
        window.location.href = `/${meta.owner}/${meta.repo}/find/${encodedBranch}`;
      }
    });

    fallbackBox.appendChild(input);
    millerHeaderControls.insertBefore(fallbackBox, millerHeaderControls.firstChild);
  }

  // Hide any duplicate narrow-viewport "Go to file" button or empty kebab overflow left behind outside our file browser
  document
    .querySelectorAll<HTMLElement>('button, a[data-hotkey="t"]')
    .forEach((el) => {
      if (millerHeaderControls.contains(el)) return;
      const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (txt === 'Go to file') {
        const wrapper = el.parentElement;
        if (wrapper && wrapper.children.length === 1) {
          wrapper.setAttribute('data-cf-hidden-dup', 'true');
        } else {
          el.setAttribute('data-cf-hidden-dup', 'true');
        }
      }
    });

  // 2. Move GitHub's native "Add file" button into .cf-miller-header-controls (or provide native-styled Add file dropdown)
  const nativeAddFileEl = Array.from(
    document.querySelectorAll<HTMLElement>(
      'button, summary, [data-testid="add-file-button"]'
    )
  ).find((el) => {
    if (millerHeaderControls.contains(el)) return false;
    const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
    return /^Add file$/i.test(txt);
  });

  if (nativeAddFileEl) {
    const addFileNodeToMove =
      nativeAddFileEl.closest<HTMLElement>('details, action-menu') || nativeAddFileEl;
    rememberOriginalLocation(addFileNodeToMove);
    millerHeaderControls.querySelector('.cf-add-file-details')?.remove();
    addFileNodeToMove.setAttribute('data-cf-moved-addfile', 'true');
    if (nativeAddFileEl.tagName.toLowerCase() === 'button') {
      nativeAddFileEl.setAttribute('data-size', 'small');
    }
    millerHeaderControls.appendChild(addFileNodeToMove);
  } else if (
    meta &&
    !millerHeaderControls.querySelector('[data-cf-moved-addfile], .cf-add-file-details')
  ) {
    const encodedBranch = meta.branch.split('/').map(encodeURIComponent).join('/');
    const addDetails = document.createElement('details');
    addDetails.className = 'cf-add-file-details';
    addDetails.setAttribute('data-testid', 'cf-add-file-menu');

    const summary = document.createElement('summary');
    summary.className = 'cf-add-file-summary';
    summary.setAttribute('aria-label', 'Add file');
    summary.innerHTML =
      '<span>Add file</span><svg aria-hidden="true" width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="m4.427 7.427 3.396 3.396a.25.25 0 0 0 .354 0l3.396-3.396A.25.25 0 0 0 11.396 7H4.604a.25.25 0 0 0-.177.427Z"></path></svg>';

    const dropdown = document.createElement('div');
    dropdown.className = 'cf-add-file-dropdown';
    dropdown.setAttribute('role', 'menu');

    const createLink = document.createElement('a');
    createLink.className = 'cf-add-file-item';
    createLink.setAttribute('role', 'menuitem');
    createLink.setAttribute('data-cf-addfile-action', 'new');
    createLink.href = `/${meta.owner}/${meta.repo}/new/${encodedBranch}`;
    createLink.textContent = 'Create new file';

    const uploadLink = document.createElement('a');
    uploadLink.className = 'cf-add-file-item';
    uploadLink.setAttribute('role', 'menuitem');
    uploadLink.setAttribute('data-cf-addfile-action', 'upload');
    uploadLink.href = `/${meta.owner}/${meta.repo}/upload/${encodedBranch}`;
    uploadLink.textContent = 'Upload files';

    dropdown.appendChild(createLink);
    dropdown.appendChild(uploadLink);
    addDetails.appendChild(summary);
    addDetails.appendChild(dropdown);
    millerHeaderControls.appendChild(addDetails);
  }
}

interface RepoContext {
  owner: string;
  repo: string;
  branch: string;
  treeBaseUrl: string;
  blobBaseUrl: string;
  rootEntries: TreeEntry[];
}

// Per-folder cache keyed by folder URL
const folderEntriesCache = new Map<string, TreeEntry[]>();
let lastObservedPathname = typeof window !== 'undefined' ? window.location.pathname : '';

function findRootFilesTable(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>('table[aria-labelledby="folders-and-files"]') ||
    document.querySelector<HTMLElement>('[data-testid="directory-content"] table')
  );
}

/**
 * Detects whether the current GitHub page is a subdirectory Tree view or Blob view
 * (with the left file tree sidebar) vs. the Repository Root overview (including `/<owner>/<repo>/tree/<branch>`).
 */
function isInTreeView(): boolean {
  const treeSidebar = document.querySelector<HTMLElement>(
    '#repos-file-tree, #repos-file-tree-sidebar, [data-testid="repos-file-tree-container"], nav[aria-label="File Tree Navigation"]'
  );
  if (treeSidebar) {
    return true;
  }

  if (/^\/[^/]+\/[^/]+\/blob\//.test(window.location.pathname)) {
    return true;
  }

  const table = findRootFilesTable();
  if (table) {
    if (
      table.querySelector('[data-testid="up-tree"], a[aria-label="Parent directory"]') ||
      Array.from(table.querySelectorAll('tbody tr a')).some((a) => a.textContent?.trim() === '..')
    ) {
      return true;
    }
    return false;
  }

  return false;
}

/**
 * Resolves repository owner, repo, and branch from embeddedData, branch picker, or URL.
 */
function resolveRepoMetadata(): {
  owner: string;
  repo: string;
  branch: string;
  treeBaseUrl: string;
  blobBaseUrl: string;
} | null {
  const pathParts = window.location.pathname.split('/').filter(Boolean);
  if (pathParts.length < 2) return null;
  const [owner, repo] = pathParts;

  let branch = '';
  const embedded = document.querySelector(
    'script[data-target="react-app.embeddedData"]'
  )?.textContent;
  if (embedded) {
    try {
      const parsed = JSON.parse(embedded);
      const p = parsed?.payload || {};
      const refInfo =
        p.refInfo ||
        p.codeViewTreeRoute?.refInfo ||
        p.codeViewLayoutRoute?.refInfo ||
        p.codeViewRepoRoute?.refInfo;
      if (refInfo?.name && typeof refInfo.name === 'string') {
        branch = refInfo.name;
      }
    } catch {
      // Fallback below
    }
  }

  if (!branch) {
    const branchBtn = document.querySelector<HTMLElement>(
      '#repos-file-tree button[id*="ref-picker"], #ref-picker-repos-header-ref-selector, [data-hotkey="w"]'
    );
    const btnText = branchBtn?.textContent?.trim();
    if (btnText) branch = btnText;
  }

  if (!branch) {
    branch = pathParts[3] ? decodeURIComponent(pathParts[3]) : 'main';
  }

  const encodedBranch = branch.split('/').map(encodeURIComponent).join('/');
  return {
    owner,
    repo,
    branch,
    treeBaseUrl: `/${owner}/${repo}/tree/${encodedBranch}/`,
    blobBaseUrl: `/${owner}/${repo}/blob/${encodedBranch}/`,
  };
}

/**
 * Extracts repository context and root entries from the live GitHub file table
 * and embeddedData payload on the repository root page.
 */
function parseRepoContextFromTable(table: HTMLElement): RepoContext | null {
  const meta = resolveRepoMetadata();
  if (!meta) return null;

  let { owner, repo, branch, treeBaseUrl, blobBaseUrl } = meta;

  const rows = Array.from(table.querySelectorAll<HTMLTableRowElement>('tbody tr'));
  const seen = new Set<string>();
  const rootEntries: TreeEntry[] = [];

  for (const row of rows) {
    if (row.getAttribute('data-testid') === 'view-all-files-row') continue;
    const links = Array.from(
      row.querySelectorAll<HTMLAnchorElement>('a[href*="/tree/"], a[href*="/blob/"]')
    );
    const link = links.find((a) => {
      const txt = a.textContent?.trim();
      return Boolean(txt && txt !== '..');
    });
    if (!link) continue;

    const rawHref = link.getAttribute('href') || '';
    const href = rawHref.replace(/^https?:\/\/github\.com/, '');
    const visibleName = link.textContent?.trim() || '';
    if (!href || !visibleName || visibleName === '..') continue;

    const typeMatch = href.match(/^\/([^/]+)\/([^/]+)\/(tree|blob)\/(.+)$/);
    if (!typeMatch) continue;

    const itemType: 'dir' | 'file' = typeMatch[3] === 'tree' ? 'dir' : 'file';
    const refAndPath = typeMatch[4];

    let itemPath = visibleName;
    const decodedRefAndPath = decodeURIComponent(refAndPath);
    if (decodedRefAndPath.endsWith(`/${visibleName}`)) {
      branch = decodedRefAndPath.slice(0, decodedRefAndPath.length - visibleName.length - 1);
      itemPath = visibleName;
    } else {
      const slashIdx = decodedRefAndPath.indexOf('/');
      if (slashIdx !== -1) {
        branch = decodedRefAndPath.slice(0, slashIdx);
        itemPath = decodedRefAndPath.slice(slashIdx + 1);
      }
    }

    const encodedBranch = branch.split('/').map(encodeURIComponent).join('/');
    treeBaseUrl = `/${owner}/${repo}/tree/${encodedBranch}/`;
    blobBaseUrl = `/${owner}/${repo}/blob/${encodedBranch}/`;

    if (seen.has(itemPath)) continue;
    seen.add(itemPath);

    rootEntries.push({
      name: visibleName,
      path: itemPath,
      type: itemType,
      contentType: detectTableRowContentType(row, itemType),
      url: href,
    });
  }

  // Also merge root entries from embeddedData if present (ensures repos with "View all files"
  // truncation still include all root directories and files).
  const embedded = document.querySelector(
    'script[data-target="react-app.embeddedData"]'
  )?.textContent;
  if (embedded) {
    try {
      const parsed = JSON.parse(embedded);
      const p = parsed?.payload || {};
      const routePath = p.codeViewTreeRoute?.path || p.codeViewRepoRoute?.path || '';
      if (!routePath || routePath === '/') {
        const tempCtx: RepoContext = {
          owner,
          repo,
          branch,
          treeBaseUrl,
          blobBaseUrl,
          rootEntries: [],
        };
        const fromPayload = extractTreeItemsFromPayload(parsed, tempCtx, '');
        if (fromPayload) {
          for (const item of fromPayload) {
            if (!seen.has(item.path)) {
              seen.add(item.path);
              rootEntries.push(item);
            }
          }
        }
      }
    } catch {
      // Ignore malformed JSON
    }
  }

  if (rootEntries.length === 0) return null;
  rootEntries.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return { owner, repo, branch, treeBaseUrl, blobBaseUrl, rootEntries };
}

/**
 * Extracts tree items from a GitHub JSON payload or embeddedData object.
 */
function extractTreeItemsFromPayload(
  data: unknown,
  repoCtx: RepoContext,
  parentPath: string
): TreeEntry[] | null {
  const payload =
    (data as { payload?: Record<string, unknown> })?.payload ||
    (data as Record<string, unknown>);
  if (!payload || typeof payload !== 'object') return null;

  const treeObj =
    (payload.tree as { items?: unknown[] }) ||
    ((payload.codeViewTreeRoute as Record<string, unknown>)?.tree as { items?: unknown[] }) ||
    ((payload.codeViewLayoutRoute as Record<string, unknown>)?.tree as { items?: unknown[] }) ||
    ((payload.codeViewRepoRoute as Record<string, unknown>)?.tree as { items?: unknown[] });

  const rawItems = treeObj?.items;
  if (!Array.isArray(rawItems) || rawItems.length === 0) return null;

  const entries: TreeEntry[] = rawItems.map((raw) => {
    const it = raw as { name?: string; path?: string; contentType?: string };
    const isDir =
      it.contentType === 'directory' ||
      it.contentType === 'submodule' ||
      it.contentType === 'symlink_directory';
    const name = it.name || (it.path ? it.path.split('/').pop()! : 'unknown');
    const fullPath =
      it.path && (!parentPath || it.path.startsWith(`${parentPath}/`))
        ? it.path
        : parentPath
          ? `${parentPath}/${name}`
          : name;
    const encodedPath = fullPath.split('/').map(encodeURIComponent).join('/');
    const fallbackType: 'dir' | 'file' = isDir ? 'dir' : 'file';
    return {
      name,
      path: fullPath,
      type: fallbackType,
      contentType: normalizeTreeEntryContentType(it.contentType, fallbackType),
      url: (isDir ? repoCtx.treeBaseUrl : repoCtx.blobBaseUrl) + encodedPath,
    };
  });

  entries.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return entries;
}

/**
 * Fetches children of a directory using same-origin GitHub endpoints first
 * (works on Private & Public repos with session cookies), with HTML & API fallbacks.
 */
async function fetchDirectoryChildren(
  dirEntry: TreeEntry,
  repoCtx: RepoContext
): Promise<TreeEntry[]> {
  if (folderEntriesCache.has(dirEntry.url)) {
    return folderEntriesCache.get(dirEntry.url)!;
  }

  // Strategy 1: Same-origin GitHub JSON request (works on Private & Public repos)
  try {
    const res = await fetch(dirEntry.url, {
      headers: {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      credentials: 'same-origin',
    });
    if (res.ok) {
      const text = await res.text();
      try {
        const json = JSON.parse(text);
        const extracted = extractTreeItemsFromPayload(json, repoCtx, dirEntry.path);
        if (extracted && extracted.length > 0) {
          folderEntriesCache.set(dirEntry.url, extracted);
          return extracted;
        }
      } catch {
        const doc = new DOMParser().parseFromString(text, 'text/html');
        const embeddedScript = doc.querySelector(
          'script[data-target="react-app.embeddedData"]'
        )?.textContent;
        if (embeddedScript) {
          try {
            const embeddedJson = JSON.parse(embeddedScript);
            const extracted = extractTreeItemsFromPayload(
              embeddedJson,
              repoCtx,
              dirEntry.path
            );
            if (extracted && extracted.length > 0) {
              folderEntriesCache.set(dirEntry.url, extracted);
              return extracted;
            }
          } catch {
            // Continue to table scrape fallback
          }
        }
      }
    }
  } catch {
    // Continue to Strategy 2
  }

  // Strategy 2: Same-origin HTML page scrape (embeddedData or table rows)
  try {
    const htmlRes = await fetch(dirEntry.url, { credentials: 'same-origin' });
    if (htmlRes.ok) {
      const htmlText = await htmlRes.text();
      const doc = new DOMParser().parseFromString(htmlText, 'text/html');
      const embeddedScript = doc.querySelector(
        'script[data-target="react-app.embeddedData"]'
      )?.textContent;
      if (embeddedScript) {
        try {
          const embeddedJson = JSON.parse(embeddedScript);
          const extracted = extractTreeItemsFromPayload(
            embeddedJson,
            repoCtx,
            dirEntry.path
          );
          if (extracted && extracted.length > 0) {
            folderEntriesCache.set(dirEntry.url, extracted);
            return extracted;
          }
        } catch {
          // Continue to DOM table rows
        }
      }

      const subTable =
        doc.querySelector<HTMLElement>('table[aria-labelledby="folders-and-files"]') ||
        doc.querySelector<HTMLElement>('[data-testid="directory-content"] table');
      if (subTable) {
        const rows = Array.from(subTable.querySelectorAll<HTMLTableRowElement>('tbody tr'));
        const scraped: TreeEntry[] = [];
        for (const row of rows) {
          if (row.getAttribute('data-testid') === 'view-all-files-row') continue;
          const links = Array.from(
            row.querySelectorAll<HTMLAnchorElement>('a[href*="/tree/"], a[href*="/blob/"]')
          );
          const link = links.find((a) => {
            const txt = a.textContent?.trim();
            return Boolean(txt && txt !== '..');
          });
          const name = link?.textContent?.trim() || '';
          const href = (link?.getAttribute('href') || '').replace(/^https?:\/\/github\.com/, '');
          if (!name || name === '..' || !href) continue;
          const isDir = href.includes('/tree/');
          const fullPath = dirEntry.path ? `${dirEntry.path}/${name}` : name;
          const fallbackType: 'dir' | 'file' = isDir ? 'dir' : 'file';
          scraped.push({
            name,
            path: fullPath,
            type: fallbackType,
            contentType: detectTableRowContentType(row, fallbackType),
            url: href,
          });
        }
        if (scraped.length > 0) {
          scraped.sort((a, b) =>
            a.type !== b.type ? (a.type === 'dir' ? -1 : 1) : a.name.localeCompare(b.name)
          );
          folderEntriesCache.set(dirEntry.url, scraped);
          return scraped;
        }
      }
    }
  } catch {
    // Continue to Strategy 3
  }

  // Strategy 3: Public GitHub Contents API fallback
  try {
    const apiPath = dirEntry.path ? `/${dirEntry.path}` : '';
    const apiRes = await fetch(
      `https://api.github.com/repos/${repoCtx.owner}/${repoCtx.repo}/contents${apiPath}?ref=${encodeURIComponent(repoCtx.branch)}`
    );
    if (apiRes.ok) {
      const items = await apiRes.json();
      if (Array.isArray(items)) {
        const mapped: TreeEntry[] = items.map(
          (it: { name: string; path: string; type: string }) => {
            const isDir = it.type === 'dir' || it.type === 'submodule';
            const fallbackType: 'dir' | 'file' = isDir ? 'dir' : 'file';
            const contentType: TreeEntryContentType =
              it.type === 'submodule'
                ? 'submodule'
                : it.type === 'symlink'
                  ? 'symlink_file'
                  : fallbackType === 'dir'
                    ? 'directory'
                    : 'file';
            const encodedPath = it.path.split('/').map(encodeURIComponent).join('/');
            return {
              name: it.name,
              path: it.path,
              type: fallbackType,
              contentType,
              url: (isDir ? repoCtx.treeBaseUrl : repoCtx.blobBaseUrl) + encodedPath,
            };
          }
        );
        mapped.sort((a, b) =>
          a.type !== b.type ? (a.type === 'dir' ? -1 : 1) : a.name.localeCompare(b.name)
        );
        folderEntriesCache.set(dirEntry.url, mapped);
        return mapped;
      }
    }
  } catch {
    // All strategies exhausted
  }

  return [];
}

/* ============================================================================
 * Performant Virtualized File Preview Modal (Double-Click File in Browser)
 * ============================================================================ */

type FilePreviewModalState =
  | 'closed'
  | 'loading'
  | 'ready'
  | 'too_large'
  | 'binary'
  | 'error';

type FilePreviewRenderMode = 'highlighted' | 'plaintext';
type FilePreviewViewMode = 'rendered' | 'raw';
type RenderedMarkdownSource = 'page_dom' | 'github_richtext';
type RawLoadState = 'idle' | 'loading' | 'ready' | 'error';

type RawStyleDirective =
  | readonly [number, number, string]
  | { start: number; end: number; cssClass?: string; className?: string };

interface ParsedModalBlob {
  filename: string;
  language: string | null;
  byteSize: number | null;
  formattedSize: string | null;
  lineCount: number;
  tabSize: number;
  rawBlobUrl: string | null;
  rawLines: string[];
  stylingDirectives: RawStyleDirective[][] | null;
  colorizedLines: string[] | null;
  mode: FilePreviewRenderMode;
  isMarkdown: boolean;
  renderedHtml: string | null;
  renderedSource: RenderedMarkdownSource | null;
  isLarge: boolean;
  isTruncated: boolean;
  isBinary: boolean;
  isImage: boolean;
}

type CachedPreviewOutcome =
  | { kind: 'ready'; preview: ParsedModalBlob }
  | { kind: 'too_large'; reason: string; byteSize: number | null; lineCount: number }
  | { kind: 'binary'; reason: string; byteSize: number | null; isImage: boolean };

const CF_MAX_PREVIEW_BYTES = 512 * 1024; // 512 KB
const CF_MAX_PREVIEW_LINES = 10_000;
const CF_MAX_ENVELOPE_BYTES = 6 * 1024 * 1024; // 6 MB network stream abort cap
const CF_CODE_ROW_HEIGHT = 20;
const CF_VIRTUAL_OVERSCAN = 24;
const CF_PREVIEW_CACHE_LIMIT = 12;
const CF_SAFE_PL_CLASS_RE = /^pl-[a-z0-9-]+(?:\s+pl-[a-z0-9-]+)*$/i;
const CF_MARKDOWN_FILE_RE = /\.(?:md|markdown|mdown|mkd|mkdn|mkdown|mdx)$/i;
const CF_ROOT_README_RE = /^readme(?:\.(?:md|markdown|mdown|mkd|mkdn|mkdown|mdx))?$/i;
const CF_SAFE_DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=\s]+$/i;
const CF_URL_CTRL_RE = /[\u0000-\u001f\u007f]+/g;

const CF_SAFE_MD_TAGS = new Set([
  'article', 'section', 'div', 'span', 'p', 'br', 'hr',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'a', 'strong', 'b', 'em', 'i', 'del', 's', 'ins', 'mark', 'small', 'sub', 'sup', 'kbd', 'abbr', 'q', 'cite',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd',
  'blockquote', 'pre', 'code', 'var', 'samp',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'colgroup', 'col',
  'details', 'summary',
  'img', 'picture', 'source', 'figure', 'figcaption',
  'input',
]);

const CF_SAFE_SVG_TAGS = new Set([
  'svg', 'g', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'title',
]);

const CF_DROP_SUBTREE_TAGS = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'applet', 'form', 'textarea',
  'select', 'option', 'button', 'meta', 'link', 'base', 'template', 'noscript',
  'foreignobject', 'math',
]);

const CF_SAFE_MD_ATTRS = new Set([
  'class', 'id', 'dir', 'lang', 'title', 'alt', 'align', 'valign',
  'width', 'height', 'colspan', 'rowspan', 'scope', 'start', 'reversed',
  'open', 'role', 'aria-label', 'aria-hidden', 'aria-labelledby', 'itemprop',
  'tabindex', 'href', 'src', 'srcset', 'media', 'type', 'checked', 'disabled',
  'viewbox', 'd', 'fill', 'fill-rule', 'clip-rule', 'stroke', 'stroke-width',
  'cx', 'cy', 'r', 'x', 'y', 'rx', 'ry', 'x1', 'y1', 'x2', 'y2', 'points',
  'loading', 'decoding',
]);

const filePreviewCache = new Map<string, CachedPreviewOutcome>();

function isMarkdownPreviewFile(filename: string, language?: string | null): boolean {
  if (typeof language === 'string' && /^markdown$/i.test(language.trim())) return true;
  return typeof filename === 'string' && CF_MARKDOWN_FILE_RE.test(filename.trim());
}

function isRootReadmeFilePath(path: string): boolean {
  if (typeof path !== 'string') return false;
  const trimmed = path.trim().replace(/^\/+/, '');
  if (!trimmed || trimmed.includes('/')) return false;
  return CF_ROOT_README_RE.test(trimmed);
}

function sanitizeMarkdownUrl(rawUrl: string | null | undefined, kind: 'href' | 'src'): string | null {
  if (typeof rawUrl !== 'string') return null;
  const cleaned = rawUrl.replace(CF_URL_CTRL_RE, '').trim();
  if (!cleaned || cleaned.startsWith('//')) return null;
  if (
    cleaned.startsWith('#') ||
    cleaned.startsWith('/') ||
    cleaned.startsWith('./') ||
    cleaned.startsWith('../') ||
    cleaned.startsWith('?')
  ) {
    return cleaned;
  }
  if (kind === 'src' && CF_SAFE_DATA_IMAGE_RE.test(cleaned)) {
    return cleaned;
  }
  const schemeMatch = cleaned.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (!schemeMatch) return cleaned;
  const scheme = schemeMatch[1].toLowerCase();
  if (scheme === 'https' || scheme === 'http') return cleaned;
  if (kind === 'href' && scheme === 'mailto') return cleaned;
  return null;
}

/**
 * Strictly sanitizes rendered Markdown HTML using an inert DOMParser document
 * and builds fresh allowlisted DOM nodes (zero unsafe innerHTML injection).
 */
function buildSanitizedMarkdownFragment(rawHtml: string): DocumentFragment {
  const frag = document.createDocumentFragment();
  if (!rawHtml || typeof rawHtml !== 'string') return frag;

  const parsedDoc = new DOMParser().parseFromString(rawHtml, 'text/html');
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const sanitizeNode = (node: Node, insideSvg: boolean): Node | null => {
    if (node.nodeType === Node.TEXT_NODE) {
      return document.createTextNode(node.textContent || '');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return null;
    }

    const srcEl = node as Element;
    const tag = srcEl.tagName.toLowerCase();

    if (CF_DROP_SUBTREE_TAGS.has(tag)) {
      return null;
    }

    const isSvgTag = CF_SAFE_SVG_TAGS.has(tag);
    const isHtmlTag = !insideSvg && CF_SAFE_MD_TAGS.has(tag);

    if (!isSvgTag && !isHtmlTag) {
      // Unwrap unknown non-dangerous wrapper elements while keeping sanitized children
      const wrapperFrag = document.createDocumentFragment();
      for (const child of Array.from(srcEl.childNodes)) {
        const cleanChild = sanitizeNode(child, insideSvg);
        if (cleanChild) wrapperFrag.appendChild(cleanChild);
      }
      return wrapperFrag;
    }

    if (tag === 'input') {
      const typeVal = (srcEl.getAttribute('type') || '').trim().toLowerCase();
      if (typeVal !== 'checkbox') return null;
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.disabled = true;
      if (srcEl.hasAttribute('checked')) checkbox.checked = true;
      const cls = srcEl.getAttribute('class');
      if (cls) checkbox.className = cls;
      return checkbox;
    }

    const dstEl = isSvgTag
      ? document.createElementNS(SVG_NS, tag)
      : document.createElement(tag);

    let hasExternalHref = false;

    for (const attr of Array.from(srcEl.attributes)) {
      const lower = attr.name.toLowerCase();
      if (lower.startsWith('on') || !CF_SAFE_MD_ATTRS.has(lower)) continue;

      if (lower === 'href') {
        const safeHref = sanitizeMarkdownUrl(attr.value, 'href');
        if (!safeHref) continue;
        dstEl.setAttribute('href', safeHref);
        if (/^https?:\/\//i.test(safeHref)) hasExternalHref = true;
        continue;
      }

      if (lower === 'src') {
        const safeSrc = sanitizeMarkdownUrl(attr.value, 'src');
        if (!safeSrc) continue;
        dstEl.setAttribute('src', safeSrc);
        continue;
      }

      if (lower === 'srcset') {
        const safeEntries = attr.value
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean)
          .map((entry) => {
            const parts = entry.split(/\s+/);
            const safeUrl = sanitizeMarkdownUrl(parts[0], 'src');
            return safeUrl ? [safeUrl, ...parts.slice(1)].join(' ') : null;
          })
          .filter((v): v is string => Boolean(v));
        if (safeEntries.length > 0) {
          dstEl.setAttribute('srcset', safeEntries.join(', '));
        }
        continue;
      }

      const outAttrName = lower === 'viewbox' ? 'viewBox' : lower;
      dstEl.setAttribute(outAttrName, attr.value);
    }

    if (tag === 'a' && hasExternalHref) {
      dstEl.setAttribute('target', '_blank');
      dstEl.setAttribute('rel', 'noopener noreferrer');
    }

    const nextInsideSvg = insideSvg || isSvgTag;
    for (const child of Array.from(srcEl.childNodes)) {
      const cleanChild = sanitizeNode(child, nextInsideSvg);
      if (cleanChild) dstEl.appendChild(cleanChild);
    }

    return dstEl;
  };

  for (const child of Array.from(parsedDoc.body.childNodes)) {
    const clean = sanitizeNode(child, false);
    if (clean) frag.appendChild(clean);
  }

  return frag;
}

/**
 * Reuses the already-rendered README `<article class="markdown-body">` currently present
 * on the GitHub repository front page whenever the user previews the root README.
 */
function findOnPageRenderedReadme(item: TreeEntry): string | null {
  if (!isRootReadmeFilePath(item.path)) return null;
  const article =
    document.querySelector<HTMLElement>('[data-cf-readme-branch="true"] article.markdown-body') ||
    document.querySelector<HTMLElement>('#readme article.markdown-body') ||
    document.querySelector<HTMLElement>('[data-testid="readme"] article.markdown-body') ||
    document.querySelector<HTMLElement>('article.markdown-body[itemprop="text"]');
  if (!article) return null;
  // Never reuse our own modal's rendered container
  if (article.closest('.cf-file-modal-backdrop')) return null;
  const html = article.outerHTML;
  return html && html.trim().length > 0 ? html : null;
}

function formatPreviewBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return 'Unknown size';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) {
    const kb = bytes / 1024;
    return `${kb >= 100 ? Math.round(kb) : Number(kb.toFixed(1))} KB`;
  }
  return `${Number((bytes / (1024 * 1024)).toFixed(2))} MB`;
}

function parsePreviewSizeLabel(label: string | null | undefined): number | null {
  if (!label || typeof label !== 'string') return null;
  const match = label.trim().match(/^([\d,.]+)\s*(bytes?|b|kb|kib|mb|mib|gb|gib)$/i);
  if (!match) return null;
  const num = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(num) || num < 0) return null;
  const unit = match[2].toLowerCase();
  if (unit === 'b' || unit === 'byte' || unit === 'bytes') return Math.round(num);
  if (unit === 'kb' || unit === 'kib') return Math.round(num * 1024);
  if (unit === 'mb' || unit === 'mib') return Math.round(num * 1024 * 1024);
  if (unit === 'gb' || unit === 'gib') return Math.round(num * 1024 * 1024 * 1024);
  return null;
}

function estimatePreviewLinesBytes(lines: readonly string[]): number {
  let total = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (let j = 0; j < line.length; j++) {
      const code = line.charCodeAt(j);
      if (code < 0x80) total += 1;
      else if (code < 0x800) total += 2;
      else if (code >= 0xd800 && code <= 0xdbff) {
        total += 4;
        j++;
      } else {
        total += 3;
      }
    }
    if (i < lines.length - 1) total += 1;
  }
  return total;
}

function hasBinaryCharacters(lines: readonly string[]): boolean {
  const sampleLimit = Math.min(lines.length, 40);
  let checked = 0;
  let ctrl = 0;
  for (let i = 0; i < sampleLimit; i++) {
    const line = lines[i];
    const maxLen = Math.min(line.length, 256);
    for (let j = 0; j < maxLen; j++) {
      const code = line.charCodeAt(j);
      if (code === 0) return true;
      if (code < 32 && code !== 9 && code !== 10 && code !== 13) ctrl++;
      checked++;
    }
  }
  return checked > 24 && ctrl / checked > 0.15;
}

function extractEmbeddedBlobJsonFast(html: string): unknown | null {
  if (!html) return null;
  let markerIdx = html.indexOf('data-target="react-app.embeddedData"');
  if (markerIdx === -1) markerIdx = html.indexOf("data-target='react-app.embeddedData'");
  if (markerIdx === -1) return null;
  const openEnd = html.indexOf('>', markerIdx);
  if (openEnd === -1) return null;
  const closeIdx = html.indexOf('</script>', openEnd + 1);
  if (closeIdx === -1) return null;
  const raw = html.slice(openEnd + 1, closeIdx).trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function hasUsableGitHubDirectives(directives: RawStyleDirective[][] | null | undefined): boolean {
  if (!Array.isArray(directives) || directives.length === 0) return false;
  for (let i = 0; i < directives.length; i++) {
    const row = directives[i];
    if (!Array.isArray(row) || row.length === 0) continue;
    for (let j = 0; j < row.length; j++) {
      const token = row[j];
      const rawClass = Array.isArray(token)
        ? token[2]
        : token && typeof token === 'object'
          ? ('cssClass' in token ? token.cssClass : undefined) ||
            ('className' in token ? token.className : undefined)
          : undefined;
      if (typeof rawClass === 'string' && CF_SAFE_PL_CLASS_RE.test(rawClass.trim())) {
        return true;
      }
    }
  }
  return false;
}

const CF_COLORIZED_SPAN_PROBE_RE =
  /<span\b[^>]*\bclass\s*=\s*(?:"pl-[a-z0-9-\s]+"|'pl-[a-z0-9-\s]+'|pl-[a-z0-9-]+)/i;

function hasUsableColorizedLines(colorizedLines: readonly string[] | null | undefined): boolean {
  if (!Array.isArray(colorizedLines) || colorizedLines.length === 0) return false;
  for (let i = 0; i < colorizedLines.length; i++) {
    const line = colorizedLines[i];
    if (typeof line === 'string' && CF_COLORIZED_SPAN_PROBE_RE.test(line)) {
      return true;
    }
  }
  return false;
}

function decodeBasicHtmlEntities(text: string): string {
  if (!text || text.indexOf('&') === -1) return text;
  return text.replace(
    /&(?:#x([0-9a-fA-F]+)|#(\d+)|(lt|gt|amp|quot|apos|nbsp));/g,
    (full, hex, dec, named) => {
      if (hex) {
        const cp = parseInt(hex, 16);
        return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
      }
      if (dec) {
        const cp = parseInt(dec, 10);
        return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
      }
      switch (named) {
        case 'lt':
          return '<';
        case 'gt':
          return '>';
        case 'amp':
          return '&';
        case 'quot':
          return '"';
        case 'apos':
          return "'";
        case 'nbsp':
          return '\u00a0';
        default:
          return full;
      }
    }
  );
}

function appendColorizedLineNodes(target: HTMLElement, colorizedHtml: string, fallbackText: string): void {
  if (!colorizedHtml) {
    target.textContent = fallbackText || ' ';
    return;
  }
  const classStack: Array<string | null> = [];
  const len = colorizedHtml.length;
  let pos = 0;
  let appended = 0;

  const emitChunk = (rawChunk: string) => {
    if (!rawChunk) return;
    const decoded = decodeBasicHtmlEntities(rawChunk);
    if (!decoded) return;
    appended += decoded.length;
    const activeClass = classStack.length > 0 ? classStack[classStack.length - 1] : null;
    if (activeClass) {
      const spanEl = document.createElement('span');
      spanEl.className = activeClass;
      spanEl.textContent = decoded;
      target.appendChild(spanEl);
    } else {
      target.appendChild(document.createTextNode(decoded));
    }
  };

  while (pos < len) {
    const lt = colorizedHtml.indexOf('<', pos);
    if (lt === -1) {
      emitChunk(colorizedHtml.slice(pos));
      break;
    }
    if (lt > pos) {
      emitChunk(colorizedHtml.slice(pos, lt));
    }
    const gt = colorizedHtml.indexOf('>', lt + 1);
    if (gt === -1) {
      emitChunk(colorizedHtml.slice(lt));
      break;
    }
    const tagBody = colorizedHtml.slice(lt + 1, gt).trim();
    if (/^\/span\b/i.test(tagBody)) {
      if (classStack.length > 0) classStack.pop();
    } else if (/^span\b/i.test(tagBody)) {
      const m = tagBody.match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i);
      const rawCls = m ? (m[1] ?? m[2] ?? m[3] ?? '').trim() : '';
      const validCls = rawCls && CF_SAFE_PL_CLASS_RE.test(rawCls) ? rawCls : null;
      const inherited = classStack.length > 0 ? classStack[classStack.length - 1] : null;
      classStack.push(validCls ?? inherited);
    }
    pos = gt + 1;
  }

  if (appended === 0) {
    target.textContent = ' ';
  }
}

function parseGitHubEmbeddedBlob(rootJson: unknown, fallbackFilename: string): ParsedModalBlob | null {
  if (!rootJson || typeof rootJson !== 'object') return null;
  const root = rootJson as Record<string, unknown>;
  const payload =
    root.payload && typeof root.payload === 'object'
      ? (root.payload as Record<string, unknown>)
      : root;

  const layoutRoute =
    payload.codeViewBlobLayoutRoute && typeof payload.codeViewBlobLayoutRoute === 'object'
      ? (payload.codeViewBlobLayoutRoute as Record<string, unknown>)
      : null;
  const styledBlob =
    payload['codeViewBlobLayoutRoute.StyledBlob'] &&
    typeof payload['codeViewBlobLayoutRoute.StyledBlob'] === 'object'
      ? (payload['codeViewBlobLayoutRoute.StyledBlob'] as Record<string, unknown>)
      : null;
  const legacyBlob =
    payload.blob && typeof payload.blob === 'object'
      ? (payload.blob as Record<string, unknown>)
      : null;
  const blobMeta =
    (layoutRoute?.blob && typeof layoutRoute.blob === 'object'
      ? (layoutRoute.blob as Record<string, unknown>)
      : null) || legacyBlob;

  if (!blobMeta && !styledBlob) return null;

  const rawLinesSource = styledBlob?.rawLines ?? legacyBlob?.rawLines ?? blobMeta?.rawLines;
  const rawLines = Array.isArray(rawLinesSource)
    ? rawLinesSource.map((l) => (typeof l === 'string' ? l : String(l ?? '')))
    : [];

  const directivesSource =
    styledBlob?.stylingDirectives ?? legacyBlob?.stylingDirectives ?? blobMeta?.stylingDirectives;
  const stylingDirectives = Array.isArray(directivesSource)
    ? (directivesSource as RawStyleDirective[][])
    : null;

  const colorizedSource =
    styledBlob?.colorizedLines ?? legacyBlob?.colorizedLines ?? blobMeta?.colorizedLines;
  const colorizedLines = Array.isArray(colorizedSource)
    ? colorizedSource.map((l) => (typeof l === 'string' ? l : String(l ?? '')))
    : null;

  const headerInfo =
    blobMeta?.headerInfo && typeof blobMeta.headerInfo === 'object'
      ? (blobMeta.headerInfo as Record<string, unknown>)
      : null;
  const blobSizeLabel =
    typeof headerInfo?.blobSize === 'string' ? headerInfo.blobSize.trim() : null;
  const parsedLabelBytes = parsePreviewSizeLabel(blobSizeLabel);
  const estimatedBytes = rawLines.length > 0 ? estimatePreviewLinesBytes(rawLines) : null;
  const byteSize =
    parsedLabelBytes !== null && estimatedBytes !== null
      ? Math.max(parsedLabelBytes, estimatedBytes)
      : parsedLabelBytes ?? estimatedBytes;

  const lineInfo =
    headerInfo?.lineInfo && typeof headerInfo.lineInfo === 'object'
      ? (headerInfo.lineInfo as Record<string, unknown>)
      : null;
  const reportedLoc =
    typeof lineInfo?.truncatedLoc === 'string' && /^\d+$/.test(lineInfo.truncatedLoc)
      ? Number(lineInfo.truncatedLoc)
      : null;
  const lineCount = rawLines.length > 0 ? rawLines.length : reportedLoc ?? 0;

  const isImage = Boolean(blobMeta?.image);
  const viewable = blobMeta?.viewable;
  const isLarge = Boolean(blobMeta?.large);
  const isTruncated = Boolean(blobMeta?.truncated);
  const isBinary =
    isImage ||
    Boolean(blobMeta?.isBinary) ||
    (viewable === false && !isLarge && !isTruncated && rawLines.length === 0);

  const language =
    typeof blobMeta?.language === 'string' && blobMeta.language.trim()
      ? blobMeta.language.trim()
      : null;
  const rawTab = Number(blobMeta?.tabSize);
  const tabSize = Number.isFinite(rawTab) && rawTab >= 1 && rawTab <= 16 ? Math.round(rawTab) : 4;
  const rawBlobUrl =
    typeof blobMeta?.rawBlobUrl === 'string' && blobMeta.rawBlobUrl.trim()
      ? blobMeta.rawBlobUrl.trim()
      : null;
  const filename =
    typeof blobMeta?.displayName === 'string' && blobMeta.displayName.trim()
      ? blobMeta.displayName.trim()
      : fallbackFilename;

  const blobRoute =
    payload.codeViewBlobRoute && typeof payload.codeViewBlobRoute === 'object'
      ? (payload.codeViewBlobRoute as Record<string, unknown>)
      : null;

  const rawRichText =
    typeof blobRoute?.richText === 'string' && blobRoute.richText.trim()
      ? blobRoute.richText.trim()
      : typeof layoutRoute?.richText === 'string' && layoutRoute.richText.trim()
        ? layoutRoute.richText.trim()
        : typeof blobMeta?.richText === 'string' && blobMeta.richText.trim()
          ? blobMeta.richText.trim()
          : null;

  const isMarkdown = isMarkdownPreviewFile(filename, language);
  const renderedHtml = isMarkdown && rawRichText ? rawRichText : null;

  return {
    filename,
    language,
    byteSize,
    formattedSize: blobSizeLabel || (byteSize !== null ? formatPreviewBytes(byteSize) : null),
    lineCount,
    tabSize,
    rawBlobUrl,
    rawLines,
    stylingDirectives,
    colorizedLines,
    mode:
      hasUsableGitHubDirectives(stylingDirectives) || hasUsableColorizedLines(colorizedLines)
        ? 'highlighted'
        : 'plaintext',
    isMarkdown,
    renderedHtml,
    renderedSource: renderedHtml ? 'github_richtext' : null,
    isLarge,
    isTruncated,
    isBinary,
    isImage,
  };
}

function appendHighlightedLineNodes(
  target: HTMLElement,
  lineText: string,
  directives: readonly RawStyleDirective[] | undefined
): void {
  if (!lineText) {
    target.textContent = ' ';
    return;
  }
  if (!Array.isArray(directives) || directives.length === 0) {
    target.textContent = lineText;
    return;
  }

  const len = lineText.length;
  const spans: Array<{ start: number; end: number; cls: string }> = [];
  for (let i = 0; i < directives.length; i++) {
    const item = directives[i];
    let rawStart: number;
    let rawEnd: number;
    let rawClass: unknown;
    if (Array.isArray(item)) {
      rawStart = Number(item[0]);
      rawEnd = Number(item[1]);
      rawClass = item[2];
    } else if (item && typeof item === 'object') {
      rawStart = Number(item.start);
      rawEnd = Number(item.end);
      rawClass = item.cssClass ?? item.className;
    } else {
      continue;
    }
    if (!Number.isFinite(rawStart) || !Number.isFinite(rawEnd)) continue;
    const start = Math.max(0, Math.min(len, Math.floor(rawStart)));
    const end = Math.max(0, Math.min(len, Math.floor(rawEnd)));
    if (end <= start) continue;
    if (typeof rawClass !== 'string') continue;
    const cls = rawClass.trim();
    if (!cls || !CF_SAFE_PL_CLASS_RE.test(cls)) continue;
    spans.push({ start, end, cls });
  }

  if (spans.length === 0) {
    target.textContent = lineText;
    return;
  }

  spans.sort((a, b) => (a.start !== b.start ? a.start - b.start : b.end - a.end));
  let cursor = 0;
  for (let i = 0; i < spans.length; i++) {
    const sp = spans[i];
    const start = Math.max(cursor, sp.start);
    if (start >= sp.end) continue;
    if (start > cursor) {
      target.appendChild(document.createTextNode(lineText.slice(cursor, start)));
    }
    const spanEl = document.createElement('span');
    spanEl.className = sp.cls;
    spanEl.textContent = lineText.slice(start, sp.end);
    target.appendChild(spanEl);
    cursor = sp.end;
  }
  if (cursor < len) {
    target.appendChild(document.createTextNode(lineText.slice(cursor)));
  }
}

interface FilePreviewModalController {
  state: FilePreviewModalState;
  viewMode: FilePreviewViewMode;
  rawLoadState: RawLoadState;
  requestId: number;
  abortController: AbortController | null;
  target: TreeEntry | null;
  preview: ParsedModalBlob | null;
  triggerEl: HTMLElement | null;
  priorBodyOverflow: string;
  renderedStart: number;
  renderedEnd: number;
  scrollRafId: number | null;
  copyTimerId: number | null;
  backdropEl: HTMLElement | null;
  titleEl: HTMLElement | null;
  metaEl: HTMLElement | null;
  viewToggleEl: HTMLElement | null;
  renderedBtn: HTMLButtonElement | null;
  rawBtn: HTMLButtonElement | null;
  copyBtn: HTMLButtonElement | null;
  openOriginalLink: HTMLAnchorElement | null;
  closeBtn: HTMLButtonElement | null;
  loadingTextEl: HTMLElement | null;
  noticeTitleEl: HTMLElement | null;
  noticeDescEl: HTMLElement | null;
  noticeMetaEl: HTMLElement | null;
  noticeOriginalLink: HTMLAnchorElement | null;
  noticeRetryBtn: HTMLButtonElement | null;
  markdownViewportEl: HTMLElement | null;
  markdownInnerEl: HTMLElement | null;
  viewportEl: HTMLElement | null;
  spacerEl: HTMLElement | null;
  sliceEl: HTMLElement | null;
  keydownBound: boolean;
}

const filePreviewCtrl: FilePreviewModalController = {
  state: 'closed',
  viewMode: 'raw',
  rawLoadState: 'idle',
  requestId: 0,
  abortController: null,
  target: null,
  preview: null,
  triggerEl: null,
  priorBodyOverflow: '',
  renderedStart: -1,
  renderedEnd: -1,
  scrollRafId: null,
  copyTimerId: null,
  backdropEl: null,
  titleEl: null,
  metaEl: null,
  viewToggleEl: null,
  renderedBtn: null,
  rawBtn: null,
  copyBtn: null,
  openOriginalLink: null,
  closeBtn: null,
  loadingTextEl: null,
  noticeTitleEl: null,
  noticeDescEl: null,
  noticeMetaEl: null,
  noticeOriginalLink: null,
  noticeRetryBtn: null,
  markdownViewportEl: null,
  markdownInnerEl: null,
  viewportEl: null,
  spacerEl: null,
  sliceEl: null,
  keydownBound: false,
};

function cachePreviewOutcome(url: string, outcome: CachedPreviewOutcome): void {
  if (filePreviewCache.has(url)) {
    filePreviewCache.delete(url);
  } else if (filePreviewCache.size >= CF_PREVIEW_CACHE_LIMIT) {
    const oldest = filePreviewCache.keys().next().value;
    if (oldest) filePreviewCache.delete(oldest);
  }
  filePreviewCache.set(url, outcome);
}

function renderVirtualFileSlice(force = false): void {
  const preview = filePreviewCtrl.preview;
  const viewport = filePreviewCtrl.viewportEl;
  const slice = filePreviewCtrl.sliceEl;
  if (!preview || !viewport || !slice || filePreviewCtrl.state !== 'ready') return;

  const totalLines = preview.rawLines.length;
  if (totalLines === 0) {
    if (force || filePreviewCtrl.renderedStart !== 0 || filePreviewCtrl.renderedEnd !== 0) {
      filePreviewCtrl.renderedStart = 0;
      filePreviewCtrl.renderedEnd = 0;
      slice.style.transform = 'translateY(0px)';
      slice.innerHTML = '';
      const emptyRow = document.createElement('div');
      emptyRow.className = 'cf-file-line';
      emptyRow.setAttribute('data-row-parity', 'odd');
      const ln = document.createElement('span');
      ln.className = 'cf-file-ln';
      ln.textContent = '1';
      const code = document.createElement('span');
      code.className = 'cf-file-code';
      code.textContent = '(Empty file)';
      emptyRow.appendChild(ln);
      emptyRow.appendChild(code);
      slice.appendChild(emptyRow);
    }
    return;
  }

  const viewportHeight = Math.max(CF_CODE_ROW_HEIGHT, viewport.clientHeight || 560);
  const totalHeight = totalLines * CF_CODE_ROW_HEIGHT;
  const maxScroll = Math.max(0, totalHeight - viewportHeight);
  const scrollTop = Math.min(maxScroll, Math.max(0, viewport.scrollTop || 0));

  const firstVisible = Math.floor(scrollTop / CF_CODE_ROW_HEIGHT);
  const lastVisible = Math.ceil((scrollTop + viewportHeight) / CF_CODE_ROW_HEIGHT);
  const startIndex = Math.max(0, Math.min(totalLines, firstVisible - CF_VIRTUAL_OVERSCAN));
  const endIndex = Math.max(startIndex, Math.min(totalLines, lastVisible + CF_VIRTUAL_OVERSCAN));

  if (!force && startIndex === filePreviewCtrl.renderedStart && endIndex === filePreviewCtrl.renderedEnd) {
    return;
  }

  filePreviewCtrl.renderedStart = startIndex;
  filePreviewCtrl.renderedEnd = endIndex;
  slice.style.transform = `translateY(${startIndex * CF_CODE_ROW_HEIGHT}px)`;

  const frag = document.createDocumentFragment();
  const useDirectives =
    preview.mode === 'highlighted' && hasUsableGitHubDirectives(preview.stylingDirectives);
  const useColorized =
    preview.mode === 'highlighted' && !useDirectives && Array.isArray(preview.colorizedLines);

  for (let i = startIndex; i < endIndex; i++) {
    const row = document.createElement('div');
    row.className = 'cf-file-line';
    row.setAttribute('data-line-number', String(i + 1));
    row.setAttribute('data-row-parity', (i + 1) % 2 === 0 ? 'even' : 'odd');

    const ln = document.createElement('span');
    ln.className = 'cf-file-ln';
    ln.textContent = String(i + 1);

    const code = document.createElement('span');
    code.className = 'cf-file-code';
    const lineText = preview.rawLines[i] ?? '';
    if (useDirectives) {
      appendHighlightedLineNodes(code, lineText, preview.stylingDirectives?.[i]);
    } else if (useColorized) {
      appendColorizedLineNodes(code, preview.colorizedLines?.[i] ?? '', lineText);
    } else {
      code.textContent = lineText || ' ';
    }

    row.appendChild(ln);
    row.appendChild(code);
    frag.appendChild(row);
  }

  slice.replaceChildren(frag);
}

function setFilePreviewViewMode(nextView: FilePreviewViewMode): void {
  const hasRendered = Boolean(filePreviewCtrl.preview?.renderedHtml);
  const effectiveView: FilePreviewViewMode =
    nextView === 'rendered' && hasRendered ? 'rendered' : 'raw';
  filePreviewCtrl.viewMode = effectiveView;

  if (filePreviewCtrl.backdropEl) {
    filePreviewCtrl.backdropEl.setAttribute('data-cf-preview-view', effectiveView);
    filePreviewCtrl.backdropEl.setAttribute('data-cf-has-rendered', hasRendered ? 'true' : 'false');
  }
  if (filePreviewCtrl.renderedBtn) {
    filePreviewCtrl.renderedBtn.setAttribute(
      'aria-pressed',
      effectiveView === 'rendered' ? 'true' : 'false'
    );
  }
  if (filePreviewCtrl.rawBtn) {
    filePreviewCtrl.rawBtn.setAttribute(
      'aria-pressed',
      effectiveView === 'raw' ? 'true' : 'false'
    );
  }

  updateFilePreviewMetaLine();

  if (
    filePreviewCtrl.state === 'ready' &&
    effectiveView === 'raw' &&
    filePreviewCtrl.rawLoadState === 'ready'
  ) {
    renderVirtualFileSlice(true);
    requestAnimationFrame(() => renderVirtualFileSlice(false));
    filePreviewCtrl.viewportEl?.focus();
  } else if (filePreviewCtrl.state === 'ready' && effectiveView === 'rendered') {
    filePreviewCtrl.markdownViewportEl?.focus();
  }
}

function setFilePreviewRawLoadState(nextRawState: RawLoadState): void {
  filePreviewCtrl.rawLoadState = nextRawState;
  if (filePreviewCtrl.backdropEl) {
    filePreviewCtrl.backdropEl.setAttribute('data-cf-raw-state', nextRawState);
  }
  if (filePreviewCtrl.copyBtn) {
    filePreviewCtrl.copyBtn.disabled = nextRawState !== 'ready';
  }
}

function updateFilePreviewMetaLine(): void {
  const preview = filePreviewCtrl.preview;
  if (!preview || !filePreviewCtrl.metaEl || filePreviewCtrl.state !== 'ready') return;

  const metaParts: string[] = [];
  if (filePreviewCtrl.viewMode === 'rendered' && preview.renderedHtml) {
    metaParts.push(preview.language || 'Markdown');
    if (preview.lineCount > 0) {
      metaParts.push(`${preview.lineCount.toLocaleString()} ${preview.lineCount === 1 ? 'line' : 'lines'}`);
    }
    if (preview.formattedSize) metaParts.push(preview.formattedSize);
    metaParts.push(
      preview.renderedSource === 'page_dom' ? 'Rendered from GitHub page' : 'Rendered Markdown'
    );
  } else {
    if (preview.mode === 'highlighted' && preview.language) {
      metaParts.push(preview.language);
    } else if (preview.mode === 'plaintext') {
      metaParts.push(
        preview.language && preview.language !== 'Text'
          ? `${preview.language} (Plaintext)`
          : 'Plaintext'
      );
    }
    metaParts.push(`${preview.lineCount.toLocaleString()} ${preview.lineCount === 1 ? 'line' : 'lines'}`);
    if (preview.formattedSize) metaParts.push(preview.formattedSize);
    metaParts.push(preview.mode === 'highlighted' ? 'GitHub syntax' : 'Striped plaintext');
  }
  filePreviewCtrl.metaEl.textContent = metaParts.join(' · ');
}

function setFilePreviewModalState(nextState: FilePreviewModalState): void {
  const wasClosed = filePreviewCtrl.state === 'closed';
  filePreviewCtrl.state = nextState;

  if (filePreviewCtrl.backdropEl) {
    filePreviewCtrl.backdropEl.setAttribute('data-cf-preview-state', nextState);
  }
  if (document.documentElement) {
    document.documentElement.setAttribute('data-cf-file-preview-state', nextState);
  }

  if (nextState !== 'closed' && wasClosed && document.body) {
    filePreviewCtrl.priorBodyOverflow = document.body.style.overflow || '';
    document.body.style.overflow = 'hidden';
  } else if (nextState === 'closed' && !wasClosed && document.body) {
    document.body.style.overflow = filePreviewCtrl.priorBodyOverflow;
  }
}

function closeFilePreviewModal(): void {
  if (filePreviewCtrl.state === 'closed') return;
  filePreviewCtrl.requestId += 1;
  if (filePreviewCtrl.abortController) {
    filePreviewCtrl.abortController.abort();
    filePreviewCtrl.abortController = null;
  }
  if (filePreviewCtrl.scrollRafId !== null) {
    cancelAnimationFrame(filePreviewCtrl.scrollRafId);
    filePreviewCtrl.scrollRafId = null;
  }
  if (filePreviewCtrl.copyTimerId !== null) {
    window.clearTimeout(filePreviewCtrl.copyTimerId);
    filePreviewCtrl.copyTimerId = null;
  }
  const restoreEl = filePreviewCtrl.triggerEl;
  filePreviewCtrl.target = null;
  filePreviewCtrl.preview = null;
  filePreviewCtrl.triggerEl = null;
  filePreviewCtrl.renderedStart = -1;
  filePreviewCtrl.renderedEnd = -1;
  if (filePreviewCtrl.sliceEl) {
    filePreviewCtrl.sliceEl.innerHTML = '';
  }
  if (filePreviewCtrl.markdownInnerEl) {
    filePreviewCtrl.markdownInnerEl.replaceChildren();
  }
  setFilePreviewRawLoadState('idle');
  setFilePreviewViewMode('raw');
  setFilePreviewModalState('closed');
  if (restoreEl && restoreEl.isConnected) {
    try {
      restoreEl.focus();
    } catch {
      // Ignore focus errors
    }
  }
}

function ensureFilePreviewModalMounted(): void {
  if (!document.body) return;

  if (!filePreviewCtrl.keydownBound) {
    filePreviewCtrl.keydownBound = true;
    document.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Escape' && filePreviewCtrl.state !== 'closed') {
        e.preventDefault();
        e.stopPropagation();
        closeFilePreviewModal();
      }
    });
  }

  if (filePreviewCtrl.backdropEl && filePreviewCtrl.backdropEl.isConnected) return;

  const backdrop = document.createElement('div');
  backdrop.className = 'cf-file-modal-backdrop';
  backdrop.setAttribute('data-testid', 'cf-file-preview-backdrop');
  backdrop.setAttribute('data-cf-preview-state', 'closed');
  backdrop.setAttribute('data-cf-preview-mode', 'plaintext');
  backdrop.setAttribute('data-cf-preview-view', 'raw');
  backdrop.setAttribute('data-cf-has-rendered', 'false');
  backdrop.setAttribute('data-cf-raw-state', 'idle');
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeFilePreviewModal();
  });

  const dialog = document.createElement('div');
  dialog.className = 'cf-file-modal-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'cf-file-modal-title');
  dialog.setAttribute('data-testid', 'cf-file-preview-modal');

  const header = document.createElement('div');
  header.className = 'cf-file-modal-header';

  const titleGroup = document.createElement('div');
  titleGroup.className = 'cf-file-modal-title-group';

  const titleRow = document.createElement('div');
  titleRow.className = 'cf-file-modal-title-row';
  titleRow.appendChild(createGitHubOcticon('file', 15));

  const titleEl = document.createElement('h2');
  titleEl.id = 'cf-file-modal-title';
  titleEl.className = 'cf-file-modal-title';
  titleEl.setAttribute('data-testid', 'cf-file-preview-title');
  titleRow.appendChild(titleEl);

  const metaEl = document.createElement('div');
  metaEl.className = 'cf-file-modal-meta';
  metaEl.setAttribute('data-testid', 'cf-file-preview-meta');

  titleGroup.appendChild(titleRow);
  titleGroup.appendChild(metaEl);

  const actions = document.createElement('div');
  actions.className = 'cf-file-modal-actions';

  // Segmented Rendered / Raw toggle (visible only for Markdown files with rendered content)
  const viewToggleEl = document.createElement('div');
  viewToggleEl.className = 'cf-file-modal-view-toggle';
  viewToggleEl.setAttribute('role', 'group');
  viewToggleEl.setAttribute('aria-label', 'Markdown view mode');
  viewToggleEl.setAttribute('data-testid', 'cf-file-preview-view-toggle');

  const renderedBtn = document.createElement('button');
  renderedBtn.type = 'button';
  renderedBtn.className = 'cf-file-modal-view-btn';
  renderedBtn.setAttribute('data-testid', 'cf-file-preview-btn-rendered');
  renderedBtn.setAttribute('aria-pressed', 'false');
  renderedBtn.textContent = 'Rendered';
  renderedBtn.addEventListener('click', () => setFilePreviewViewMode('rendered'));

  const rawBtn = document.createElement('button');
  rawBtn.type = 'button';
  rawBtn.className = 'cf-file-modal-view-btn';
  rawBtn.setAttribute('data-testid', 'cf-file-preview-btn-raw');
  rawBtn.setAttribute('aria-pressed', 'true');
  rawBtn.textContent = 'Raw';
  rawBtn.addEventListener('click', () => setFilePreviewViewMode('raw'));

  viewToggleEl.appendChild(renderedBtn);
  viewToggleEl.appendChild(rawBtn);

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'cf-file-modal-btn';
  copyBtn.setAttribute('data-cf-modal-copy', 'true');
  copyBtn.setAttribute('data-testid', 'cf-file-preview-copy');
  copyBtn.textContent = 'Copy';
  copyBtn.addEventListener('click', async () => {
    const preview = filePreviewCtrl.preview;
    if (!preview || filePreviewCtrl.rawLoadState !== 'ready') return;
    const text = preview.rawLines.join('\n');
    try {
      await navigator.clipboard.writeText(text);
      copyBtn.textContent = 'Copied';
    } catch {
      copyBtn.textContent = 'Copy failed';
    }
    if (filePreviewCtrl.copyTimerId !== null) {
      window.clearTimeout(filePreviewCtrl.copyTimerId);
    }
    filePreviewCtrl.copyTimerId = window.setTimeout(() => {
      if (filePreviewCtrl.copyBtn) filePreviewCtrl.copyBtn.textContent = 'Copy';
      filePreviewCtrl.copyTimerId = null;
    }, 1800);
  });

  const openOriginalLink = document.createElement('a');
  openOriginalLink.className = 'cf-file-modal-btn';
  openOriginalLink.setAttribute('data-testid', 'cf-file-preview-open-original');
  openOriginalLink.textContent = 'Open on GitHub ↗';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'cf-file-modal-btn cf-file-modal-btn-close';
  closeBtn.setAttribute('data-testid', 'cf-file-preview-close');
  closeBtn.setAttribute('aria-label', 'Close file preview');
  closeBtn.title = 'Close (Esc)';
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', closeFilePreviewModal);

  actions.appendChild(viewToggleEl);
  actions.appendChild(copyBtn);
  actions.appendChild(openOriginalLink);
  actions.appendChild(closeBtn);

  header.appendChild(titleGroup);
  header.appendChild(actions);

  const body = document.createElement('div');
  body.className = 'cf-file-modal-body';

  // Loading skeleton state
  const loadingBox = document.createElement('div');
  loadingBox.className = 'cf-file-modal-loading';
  loadingBox.setAttribute('data-testid', 'cf-file-preview-loading');
  const loadingText = document.createElement('div');
  loadingText.className = 'cf-file-modal-loading-text';
  loadingBox.appendChild(loadingText);
  const widths = [42, 68, 55, 78, 36, 64, 72, 48, 60, 30];
  for (const w of widths) {
    const skel = document.createElement('div');
    skel.className = 'cf-file-modal-skeleton-line';
    skel.style.width = `${w}%`;
    loadingBox.appendChild(skel);
  }

  // Notice state (too_large / binary / error)
  const noticeBox = document.createElement('div');
  noticeBox.className = 'cf-file-modal-notice';
  noticeBox.setAttribute('data-testid', 'cf-file-preview-notice');
  const noticeTitle = document.createElement('h3');
  noticeTitle.className = 'cf-file-modal-notice-title';
  const noticeDesc = document.createElement('p');
  noticeDesc.className = 'cf-file-modal-notice-desc';
  const noticeMeta = document.createElement('div');
  noticeMeta.className = 'cf-file-modal-notice-meta';
  const noticeActions = document.createElement('div');
  noticeActions.className = 'cf-file-modal-notice-actions';

  const noticeOriginalLink = document.createElement('a');
  noticeOriginalLink.className = 'cf-file-modal-btn cf-file-modal-btn-primary';
  noticeOriginalLink.setAttribute('data-testid', 'cf-file-preview-notice-original');
  noticeOriginalLink.textContent = 'Open original view on GitHub ↗';

  const noticeRetryBtn = document.createElement('button');
  noticeRetryBtn.type = 'button';
  noticeRetryBtn.className = 'cf-file-modal-btn';
  noticeRetryBtn.setAttribute('data-cf-modal-retry', 'true');
  noticeRetryBtn.setAttribute('data-testid', 'cf-file-preview-retry');
  noticeRetryBtn.textContent = 'Retry';
  noticeRetryBtn.addEventListener('click', () => {
    if (filePreviewCtrl.target) {
      void openFilePreviewModal(filePreviewCtrl.target, filePreviewCtrl.triggerEl);
    }
  });

  noticeActions.appendChild(noticeOriginalLink);
  noticeActions.appendChild(noticeRetryBtn);
  noticeBox.appendChild(noticeTitle);
  noticeBox.appendChild(noticeDesc);
  noticeBox.appendChild(noticeMeta);
  noticeBox.appendChild(noticeActions);

  // Rendered Markdown viewport (reuses GitHub's native .markdown-body styling)
  const markdownViewport = document.createElement('div');
  markdownViewport.className = 'cf-file-modal-markdown-viewport';
  markdownViewport.setAttribute('role', 'region');
  markdownViewport.setAttribute('aria-label', 'Rendered Markdown preview');
  markdownViewport.setAttribute('tabindex', '0');
  markdownViewport.setAttribute('data-testid', 'cf-file-preview-markdown');

  const markdownInner = document.createElement('div');
  markdownInner.className = 'cf-file-modal-markdown-inner';
  markdownViewport.appendChild(markdownInner);

  // Smoothly scroll in-document #hash anchor links inside the modal instead of leaving the page
  markdownViewport.addEventListener('click', (e) => {
    const targetEl = e.target as HTMLElement | null;
    const anchor = targetEl?.closest?.('a[href^="#"]') as HTMLAnchorElement | null;
    if (!anchor) return;
    const hash = anchor.getAttribute('href') || '';
    const rawId = decodeURIComponent(hash.slice(1));
    if (!rawId) return;
    const candidates = [rawId, `user-content-${rawId}`];
    for (const id of candidates) {
      const dest = markdownInner.querySelector(`[id="${CSS.escape(id)}"]`) as HTMLElement | null;
      if (dest) {
        e.preventDefault();
        dest.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
  });

  // Virtualized code viewport
  const viewport = document.createElement('div');
  viewport.className = 'cf-file-modal-viewport';
  viewport.setAttribute('role', 'region');
  viewport.setAttribute('aria-label', 'File contents');
  viewport.setAttribute('tabindex', '0');
  viewport.setAttribute('data-testid', 'cf-file-preview-viewport');

  const spacer = document.createElement('div');
  spacer.className = 'cf-file-modal-spacer';
  const slice = document.createElement('div');
  slice.className = 'cf-file-modal-slice';
  slice.setAttribute('data-testid', 'cf-file-preview-slice');
  spacer.appendChild(slice);
  viewport.appendChild(spacer);

  viewport.addEventListener(
    'scroll',
    () => {
      if (filePreviewCtrl.scrollRafId !== null) return;
      filePreviewCtrl.scrollRafId = requestAnimationFrame(() => {
        filePreviewCtrl.scrollRafId = null;
        renderVirtualFileSlice(false);
      });
    },
    { passive: true }
  );

  body.appendChild(loadingBox);
  body.appendChild(noticeBox);
  body.appendChild(markdownViewport);
  body.appendChild(viewport);

  dialog.appendChild(header);
  dialog.appendChild(body);
  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);

  filePreviewCtrl.backdropEl = backdrop;
  filePreviewCtrl.titleEl = titleEl;
  filePreviewCtrl.metaEl = metaEl;
  filePreviewCtrl.viewToggleEl = viewToggleEl;
  filePreviewCtrl.renderedBtn = renderedBtn;
  filePreviewCtrl.rawBtn = rawBtn;
  filePreviewCtrl.copyBtn = copyBtn;
  filePreviewCtrl.openOriginalLink = openOriginalLink;
  filePreviewCtrl.closeBtn = closeBtn;
  filePreviewCtrl.loadingTextEl = loadingText;
  filePreviewCtrl.noticeTitleEl = noticeTitle;
  filePreviewCtrl.noticeDescEl = noticeDesc;
  filePreviewCtrl.noticeMetaEl = noticeMeta;
  filePreviewCtrl.noticeOriginalLink = noticeOriginalLink;
  filePreviewCtrl.noticeRetryBtn = noticeRetryBtn;
  filePreviewCtrl.markdownViewportEl = markdownViewport;
  filePreviewCtrl.markdownInnerEl = markdownInner;
  filePreviewCtrl.viewportEl = viewport;
  filePreviewCtrl.spacerEl = spacer;
  filePreviewCtrl.sliceEl = slice;
}

function mountSanitizedMarkdown(renderedHtml: string | null): void {
  if (!filePreviewCtrl.markdownInnerEl || !filePreviewCtrl.markdownViewportEl) return;
  if (!renderedHtml) {
    filePreviewCtrl.markdownInnerEl.replaceChildren();
    return;
  }
  const frag = buildSanitizedMarkdownFragment(renderedHtml);
  // Ensure the root element carries GitHub's native .markdown-body class
  const firstEl = frag.firstElementChild;
  if (firstEl && firstEl.classList.contains('markdown-body')) {
    filePreviewCtrl.markdownInnerEl.replaceChildren(frag);
  } else {
    const article = document.createElement('article');
    article.className = 'markdown-body entry-content';
    article.appendChild(frag);
    filePreviewCtrl.markdownInnerEl.replaceChildren(article);
  }
  filePreviewCtrl.markdownViewportEl.scrollTop = 0;
  filePreviewCtrl.markdownViewportEl.scrollLeft = 0;
}

function configureRawViewportMetrics(preview: ParsedModalBlob): void {
  if (!filePreviewCtrl.viewportEl || !filePreviewCtrl.spacerEl) return;
  const digits = Math.max(2, String(Math.max(1, preview.lineCount)).length);
  const gutterWidth = Math.max(46, digits * 8 + 24);
  filePreviewCtrl.viewportEl.style.setProperty('--cf-file-gutter-w', `${gutterWidth}px`);
  filePreviewCtrl.viewportEl.style.setProperty('--cf-file-tab-size', String(preview.tabSize));
  const totalRows = Math.max(1, preview.rawLines.length);
  filePreviewCtrl.spacerEl.style.height = `${totalRows * CF_CODE_ROW_HEIGHT}px`;
  filePreviewCtrl.viewportEl.scrollTop = 0;
  filePreviewCtrl.viewportEl.scrollLeft = 0;
}

function applyFilePreviewOutcome(
  item: TreeEntry,
  outcome: CachedPreviewOutcome,
  preserveViewMode = false
): void {
  const backdrop = filePreviewCtrl.backdropEl;
  if (!backdrop) return;

  if (outcome.kind === 'ready') {
    const preview = outcome.preview;
    filePreviewCtrl.preview = preview;
    filePreviewCtrl.renderedStart = -1;
    filePreviewCtrl.renderedEnd = -1;

    backdrop.setAttribute('data-cf-preview-mode', preview.mode);
    if (filePreviewCtrl.copyBtn) {
      filePreviewCtrl.copyBtn.textContent = 'Copy';
    }
    configureRawViewportMetrics(preview);
    setFilePreviewRawLoadState('ready');
    if (!preserveViewMode || !filePreviewCtrl.markdownInnerEl?.childNodes.length) {
      mountSanitizedMarkdown(preview.renderedHtml);
    }

    const nextView: FilePreviewViewMode = preserveViewMode
      ? filePreviewCtrl.viewMode
      : preview.renderedHtml
        ? 'rendered'
        : 'raw';
    setFilePreviewModalState('ready');
    setFilePreviewViewMode(nextView);
    return;
  }

  filePreviewCtrl.preview = null;
  backdrop.setAttribute('data-cf-preview-mode', 'plaintext');
  setFilePreviewRawLoadState('idle');
  setFilePreviewViewMode('raw');

  if (outcome.kind === 'too_large') {
    if (filePreviewCtrl.metaEl) {
      filePreviewCtrl.metaEl.textContent = `${formatPreviewBytes(outcome.byteSize)} · Exceeds ${formatPreviewBytes(CF_MAX_PREVIEW_BYTES)} modal limit`;
    }
    if (filePreviewCtrl.noticeTitleEl) {
      filePreviewCtrl.noticeTitleEl.textContent = 'File too large for quick preview';
    }
    if (filePreviewCtrl.noticeDescEl) {
      filePreviewCtrl.noticeDescEl.textContent = outcome.reason;
    }
    if (filePreviewCtrl.noticeMetaEl) {
      const parts = [
        outcome.byteSize !== null ? `Size: ${formatPreviewBytes(outcome.byteSize)}` : null,
        outcome.lineCount > 0 ? `${outcome.lineCount.toLocaleString()} lines` : null,
        `Quick-preview limit: ${formatPreviewBytes(CF_MAX_PREVIEW_BYTES)} / ${CF_MAX_PREVIEW_LINES.toLocaleString()} lines`,
      ].filter(Boolean);
      filePreviewCtrl.noticeMetaEl.textContent = parts.join(' · ');
    }
    setFilePreviewModalState('too_large');
    filePreviewCtrl.noticeOriginalLink?.focus();
    return;
  }

  // Binary / image file
  if (filePreviewCtrl.metaEl) {
    filePreviewCtrl.metaEl.textContent = `${outcome.isImage ? 'Image' : 'Binary'} · ${formatPreviewBytes(outcome.byteSize)}`;
  }
  if (filePreviewCtrl.noticeTitleEl) {
    filePreviewCtrl.noticeTitleEl.textContent = outcome.isImage
      ? 'Image file preview'
      : 'Binary file cannot be previewed as text';
  }
  if (filePreviewCtrl.noticeDescEl) {
    filePreviewCtrl.noticeDescEl.textContent = outcome.reason;
  }
  if (filePreviewCtrl.noticeMetaEl) {
    filePreviewCtrl.noticeMetaEl.textContent = `${item.path}${outcome.byteSize !== null ? ` · ${formatPreviewBytes(outcome.byteSize)}` : ''}`;
  }
  setFilePreviewModalState('binary');
  filePreviewCtrl.noticeOriginalLink?.focus();
}

async function readResponseWithByteCap(
  res: Response,
  maxBytes: number
): Promise<{ ok: true; text: string } | { ok: false; tooLarge: true }> {
  const headerLen = Number(res.headers.get('content-length') || '0');
  if (headerLen > maxBytes) {
    try {
      await res.body?.cancel();
    } catch {
      // Ignore
    }
    return { ok: false, tooLarge: true };
  }

  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let total = 0;
    const chunks: string[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          // Ignore
        }
        return { ok: false, tooLarge: true };
      }
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    return { ok: true, text: chunks.join('') };
  }

  const text = await res.text();
  if (text.length > maxBytes) {
    return { ok: false, tooLarge: true };
  }
  return { ok: true, text };
}

async function openFilePreviewModal(
  item: TreeEntry,
  triggerEl: HTMLElement | null = null
): Promise<void> {
  ensureFilePreviewModalMounted();
  if (!filePreviewCtrl.backdropEl) {
    window.location.href = item.url;
    return;
  }

  if (filePreviewCtrl.abortController) {
    filePreviewCtrl.abortController.abort();
    filePreviewCtrl.abortController = null;
  }

  filePreviewCtrl.requestId += 1;
  const reqId = filePreviewCtrl.requestId;
  filePreviewCtrl.target = item;
  filePreviewCtrl.triggerEl = triggerEl;

  if (filePreviewCtrl.titleEl) {
    filePreviewCtrl.titleEl.textContent = item.path || item.name;
    filePreviewCtrl.titleEl.title = item.path || item.name;
  }
  if (filePreviewCtrl.openOriginalLink) {
    filePreviewCtrl.openOriginalLink.href = item.url;
  }
  if (filePreviewCtrl.noticeOriginalLink) {
    filePreviewCtrl.noticeOriginalLink.href = item.url;
  }

  const cached = filePreviewCache.get(item.url);
  if (cached) {
    applyFilePreviewOutcome(item, cached);
    return;
  }

  // Fast path: reuse the already-rendered README on the current GitHub repo front page immediately
  const onPageReadmeHtml = findOnPageRenderedReadme(item);
  const openedFromPageDom = Boolean(onPageReadmeHtml);

  if (onPageReadmeHtml) {
    const initialPagePreview: ParsedModalBlob = {
      filename: item.name,
      language: 'Markdown',
      byteSize: null,
      formattedSize: null,
      lineCount: 0,
      tabSize: 4,
      rawBlobUrl: null,
      rawLines: [],
      stylingDirectives: null,
      colorizedLines: null,
      mode: 'plaintext',
      isMarkdown: true,
      renderedHtml: onPageReadmeHtml,
      renderedSource: 'page_dom',
      isLarge: false,
      isTruncated: false,
      isBinary: false,
      isImage: false,
    };
    filePreviewCtrl.preview = initialPagePreview;
    filePreviewCtrl.backdropEl.setAttribute('data-cf-preview-mode', 'plaintext');
    if (filePreviewCtrl.loadingTextEl) {
      filePreviewCtrl.loadingTextEl.textContent = `Loading raw text for ${item.name}…`;
    }
    mountSanitizedMarkdown(onPageReadmeHtml);
    setFilePreviewRawLoadState('loading');
    setFilePreviewModalState('ready');
    setFilePreviewViewMode('rendered');
  } else {
    filePreviewCtrl.preview = null;
    if (filePreviewCtrl.metaEl) {
      filePreviewCtrl.metaEl.textContent = 'Loading preview…';
    }
    if (filePreviewCtrl.loadingTextEl) {
      filePreviewCtrl.loadingTextEl.textContent = `Loading ${item.name}…`;
    }
    setFilePreviewRawLoadState('loading');
    setFilePreviewViewMode('raw');
    setFilePreviewModalState('loading');
  }

  const controller = new AbortController();
  filePreviewCtrl.abortController = controller;

  try {
    const res = await fetch(item.url, {
      credentials: 'same-origin',
      signal: controller.signal,
    });
    if (reqId !== filePreviewCtrl.requestId) return;

    if (res.status === 413) {
      if (openedFromPageDom) {
        if (filePreviewCtrl.noticeTitleEl) {
          filePreviewCtrl.noticeTitleEl.textContent = 'Raw text exceeds quick-preview limit';
        }
        if (filePreviewCtrl.noticeDescEl) {
          filePreviewCtrl.noticeDescEl.textContent = `Raw source exceeds the ${formatPreviewBytes(CF_MAX_PREVIEW_BYTES)} quick-preview limit. Switch back to Rendered or open directly on GitHub.`;
        }
        if (filePreviewCtrl.noticeMetaEl) {
          filePreviewCtrl.noticeMetaEl.textContent = item.path;
        }
        setFilePreviewRawLoadState('error');
        return;
      }
      const outcome: CachedPreviewOutcome = {
        kind: 'too_large',
        reason: `This file exceeds the ${formatPreviewBytes(CF_MAX_PREVIEW_BYTES)} quick-preview limit. Open it directly on GitHub for the full view.`,
        byteSize: null,
        lineCount: 0,
      };
      cachePreviewOutcome(item.url, outcome);
      applyFilePreviewOutcome(item, outcome);
      return;
    }

    if (!res.ok) {
      throw new Error(`GitHub returned HTTP ${res.status}`);
    }

    const readResult = await readResponseWithByteCap(res, CF_MAX_ENVELOPE_BYTES);
    if (reqId !== filePreviewCtrl.requestId) return;

    if (!readResult.ok) {
      if (openedFromPageDom) {
        setFilePreviewRawLoadState('error');
        return;
      }
      const outcome: CachedPreviewOutcome = {
        kind: 'too_large',
        reason: `This file response exceeded the ${formatPreviewBytes(CF_MAX_PREVIEW_BYTES)} quick-preview safety threshold.`,
        byteSize: null,
        lineCount: 0,
      };
      cachePreviewOutcome(item.url, outcome);
      applyFilePreviewOutcome(item, outcome);
      return;
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const rawBody = readResult.text;
    let parsed: ParsedModalBlob | null = null;

    if (contentType.includes('application/json')) {
      try {
        parsed = parseGitHubEmbeddedBlob(JSON.parse(rawBody), item.name);
      } catch {
        parsed = null;
      }
    } else if (
      contentType.includes('text/html') ||
      rawBody.includes('react-app.embeddedData') ||
      rawBody.trimStart().startsWith('<')
    ) {
      const embedded = extractEmbeddedBlobJsonFast(rawBody);
      if (embedded) {
        parsed = parseGitHubEmbeddedBlob(embedded, item.name);
      }
    }

    if (!parsed && !contentType.includes('text/html') && !rawBody.trimStart().startsWith('<')) {
      const normalized = rawBody.replace(/\r\n?/g, '\n');
      const rawLines = normalized.length === 0 ? [] : normalized.split('\n');
      const byteSize = estimatePreviewLinesBytes(rawLines);
      parsed = {
        filename: item.name,
        language: null,
        byteSize,
        formattedSize: formatPreviewBytes(byteSize),
        lineCount: rawLines.length,
        tabSize: 4,
        rawBlobUrl: null,
        rawLines,
        stylingDirectives: null,
        colorizedLines: null,
        mode: 'plaintext',
        isMarkdown: isMarkdownPreviewFile(item.name, null),
        renderedHtml: null,
        renderedSource: null,
        isLarge: false,
        isTruncated: false,
        isBinary: hasBinaryCharacters(rawLines),
        isImage: false,
      };
    }

    if (!parsed) {
      throw new Error('Could not parse file contents from GitHub response.');
    }

    // Preserve the on-page rendered README DOM when we opened instantaneously from it
    if (openedFromPageDom && onPageReadmeHtml) {
      parsed = {
        ...parsed,
        isMarkdown: true,
        renderedHtml: onPageReadmeHtml,
        renderedSource: 'page_dom',
      };
    }

    let outcome: CachedPreviewOutcome;
    if (parsed.isImage || parsed.isBinary || hasBinaryCharacters(parsed.rawLines)) {
      outcome = {
        kind: 'binary',
        reason: parsed.isImage
          ? 'Image files are best viewed directly in GitHub’s native media viewer.'
          : 'Binary or non-text files cannot be previewed as source text.',
        byteSize: parsed.byteSize,
        isImage: parsed.isImage,
      };
    } else if (
      parsed.isLarge ||
      parsed.isTruncated ||
      (parsed.byteSize !== null && parsed.byteSize > CF_MAX_PREVIEW_BYTES) ||
      parsed.lineCount > CF_MAX_PREVIEW_LINES
    ) {
      outcome = {
        kind: 'too_large',
        reason: `This file (${formatPreviewBytes(parsed.byteSize)}) exceeds the ${formatPreviewBytes(CF_MAX_PREVIEW_BYTES)} / ${CF_MAX_PREVIEW_LINES.toLocaleString()}-line quick-preview limit.`,
        byteSize: parsed.byteSize,
        lineCount: parsed.lineCount,
      };
    } else {
      outcome = { kind: 'ready', preview: parsed };
    }

    cachePreviewOutcome(item.url, outcome);
    applyFilePreviewOutcome(item, outcome, openedFromPageDom);
  } catch (err) {
    if (reqId !== filePreviewCtrl.requestId) return;
    if (err instanceof DOMException && err.name === 'AbortError') return;
    const msg = err instanceof Error ? err.message : 'Unable to load file preview.';
    if (filePreviewCtrl.noticeTitleEl) {
      filePreviewCtrl.noticeTitleEl.textContent = openedFromPageDom
        ? 'Could not load raw source text'
        : 'Could not load file preview';
    }
    if (filePreviewCtrl.noticeDescEl) {
      filePreviewCtrl.noticeDescEl.textContent = msg;
    }
    if (filePreviewCtrl.noticeMetaEl) {
      filePreviewCtrl.noticeMetaEl.textContent = item.path;
    }
    if (openedFromPageDom) {
      setFilePreviewRawLoadState('error');
    } else {
      if (filePreviewCtrl.metaEl) {
        filePreviewCtrl.metaEl.textContent = 'Preview unavailable';
      }
      setFilePreviewRawLoadState('error');
      setFilePreviewModalState('error');
    }
  } finally {
    if (filePreviewCtrl.abortController === controller) {
      filePreviewCtrl.abortController = null;
    }
  }
}

/**
 * Creates a three-column file browser. Double-click a file to preview it in a modal.
 */
function createMillerColumnsElement(
  repoCtx: RepoContext,
  initialLoadingRoot = false
): {
  wrapper: HTMLElement;
  setRootEntries: (entries: TreeEntry[]) => void;
} {
  const wrapper = document.createElement('div');
  wrapper.className = 'cf-miller-wrapper';
  wrapper.setAttribute('data-testid', 'cf-miller-live');
  wrapper.setAttribute('data-cf-repo-key', `${repoCtx.owner}/${repoCtx.repo}@${repoCtx.branch}`);

  const childrenByPath = new Map<string, TreeEntry[]>();
  childrenByPath.set('', repoCtx.rootEntries);

  let selectedDirs: TreeEntry[] = [];
  let loadingDirPath: string | null = initialLoadingRoot ? '' : null;

  const header = document.createElement('div');
  header.className = 'cf-miller-header';

  const breadcrumbsEl = document.createElement('div');
  breadcrumbsEl.className = 'cf-miller-breadcrumbs';
  breadcrumbsEl.setAttribute('data-cf-miller-breadcrumbs', 'true');

  const controlsEl = document.createElement('div');
  controlsEl.className = 'cf-miller-header-controls';
  controlsEl.setAttribute('data-testid', 'cf-miller-header-controls');

  header.appendChild(breadcrumbsEl);
  header.appendChild(controlsEl);

  const grid = document.createElement('div');
  grid.className = 'cf-miller-root';

  wrapper.appendChild(header);
  wrapper.appendChild(grid);

  function updateAddFileLinks(): void {
    const encodedBranch = repoCtx.branch.split('/').map(encodeURIComponent).join('/');
    const activeDir = selectedDirs.length > 0 ? selectedDirs[selectedDirs.length - 1].path : '';
    const encodedDir = activeDir ? '/' + activeDir.split('/').map(encodeURIComponent).join('/') : '';
    const newLink = controlsEl.querySelector<HTMLAnchorElement>('[data-cf-addfile-action="new"]');
    if (newLink) {
      newLink.href = `/${repoCtx.owner}/${repoCtx.repo}/new/${encodedBranch}${encodedDir}`;
    }
    const uploadLink = controlsEl.querySelector<HTMLAnchorElement>('[data-cf-addfile-action="upload"]');
    if (uploadLink) {
      uploadLink.href = `/${repoCtx.owner}/${repoCtx.repo}/upload/${encodedBranch}${encodedDir}`;
    }
  }

  function renderBreadcrumbs(): void {
    breadcrumbsEl.innerHTML = '';

    const rootBtn = document.createElement('button');
    rootBtn.type = 'button';
    rootBtn.className = 'cf-miller-btn';
    rootBtn.appendChild(createGitHubOcticon('repo', 13));
    const rootLabel = document.createElement('span');
    rootLabel.textContent = `${repoCtx.repo} (${repoCtx.branch})`;
    rootBtn.appendChild(rootLabel);
    rootBtn.addEventListener('click', () => {
      selectedDirs = [];
      renderColumns();
    });
    breadcrumbsEl.appendChild(rootBtn);

    selectedDirs.forEach((dirEntry, idx) => {
      const sep = document.createElement('span');
      sep.textContent = ' / ';
      sep.style.margin = '0 4px';
      breadcrumbsEl.appendChild(sep);

      const segBtn = document.createElement('button');
      segBtn.type = 'button';
      segBtn.className = 'cf-miller-btn';
      segBtn.textContent = dirEntry.name;
      segBtn.addEventListener('click', () => {
        selectedDirs = selectedDirs.slice(0, idx + 1);
        renderColumns();
      });
      breadcrumbsEl.appendChild(segBtn);
    });

    updateAddFileLinks();
  }

  function renderColumns(): void {
    grid.innerHTML = '';
    renderBreadcrumbs();

    const allDescriptors: Array<{ path: string; label: string; url?: string }> = [
      { path: '', label: '/ (root)' },
      ...selectedDirs.map((d) => ({
        path: d.path,
        label: `/${d.path}`,
        url: d.url,
      })),
    ];

    const startIdx = Math.max(0, allDescriptors.length - 3);
    const visibleSlots: Array<{ path: string; label: string; url?: string } | null> = [
      allDescriptors[startIdx] ?? null,
      allDescriptors[startIdx + 1] ?? null,
      allDescriptors[startIdx + 2] ?? null,
    ];

    visibleSlots.forEach((slot, slotIdx) => {
      const col = document.createElement('div');
      col.className = 'cf-miller-column';

      const title = document.createElement('div');
      title.className = 'cf-miller-col-title';

      if (slot === null) {
        title.textContent = '—';
        col.appendChild(title);
        grid.appendChild(col);
        return;
      }

      const depthIndex = startIdx + slotIdx;
      const isLoading = loadingDirPath === slot.path;
      const items = childrenByPath.get(slot.path) || [];

      const labelSpan = document.createElement('span');
      labelSpan.textContent = slot.label;

      const rightHeader = document.createElement('span');
      rightHeader.style.display = 'inline-flex';
      rightHeader.style.alignItems = 'center';
      rightHeader.style.gap = '6px';
      rightHeader.textContent = isLoading ? '…' : String(items.length);

      if (slot.url) {
        const openFolderLink = document.createElement('a');
        openFolderLink.href = slot.url;
        openFolderLink.className = 'cf-miller-open-link';
        openFolderLink.title = `Open ${slot.label} page on GitHub`;
        openFolderLink.setAttribute('aria-label', `Open ${slot.label} page on GitHub`);
        openFolderLink.appendChild(createGitHubOcticon('link_external', 12));
        rightHeader.appendChild(openFolderLink);
      }

      title.appendChild(labelSpan);
      title.appendChild(rightHeader);
      col.appendChild(title);

      if (isLoading) {
        const loadingMsg = document.createElement('div');
        loadingMsg.style.padding = '12px 8px';
        loadingMsg.style.fontSize = '12px';
        loadingMsg.style.color = '#8b949e';
        loadingMsg.textContent = `Loading ${slot.label}...`;
        col.appendChild(loadingMsg);
        grid.appendChild(col);
        return;
      }

      if (items.length === 0) {
        const emptyMsg = document.createElement('div');
        emptyMsg.style.padding = '12px 8px';
        emptyMsg.style.fontSize = '12px';
        emptyMsg.style.color = '#8b949e';
        emptyMsg.textContent = 'Empty directory';
        col.appendChild(emptyMsg);
        grid.appendChild(col);
        return;
      }

      const selectedInThisCol = selectedDirs[depthIndex]?.path || '';

      items.forEach((item) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cf-miller-item';
        const isSelected = selectedInThisCol === item.path;
        btn.setAttribute('aria-selected', String(isSelected));
        if (item.type === 'file') {
          btn.title = 'Double-click to preview file contents';
        }

        const left = document.createElement('span');
        left.className = 'cf-miller-item-label';
        const iconKind = resolveFileBrowserIconKind(item, isSelected);
        left.appendChild(createGitHubOcticon(iconKind, 16));
        const nameSpan = document.createElement('span');
        nameSpan.className = 'cf-miller-item-name';
        nameSpan.textContent = item.name;
        left.appendChild(nameSpan);

        const right = document.createElement('span');
        right.className = 'cf-miller-chevron-wrap';
        if (item.type === 'dir') {
          right.appendChild(createGitHubOcticon('chevron_right', 14));
        }

        btn.appendChild(left);
        btn.appendChild(right);

        // Single-clicking a folder drills down; single-clicking a file selects it in-place without rebuilding DOM
        btn.addEventListener('click', async () => {
          if (item.type !== 'dir') {
            col.querySelectorAll('.cf-miller-item[aria-selected="true"]').forEach((el) => {
              el.setAttribute('aria-selected', 'false');
            });
            btn.setAttribute('aria-selected', 'true');
            return;
          }
          selectedDirs = selectedDirs.slice(0, depthIndex).concat(item);
          if (!childrenByPath.has(item.path)) {
            loadingDirPath = item.path;
            renderColumns();
            const children = await fetchDirectoryChildren(item, repoCtx);
            childrenByPath.set(item.path, children);
            loadingDirPath = null;
          }
          renderColumns();
        });

        // Double-clicking a file opens the performant modal preview; double-clicking a folder navigates to it
        btn.addEventListener('dblclick', (e) => {
          e.preventDefault();
          if (item.type === 'file') {
            void openFilePreviewModal(item, btn);
          } else {
            window.location.href = item.url;
          }
        });

        col.appendChild(btn);
      });

      grid.appendChild(col);
    });
  }

  renderColumns();

  return {
    wrapper,
    setRootEntries: (entries: TreeEntry[]) => {
      repoCtx.rootEntries = entries;
      childrenByPath.set('', entries);
      loadingDirPath = null;
      renderColumns();
    },
  };
}

function setSidebarMillerButtonContent(btn: HTMLButtonElement, active: boolean): void {
  btn.setAttribute('data-active', String(active));
  btn.replaceChildren();
  btn.appendChild(createGitHubOcticon(active ? 'directory_open' : 'directory', 14));
  const label = document.createElement('span');
  label.textContent = active ? 'Exit Root Miller Columns' : 'View from Root (Miller Columns)';
  btn.appendChild(label);
}

/**
 * Closes any active Miller Columns view inside a tree view and restores the native directory view.
 */
function closeTreeViewMillerColumns(): void {
  document.querySelectorAll('.cf-miller-wrapper[data-cf-tree-mode="true"]').forEach((el) => {
    removeMillerWrapperSafely(el);
  });
  document.querySelectorAll('[data-cf-miller-hidden="true"]').forEach((el) => {
    el.removeAttribute('data-cf-miller-hidden');
  });
  const sidebarBtn = document.querySelector<HTMLButtonElement>(
    '[data-testid="cf-sidebar-root-miller-btn"]'
  );
  if (sidebarBtn) {
    setSidebarMillerButtonContent(sidebarBtn, false);
  }
}

/**
 * Opens the Miller Columns file browser from the repository root inside the tree view main pane.
 */
async function openTreeViewMillerColumnsFromRoot(): Promise<void> {
  const meta = resolveRepoMetadata();
  if (!meta) return;

  const existing = document.querySelector('.cf-miller-wrapper[data-cf-tree-mode="true"]');
  if (existing) {
    closeTreeViewMillerColumns();
    return;
  }

  const targetContainer =
    document.querySelector<HTMLElement>('[data-testid="directory-content"]') ||
    document.querySelector<HTMLElement>('table[aria-labelledby="folders-and-files"]') ||
    document.querySelector<HTMLElement>('[data-component="PageLayout.Content"] > div') ||
    document.querySelector<HTMLElement>('[class*="PageLayout-Content"] > div') ||
    document.querySelector<HTMLElement>('#repos-file-tree-sidebar + div > div');

  if (!targetContainer || !targetContainer.parentElement) return;

  const repoCtx: RepoContext = {
    ...meta,
    rootEntries: [],
  };

  const { wrapper, setRootEntries } = createMillerColumnsElement(repoCtx, true);
  wrapper.setAttribute('data-cf-tree-mode', 'true');

  targetContainer.setAttribute('data-cf-miller-hidden', 'true');
  targetContainer.parentElement.insertBefore(wrapper, targetContainer);
  moveFileControlsIntoFileBrowser();

  const sidebarBtn = document.querySelector<HTMLButtonElement>(
    '[data-testid="cf-sidebar-root-miller-btn"]'
  );
  if (sidebarBtn) {
    setSidebarMillerButtonContent(sidebarBtn, true);
  }

  const encodedBranch = meta.branch.split('/').map(encodeURIComponent).join('/');
  let rootEntries = await fetchDirectoryChildren(
    {
      name: '',
      path: '',
      type: 'dir',
      url: `/${meta.owner}/${meta.repo}/tree/${encodedBranch}`,
    },
    repoCtx
  );

  if (rootEntries.length === 0) {
    rootEntries = await fetchDirectoryChildren(
      {
        name: '',
        path: '',
        type: 'dir',
        url: `/${meta.owner}/${meta.repo}`,
      },
      repoCtx
    );
  }

  setRootEntries(rootEntries);
}

/**
 * In Tree Views (where the left sidebar file tree is present), adds a button at the top
 * of the left sidebar file tree to view the Miller Columns file browser from the root.
 * Clicking a directory in the tree view does NOT show the Miller Columns component.
 */
function ensureSidebarRootMillerButton(): void {
  const treeContainer =
    document.querySelector<HTMLElement>('[data-testid="repos-file-tree-container"]') ||
    document.querySelector<HTMLElement>('#repos-file-tree');

  if (!treeContainer) return;

  // Bind listener on the native file tree navigation so clicking any directory in the left tree
  // closes the root Miller Columns overlay and shows GitHub's native directory view.
  const treeNav = treeContainer.querySelector<HTMLElement>('nav[aria-label="File Tree Navigation"]');
  if (treeNav && !treeNav.hasAttribute('data-cf-nav-bound')) {
    treeNav.setAttribute('data-cf-nav-bound', 'true');
    treeNav.addEventListener('click', () => {
      closeTreeViewMillerColumns();
    });
  }

  if (treeContainer.querySelector('.cf-sidebar-miller-bar')) return;

  const bar = document.createElement('div');
  bar.className = 'cf-sidebar-miller-bar';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'cf-sidebar-root-miller-btn';
  btn.setAttribute('data-testid', 'cf-sidebar-root-miller-btn');
  setSidebarMillerButtonContent(btn, false);
  btn.addEventListener('click', () => {
    openTreeViewMillerColumnsFromRoot();
  });

  bar.appendChild(btn);

  if (treeNav && treeNav.parentElement === treeContainer) {
    treeContainer.insertBefore(bar, treeNav);
  } else {
    treeContainer.insertBefore(bar, treeContainer.firstChild);
  }
}

/**
 * Coordinates Miller Columns behavior across Repository Root vs Tree Views:
 * - In Tree Views (`isInTreeView()`): never auto-replace the directory table when clicking a directory;
 *   only expose the button at the top of the left sidebar file tree to view from the root.
 * - On the Repository Root page (`/<owner>/<repo>` or `/<owner>/<repo>/tree/<branch>`): mount the Miller Columns browser from the root.
 */
function mountMillerColumnsBrowser(): void {
  if (window.location.pathname !== lastObservedPathname) {
    lastObservedPathname = window.location.pathname;
    closeTreeViewMillerColumns();
  }

  if (isInTreeView()) {
    // Remove any root-auto-mounted Miller Columns if GitHub transitioned into a tree view
    document
      .querySelectorAll('.cf-miller-wrapper:not([data-cf-tree-mode="true"])')
      .forEach((el) => removeMillerWrapperSafely(el));
    document
      .querySelectorAll('[data-cf-replaced="true"]')
      .forEach((el) => {
        el.removeAttribute('data-cf-replaced');
        el.removeAttribute('data-cf-miller-hidden');
      });

    ensureSidebarRootMillerButton();
    return;
  }

  if (isReactAppHydrating()) return;

  const table = findRootFilesTable();
  if (!table || !table.parentElement) return;

  const repoCtx = parseRepoContextFromTable(table);
  if (!repoCtx) return;

  const expectedKey = `${repoCtx.owner}/${repoCtx.repo}@${repoCtx.branch}`;
  const existingWrappers = Array.from(
    document.querySelectorAll<HTMLElement>('.cf-miller-wrapper:not([data-cf-tree-mode="true"])')
  );

  if (
    existingWrappers.length === 1 &&
    existingWrappers[0].getAttribute('data-cf-repo-key') === expectedKey &&
    table.parentElement.contains(existingWrappers[0])
  ) {
    table.setAttribute('data-cf-replaced', 'true');
    table.setAttribute('data-cf-miller-hidden', 'true');
    return;
  }

  existingWrappers.forEach((el) => removeMillerWrapperSafely(el));

  table.setAttribute('data-cf-replaced', 'true');
  table.setAttribute('data-cf-miller-hidden', 'true');

  const { wrapper } = createMillerColumnsElement(repoCtx, false);
  table.parentElement.insertBefore(wrapper, table);
}

function applyCustomUserMods(settings: ExtensionSettings): void {
  const existingStyle = document.getElementById('cf-user-custom-css') as HTMLStyleElement | null;
  if (!settings.enableCustomUserMods || !settings.customUserCss?.trim()) {
    if (existingStyle) {
      existingStyle.textContent = '';
    }
    return;
  }

  let styleEl = existingStyle;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'cf-user-custom-css';
    styleEl.setAttribute('data-testid', 'cf-user-custom-css');
    (document.head || document.documentElement).appendChild(styleEl);
  }
  if (styleEl.textContent !== settings.customUserCss) {
    styleEl.textContent = settings.customUserCss;
  }

  if (USER_CUSTOM_DOM_MODS.length > 0) {
    const meta = resolveRepoMetadata();
    for (const mod of USER_CUSTOM_DOM_MODS) {
      try {
        mod.run(meta ? { owner: meta.owner, repo: meta.repo, branch: meta.branch } : null);
      } catch {
        // Isolate user-contributed custom DOM mod errors
      }
    }
  }
}

function isRepoFrontPage(): boolean {
  const pathParts = window.location.pathname.split('/').filter(Boolean);
  if (pathParts.length < 2) return false;
  if (isInTreeView()) return false;
  if (pathParts.length === 2) return true;
  if (pathParts[2] === 'tree') {
    return Boolean(
      document.querySelector('article.markdown-body, #readme, [data-testid="readme"]') ||
        findRootFilesTable()
    );
  }
  return false;
}

let lastCleanedReadmeHref = '';

/**
 * Merged into Prioritize README at Top (adapted from Refined GitHub's `clean-readme-url`):
 * Removes the redundant `?tab=readme-ov-file` query parameter from repository front-page URLs.
 */
function cleanReadmeFrontPageUrl(): void {
  if (!currentSettings.prioritizeReadme || !isRepoFrontPage()) return;
  if (window.location.href === lastCleanedReadmeHref) return;
  try {
    const parsed = new URL(window.location.href);
    if (parsed.searchParams.get('tab') !== 'readme-ov-file') return;
    parsed.searchParams.delete('tab');
    const cleaned = parsed.href;
    lastCleanedReadmeHref = cleaned;
    window.history.replaceState(window.history.state, '', cleaned);
  } catch {
    // Ignore malformed URLs
  }
}

/**
 * Adapted from Refined GitHub's `clean-repo-sidebar`:
 * Strictly scoped to the repo front page. Non-destructively tags redundant sidebar clutter
 * (About -> Readme anchor link, empty description placeholders, empty Releases/Packages sections,
 * "+ N more" links, and Code of Conduct links) while preserving user's Releases/About/Languages priority.
 */
function enhanceRepoSidebarClutter(): void {
  if (!isRepoFrontPage()) return;

  const sidebarRoot =
    document.querySelector<HTMLElement>('[data-cf-sidebar-grid="true"]') ||
    document.querySelector<HTMLElement>('[class*="PageLayout-Pane"] .BorderGrid') ||
    document.querySelector<HTMLElement>('[class*="PageLayout-Pane"]') ||
    document.querySelector<HTMLElement>('.Layout-sidebar');
  if (!sidebarRoot) return;

  // 1. Redundant "Readme" link inside About section (already on the repo front page with README hoisted)
  sidebarRoot
    .querySelectorAll<HTMLElement>('a[href="#readme-ov-file"], a[href$="#readme"]')
    .forEach((link) => {
      const container = link.closest<HTMLElement>('.mt-2, div, li') || link;
      if (container !== sidebarRoot && !container.querySelector('h2, p')) {
        container.setAttribute('data-cf-sidebar-clutter', 'true');
      } else {
        link.setAttribute('data-cf-sidebar-clutter', 'true');
      }
    });

  // 2. Empty "No description, website, or topics provided." placeholder when user cannot edit metadata
  const hasEditControls = Boolean(
    sidebarRoot.querySelector('[aria-label="Edit repository metadata"], summary[aria-label*="Edit"]')
  );
  if (!hasEditControls) {
    sidebarRoot
      .querySelectorAll<HTMLElement>('[class*="noDescription"], .f4.my-3.color-fg-muted.text-italic')
      .forEach((el) => el.setAttribute('data-cf-sidebar-clutter', 'true'));
  }

  // 3. Hide completely empty Releases / Packages sections (never hides Releases when tags/releases exist)
  const sections = sidebarRoot.querySelectorAll<HTMLElement>(
    '[class*="sidebarSection"], .BorderGrid-row, .BorderGrid-cell'
  );
  sections.forEach((section) => {
    const heading = section.querySelector<HTMLElement>('h2');
    if (!heading) return;
    const hText = (heading.textContent || '').trim().toLowerCase();
    if (hText.startsWith('releases')) {
      const hasReleases = Boolean(
        section.querySelector('.octicon-tag, .octicon-release, a[href*="/releases/tag/"], a[href*="releases/new"]')
      );
      if (!hasReleases) {
        section.setAttribute('data-cf-sidebar-clutter', 'true');
      } else {
        // Hide redundant "+ N releases" link (heading already links to /releases with total count)
        section.querySelectorAll<HTMLElement>('a[href$="/releases"]').forEach((link) => {
          if (link.closest('h2, h3')) return;
          if (/^\+\s*[\d,]+/.test((link.textContent || '').trim())) {
            const container = link.closest<HTMLElement>('.mt-3, .mt-2, div') || link;
            if (container !== section && !container.querySelector('h2, [data-cf-release-card="true"]')) {
              container.setAttribute('data-cf-sidebar-clutter', 'true');
            } else {
              link.setAttribute('data-cf-sidebar-clutter', 'true');
            }
          }
        });
      }
    } else if (hText.startsWith('packages')) {
      const hasPackages = Boolean(
        section.querySelector('a[href*="/packages/"], a[href*="packages/new"]')
      );
      if (!hasPackages) {
        section.setAttribute('data-cf-sidebar-clutter', 'true');
      }
    }
  });
}

/**
 * Adapted from Refined GitHub's `parse-backticks`:
 * Renders inline `backtick` code tokens cleanly inside the repo About description and Releases title.
 */
function parseBackticksInElement(el: HTMLElement): void {
  if (el.getAttribute('data-cf-backticks-parsed') === 'true') return;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let node: Node | null;
  while ((node = walker.nextNode())) {
    if (
      node.nodeValue &&
      node.nodeValue.includes('`') &&
      !node.parentElement?.closest('code, pre, script, style, a[href*="/releases/new"]')
    ) {
      textNodes.push(node as Text);
    }
  }
  for (const textNode of textNodes) {
    const raw = textNode.nodeValue || '';
    const parts = raw.split(/(`[^`\n]+`)/g);
    if (parts.length <= 1) continue;
    const frag = document.createDocumentFragment();
    for (const part of parts) {
      if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) {
        const code = document.createElement('code');
        code.className = 'cf-inline-backtick';
        code.textContent = part.slice(1, -1);
        frag.appendChild(code);
      } else if (part) {
        frag.appendChild(document.createTextNode(part));
      }
    }
    textNode.parentNode?.replaceChild(frag, textNode);
  }
  el.setAttribute('data-cf-backticks-parsed', 'true');
}

function parseBackticksInFrontPage(): void {
  if (!isRepoFrontPage()) return;
  if (!currentSettings.prioritizeReleases && !currentSettings.cleanRepoSidebar) return;
  document
    .querySelectorAll<HTMLElement>(
      '[data-cf-about-section="true"] p, [data-cf-releases-section="true"] a[href*="/releases/tag/"] span, .BorderGrid-cell p.f4'
    )
    .forEach((el) => parseBackticksInElement(el));
}

/**
 * Adapted from Refined GitHub's `repo-avatars`:
 * Shows the owner/organization avatar beside the owner name in the repository front-page header.
 */
function injectRepoHeaderOwnerAvatar(): void {
  if (!isRepoFrontPage()) return;
  const meta = resolveRepoMetadata();
  if (!meta) return;

  const ownerLink =
    document.querySelector<HTMLElement>(
      `#repository-container-header a[rel="author"], nav[data-component="Breadcrumbs"] a[href="/${meta.owner}"]`
    ) ||
    document.querySelector<HTMLElement>(
      `[itemprop="author"] a[href="/${meta.owner}"]`
    );
  if (!ownerLink || ownerLink.querySelector('.cf-repo-owner-avatar')) return;

  const img = document.createElement('img');
  img.className = 'cf-repo-owner-avatar';
  img.src = `https://github.com/${encodeURIComponent(meta.owner)}.png?size=32`;
  img.width = 16;
  img.height = 16;
  img.alt = `@${meta.owner}`;
  img.setAttribute('data-testid', 'cf-repo-owner-avatar');
  ownerLink.prepend(img);
}

/**
 * Merged into Sticky Headers & Sidebar (adapted from Refined GitHub's `sticky-sidebar`):
 * Enables sticky positioning on the repo front-page sidebar only when it fits in the viewport,
 * preserving `alignLanguagesWithFileBrowser` on tall sidebars.
 */
function updateStickySidebarEligibility(): void {
  const pane =
    document.querySelector<HTMLElement>('[class*="PageLayout-Pane"]') ||
    document.querySelector<HTMLElement>('.Layout-sidebar');
  if (!pane) return;

  if (!isRepoFrontPage() || !currentSettings.stickyFileHeader) {
    pane.removeAttribute('data-cf-sticky-sidebar-fits');
    return;
  }

  const fitsViewport = pane.scrollHeight > 0 && pane.scrollHeight <= window.innerHeight - 64;
  pane.setAttribute('data-cf-sticky-sidebar-fits', String(fitsViewport));
}

function tagBotTimelineItems(): void {
  const items = document.querySelectorAll<HTMLElement>(
    '.TimelineItem:not([data-bot-comment="true"])'
  );
  for (const item of items) {
    const hasBotLabel = Array.from(
      item.querySelectorAll<HTMLElement>('.Label, [data-testid="bot-label"]')
    ).some((label) => (label.textContent || '').trim().toLowerCase() === 'bot');
    const hasBotAuthor = Boolean(
      item.querySelector('a.author[href*="[bot]"], a.author[href*="%5Bbot%5D"], a[href^="/apps/"]')
    );
    if (hasBotLabel || hasBotAuthor) {
      item.setAttribute('data-bot-comment', 'true');
    }
  }
}

/* ============================================================================
 * Floating Issue / PR Comment Composer (In-Place Fixed Styling — React Safe)
 * ============================================================================ */

type FloatingComposerState = 'disabled' | 'floating' | 'minimized' | 'docked';

const FLOATING_BAR_HEIGHT = 36;
const FLOATING_MARGIN = 16;

interface FloatingComposerController {
  mode: FloatingComposerState;
  pathname: string;
  x: number;
  y: number;
  width: number;
  height: number;
  hasCustomPosition: boolean;
  composerEl: HTMLElement | null;
  barEl: HTMLElement | null;
  fabEl: HTMLButtonElement | null;
  lastSelectionText: string;
  resizeObserver: ResizeObserver | null;
  selectionListenerBound: boolean;
}

const floatingCtrl: FloatingComposerController = {
  mode: 'disabled',
  pathname: '',
  x: 0,
  y: 0,
  width: 520,
  height: 270,
  hasCustomPosition: false,
  composerEl: null,
  barEl: null,
  fabEl: null,
  lastSelectionText: '',
  resizeObserver: null,
  selectionListenerBound: false,
};

function isIssueOrPrPagePath(pathname: string): boolean {
  const clean = (pathname || '').split('?')[0].split('#')[0];
  return /^\/[^/]+\/[^/]+\/(?:issues|pull)\/\d+\/?$/.test(clean);
}

function clampFloatingCoords(
  x: number,
  y: number,
  width: number,
  height: number
): { x: number; y: number } {
  const vw = Math.max(320, window.innerWidth || 1280);
  const vh = Math.max(320, window.innerHeight || 800);
  const minX = FLOATING_MARGIN;
  const maxX = Math.max(minX, vw - width - FLOATING_MARGIN);
  const minY = FLOATING_MARGIN + FLOATING_BAR_HEIGHT;
  const maxY = Math.max(minY, vh - height - FLOATING_MARGIN);
  return {
    x: Math.round(Math.min(maxX, Math.max(minX, Number.isFinite(x) ? x : maxX))),
    y: Math.round(Math.min(maxY, Math.max(minY, Number.isFinite(y) ? y : maxY))),
  };
}

function computeDefaultFloatingGeometry(measuredHeight?: number): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  const vw = Math.max(320, window.innerWidth || 1280);
  const vh = Math.max(320, window.innerHeight || 800);
  const availW = Math.max(260, vw - FLOATING_MARGIN * 2);
  const width = Math.round(
    Math.min(560, Math.max(Math.min(300, availW), Math.min(availW, Math.round(vw * 0.44))))
  );
  const maxH = Math.max(160, vh - FLOATING_BAR_HEIGHT - FLOATING_MARGIN * 2);
  const height = Math.round(Math.min(Math.max(180, measuredHeight || 270), maxH));
  const clamped = clampFloatingCoords(
    vw - width - FLOATING_MARGIN,
    vh - height - FLOATING_MARGIN,
    width,
    height
  );
  return { x: clamped.x, y: clamped.y, width, height };
}

function formatQuoteForTextarea(selectedText: string, existingDraft: string): string {
  const normalized = (selectedText || '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) return existingDraft || '';
  const quoted = normalized
    .split('\n')
    .map((line) => (line.trim().length > 0 ? `> ${line}` : '>'))
    .join('\n');
  const current = existingDraft || '';
  if (!current.trim()) return `${quoted}\n\n`;
  const sep = current.endsWith('\n\n') ? '' : current.endsWith('\n') ? '\n' : '\n\n';
  return `${current}${sep}${quoted}\n\n`;
}

function findComposerTextarea(composer: HTMLElement): HTMLTextAreaElement | null {
  return (
    composer.querySelector<HTMLTextAreaElement>('textarea#new_comment_field') ||
    composer.querySelector<HTMLTextAreaElement>(
      'textarea[placeholder*="comment" i], textarea[aria-label*="comment" i], textarea[aria-label*="Markdown" i]'
    ) ||
    composer.querySelector<HTMLTextAreaElement>('textarea')
  );
}

function setTextareaValueReactSafe(textarea: HTMLTextAreaElement, nextValue: string): void {
  const proto = window.HTMLTextAreaElement?.prototype;
  const descriptor = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
  if (descriptor && typeof descriptor.set === 'function') {
    descriptor.set.call(textarea, nextValue);
  } else {
    textarea.value = nextValue;
  }
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  textarea.dispatchEvent(new Event('change', { bubbles: true }));
  textarea.focus();
  try {
    textarea.setSelectionRange(nextValue.length, nextValue.length);
  } catch {
    // Ignore selection errors on hidden/detached textareas
  }
  textarea.scrollTop = textarea.scrollHeight;
}

function findIssueCommentComposer(): HTMLElement | null {
  const directSelectors = [
    '[data-testid="comment-composer"]',
    '[data-testid="issue-comment-composer"]',
    '#issue-comment-box',
    '.timeline-new-comment',
  ];
  for (const sel of directSelectors) {
    const found = document.querySelector<HTMLElement>(sel);
    if (found && findComposerTextarea(found)) {
      return found;
    }
  }

  // Fallback for React Issues CSS Module wrappers: locate the bottom new-comment textarea
  const textareas = Array.from(document.querySelectorAll<HTMLTextAreaElement>('textarea'));
  const candidate = textareas.reverse().find((ta) => {
    if (ta.id === 'customUserCss') return false;
    if (
      ta.closest(
        '.js-comment-update, [data-testid="issue-body"], [data-testid="comment-body"], [data-cf-floating-chrome="true"]'
      )
    ) {
      return false;
    }
    const label = `${ta.placeholder || ''} ${ta.getAttribute('aria-label') || ''} ${ta.name || ''}`.toLowerCase();
    return (
      ta.id === 'new_comment_field' ||
      label.includes('comment') ||
      label.includes('markdown') ||
      label.includes('reply')
    );
  });

  if (!candidate) return null;

  let cur: HTMLElement | null = candidate.parentElement;
  let best: HTMLElement | null = null;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    const tag = cur.tagName.toLowerCase();
    if (
      tag === 'main' ||
      cur.id === 'issue-timeline' ||
      cur.getAttribute('data-testid') === 'issue-viewer-comments-container' ||
      cur.getAttribute('data-testid') === 'issue-viewer-issue-container'
    ) {
      break;
    }
    const cls = typeof cur.className === 'string' ? cur.className : '';
    const hasSubmitBtn = Boolean(
      cur.querySelector('button[type="submit"], button[data-variant="primary"], button.btn-primary')
    );
    if (
      /CommentComposer|IssueCommentComposer|new-comment/i.test(cls) ||
      (hasSubmitBtn && (tag === 'form' || tag === 'section' || cur.querySelectorAll('textarea').length === 1))
    ) {
      best = cur;
      if (/CommentComposer|IssueCommentComposer|new-comment/i.test(cls) || tag === 'form') {
        break;
      }
    }
    cur = cur.parentElement;
  }

  return best || candidate.closest<HTMLElement>('form') || candidate.parentElement;
}

function updateFloatingComposerDom(): void {
  const root = document.documentElement;
  if (root) {
    root.setAttribute('data-cf-floating-mode', floatingCtrl.mode);
  }

  const composer = floatingCtrl.composerEl;
  if (composer && composer.isConnected) {
    if (floatingCtrl.mode === 'disabled') {
      composer.removeAttribute('data-cf-floating-composer');
      composer.removeAttribute('data-cf-floating-state');
    } else {
      composer.setAttribute('data-cf-floating-composer', 'true');
      composer.setAttribute('data-cf-floating-state', floatingCtrl.mode);
    }
  }

  if (root) {
    if (floatingCtrl.mode === 'floating') {
      root.style.setProperty('--cf-fc-left', `${floatingCtrl.x}px`);
      root.style.setProperty('--cf-fc-top', `${floatingCtrl.y}px`);
      root.style.setProperty('--cf-fc-width', `${floatingCtrl.width}px`);
      root.style.setProperty('--cf-fc-bar-top', `${floatingCtrl.y - FLOATING_BAR_HEIGHT}px`);
    } else {
      root.style.removeProperty('--cf-fc-left');
      root.style.removeProperty('--cf-fc-top');
      root.style.removeProperty('--cf-fc-width');
      root.style.removeProperty('--cf-fc-bar-top');
    }
  }

  if (floatingCtrl.barEl) {
    floatingCtrl.barEl.setAttribute('data-cf-floating-visible', String(floatingCtrl.mode === 'floating'));
  }

  if (floatingCtrl.fabEl) {
    const showFab = floatingCtrl.mode === 'minimized' || floatingCtrl.mode === 'docked';
    floatingCtrl.fabEl.setAttribute('data-cf-floating-visible', String(showFab));
    if (showFab) {
      const ta = composer ? findComposerTextarea(composer) : null;
      const hasDraft = Boolean(ta && ta.value.trim().length > 0);
      const labelSpan = floatingCtrl.fabEl.querySelector<HTMLElement>('.cf-floating-fab-label');
      if (labelSpan) {
        if (floatingCtrl.mode === 'minimized') {
          labelSpan.textContent = hasDraft ? 'Resume reply' : 'Reply';
        } else {
          labelSpan.textContent = hasDraft ? 'Float draft' : 'Float reply';
        }
      }
      floatingCtrl.fabEl.setAttribute(
        'aria-label',
        floatingCtrl.mode === 'minimized' ? 'Restore floating comment box' : 'Float comment box while scrolling'
      );
    }
  }
}

function syncFloatingComposerGeometry(): void {
  if (floatingCtrl.mode !== 'floating') return;
  const composer = floatingCtrl.composerEl;
  const measuredHeight =
    composer && composer.isConnected
      ? Math.min(Math.max(180, composer.getBoundingClientRect().height || 270), Math.max(200, (window.innerHeight || 800) - 96))
      : floatingCtrl.height;

  const def = computeDefaultFloatingGeometry(measuredHeight);
  floatingCtrl.width = def.width;
  floatingCtrl.height = def.height;

  if (!floatingCtrl.hasCustomPosition) {
    floatingCtrl.x = def.x;
    floatingCtrl.y = def.y;
  } else {
    const clamped = clampFloatingCoords(floatingCtrl.x, floatingCtrl.y, floatingCtrl.width, floatingCtrl.height);
    floatingCtrl.x = clamped.x;
    floatingCtrl.y = clamped.y;
  }
  updateFloatingComposerDom();
}

function setFloatingComposerMode(nextMode: FloatingComposerState): void {
  floatingCtrl.mode = nextMode;
  if (nextMode === 'floating') {
    const def = computeDefaultFloatingGeometry(floatingCtrl.height);
    floatingCtrl.width = def.width;
    floatingCtrl.height = def.height;
    if (!floatingCtrl.hasCustomPosition) {
      floatingCtrl.x = def.x;
      floatingCtrl.y = def.y;
    } else {
      const clamped = clampFloatingCoords(floatingCtrl.x, floatingCtrl.y, floatingCtrl.width, floatingCtrl.height);
      floatingCtrl.x = clamped.x;
      floatingCtrl.y = clamped.y;
    }
  }
  updateFloatingComposerDom();
  if (nextMode === 'floating') {
    requestAnimationFrame(() => syncFloatingComposerGeometry());
  }
}

function ensureFloatingChromeMounted(): void {
  if (!document.body) return;

  if (!floatingCtrl.selectionListenerBound) {
    floatingCtrl.selectionListenerBound = true;
    document.addEventListener('selectionchange', () => {
      const sel = window.getSelection();
      const text = sel ? sel.toString().trim() : '';
      if (!text) return;
      const anchorEl =
        sel?.anchorNode instanceof Element ? sel.anchorNode : sel?.anchorNode?.parentElement;
      if (
        anchorEl &&
        floatingCtrl.composerEl &&
        floatingCtrl.composerEl.contains(anchorEl)
      ) {
        return;
      }
      floatingCtrl.lastSelectionText = text;
    });
  }

  if (!floatingCtrl.barEl || !floatingCtrl.barEl.isConnected) {
    const bar = document.createElement('div');
    bar.className = 'cf-floating-composer-bar';
    bar.setAttribute('data-cf-floating-chrome', 'true');
    bar.setAttribute('data-testid', 'cf-floating-composer-bar');
    bar.setAttribute('data-cf-floating-visible', 'false');

    const handle = document.createElement('div');
    handle.className = 'cf-floating-drag-handle';
    handle.setAttribute('data-testid', 'cf-floating-drag-handle');
    handle.title = 'Drag to position near any question (double-click to reset)';
    handle.innerHTML =
      '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M10 13a1 1 0 1 1 0-2 1 1 0 0 1 0 2Zm0-4a1 1 0 1 1 0-2 1 1 0 0 1 0 2Zm-4 4a1 1 0 1 1 0-2 1 1 0 0 1 0 2Zm5-9a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM7 8a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM6 5a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z"></path></svg>' +
      '<span>Comment Draft</span>';

    let dragging = false;
    let startPointerX = 0;
    let startPointerY = 0;
    let startBoxX = 0;
    let startBoxY = 0;

    handle.addEventListener('pointerdown', (e: PointerEvent) => {
      if (e.button !== 0) return;
      dragging = true;
      startPointerX = e.clientX;
      startPointerY = e.clientY;
      startBoxX = floatingCtrl.x;
      startBoxY = floatingCtrl.y;
      bar.setAttribute('data-dragging', 'true');
      try {
        handle.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable
      }
      e.preventDefault();
    });

    handle.addEventListener('pointermove', (e: PointerEvent) => {
      if (!dragging) return;
      const nextX = startBoxX + (e.clientX - startPointerX);
      const nextY = startBoxY + (e.clientY - startPointerY);
      const clamped = clampFloatingCoords(nextX, nextY, floatingCtrl.width, floatingCtrl.height);
      floatingCtrl.x = clamped.x;
      floatingCtrl.y = clamped.y;
      floatingCtrl.hasCustomPosition = true;
      updateFloatingComposerDom();
    });

    const endDrag = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      bar.removeAttribute('data-dragging');
      try {
        handle.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    };
    handle.addEventListener('pointerup', endDrag);
    handle.addEventListener('pointercancel', endDrag);

    handle.addEventListener('dblclick', () => {
      floatingCtrl.hasCustomPosition = false;
      syncFloatingComposerGeometry();
    });

    const actions = document.createElement('div');
    actions.className = 'cf-floating-bar-actions';

    const quoteBtn = document.createElement('button');
    quoteBtn.type = 'button';
    quoteBtn.className = 'cf-floating-bar-btn';
    quoteBtn.setAttribute('data-testid', 'cf-floating-quote-btn');
    quoteBtn.setAttribute('aria-label', 'Quote selected text');
    quoteBtn.title = 'Insert highlighted issue text as a Markdown quote';
    quoteBtn.textContent = 'Quote';
    quoteBtn.addEventListener('pointerdown', (e) => {
      // Prevent mousedown from clearing the user's highlighted selection on the issue text
      e.preventDefault();
    });
    quoteBtn.addEventListener('click', () => {
      const composer = floatingCtrl.composerEl;
      const ta = composer ? findComposerTextarea(composer) : null;
      if (!ta) return;
      const liveSel = window.getSelection()?.toString().trim() || '';
      const toQuote = liveSel || floatingCtrl.lastSelectionText;
      if (!toQuote) {
        ta.focus();
        return;
      }
      const nextVal = formatQuoteForTextarea(toQuote, ta.value);
      setTextareaValueReactSafe(ta, nextVal);
      floatingCtrl.lastSelectionText = '';
    });

    const dockBtn = document.createElement('button');
    dockBtn.type = 'button';
    dockBtn.className = 'cf-floating-bar-btn';
    dockBtn.setAttribute('data-testid', 'cf-floating-dock-btn');
    dockBtn.setAttribute('aria-label', 'Dock comment box to bottom');
    dockBtn.title = 'Return comment box to bottom of issue';
    dockBtn.textContent = 'Dock';
    dockBtn.addEventListener('click', () => {
      setFloatingComposerMode('docked');
    });

    const minBtn = document.createElement('button');
    minBtn.type = 'button';
    minBtn.className = 'cf-floating-bar-btn cf-floating-bar-btn-icon';
    minBtn.setAttribute('data-testid', 'cf-floating-minimize-btn');
    minBtn.setAttribute('aria-label', 'Minimize comment box');
    minBtn.title = 'Minimize comment box';
    minBtn.textContent = '–';
    minBtn.addEventListener('click', () => {
      setFloatingComposerMode('minimized');
    });

    actions.appendChild(quoteBtn);
    actions.appendChild(dockBtn);
    actions.appendChild(minBtn);
    bar.appendChild(handle);
    bar.appendChild(actions);
    document.body.appendChild(bar);
    floatingCtrl.barEl = bar;
  }

  if (!floatingCtrl.fabEl || !floatingCtrl.fabEl.isConnected) {
    const fab = document.createElement('button');
    fab.type = 'button';
    fab.className = 'cf-floating-composer-fab';
    fab.setAttribute('data-cf-floating-chrome', 'true');
    fab.setAttribute('data-testid', 'cf-floating-composer-fab');
    fab.setAttribute('data-cf-floating-visible', 'false');
    fab.innerHTML =
      '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M1 2.75C1 1.784 1.784 1 2.75 1h10.5c.966 0 1.75.784 1.75 1.75v7.5A1.75 1.75 0 0 1 13.25 12H9.06l-2.573 2.573A1.458 1.458 0 0 1 4 13.543V12H2.75A1.75 1.75 0 0 1 1 10.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h2a.75.75 0 0 1 .75.75v2.19l2.72-2.72a.749.749 0 0 1 .53-.22h4.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z"></path></svg>' +
      '<span class="cf-floating-fab-label">Reply</span>';
    fab.addEventListener('click', () => {
      setFloatingComposerMode('floating');
      const ta = floatingCtrl.composerEl ? findComposerTextarea(floatingCtrl.composerEl) : null;
      ta?.focus();
    });
    document.body.appendChild(fab);
    floatingCtrl.fabEl = fab;
  }
}

function teardownFloatingComposer(): void {
  if (floatingCtrl.composerEl) {
    floatingCtrl.composerEl.removeAttribute('data-cf-floating-composer');
    floatingCtrl.composerEl.removeAttribute('data-cf-floating-state');
  }
  floatingCtrl.resizeObserver?.disconnect();
  floatingCtrl.resizeObserver = null;
  floatingCtrl.composerEl = null;
  floatingCtrl.hasCustomPosition = false;
  floatingCtrl.mode = 'disabled';
  updateFloatingComposerDom();
}

function enhanceFloatingCommentComposer(): void {
  const pathname = window.location.pathname;
  const available = Boolean(currentSettings.floatingCommentBox) && isIssueOrPrPagePath(pathname);

  if (!available) {
    if (floatingCtrl.mode !== 'disabled' || floatingCtrl.composerEl) {
      teardownFloatingComposer();
    } else if (document.documentElement) {
      document.documentElement.setAttribute('data-cf-floating-mode', 'disabled');
    }
    return;
  }

  // Reset position & mode when navigating to a different issue/PR
  if (floatingCtrl.pathname !== pathname) {
    floatingCtrl.pathname = pathname;
    floatingCtrl.hasCustomPosition = false;
    floatingCtrl.mode = 'disabled';
    if (floatingCtrl.composerEl) {
      floatingCtrl.composerEl.removeAttribute('data-cf-floating-composer');
      floatingCtrl.composerEl.removeAttribute('data-cf-floating-state');
      floatingCtrl.composerEl = null;
    }
  }

  const composer = findIssueCommentComposer();
  if (!composer) return;

  ensureFloatingChromeMounted();

  if (floatingCtrl.composerEl !== composer) {
    if (floatingCtrl.composerEl) {
      floatingCtrl.composerEl.removeAttribute('data-cf-floating-composer');
      floatingCtrl.composerEl.removeAttribute('data-cf-floating-state');
    }
    floatingCtrl.composerEl = composer;

    if (typeof ResizeObserver !== 'undefined') {
      floatingCtrl.resizeObserver?.disconnect();
      floatingCtrl.resizeObserver = new ResizeObserver(() => {
        if (floatingCtrl.mode === 'floating') {
          syncFloatingComposerGeometry();
        }
      });
      floatingCtrl.resizeObserver.observe(composer);
    }
  }

  if (floatingCtrl.mode === 'disabled') {
    setFloatingComposerMode('floating');
  } else {
    updateFloatingComposerDom();
  }
}

function runDomPass(): void {
  applyRootAttributes(currentSettings);
  if (document.documentElement) {
    document.documentElement.setAttribute('data-cf-repo-frontpage', String(isRepoFrontPage()));
  }
  cleanReadmeFrontPageUrl();
  tagReadmeAndFileBranches();
  enhanceJumpToFilesButton();
  enhanceReleasesSection();
  enhanceRepoSidebarClutter();
  parseBackticksInFrontPage();
  injectRepoHeaderOwnerAvatar();
  replaceForkSubmenuCreateWithForksList();
  moveGreenCodeButtonBesideStar();
  enhanceCodeDropdownAgents();
  enhanceStackedLanguages();
  mountMillerColumnsBrowser();
  moveFileControlsIntoFileBrowser();
  alignLanguagesWithFileBrowser(currentSettings);
  updateStickySidebarEligibility();
  tagBotTimelineItems();
  enhanceFloatingCommentComposer();
  applyCustomUserMods(currentSettings);
}

function initExtension(): void {
  applyRootAttributes(currentSettings);

  const chromeObj = (
    globalThis as unknown as {
      chrome?: {
        storage?: {
          sync?: {
            get: (
              defaults: ExtensionSettings,
              cb: (res: ExtensionSettings) => void
            ) => void;
          };
          onChanged?: { addListener: (cb: () => void) => void };
        };
      };
    }
  ).chrome;

  if (chromeObj?.storage?.sync) {
    chromeObj.storage.sync.get(DEFAULT_SETTINGS, (stored: ExtensionSettings) => {
      currentSettings = { ...DEFAULT_SETTINGS, ...stored };
      applyRootAttributes(currentSettings);
      if (document.readyState !== 'loading') {
        runDomPass();
      }
    });

    chromeObj.storage.onChanged?.addListener(() => {
      chromeObj.storage?.sync?.get(DEFAULT_SETTINGS, (updated: ExtensionSettings) => {
        currentSettings = { ...DEFAULT_SETTINGS, ...updated };
        applyRootAttributes(currentSettings);
        runDomPass();
      });
    });
  }

  if (document.readyState !== 'loading') {
    runDomPass();
  } else {
    document.addEventListener('DOMContentLoaded', runDomPass, { once: true });
  }

  window.addEventListener('load', () => {
    runDomPass();
    alignLanguagesWithFileBrowser(currentSettings);
    syncFloatingComposerGeometry();
  });
  window.addEventListener('resize', () => {
    alignLanguagesWithFileBrowser(currentSettings);
    updateStickySidebarEligibility();
    syncFloatingComposerGeometry();
    renderVirtualFileSlice(false);
  });
  const handleNavigationPass = () => {
    closeFilePreviewModal();
    closeFallbackCodePopover();
    runDomPass();
  };
  window.addEventListener('popstate', handleNavigationPass);
  document.addEventListener('turbo:load', handleNavigationPass);
  document.addEventListener('turbo:render', handleNavigationPass);
  document.addEventListener('soft-nav:end', handleNavigationPass);
  document.addEventListener('pjax:end', handleNavigationPass);

  let rafPending = false;
  const observer = new MutationObserver(() => {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      runDomPass();
    });
  });

  observer.observe(document, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['open', 'aria-expanded', 'class'],
  });
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  initExtension();
}


