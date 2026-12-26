/**
 * Pure decoupled logic for GitHub UI Mods extension and simulator:
 * - Miller column path traversal & file lookup
 * - Stacked language bar & tabular percentage formatting
 * - Manifest V3 compliance validation & CSS generation
 * - Pure in-browser PKZIP archive builder for 1-click unpacked extension download
 */

export interface FileNode {
  name: string;
  path: string;
  type: 'dir' | 'file';
  size?: string;
  lastCommitMsg: string;
  lastCommitAge: string;
  content?: string;
  language?: string;
  children?: FileNode[];
}

export interface LanguageStat {
  name: string;
  bytes: number;
  color: string;
}

export interface FormattedLanguageStat {
  name: string;
  bytes: number;
  color: string;
  percentage: number;
  formattedPercentage: string;
}

export const DEFAULT_CUSTOM_USER_CSS = `/* Add your own custom GitHub UI CSS rules here (synced via chrome.storage.sync) */
.cf-miller-item[aria-selected="true"] {
  box-shadow: inset 2px 0 0 #38bdf8;
}`;

export interface ExtensionConfig {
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

export const DEFAULT_EXTENSION_CONFIG: ExtensionConfig = {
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

export interface MillerColumnLevel {
  depth: number;
  parentPath: string;
  selectedPath: string | null;
  items: FileNode[];
}

export interface MillerResolution {
  columns: MillerColumnLevel[];
  activeFile: FileNode | null;
  breadcrumbs: string[];
}

/**
 * Sorts folders before files, then alphabetically.
 */
export function sortFileNodes(nodes: FileNode[]): FileNode[] {
  return [...nodes].sort((a, b) => {
    if (a.type !== b.type) {
      return a.type === 'dir' ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });
}

/**
 * Resolves the Miller columns state for a given file tree and selected path array.
 * Returns each active column level and the currently inspected leaf file (if selected).
 */
export function resolveMillerColumns(
  rootNodes: FileNode[],
  selectedPath: string
): MillerResolution {
  const segments = selectedPath
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);

  const columns: MillerColumnLevel[] = [];
  let currentItems = sortFileNodes(rootNodes);
  let activeFile: FileNode | null = null;
  let accumulatedPath = '';

  // Always push root column (depth 0)
  const firstSegment = segments[0] ?? null;
  const firstSelectedFull = firstSegment ? firstSegment : null;

  columns.push({
    depth: 0,
    parentPath: '',
    selectedPath: firstSelectedFull,
    items: currentItems,
  });

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    accumulatedPath = accumulatedPath ? `${accumulatedPath}/${seg}` : seg;
    const matched = currentItems.find(
      (item) => item.name === seg || item.path === accumulatedPath
    );

    if (!matched) {
      break;
    }

    if (matched.type === 'file') {
      activeFile = matched;
      break;
    }

    if (matched.type === 'dir' && matched.children) {
      const sortedChildren = sortFileNodes(matched.children);
      const nextSeg = segments[i + 1] ?? null;
      const nextSelectedPath = nextSeg ? `${accumulatedPath}/${nextSeg}` : null;

      columns.push({
        depth: i + 1,
        parentPath: accumulatedPath,
        selectedPath: nextSelectedPath,
        items: sortedChildren,
      });

      currentItems = sortedChildren;
    }
  }

  return {
    columns,
    activeFile,
    breadcrumbs: segments,
  };
}

/**
 * Converts raw language byte counts into a sorted, vertical stacked language list
 * with exact tabular percentages summing to 100.0%.
 */
export function formatStackedLanguages(
  stats: LanguageStat[]
): FormattedLanguageStat[] {
  const totalBytes = stats.reduce((sum, item) => sum + Math.max(0, item.bytes), 0);
  if (totalBytes <= 0 || stats.length === 0) {
    return [];
  }

  const sorted = [...stats].sort((a, b) => b.bytes - a.bytes);
  return sorted.map((item) => {
    const rawPct = (Math.max(0, item.bytes) / totalBytes) * 100;
    const rounded = Math.round(rawPct * 10) / 10;
    return {
      name: item.name,
      bytes: item.bytes,
      color: item.color,
      percentage: rounded,
      formattedPercentage: `${rounded.toFixed(1)}%`,
    };
  });
}

/**
 * Computes the DOM section order for the repository main column.
 * When `prioritizeReadme` is enabled, README comes first before the file browser.
 */
export function getRepositorySectionOrder(
  config: ExtensionConfig
): Array<'readme' | 'files'> {
  return config.prioritizeReadme ? ['readme', 'files'] : ['files', 'readme'];
}

/**
 * Strips the redundant `?tab=readme-ov-file` query parameter from repository front-page URLs
 * while preserving all other query parameters and hash fragments.
 * (Merged into Prioritize README at Top; adapted from Refined GitHub's `clean-readme-url`.)
 */
export function cleanReadmeUrl(urlString: string): string {
  try {
    const parsed = new URL(urlString);
    if (parsed.searchParams.get('tab') !== 'readme-ov-file') {
      return urlString;
    }
    parsed.searchParams.delete('tab');
    return parsed.href;
  } catch {
    return urlString;
  }
}

export interface InlineBacktickSegment {
  type: 'text' | 'code';
  value: string;
}

/**
 * Splits plain text containing inline `code` backtick spans into explicit typed segments
 * for safe rendering in repository About descriptions and Release titles.
 * (Adapted from Refined GitHub's `parse-backticks`.)
 */
export function parseInlineBackticks(text: string): InlineBacktickSegment[] {
  if (!text) return [];
  const parts = text.split(/(`[^`\n]+`)/g);
  const segments: InlineBacktickSegment[] = [];
  for (const part of parts) {
    if (!part) continue;
    if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) {
      segments.push({ type: 'code', value: part.slice(1, -1) });
    } else {
      segments.push({ type: 'text', value: part });
    }
  }
  return segments;
}

export interface ReleaseCompareTarget {
  ref: string;
  displayTarget: string;
  isCommitSha: boolean;
}

/**
 * Resolves a safe compare target ref for the Releases section.
 * Rejects 7–40 character hex commit SHAs (which clip and confuse users) and whitespace,
 * falling back cleanly to GitHub's `HEAD` (default branch).
 */
export function resolveReleaseCompareRef(
  branch: string | null | undefined
): ReleaseCompareTarget {
  const trimmed = (branch || '').trim();
  const isCommitSha = /^[0-9a-f]{7,40}$/i.test(trimmed);
  if (!trimmed || isCommitSha || /\s/.test(trimmed)) {
    return { ref: 'HEAD', displayTarget: 'the default branch', isCommitSha };
  }
  return { ref: trimmed, displayTarget: trimmed, isCommitSha: false };
}

/**
 * Builds a properly URI-encoded GitHub compare URL between a release tag and target ref.
 * Handles scoped monorepo tags (e.g. `@scope/package@5.0.50`) and slashed branch names.
 */
export function buildReleaseCompareUrl(
  owner: string,
  repo: string,
  tag: string,
  branch: string | null | undefined
): string {
  const target = resolveReleaseCompareRef(branch);
  const encodedTag = tag.split('/').map(encodeURIComponent).join('/');
  const encodedRef = target.ref.split('/').map(encodeURIComponent).join('/');
  return `/${owner}/${repo}/compare/${encodedTag}...${encodedRef}`;
}

/**
 * Audits a Chrome Extension Manifest object for strict Manifest V3 compliance
 * and speed/CI cost best practices.
 */
export interface ManifestAuditResult {
  valid: boolean;
  manifestVersion: number;
  usesDocumentStart: boolean;
  minimalPermissions: boolean;
  zeroBackgroundOverhead: boolean;
  descriptionLengthValid: boolean;
  hasRequiredIcons: boolean;
  issues: string[];
}

export function auditManifestV3(manifest: Record<string, unknown>): ManifestAuditResult {
  const issues: string[] = [];
  const mv = Number(manifest.manifest_version || 0);
  if (mv !== 3) {
    issues.push(`Expected manifest_version 3, found ${mv}`);
  }

  const description = typeof manifest.description === 'string' ? manifest.description : '';
  const descriptionLengthValid = description.length > 0 && description.length <= 132;
  if (!descriptionLengthValid) {
    issues.push(
      `Chrome Web Store requires description <= 132 chars (found ${description.length}).`
    );
  }

  const icons = (manifest.icons as Record<string, string> | undefined) || {};
  const hasRequiredIcons = Boolean(icons['16'] && icons['32'] && icons['48'] && icons['128']);
  if (!hasRequiredIcons) {
    issues.push('Chrome Web Store requires 16, 32, 48, and 128px PNG icons in manifest.icons.');
  }

  const permissions = Array.isArray(manifest.permissions)
    ? (manifest.permissions as string[])
    : [];
  const dangerousPerms = permissions.filter((p) =>
    ['tabs', 'webNavigation', '<all_urls>', 'scripting', 'history'].includes(p)
  );
  const hostPerms = Array.isArray(manifest.host_permissions)
    ? (manifest.host_permissions as string[])
    : [];
  const unusedHosts = hostPerms.filter((h) => h.includes('raw.githubusercontent.com'));
  const minimalPermissions = dangerousPerms.length === 0 && unusedHosts.length === 0;
  if (!minimalPermissions) {
    issues.push(
      `Avoid broad or unused permissions for fast Web Store review: ${[
        ...dangerousPerms,
        ...unusedHosts,
      ].join(', ')}`
    );
  }

  const contentScripts = Array.isArray(manifest.content_scripts)
    ? (manifest.content_scripts as Array<Record<string, unknown>>)
    : [];
  const usesDocumentStart = contentScripts.some(
    (cs) => cs.run_at === 'document_start'
  );
  if (!usesDocumentStart) {
    issues.push('Content script should run_at "document_start" to prevent layout shift when moving README.');
  }

  const zeroBackgroundOverhead = !manifest.background;

  return {
    valid: issues.length === 0,
    manifestVersion: mv,
    usesDocumentStart,
    minimalPermissions,
    zeroBackgroundOverhead,
    descriptionLengthValid,
    hasRequiredIcons,
    issues,
  };
}

/**
 * Generates dynamic CSS rules reflecting the user's selected toggles,
 * verified against GitHub's live 2025/2026 React & Primer CSS Modules DOM.
 */
export function generateCustomExtensionCss(config: ExtensionConfig): string {
  const blocks: string[] = [
    '/* Generated by Github UI Mods MV3 Builder — Injected at document_start */',
    '/* Verified against live GitHub DOM (e.g. https://github.com/mattpocock/skills) */',
  ];

  if (config.prioritizeReadme) {
    blocks.push(`/* 1. Move README Above File Browser via CSS Flex Order */
/* Unwrap the files branch via display: contents (zero DOM reparenting, React-safe)
   so the visual order becomes: Latest Commit -> README -> File Browser. */
html[data-cf-readme-top="true"] [data-cf-lca-container="true"],
html[data-cf-readme-top="true"] .Layout-main > div {
  display: flex !important;
  flex-direction: column !important;
}
html[data-cf-readme-top="true"] [data-cf-files-branch="true"][data-cf-has-latest-commit="true"] {
  display: contents !important;
}
html[data-cf-readme-top="true"] [data-cf-latest-commit-bar="true"] {
  order: -20 !important;
  margin-top: 0 !important;
  margin-bottom: 0 !important;
  border-radius: 6px !important;
}
html[data-cf-readme-top="true"] [data-cf-readme-branch="true"],
html[data-cf-readme-top="true"] #readme,
html[data-cf-readme-top="true"] [data-testid="readme"] {
  order: -10 !important;
  margin-top: 0 !important;
  margin-bottom: 20px !important;
}
html[data-cf-readme-top="true"] [data-cf-files-branch="true"] {
  order: 5 !important;
}
html[data-cf-readme-top="true"] [data-cf-files-branch="true"][data-cf-has-latest-commit="true"] > :not([data-cf-latest-commit-bar="true"]) {
  order: 5 !important;
}
html[data-cf-readme-top="true"] [data-cf-directory-content="true"] .cf-miller-wrapper {
  margin-top: 0 !important;
}
html[data-cf-readme-top="true"][data-cf-miller-columns="false"] [data-cf-files-branch="true"][data-cf-has-latest-commit="true"] [data-cf-directory-content="true"] table[aria-labelledby="folders-and-files"],
html[data-cf-readme-top="true"][data-cf-miller-columns="false"] [data-cf-files-branch="true"][data-cf-has-latest-commit="true"] [data-cf-directory-content="true"] > div:has(> table[aria-labelledby="folders-and-files"]) {
  border-top: 1px solid var(--borderColor-default, #30363d) !important;
  border-top-left-radius: 6px !important;
  border-top-right-radius: 6px !important;
}
/* Merged from Refined GitHub (tab-size): 4-space tabs in README code blocks */
html[data-cf-readme-top="true"][data-cf-repo-frontpage="true"] .markdown-body pre,
html[data-cf-readme-top="true"][data-cf-repo-frontpage="true"] .markdown-body .tab-size[data-tab-size="8"] {
  --tab-size: 4;
  tab-size: 4 !important;
}
/* Quick Jump-to-Files button at right end of branch/tag dropdown row */
.cf-jump-files-btn {
  display: inline-flex;
  align-items: center;
  align-self: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  margin-left: auto;
  border-radius: 6px;
  border: 1px solid var(--borderColor-default, #30363d);
  background: var(--button-default-bgColor-rest, var(--bgColor-muted, #21262d));
  color: var(--fgColor-default, #e6edf3);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
  font-size: 13px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
  box-sizing: border-box;
  transition: background-color 0.12s ease, border-color 0.12s ease, color 0.12s ease;
}
.cf-jump-files-btn[data-cf-push-right="false"] {
  margin-left: 8px;
}
.cf-jump-files-btn[data-cf-jump-placement="readme"] {
  height: 28px;
  padding: 0 9px;
  margin-left: 0;
  margin-right: 4px;
  font-size: 12px;
}
.cf-jump-files-btn:hover {
  background: var(--button-default-bgColor-hover, rgba(110, 118, 129, 0.2));
  border-color: var(--borderColor-accent-emphasis, #58a6ff);
  color: var(--fgColor-accent, #58a6ff);
}
.cf-jump-files-btn:focus-visible {
  outline: 2px solid var(--focus-outlineColor, #1f6feb);
  outline-offset: 1px;
}
.cf-jump-files-btn svg {
  flex-shrink: 0;
  opacity: 0.85;
}
html[data-cf-readme-top="false"] .cf-jump-files-btn,
html[data-cf-repo-frontpage="false"] .cf-jump-files-btn {
  display: none !important;
}
[data-cf-files-highlight="true"] {
  outline: 2px solid var(--borderColor-accent-emphasis, #58a6ff) !important;
  outline-offset: 4px !important;
  border-radius: 8px !important;
  transition: outline-color 0.35s ease;
}`);
  }

  if (config.prioritizeReleases) {
    blocks.push(`/* 2. Move Releases Section Above About Section in Sidebar */
html[data-cf-releases-top="true"] [data-cf-sidebar-grid="true"] {
  display: flex !important;
  flex-direction: column !important;
}
html[data-cf-releases-top="true"] [data-cf-releases-section="true"] {
  order: -20 !important;
  border-top: 0 !important;
  padding-top: 20px !important;
  margin-top: 0 !important;
}
html[data-cf-releases-top="true"] [data-cf-about-section="true"] {
  order: -10 !important;
  border-top: 1px solid var(--borderColor-muted, #21262d) !important;
  padding-top: 16px !important;
  margin-top: 16px !important;
}
html[data-cf-releases-top="false"] .cf-release-enhancements,
html[data-cf-releases-top="false"] .cf-release-notes-drawer {
  display: none !important;
}
html[data-cf-releases-top="true"] [data-cf-releases-section="true"] [data-cf-release-card="true"] {
  display: flex !important;
  align-items: flex-start !important;
  justify-content: flex-start !important;
  gap: 8px !important;
  padding: 10px 12px !important;
  margin-top: 8px !important;
  border-radius: 6px !important;
  border: 1px solid var(--borderColor-default, rgba(128, 128, 128, 0.3)) !important;
  background: var(--bgColor-muted, rgba(110, 118, 129, 0.08)) !important;
  text-decoration: none !important;
  box-sizing: border-box !important;
  width: 100% !important;
  transition: border-color 0.15s ease, background-color 0.15s ease !important;
}
html[data-cf-releases-top="true"] [data-cf-releases-section="true"] [data-cf-release-card="true"]:hover {
  border-color: var(--borderColor-accent-emphasis, #58a6ff) !important;
}
html[data-cf-releases-top="true"] [data-cf-releases-section="true"] [data-cf-release-card="true"] > svg {
  flex-shrink: 0 !important;
  margin: 2px 0 0 0 !important;
}
html[data-cf-releases-top="true"] [data-cf-releases-section="true"] [data-cf-release-card="true"] > div {
  margin-left: 0 !important;
  min-width: 0 !important;
  flex: 1 1 auto !important;
}`);
  }

  blocks.push(`/* Release Quick Actions & Inline Changelog Drawer */
.cf-release-enhancements {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  margin-top: 8px;
  width: 100%;
  box-sizing: border-box;
}
.cf-release-action-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 30px;
  padding: 0 10px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
  color: var(--fgColor-default, #e6edf3) !important;
  background: var(--button-default-bgColor-rest, var(--bgColor-muted, #161b22)) !important;
  border: 1px solid var(--borderColor-default, #30363d) !important;
  text-decoration: none !important;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
  box-sizing: border-box;
  transition: background-color 0.12s ease, border-color 0.12s ease, color 0.12s ease;
}
.cf-release-action-btn:hover {
  background: var(--button-default-bgColor-hover, rgba(110, 118, 129, 0.16)) !important;
  border-color: var(--borderColor-accent-emphasis, #58a6ff) !important;
  color: var(--fgColor-accent, #58a6ff) !important;
  text-decoration: none !important;
}
.cf-release-action-btn[aria-expanded="true"] {
  background: rgba(56, 139, 253, 0.12) !important;
  border-color: var(--borderColor-accent-emphasis, #58a6ff) !important;
  color: var(--fgColor-accent, #58a6ff) !important;
}
.cf-release-action-btn svg {
  flex-shrink: 0;
  opacity: 0.8;
}
.cf-release-notes-drawer {
  margin-top: 8px;
  border-radius: 6px;
  border: 1px solid var(--borderColor-default, #30363d);
  background: var(--bgColor-muted, #161b22);
  overflow: hidden;
  box-sizing: border-box;
  width: 100%;
}
.cf-release-notes-drawer[data-cf-drawer-state="closed"] {
  display: none !important;
}
.cf-release-notes-body {
  padding: 10px 12px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--fgColor-muted, #8b949e);
  max-height: 200px;
  overflow-y: auto;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
}
.cf-release-notes-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding: 6px 12px;
  border-top: 1px solid var(--borderColor-muted, #21262d);
  background: var(--bgColor-default, rgba(110, 118, 129, 0.06));
}
.cf-release-notes-full-link {
  font-size: 11.5px;
  font-weight: 500;
  color: var(--fgColor-accent, #58a6ff) !important;
  text-decoration: none !important;
}
.cf-release-notes-full-link:hover {
  text-decoration: underline !important;
}`);

  if (config.stackedLanguages) {
    blocks.push(`/* 3. Stacked Language Breakdown (Full-Width, Zero Right Gap) */
html[data-cf-stacked-langs="true"] ul[class*="languageList"],
html[data-cf-stacked-langs="true"] ul:has(> li [itemprop="keywords"]),
html[data-cf-stacked-langs="true"] [data-cf-lang-list="true"],
html[data-cf-stacked-langs="true"] .BorderGrid-cell ul.list-style-none.d-flex {
  display: flex !important;
  flex-direction: column !important;
  align-items: stretch !important;
  gap: 6px !important;
  margin-top: 10px !important;
  margin-right: 0 !important;
  margin-left: 0 !important;
  width: 100% !important;
  max-width: 100% !important;
  padding: 0 !important;
  box-sizing: border-box !important;
}
html[data-cf-stacked-langs="true"] ul[class*="languageList"] > li,
html[data-cf-stacked-langs="true"] ul:has(> li [itemprop="keywords"]) > li,
html[data-cf-stacked-langs="true"] [data-cf-lang-list="true"] > li,
html[data-cf-stacked-langs="true"] .BorderGrid-cell ul.list-style-none.d-flex > li {
  display: flex !important;
  width: 100% !important;
  max-width: 100% !important;
  margin: 0 !important;
  padding: 0 !important;
  list-style: none !important;
  box-sizing: border-box !important;
}
html[data-cf-stacked-langs="true"] ul[class*="languageList"] > li > a,
html[data-cf-stacked-langs="true"] ul[class*="languageList"] > li > span,
html[data-cf-stacked-langs="true"] ul:has(> li [itemprop="keywords"]) > li > a,
html[data-cf-stacked-langs="true"] ul:has(> li [itemprop="keywords"]) > li > span,
html[data-cf-stacked-langs="true"] [data-cf-lang-list="true"] > li > a,
html[data-cf-stacked-langs="true"] [data-cf-lang-list="true"] > li > span,
html[data-cf-stacked-langs="true"] .BorderGrid-cell ul.list-style-none.d-flex > li > a,
html[data-cf-stacked-langs="true"] .BorderGrid-cell ul.list-style-none.d-flex > li > span {
  display: flex !important;
  align-items: center !important;
  flex: 1 1 100% !important;
  width: 100% !important;
  max-width: 100% !important;
  margin: 0 !important;
  margin-right: 0 !important;
  margin-left: 0 !important;
  padding: 6px 10px !important;
  border-radius: 6px !important;
  background: rgba(110, 118, 129, 0.12) !important;
  font-variant-numeric: tabular-nums !important;
  text-decoration: none !important;
  box-sizing: border-box !important;
  gap: 8px !important;
}
html[data-cf-stacked-langs="true"] span[class*="languageName"],
html[data-cf-stacked-langs="true"] [itemprop="keywords"] {
  margin-right: auto !important;
  font-weight: 600 !important;
}`);
  }

  // Always include Miller Columns rules so toggling in popup works live
  blocks.push(`/* 4. Miller Columns File Browser */
html[data-cf-miller-columns="false"] .cf-miller-wrapper,
html[data-cf-miller-columns="false"] .cf-sidebar-miller-bar {
  display: none !important;
}
html[data-cf-miller-columns="true"] [data-cf-miller-hidden="true"] {
  display: none !important;
}
.cf-sidebar-miller-bar {
  padding: 6px 8px 8px;
  border-bottom: 1px solid var(--borderColor-muted, #21262d);
  margin-bottom: 6px;
}
.cf-sidebar-root-miller-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid var(--borderColor-default, #30363d);
  background: var(--bgColor-muted, #161b22);
  color: var(--fgColor-default, #e6edf3);
  font-size: 12px;
  font-weight: 600;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
  cursor: pointer;
  transition: background 0.12s ease, border-color 0.12s ease;
}
.cf-sidebar-root-miller-btn:hover {
  background: var(--bgColor-neutral-muted, rgba(110, 118, 129, 0.2));
  border-color: #58a6ff;
}
.cf-sidebar-root-miller-btn[data-active="true"] {
  background: rgba(56, 139, 253, 0.16);
  border-color: #58a6ff;
  color: #58a6ff;
}
.cf-miller-wrapper {
  border: 1px solid var(--borderColor-default, #30363d);
  border-radius: 6px;
  background: var(--bgColor-default, #0d1117);
  overflow: visible;
  margin-top: 8px;
  margin-bottom: 16px;
}
.cf-miller-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 12px;
  background: var(--bgColor-muted, #161b22);
  border-bottom: 1px solid var(--borderColor-default, #30363d);
  border-top-left-radius: 6px;
  border-top-right-radius: 6px;
  font-size: 12px;
  color: var(--fgColor-muted, #8b949e);
}
.cf-miller-breadcrumbs {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  font-family: ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, monospace;
  font-size: 12px;
  color: var(--fgColor-default, #e6edf3);
}
.cf-miller-header-controls {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}
.cf-miller-root {
  display: grid;
  grid-template-columns: repeat(3, minmax(200px, 1fr));
  min-height: 320px;
  max-height: 440px;
  overflow-x: auto;
}
.cf-miller-column {
  border-right: 1px solid var(--borderColor-muted, #21262d);
  overflow-y: auto;
  padding: 6px;
  max-height: 440px;
}
.cf-miller-column:last-child {
  border-right: none;
}
.cf-miller-col-title {
  font-size: 11px;
  font-family: ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, monospace;
  color: var(--fgColor-muted, #8b949e);
  padding: 4px 8px 6px;
  border-bottom: 1px solid var(--borderColor-muted, #21262d);
  margin-bottom: 4px;
  display: flex;
  justify-content: space-between;
}
.cf-miller-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 6px 8px;
  border-radius: 6px;
  font-size: 12.5px;
  color: var(--fgColor-default, #e6edf3);
  cursor: pointer;
  user-select: none;
  border: none;
  background: transparent;
  text-align: left;
  font-family: ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, monospace;
  box-sizing: border-box;
  gap: 6px;
}
.cf-miller-item:hover {
  background: var(--bgColor-neutral-muted, rgba(110, 118, 129, 0.15));
}
.cf-miller-item[aria-selected="true"] {
  background: #1f6feb !important;
  color: #ffffff !important;
}
.cf-miller-item[aria-selected="true"] .cf-miller-icon,
.cf-miller-item[aria-selected="true"] .cf-miller-chevron {
  color: #ffffff !important;
  fill: currentColor !important;
  opacity: 1 !important;
}
.cf-miller-item-label {
  min-width: 0;
  flex: 1 1 auto;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: 8px;
}
.cf-miller-item-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cf-miller-icon {
  display: inline-block;
  flex-shrink: 0;
  fill: currentColor;
  vertical-align: text-bottom;
}
:where(.cf-miller-icon-dir) {
  color: var(--color-icon-directory, #54aeff);
}
html[data-color-mode="dark"] :where(.cf-miller-icon-dir) {
  color: var(--color-icon-directory, var(--fgColor-muted, #9198a1));
}
@media (prefers-color-scheme: dark) {
  html[data-color-mode="auto"] :where(.cf-miller-icon-dir) {
    color: var(--color-icon-directory, var(--fgColor-muted, #9198a1));
  }
}
:where(.cf-miller-icon-file) {
  color: var(--fgColor-muted, #8b949e);
}
.cf-miller-chevron-wrap {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.cf-miller-chevron {
  color: var(--fgColor-muted, #8b949e);
  opacity: 0.72;
  transition: opacity 0.12s ease;
}
.cf-miller-item:hover .cf-miller-chevron {
  opacity: 1;
}
.cf-miller-open-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 4px;
  color: var(--fgColor-muted, #8b949e);
  text-decoration: none !important;
  transition: color 0.12s ease, background-color 0.12s ease;
}
.cf-miller-open-link:hover {
  color: var(--fgColor-accent, #58a6ff);
  background: var(--bgColor-neutral-muted, rgba(110, 118, 129, 0.16));
}
.cf-miller-open-link:focus-visible {
  outline: 2px solid var(--focus-outlineColor, #1f6feb);
  outline-offset: 1px;
}
.cf-miller-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: 5px;
  border: 1px solid var(--borderColor-default, #30363d);
  background: var(--bgColor-default, #21262d);
  color: var(--fgColor-default, #e6edf3);
  font-size: 11px;
  cursor: pointer;
  text-decoration: none;
}
.cf-miller-btn:hover {
  background: rgba(110, 118, 129, 0.25);
}
.cf-miller-repo-icon {
  color: var(--fgColor-muted, #8b949e);
}`);

  blocks.push(`/* 5. Repo Front-Page Polish (Refined GitHub: Clean Sidebar & Footer, Owner Avatar, Backticks) */
html[data-cf-clean-sidebar="true"][data-cf-repo-frontpage="true"] [data-cf-sidebar-clutter="true"],
html[data-cf-clean-sidebar="true"][data-cf-repo-frontpage="true"] [class*="PageLayout-Pane"] [class*="moreLink"],
html[data-cf-clean-sidebar="true"][data-cf-repo-frontpage="true"] [class*="PageLayout-Pane"] a[href$="/code-of-conduct.md" i],
html[data-cf-clean-sidebar="true"][data-cf-repo-frontpage="true"] [class*="PageLayout-Pane"] a[href$="/code_of_conduct.md" i] {
  display: none !important;
}
html[data-cf-clean-sidebar="true"][data-cf-repo-frontpage="true"] .footer > .d-flex {
  transition: opacity 0.2s ease !important;
}
html[data-cf-clean-sidebar="true"][data-cf-repo-frontpage="true"] .footer > .d-flex:not(:hover) {
  opacity: 0.3 !important;
}
.cf-repo-owner-avatar {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  margin-right: 6px;
  vertical-align: -2px;
  object-fit: cover;
  border: 1px solid var(--borderColor-muted, #30363d);
}
html[data-cf-repo-avatar="false"] .cf-repo-owner-avatar {
  display: none !important;
}
.cf-inline-backtick {
  padding: 0.12em 0.38em;
  margin: 0 0.05em;
  font-size: 88%;
  font-family: ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, monospace;
  background: var(--bgColor-neutral-muted, rgba(110, 118, 129, 0.25));
  border-radius: 4px;
}`);

  blocks.push(`/* 6. Built-in Layout & Timeline Mods (Sticky Headers & Sidebar, Compact Rows, Hide Bot Noise) */
html[data-cf-sticky-header="true"] .file-header,
html[data-cf-sticky-header="true"] [data-testid="repos-file-tree-Header"] {
  position: sticky !important;
  top: 0 !important;
  z-index: 30 !important;
  backdrop-filter: blur(8px) !important;
}
html[data-cf-sticky-header="true"][data-cf-repo-frontpage="true"] [data-cf-sticky-sidebar-fits="true"] {
  position: sticky !important;
  top: 16px !important;
  align-self: flex-start !important;
}
html[data-cf-compact-rows="true"] .cf-miller-item {
  padding: 3px 8px !important;
  font-size: 11.5px !important;
}
html[data-cf-compact-rows="true"] .cf-miller-icon {
  width: 14px;
  height: 14px;
}
html[data-cf-compact-rows="true"] table[aria-labelledby="folders-and-files"] tbody td {
  padding-top: 4px !important;
  padding-bottom: 4px !important;
}
html[data-cf-hide-bots="true"] .TimelineItem[data-bot-comment="true"] {
  display: none !important;
}`);

  blocks.push(`/* 7. Custom User Mods (Open-Source Extensible CSS & DOM Hooks) */
html[data-cf-custom-mods="false"] style#cf-user-custom-css {
  display: none !important;
}`);

  if (config.enableCustomUserMods && config.customUserCss?.trim()) {
    blocks.push(`/* User Custom CSS Rules (Synced via chrome.storage.sync) */\n${config.customUserCss.trim()}`);
  }

  blocks.push(`/* 6. Fork Submenu — Replace Redundant "Create New Fork" with Direct "List of Forks" Link */
[data-cf-hidden-dup="true"] {
  display: none !important;
}
[data-cf-fork-split="true"] {
  display: inline-flex !important;
  align-items: stretch !important;
  position: relative !important;
}
[data-cf-fork-split="true"] > #fork-button,
[data-cf-fork-split="true"] > [data-testid="fork-button"] {
  border-top-right-radius: 0 !important;
  border-bottom-right-radius: 0 !important;
}
.cf-fork-submenu-details {
  position: relative;
  display: inline-flex;
  align-items: stretch;
}
.cf-fork-submenu-details > summary::-webkit-details-marker {
  display: none;
}
.cf-fork-submenu-summary {
  list-style: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 8px;
  min-height: 28px;
  border: 1px solid var(--borderColor-default, #30363d);
  border-left: 0;
  border-top-right-radius: 6px;
  border-bottom-right-radius: 6px;
  background: var(--button-default-bgColor-rest, #21262d);
  color: var(--fgColor-default, #e6edf3);
  cursor: pointer;
  user-select: none;
}
.cf-fork-submenu-summary:hover {
  background: var(--button-default-bgColor-hover, #30363d);
}
.cf-fork-submenu-dropdown {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 100;
  min-width: 240px;
  padding: 6px;
  border-radius: 8px;
  border: 1px solid var(--borderColor-default, #30363d);
  background: var(--bgColor-default, #161b22);
  box-shadow: 0 8px 24px rgba(1, 4, 9, 0.65);
}
.cf-fork-submenu-item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 6px;
  color: var(--fgColor-default, #e6edf3) !important;
  text-decoration: none !important;
  font-size: 12px;
  line-height: 1.35;
}
.cf-fork-submenu-item:hover {
  background: rgba(56, 139, 253, 0.15);
  color: #58a6ff !important;
}
.cf-fork-submenu-icon {
  margin-top: 2px;
  color: var(--fgColor-muted, #8b949e);
  flex-shrink: 0;
}
.cf-fork-submenu-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.cf-fork-submenu-title {
  font-weight: 600;
  color: var(--fgColor-default, #e6edf3);
}
.cf-fork-submenu-sub {
  font-size: 11px;
  color: var(--fgColor-muted, #8b949e);
}
/* 7. Green Code Button Moved to the Right of the Star Button */
.cf-header-code-li {
  display: inline-flex !important;
  align-items: center !important;
  list-style: none !important;
  margin-left: 8px !important;
}
/* 8. "Go to file" Search Box & "Add file" Button Inside File Browser Header */
.cf-fallback-gotofile {
  display: inline-flex;
  align-items: center;
}
.cf-gotofile-input {
  height: 28px;
  min-width: 185px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid var(--borderColor-default, #30363d);
  background: var(--bgColor-default, #0d1117);
  color: var(--fgColor-default, #e6edf3);
  font-size: 12px;
  outline: none;
  box-sizing: border-box;
}
.cf-gotofile-input:focus {
  border-color: #58a6ff;
  box-shadow: 0 0 0 2px rgba(56, 139, 253, 0.3);
}
.cf-add-file-details {
  position: relative;
  display: inline-flex;
  align-items: center;
}
.cf-add-file-details > summary::-webkit-details-marker {
  display: none;
}
.cf-add-file-summary {
  list-style: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid var(--borderColor-default, #30363d);
  background: var(--button-default-bgColor-rest, #21262d);
  color: var(--fgColor-default, #e6edf3);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  user-select: none;
  box-sizing: border-box;
}
.cf-add-file-summary:hover {
  background: var(--button-default-bgColor-hover, #30363d);
}
.cf-add-file-dropdown {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 100;
  min-width: 170px;
  padding: 4px;
  border-radius: 8px;
  border: 1px solid var(--borderColor-default, #30363d);
  background: var(--bgColor-default, #161b22);
  box-shadow: 0 8px 24px rgba(1, 4, 9, 0.65);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.cf-add-file-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 6px;
  color: var(--fgColor-default, #e6edf3) !important;
  text-decoration: none !important;
  font-size: 12px;
}
.cf-add-file-item:hover {
  background: rgba(56, 139, 253, 0.15);
  color: #58a6ff !important;
}
/* 9. Floating Issue / PR Comment Composer (In-Place Fixed Styling — React Safe) */
html[data-cf-floating-comment="true"][data-cf-floating-mode="floating"] #issue-timeline,
html[data-cf-floating-comment="true"][data-cf-floating-mode="floating"] [data-testid="issue-viewer-comments-container"],
html[data-cf-floating-comment="true"][data-cf-floating-mode="floating"] .js-discussion {
  padding-bottom: 320px !important;
}
html[data-cf-floating-comment="true"] [data-cf-floating-composer="true"][data-cf-floating-state="floating"] {
  position: fixed !important;
  left: var(--cf-fc-left, auto) !important;
  top: var(--cf-fc-top, auto) !important;
  right: auto !important;
  bottom: auto !important;
  width: var(--cf-fc-width, min(560px, calc(100vw - 32px))) !important;
  max-width: calc(100vw - 32px) !important;
  max-height: calc(100vh - 76px) !important;
  overflow-y: auto !important;
  z-index: 90 !important;
  margin: 0 !important;
  padding: 12px !important;
  background: var(--bgColor-default, #0d1117) !important;
  border: 1px solid var(--borderColor-default, #30363d) !important;
  border-top: 0 !important;
  border-radius: 0 0 10px 10px !important;
  box-shadow: var(--shadow-floating-large, 0 16px 40px rgba(1, 4, 9, 0.45)) !important;
  box-sizing: border-box !important;
}
html[data-cf-floating-comment="true"] [data-cf-floating-composer="true"][data-cf-floating-state="floating"] textarea {
  min-height: 112px !important;
  max-height: 280px !important;
  resize: vertical !important;
}
html[data-cf-floating-comment="true"] [data-cf-floating-composer="true"][data-cf-floating-state="floating"] .timeline-comment-avatar,
html[data-cf-floating-comment="true"] [data-cf-floating-composer="true"][data-cf-floating-state="floating"] [data-testid="avatar-link"] {
  display: none !important;
}
html[data-cf-floating-comment="true"] [data-cf-floating-composer="true"][data-cf-floating-state="minimized"] {
  position: fixed !important;
  width: 1px !important;
  height: 1px !important;
  overflow: hidden !important;
  opacity: 0 !important;
  pointer-events: none !important;
  left: -9999px !important;
  top: -9999px !important;
}
.cf-floating-composer-bar {
  position: fixed;
  left: var(--cf-fc-left, auto);
  top: var(--cf-fc-bar-top, auto);
  width: var(--cf-fc-width, min(560px, calc(100vw - 32px)));
  height: 36px;
  z-index: 91;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 8px 0 12px;
  border-radius: 10px 10px 0 0;
  border: 1px solid var(--borderColor-default, #30363d);
  background: var(--bgColor-muted, #161b22);
  color: var(--fgColor-default, #e6edf3);
  box-shadow: 0 -2px 12px rgba(1, 4, 9, 0.12);
  box-sizing: border-box;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
  user-select: none;
}
.cf-floating-composer-bar[data-cf-floating-visible="false"],
html[data-cf-floating-comment="false"] .cf-floating-composer-bar,
html[data-cf-floating-comment="false"] .cf-floating-composer-fab {
  display: none !important;
}
.cf-floating-drag-handle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: 1 1 auto;
  min-width: 0;
  height: 100%;
  font-size: 12px;
  font-weight: 600;
  color: var(--fgColor-default, #e6edf3);
  cursor: grab;
  touch-action: none;
}
.cf-floating-composer-bar[data-dragging="true"] .cf-floating-drag-handle {
  cursor: grabbing;
}
.cf-floating-drag-handle svg {
  color: var(--fgColor-muted, #8b949e);
  flex-shrink: 0;
}
.cf-floating-bar-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
.cf-floating-bar-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 24px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--borderColor-default, #30363d);
  background: var(--button-default-bgColor-rest, var(--bgColor-default, #21262d));
  color: var(--fgColor-default, #e6edf3);
  font-size: 11.5px;
  font-weight: 500;
  line-height: 1;
  cursor: pointer;
  transition: background-color 0.12s ease, border-color 0.12s ease, color 0.12s ease;
}
.cf-floating-bar-btn:hover {
  background: var(--button-default-bgColor-hover, rgba(110, 118, 129, 0.2));
  border-color: var(--borderColor-accent-emphasis, #58a6ff);
  color: var(--fgColor-accent, #58a6ff);
}
.cf-floating-bar-btn-icon {
  width: 24px;
  padding: 0;
  font-size: 14px;
  font-weight: 600;
}
.cf-floating-composer-fab {
  position: fixed;
  right: 20px;
  bottom: 20px;
  z-index: 91;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 38px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid var(--borderColor-accent-emphasis, #388bfd);
  background: var(--bgColor-default, #161b22);
  color: var(--fgColor-default, #e6edf3);
  font-size: 12.5px;
  font-weight: 600;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
  box-shadow: var(--shadow-floating-medium, 0 8px 24px rgba(1, 4, 9, 0.35));
  cursor: pointer;
  transition: transform 0.12s ease, border-color 0.12s ease, background-color 0.12s ease;
}
.cf-floating-composer-fab:hover {
  background: var(--bgColor-muted, #21262d);
  transform: translateY(-1px);
}
.cf-floating-composer-fab[data-cf-floating-visible="false"] {
  display: none !important;
}

/* 10. Performant Virtualized File Preview Modal (Double-click file in Miller Columns) */
.cf-file-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(1, 4, 9, 0.62);
  backdrop-filter: blur(2px);
  box-sizing: border-box;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
}
.cf-file-modal-backdrop[data-cf-preview-state="closed"] {
  display: none !important;
}
.cf-file-modal-dialog {
  width: min(1060px, calc(100vw - 40px));
  height: min(84vh, 780px);
  max-height: calc(100vh - 40px);
  display: flex;
  flex-direction: column;
  border-radius: 10px;
  border: 1px solid var(--borderColor-default, #30363d);
  background: var(--bgColor-default, #0d1117);
  color: var(--fgColor-default, #e6edf3);
  box-shadow: var(--shadow-floating-large, 0 24px 64px rgba(1, 4, 9, 0.55));
  overflow: hidden;
  box-sizing: border-box;
}
.cf-file-modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--borderColor-default, #30363d);
  background: var(--bgColor-muted, #161b22);
  flex-shrink: 0;
  box-sizing: border-box;
}
.cf-file-modal-title-group {
  min-width: 0;
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.cf-file-modal-title-row {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}
.cf-file-modal-title-row svg {
  flex-shrink: 0;
  color: var(--fgColor-muted, #8b949e);
}
.cf-file-modal-title {
  margin: 0;
  font-family: ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, "Liberation Mono", monospace;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.35;
  color: var(--fgColor-default, #e6edf3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.cf-file-modal-meta {
  font-size: 11.5px;
  line-height: 1.35;
  color: var(--fgColor-muted, #8b949e);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.cf-file-modal-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.cf-file-modal-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid var(--borderColor-default, #30363d);
  background: var(--button-default-bgColor-rest, var(--bgColor-default, #21262d));
  color: var(--fgColor-default, #e6edf3) !important;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  text-decoration: none !important;
  cursor: pointer;
  box-sizing: border-box;
  transition: background-color 0.12s ease, border-color 0.12s ease, color 0.12s ease;
}
.cf-file-modal-btn:hover {
  background: var(--button-default-bgColor-hover, rgba(110, 118, 129, 0.2));
  border-color: var(--borderColor-accent-emphasis, #58a6ff);
  color: var(--fgColor-accent, #58a6ff) !important;
  text-decoration: none !important;
}
.cf-file-modal-btn:focus-visible {
  outline: 2px solid var(--focus-outlineColor, #1f6feb);
  outline-offset: 1px;
}
.cf-file-modal-btn-primary {
  background: var(--button-primary-bgColor-rest, #238636) !important;
  border-color: var(--button-primary-borderColor-rest, rgba(240, 246, 252, 0.12)) !important;
  color: #ffffff !important;
}
.cf-file-modal-btn-primary:hover {
  background: var(--button-primary-bgColor-hover, #2ea043) !important;
  border-color: var(--button-primary-borderColor-hover, rgba(240, 246, 252, 0.2)) !important;
  color: #ffffff !important;
}
.cf-file-modal-btn-close {
  width: 28px;
  padding: 0;
  font-size: 16px;
  font-weight: 500;
}
.cf-file-modal-btn:disabled {
  opacity: 0.55;
  cursor: default;
  pointer-events: none;
}
.cf-file-modal-view-toggle {
  display: none;
  align-items: center;
  height: 28px;
  padding: 2px;
  border-radius: 6px;
  border: 1px solid var(--borderColor-default, #30363d);
  background: var(--bgColor-inset, rgba(110, 118, 129, 0.12));
  box-sizing: border-box;
  gap: 2px;
}
.cf-file-modal-backdrop[data-cf-preview-state="ready"][data-cf-has-rendered="true"] .cf-file-modal-view-toggle {
  display: inline-flex;
}
.cf-file-modal-view-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 22px;
  padding: 0 9px;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--fgColor-muted, #8b949e);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  box-sizing: border-box;
  transition: background-color 0.12s ease, color 0.12s ease, border-color 0.12s ease;
}
.cf-file-modal-view-btn:hover {
  color: var(--fgColor-default, #e6edf3);
}
.cf-file-modal-view-btn[aria-pressed="true"] {
  background: var(--bgColor-default, #0d1117);
  border-color: var(--borderColor-muted, rgba(110, 118, 129, 0.35));
  color: var(--fgColor-default, #e6edf3);
  font-weight: 600;
}
.cf-file-modal-view-btn:focus-visible {
  outline: 2px solid var(--focus-outlineColor, #1f6feb);
  outline-offset: 1px;
}
.cf-file-modal-backdrop:not([data-cf-preview-state="ready"]) [data-cf-modal-copy="true"] {
  display: none !important;
}
.cf-file-modal-body {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--bgColor-default, #0d1117);
}
.cf-file-modal-loading,
.cf-file-modal-notice,
.cf-file-modal-viewport,
.cf-file-modal-markdown-viewport {
  display: none;
}
.cf-file-modal-backdrop[data-cf-preview-state="loading"] .cf-file-modal-loading,
.cf-file-modal-backdrop[data-cf-preview-state="ready"][data-cf-preview-view="raw"][data-cf-raw-state="loading"] .cf-file-modal-loading {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px 20px;
  flex: 1 1 auto;
  overflow: hidden;
}
.cf-file-modal-skeleton-line {
  height: 14px;
  border-radius: 4px;
  background: var(--bgColor-muted, rgba(110, 118, 129, 0.16));
  opacity: 0.75;
}
.cf-file-modal-loading-text {
  font-size: 12px;
  color: var(--fgColor-muted, #8b949e);
  margin-bottom: 6px;
}
.cf-file-modal-backdrop[data-cf-preview-state="too_large"] .cf-file-modal-notice,
.cf-file-modal-backdrop[data-cf-preview-state="binary"] .cf-file-modal-notice,
.cf-file-modal-backdrop[data-cf-preview-state="error"] .cf-file-modal-notice,
.cf-file-modal-backdrop[data-cf-preview-state="ready"][data-cf-preview-view="raw"][data-cf-raw-state="error"] .cf-file-modal-notice {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 10px;
  padding: 32px 24px;
  flex: 1 1 auto;
}
.cf-file-modal-notice-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--fgColor-default, #e6edf3);
}
.cf-file-modal-notice-desc {
  margin: 0;
  max-width: 480px;
  font-size: 13px;
  line-height: 1.5;
  color: var(--fgColor-muted, #8b949e);
}
.cf-file-modal-notice-meta {
  font-family: ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, monospace;
  font-size: 12px;
  color: var(--fgColor-muted, #8b949e);
  font-variant-numeric: tabular-nums;
}
.cf-file-modal-notice-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
}
.cf-file-modal-backdrop:not([data-cf-preview-state="error"]):not([data-cf-raw-state="error"]) [data-cf-modal-retry="true"] {
  display: none !important;
}
.cf-file-modal-backdrop[data-cf-preview-state="ready"][data-cf-preview-view="rendered"] .cf-file-modal-markdown-viewport {
  display: block;
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding: 24px 32px 36px;
  box-sizing: border-box;
  background: var(--bgColor-default, #0d1117);
  color: var(--fgColor-default, #e6edf3);
}
.cf-file-modal-markdown-viewport:focus {
  outline: none;
}
.cf-file-modal-markdown-inner {
  max-width: 920px;
  margin: 0 auto;
}
.cf-file-modal-markdown-inner .markdown-body {
  background: transparent !important;
  padding: 0 !important;
  max-width: none !important;
}
.cf-file-modal-markdown-inner .markdown-body img {
  max-width: 100%;
  height: auto;
}
.cf-file-modal-markdown-inner .markdown-body pre {
  --tab-size: 4;
  tab-size: 4;
}
.cf-file-modal-backdrop[data-cf-preview-state="ready"][data-cf-preview-view="raw"][data-cf-raw-state="ready"] .cf-file-modal-viewport {
  display: block;
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  position: relative;
  font-family: ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, "Liberation Mono", monospace;
  font-size: 12px;
  line-height: 20px;
  tab-size: var(--cf-file-tab-size, 4);
  contain: layout style paint;
  background: var(--bgColor-default, #0d1117);
}
.cf-file-modal-viewport:focus {
  outline: none;
}
.cf-file-modal-spacer {
  position: relative;
  min-width: 100%;
  width: max-content;
}
.cf-file-modal-slice {
  position: absolute;
  top: 0;
  left: 0;
  min-width: 100%;
  width: max-content;
  will-change: transform;
}
.cf-file-line {
  display: flex;
  align-items: stretch;
  height: 20px;
  line-height: 20px;
  min-width: 100%;
  width: max-content;
  box-sizing: border-box;
  background: var(--bgColor-default, #0d1117);
}
.cf-file-ln {
  position: sticky;
  left: 0;
  z-index: 2;
  flex: 0 0 auto;
  width: var(--cf-file-gutter-w, 54px);
  padding: 0 12px 0 8px;
  text-align: right;
  color: var(--fgColor-muted, #6e7681);
  background: var(--bgColor-default, #0d1117);
  border-right: 1px solid var(--borderColor-muted, rgba(110, 118, 129, 0.2));
  user-select: none;
  font-variant-numeric: tabular-nums;
  box-sizing: border-box;
}
.cf-file-code {
  flex: 1 0 auto;
  padding: 0 20px 0 12px;
  white-space: pre;
  color: var(--fgColor-default, #e6edf3);
}
.cf-file-line:hover,
.cf-file-line:hover .cf-file-ln {
  background: var(--bgColor-neutral-muted, rgba(110, 118, 129, 0.14)) !important;
}
.cf-file-line:hover .cf-file-ln {
  color: var(--fgColor-default, #e6edf3);
}
.cf-file-modal-backdrop[data-cf-preview-mode="plaintext"] .cf-file-line {
  border-bottom: 1px solid var(--borderColor-muted, rgba(110, 118, 129, 0.12));
}
.cf-file-modal-backdrop[data-cf-preview-mode="plaintext"] .cf-file-line[data-row-parity="odd"],
.cf-file-modal-backdrop[data-cf-preview-mode="plaintext"] .cf-file-line[data-row-parity="odd"] .cf-file-ln {
  background: var(--bgColor-default, #0d1117);
}
.cf-file-modal-backdrop[data-cf-preview-mode="plaintext"] .cf-file-line[data-row-parity="even"],
.cf-file-modal-backdrop[data-cf-preview-mode="plaintext"] .cf-file-line[data-row-parity="even"] .cf-file-ln {
  background: var(--bgColor-muted, rgba(110, 118, 129, 0.1));
}
.cf-file-modal-viewport .pl-c { color: var(--color-prettylights-syntax-comment, #8b949e); }
.cf-file-modal-viewport .pl-k { color: var(--color-prettylights-syntax-keyword, #ff7b72); }
.cf-file-modal-viewport .pl-s,
.cf-file-modal-viewport .pl-pds,
.cf-file-modal-viewport .pl-s .pl-pse .pl-s1,
.cf-file-modal-viewport .pl-sr,
.cf-file-modal-viewport .pl-sr .pl-cce { color: var(--color-prettylights-syntax-string, #a5d6ff); }
.cf-file-modal-viewport .pl-en { color: var(--color-prettylights-syntax-entity, #d2a8ff); }
.cf-file-modal-viewport .pl-ent { color: var(--color-prettylights-syntax-entity-tag, #7ee787); }
.cf-file-modal-viewport .pl-c1,
.cf-file-modal-viewport .pl-s .pl-v { color: var(--color-prettylights-syntax-constant, #79c0ff); }
.cf-file-modal-viewport .pl-s1,
.cf-file-modal-viewport .pl-smi,
.cf-file-modal-viewport .pl-kos { color: var(--color-prettylights-syntax-storage-modifier-import, var(--fgColor-default, #e6edf3)); }
.cf-file-modal-viewport .pl-v,
.cf-file-modal-viewport .pl-smw { color: var(--color-prettylights-syntax-variable, #ffa657); }
.cf-file-modal-viewport .pl-mh,
.cf-file-modal-viewport .pl-mh .pl-en,
.cf-file-modal-viewport .pl-ms { color: var(--color-prettylights-syntax-markup-heading, #1f6feb); font-weight: 600; }
.cf-file-modal-viewport .pl-ml { color: var(--color-prettylights-syntax-markup-list, #f2cc60); }
.cf-file-modal-viewport .pl-mi { color: var(--color-prettylights-syntax-markup-italic, #e6edf3); font-style: italic; }
.cf-file-modal-viewport .pl-mb { color: var(--color-prettylights-syntax-markup-bold, #e6edf3); font-weight: 600; }
/* Code Dropdown — Agents Tab, T3 Code Prompt Link Builder & Agent Shortcuts */
.cf-header-code-li { position: relative; }
.cf-code-popover {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  width: 400px;
  max-width: min(400px, calc(100vw - 24px));
  background: var(--overlay-bgColor, var(--bgColor-default, #161b22));
  color: var(--fgColor-default, #e6edf3);
  border: 1px solid var(--borderColor-default, #30363d);
  border-radius: 12px;
  box-shadow: var(--shadow-floating-large, 0 8px 24px rgba(1, 4, 9, 0.55));
  z-index: 950;
  max-height: min(680px, calc(100vh - 120px));
  overflow-y: auto;
  overflow-x: hidden;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
  text-align: left;
}
.cf-code-tabs {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 6px 12px 0;
  border-bottom: 1px solid var(--borderColor-muted, #30363d);
  background: var(--overlay-bgColor, var(--bgColor-default, #161b22));
}
.cf-code-tab-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px 10px;
  border: none;
  background: transparent;
  color: var(--fgColor-muted, #8b949e);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.25;
  cursor: pointer;
  border-radius: 6px 6px 0 0;
  transition: color 0.12s ease, background-color 0.12s ease;
}
.cf-code-tab-btn:hover {
  color: var(--fgColor-default, #e6edf3);
  background: var(--bgColor-neutral-muted, rgba(110, 118, 129, 0.12));
}
.cf-code-tab-btn[aria-selected="true"] {
  color: var(--fgColor-default, #e6edf3);
  font-weight: 600;
}
.cf-code-tab-btn[aria-selected="true"]::after {
  content: "";
  position: absolute;
  left: 8px;
  right: 8px;
  bottom: -1px;
  height: 2px;
  border-radius: 2px;
  background: var(--underlineNav-borderColor-active, #f78166);
}
.cf-code-tab-btn:focus-visible {
  outline: 2px solid var(--focus-outlineColor, #1f6feb);
  outline-offset: -2px;
}
[data-cf-code-overlay="true"][data-cf-code-active-tab="agents"] > :not([data-cf-agents-panel="true"]):not([data-cf-code-tabs-host="true"]):not(.sentinel) {
  display: none !important;
}
[data-cf-code-overlay="true"][data-cf-code-active-tab="native"] > [data-cf-agents-panel="true"] {
  display: none !important;
}
[data-cf-code-overlay="true"][data-cf-code-active-tab="agents"] [data-cf-native-tabpanel-hidden="true"] {
  display: none !important;
}
.cf-code-local-panel,
.cf-code-codespaces-panel {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.cf-code-section-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--fgColor-default, #e6edf3);
  margin: 0;
}
.cf-code-segmented {
  display: inline-flex;
  align-items: center;
  border: 1px solid var(--borderColor-default, #30363d);
  border-radius: 6px;
  background: var(--bgColor-muted, #0d1117);
  padding: 2px;
  gap: 2px;
  align-self: flex-start;
}
.cf-code-seg-btn {
  border: none;
  background: transparent;
  color: var(--fgColor-muted, #8b949e);
  font-size: 12px;
  font-weight: 500;
  padding: 4px 10px;
  border-radius: 4px;
  cursor: pointer;
}
.cf-code-seg-btn[aria-pressed="true"] {
  background: var(--bgColor-default, #21262d);
  color: var(--fgColor-default, #e6edf3);
  font-weight: 600;
  box-shadow: inset 0 0 0 1px var(--borderColor-default, #30363d);
}
.cf-code-copy-row { display: flex; align-items: center; gap: 6px; }
.cf-code-readonly-input {
  flex: 1;
  min-width: 0;
  height: 30px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--borderColor-default, #30363d);
  background: var(--bgColor-inset, var(--bgColor-muted, #0d1117));
  color: var(--fgColor-default, #e6edf3);
  font-family: ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, monospace;
  font-size: 11.5px;
  box-sizing: border-box;
}
.cf-code-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 30px;
  height: 30px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--borderColor-default, #30363d);
  background: var(--button-default-bgColor-rest, var(--bgColor-muted, #21262d));
  color: var(--fgColor-default, #e6edf3);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
}
.cf-code-icon-btn:hover {
  background: var(--button-default-bgColor-hover, rgba(110, 118, 129, 0.2));
  border-color: var(--borderColor-accent-emphasis, #58a6ff);
}
.cf-code-divider { height: 1px; background: var(--borderColor-muted, #30363d); margin: 4px -16px; }
.cf-code-action-link {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  margin: 0 -6px;
  border-radius: 6px;
  color: var(--fgColor-default, #e6edf3) !important;
  text-decoration: none !important;
  font-size: 13px;
  font-weight: 500;
}
.cf-code-action-link:hover { background: var(--bgColor-neutral-muted, rgba(110, 118, 129, 0.14)); }
.cf-agents-panel {
  padding: 14px 16px 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: 76vh;
  overflow-y: auto;
  box-sizing: border-box;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
}
.cf-agents-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.cf-agents-title-wrap {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
  font-weight: 600;
  color: var(--fgColor-default, #e6edf3);
}
.cf-agents-trust-note { font-size: 11px; color: var(--fgColor-muted, #8b949e); font-weight: 500; }
.cf-agents-presets { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px; }
.cf-agents-preset-btn {
  border: 1px solid var(--borderColor-default, #30363d);
  background: var(--bgColor-muted, rgba(110, 118, 129, 0.1));
  color: var(--fgColor-muted, #c9d1d9);
  border-radius: 6px;
  padding: 4px 8px;
  font-size: 11px;
  font-weight: 500;
  text-align: center;
  cursor: pointer;
  transition: border-color 0.12s ease, color 0.12s ease, background-color 0.12s ease;
}
.cf-agents-preset-btn:hover {
  border-color: var(--borderColor-accent-emphasis, #58a6ff);
  color: var(--fgColor-default, #e6edf3);
  background: var(--bgColor-neutral-muted, rgba(110, 118, 129, 0.18));
}
.cf-agents-field { display: flex; flex-direction: column; gap: 4px; }
.cf-agents-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--fgColor-default, #e6edf3);
}
.cf-agents-counter { font-size: 11px; font-weight: 400; color: var(--fgColor-muted, #8b949e); font-variant-numeric: tabular-nums; }
.cf-agents-textarea {
  width: 100%;
  min-height: 68px;
  max-height: 160px;
  resize: vertical;
  padding: 7px 9px;
  border-radius: 6px;
  border: 1px solid var(--borderColor-default, #30363d);
  background: var(--bgColor-inset, var(--bgColor-default, #0d1117));
  color: var(--fgColor-default, #e6edf3);
  font-family: inherit;
  font-size: 12.5px;
  line-height: 1.45;
  box-sizing: border-box;
}
.cf-agents-textarea:focus,
.cf-agents-input:focus,
.cf-agents-select:focus {
  outline: none;
  border-color: var(--focus-outlineColor, #1f6feb);
  box-shadow: 0 0 0 2px rgba(31, 111, 235, 0.25);
}
.cf-agents-grid { display: grid; grid-template-columns: 1fr 1.3fr; gap: 8px; }
.cf-agents-input,
.cf-agents-select {
  width: 100%;
  height: 30px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--borderColor-default, #30363d);
  background: var(--bgColor-inset, var(--bgColor-default, #0d1117));
  color: var(--fgColor-default, #e6edf3);
  font-family: inherit;
  font-size: 12px;
  box-sizing: border-box;
}
.cf-agents-meta-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.cf-agents-checkbox-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--fgColor-default, #e6edf3);
  cursor: pointer;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cf-agents-pr-wrap { display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0; font-size: 11.5px; color: var(--fgColor-muted, #8b949e); }
.cf-agents-pr-input { width: 68px; height: 26px; padding: 0 6px; font-size: 11.5px; }
.cf-agents-status { font-size: 11.5px; line-height: 1.35; color: var(--fgColor-muted, #8b949e); min-height: 16px; }
.cf-agents-status[data-cf-t3-status="invalid"] { color: var(--fgColor-attention, #d29922); }
.cf-agents-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.cf-agents-btn-secondary,
.cf-agents-btn-primary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  padding: 0 10px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 600;
  text-decoration: none !important;
  cursor: pointer;
  box-sizing: border-box;
  white-space: nowrap;
  transition: background-color 0.12s ease, border-color 0.12s ease, opacity 0.12s ease;
}
.cf-agents-btn-secondary {
  border: 1px solid var(--borderColor-default, #30363d);
  background: var(--button-default-bgColor-rest, var(--bgColor-muted, #21262d));
  color: var(--fgColor-default, #e6edf3) !important;
}
.cf-agents-btn-secondary:hover:not(:disabled) {
  background: var(--button-default-bgColor-hover, rgba(110, 118, 129, 0.2));
  border-color: var(--borderColor-accent-emphasis, #58a6ff);
}
.cf-agents-btn-primary {
  border: 1px solid var(--button-primary-borderColor-rest, rgba(240, 246, 252, 0.1));
  background: var(--button-primary-bgColor-rest, #238636);
  color: var(--button-primary-fgColor-rest, #ffffff) !important;
}
.cf-agents-btn-primary:hover:not([aria-disabled="true"]) { background: var(--button-primary-bgColor-hover, #2ea043); }
.cf-agents-btn-secondary:disabled,
.cf-agents-btn-primary[aria-disabled="true"] { opacity: 0.45; filter: saturate(0.35); cursor: not-allowed; pointer-events: none; }`);

  return blocks.join('\n\n');
}

/**
 * Pure TypeScript CRC32 & Uncompressed PKZIP Archive Builder
 * Allows the user to download a real, valid \`.zip\` file containing the unpacked extension
 * directly in the browser with zero external dependencies.
 */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i];
    crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ byte) & 0xff];
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export interface ZipEntryInput {
  filename: string;
  content: string | Uint8Array;
}

const ICON_PNG_BASE64: Record<'16' | '32' | '48' | '128', string> = {
  '16': 'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAANUlEQVR4nGMwMLP9TwlmABG8guJkYRQDBHY2koSHowEUB6LF3h9wTAx/1IBBGQa8lKQDSjAAOLPuEMApue0AAAAASUVORK5CYII=',
  '32': 'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAVklEQVR4nGMwMLP9P5CYAUTwCooPCB51ANYQENjZSFNMMApGHTAaAqMhMOAhMFoUW+z9gRXTQg3WKBh1wGgIjIbAaAiMhsBoCAx4CIy2B3gHonM6kBgACy6Gkt9ncIUAAAAASUVORK5CYII=',
  '48': 'iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAAjUlEQVR4nO3XsQ2AMAwEQBZAgoo1qBBNhmMsCvaiAyF6FCpjccWnixT/+513M07lyIzmOtp+SAkFUEALPZi4W5dP4bWJox+sgGjGKRDNOAWiGadANOMUiE6a9oFodikwb3sVIu5UxWkFUEALMbEpZIz6yPzEooQwJ42K0xYaG9lfV8oMUAAFtFC5TZwZJ48BDRSWv5VnAAAAAElFTkSuQmCC',
  '128': 'iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAACZElEQVR4nO3csU2DQRiD4SyAFCrWoIpoGI6xKNiLLhErUETvyU9h6si2/N9995nL++3zDrscXP7+vLy+wSAHDBAQgQECRKxCAgREYIAAEauQAAERGCBAxCokQEAEBggQsQoJEBCBAQJErEICBERggAARq5AAARGONsD1+wsCHDBAQAQGCBCxCgkQEIEBAkSsQgIERGCAABGrkAABERggQMQqJEBABAYIELEKCRAQgQECRKxCAgREYIAAEauQAAERGCBAxCokQEAEBggQsQoJEBCBAQJErEICBERggAARq5AAAREYIEDEKiRAQAQGCBCxCgkQEIEBAkSsQgIERGCAABGr8P8BAl37E+EfRAREYIAAEauQAAERGCBAxCokQEAEBggQsQoJEBCBAQJErEICBEQ42gAfP79Pg9/yP14YYNyMDMAAPgESwBnAJ8Ah0BnALcAh0DXQLcAcwDXQIMgcwCTQIMgo2CTQW4BRsMcgbwFeAz0GeQ72GmgfwHOwhRD7ADaCLIRYCbMRZCfQSpilUDuBRy0/+i2WQpnRVrA0shbuc6QX4DyiGOJAqhnkRqIa5kqqG7g+k1AOZQDlUAmgHOoToBzqDKAc6hCoHOoWoBzqGqgcag6gHGoQpBxqEqgcahSsHOotQDnUY5ByqNdA5VDPwcqh9gGUQy2EKIfaCFIOtRKmHGon8KjlR7/FUigz2gqWRtbCfY70ApxHFEMcSJ/RDIKzOWCAgAgMECBiFRIgIAIDBIhYhQQIiMAAASJWIQECIjBAgIhVSICACAwQIGIVEiAgAgMEiFiFBAiIkDAA7HLwAKSfuA6k6LvGAAAAAElFTkSuQmCC',
};

function base64ToUint8Array(b64: string): Uint8Array {
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

export function createZipArchive(entries: ZipEntryInput[]): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const localHeaders: Uint8Array[] = [];
  const centralHeaders: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.filename);
    const dataBytes =
      typeof entry.content === 'string'
        ? encoder.encode(entry.content)
        : entry.content;
    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    // Local file header (30 bytes + filename + data)
    const local = new Uint8Array(30 + nameBytes.length + size);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true); // Local file header signature
    localView.setUint16(4, 20, true); // Version needed to extract
    localView.setUint16(6, 0, true); // General purpose bit flag
    localView.setUint16(8, 0, true); // Compression method (0 = store)
    localView.setUint16(10, 0, true); // File last mod time
    localView.setUint16(12, 0, true); // File last mod date
    localView.setUint32(14, crc, true); // CRC-32
    localView.setUint32(18, size, true); // Compressed size
    localView.setUint32(22, size, true); // Uncompressed size
    localView.setUint16(26, nameBytes.length, true); // File name length
    localView.setUint16(28, 0, true); // Extra field length
    local.set(nameBytes, 30);
    local.set(dataBytes, 30 + nameBytes.length);
    localHeaders.push(local);

    // Central directory file header (46 bytes + filename)
    const central = new Uint8Array(46 + nameBytes.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true); // Central file header signature
    centralView.setUint16(4, 20, true); // Version made by
    centralView.setUint16(6, 20, true); // Version needed
    centralView.setUint16(8, 0, true); // General purpose bit flag
    centralView.setUint16(10, 0, true); // Compression method (0 = store)
    centralView.setUint16(12, 0, true); // Last mod time
    centralView.setUint16(14, 0, true); // Last mod date
    centralView.setUint32(16, crc, true); // CRC-32
    centralView.setUint32(20, size, true); // Compressed size
    centralView.setUint32(24, size, true); // Uncompressed size
    centralView.setUint16(28, nameBytes.length, true); // File name length
    centralView.setUint16(30, 0, true); // Extra field length
    centralView.setUint16(32, 0, true); // File comment length
    centralView.setUint16(34, 0, true); // Disk number start
    centralView.setUint16(36, 0, true); // Internal file attributes
    centralView.setUint32(38, 0, true); // External file attributes
    centralView.setUint32(42, offset, true); // Relative offset of local header
    central.set(nameBytes, 46);
    centralHeaders.push(central);

    offset += local.length;
  }

  const centralSize = centralHeaders.reduce((acc, b) => acc + b.length, 0);
  const endRecord = new Uint8Array(22);
  const endView = new DataView(endRecord.buffer);
  endView.setUint32(0, 0x06054b50, true); // End of central dir signature
  endView.setUint16(4, 0, true); // Number of this disk
  endView.setUint16(6, 0, true); // Disk where central directory starts
  endView.setUint16(8, entries.length, true); // Number of central dir records on this disk
  endView.setUint16(10, entries.length, true); // Total number of central dir records
  endView.setUint32(12, centralSize, true); // Size of central directory
  endView.setUint32(16, offset, true); // Offset of start of central directory
  endView.setUint16(20, 0, true); // Comment length

  const totalLength = offset + centralSize + 22;
  const output = new Uint8Array(totalLength);
  let cursor = 0;
  for (const buf of localHeaders) {
    output.set(buf, cursor);
    cursor += buf.length;
  }
  for (const buf of centralHeaders) {
    output.set(buf, cursor);
    cursor += buf.length;
  }
  output.set(endRecord, cursor);

  return output;
}

/**
 * Builds the complete, Chrome Web Store-ready Manifest V3 file entries for the ZIP archive.
 * Ensures every file referenced in manifest.json (popup.html, popup.js, styles.css, content.js, icons/*)
 * is present in the archive and valid.
 */
export function buildExtensionZipEntries(
  config: ExtensionConfig = DEFAULT_EXTENSION_CONFIG
): ZipEntryInput[] {
  const manifestJson = JSON.stringify(
    {
      manifest_version: 3,
      name: 'GitHub UI Mods',
      short_name: 'GitHub UI Mods',
      version: '1.3.0',
      description:
        'Opinionated GitHub UI preferences: top README & Releases, 3-column Miller file browser, stacked languages & custom user mods.',
      icons: {
        '16': 'icons/icon16.png',
        '32': 'icons/icon32.png',
        '48': 'icons/icon48.png',
        '128': 'icons/icon128.png',
      },
      permissions: ['storage'],
      host_permissions: ['https://github.com/*', 'https://api.github.com/*'],
      action: {
        default_title: 'GitHub UI Mods Settings',
        default_popup: 'popup.html',
        default_icon: {
          '16': 'icons/icon16.png',
          '32': 'icons/icon32.png',
          '48': 'icons/icon48.png',
          '128': 'icons/icon128.png',
        },
      },
      content_scripts: [
        {
          matches: ['https://github.com/*'],
          css: ['styles.css'],
          js: ['content.js'],
          run_at: 'document_start',
        },
      ],
      minimum_chrome_version: '114',
    },
    null,
    2
  );

  const stylesCss = generateCustomExtensionCss(config);

  const contentJs = `(() => {
  "use strict";
  const DEFAULT_SETTINGS = ${JSON.stringify(config, null, 2)};
  const USER_CUSTOM_DOM_MODS = [];
  function registerCustomDomMod(mod) {
    const idx = USER_CUSTOM_DOM_MODS.findIndex((m) => m.id === mod.id);
    if (idx >= 0) USER_CUSTOM_DOM_MODS[idx] = mod;
    else USER_CUSTOM_DOM_MODS.push(mod);
  }
  const ATTR_MAP = {
    prioritizeReadme: "data-cf-readme-top",
    prioritizeReleases: "data-cf-releases-top",
    stackedLanguages: "data-cf-stacked-langs",
    millerColumns: "data-cf-miller-columns",
    floatingCommentBox: "data-cf-floating-comment",
    cleanRepoSidebar: "data-cf-clean-sidebar",
    repoHeaderAvatar: "data-cf-repo-avatar",
    stickyFileHeader: "data-cf-sticky-header",
    compactFileRows: "data-cf-compact-rows",
    hideBotNoise: "data-cf-hide-bots",
    enableCustomUserMods: "data-cf-custom-mods"
  };

  let currentSettings = Object.assign({}, DEFAULT_SETTINGS);
  const folderEntriesCache = new Map();
  let lastObservedPathname = typeof window !== "undefined" ? window.location.pathname : "";
  let readmeResizeObserver = null;
  let observedReadmeBranch = null;
  let observedLatestCommitBar = null;

  function applyRootAttributes(settings) {
    const root = document.documentElement;
    if (!root) return;
    Object.keys(ATTR_MAP).forEach((key) => {
      root.setAttribute(ATTR_MAP[key], String(Boolean(settings[key])));
    });
  }

  function findDirectChildUnder(el, ancestor) {
    let cur = el;
    while (cur && cur.parentElement && cur.parentElement !== ancestor) {
      cur = cur.parentElement;
    }
    return cur && cur.parentElement === ancestor ? cur : null;
  }

  function findLatestCommitBarInFilesBranch(filesBranch, directoryContent) {
    const candidates = [];
    const testIdSelectors = [
      '[data-testid="latest-commit-details"]',
      '[data-testid="latest-commit"]',
      'a[href*="/commits/"]',
    ];
    for (let i = 0; i < testIdSelectors.length; i++) {
      const match = filesBranch.querySelector(testIdSelectors[i]);
      if (match) candidates.push(match);
    }

    const headings = filesBranch.querySelectorAll("h2");
    for (let i = 0; i < headings.length; i++) {
      const text = (headings[i].textContent || "").trim().toLowerCase();
      if (text === "latest commit" || text === "history") {
        candidates.push(headings[i]);
      }
    }

    for (let i = 0; i < candidates.length; i++) {
      const directChild = findDirectChildUnder(candidates[i], filesBranch);
      if (!directChild) continue;
      if (directChild === directoryContent) continue;
      if (
        directoryContent &&
        (directChild.contains(directoryContent) || directoryContent.contains(directChild))
      ) {
        continue;
      }
      if (
        (directChild.classList && directChild.classList.contains("cf-miller-wrapper")) ||
        Boolean(directChild.querySelector('table[aria-labelledby="folders-and-files"], .cf-miller-wrapper'))
      ) {
        continue;
      }
      return directChild;
    }

    return null;
  }

  function tagReadmeAndFileBranches() {
    const md = document.querySelector('article.markdown-body, #readme, [data-testid="readme"]');
    const folders =
      document.getElementById("folders-and-files") ||
      document.querySelector('table[aria-labelledby="folders-and-files"], [aria-labelledby="folders-and-files"]');
    if (!md || !folders) return;

    const mdAncestors = new Set();
    let cur = md;
    while (cur) {
      mdAncestors.add(cur);
      cur = cur.parentElement;
    }

    let lca = folders;
    while (lca && !mdAncestors.has(lca)) {
      lca = lca.parentElement;
    }
    if (!lca || lca === document.body) return;

    const mdBranch = findDirectChildUnder(md, lca);
    const foldersBranch = findDirectChildUnder(folders, lca);

    if (mdBranch && foldersBranch && mdBranch !== foldersBranch) {
      lca.setAttribute("data-cf-lca-container", "true");
      mdBranch.setAttribute("data-cf-readme-branch", "true");
      foldersBranch.setAttribute("data-cf-files-branch", "true");

      const rawDirectoryContent = foldersBranch.querySelector(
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

      Array.from(foldersBranch.children || []).forEach((child) => {
        if (!child || typeof child.setAttribute !== "function") return;
        if (canHoistLatestCommit && child === latestCommitBar) {
          child.setAttribute("data-cf-latest-commit-bar", "true");
        } else if (child.hasAttribute && child.hasAttribute("data-cf-latest-commit-bar")) {
          child.removeAttribute("data-cf-latest-commit-bar");
        }

        if (directoryContent && child === directoryContent) {
          child.setAttribute("data-cf-directory-content", "true");
        } else if (child.hasAttribute && child.hasAttribute("data-cf-directory-content")) {
          child.removeAttribute("data-cf-directory-content");
        }
      });

      foldersBranch.setAttribute(
        "data-cf-has-latest-commit",
        canHoistLatestCommit ? "true" : "false"
      );

      if (
        typeof ResizeObserver !== "undefined" &&
        (observedReadmeBranch !== mdBranch ||
          observedLatestCommitBar !== (canHoistLatestCommit ? latestCommitBar : null))
      ) {
        if (readmeResizeObserver) readmeResizeObserver.disconnect();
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

  let jumpFilesUiState = "hidden";
  let jumpFilesHighlightTimer = null;
  let jumpFilesHighlightedEl = null;

  function setJumpFilesUiState(nextState) {
    jumpFilesUiState = nextState;
    if (document.documentElement) {
      document.documentElement.setAttribute("data-cf-jump-files-state", nextState);
    }
  }

  function clearJumpFilesHighlight() {
    if (jumpFilesHighlightTimer !== null) {
      window.clearTimeout(jumpFilesHighlightTimer);
      jumpFilesHighlightTimer = null;
    }
    if (jumpFilesHighlightedEl) {
      jumpFilesHighlightedEl.removeAttribute("data-cf-files-highlight");
      jumpFilesHighlightedEl = null;
    }
  }

  function isElementDisplayContents(el) {
    try {
      return window.getComputedStyle(el).display === "contents";
    } catch (_e) {
      return false;
    }
  }

  function findVisibleFileBrowserAnchor() {
    const candidates = [
      document.querySelector(".cf-miller-wrapper"),
      document.querySelector('[data-cf-directory-content="true"]'),
      document.querySelector('table[aria-labelledby="folders-and-files"]'),
      document.querySelector('[data-cf-files-branch="true"]'),
      document.getElementById("folders-and-files"),
    ];
    for (let i = 0; i < candidates.length; i++) {
      const el = candidates[i];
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

  function findFilesScrollTarget() {
    return findVisibleFileBrowserAnchor();
  }

  function computeClampedFilesScrollY(targetEl, stickyOffset) {
    const offset = typeof stickyOffset === "number" ? stickyOffset : 64;
    const rect = targetEl.getBoundingClientRect();
    const currentScrollY = Math.max(0, window.scrollY || window.pageYOffset || 0);
    const docHeight = Math.max(
      (document.documentElement && document.documentElement.scrollHeight) || 0,
      (document.body && document.body.scrollHeight) || 0
    );
    const viewportHeight = Math.max(0, window.innerHeight || 0);
    const maxScrollY = Math.max(0, docHeight - viewportHeight);
    const rawTarget = Math.round(rect.top + currentScrollY - offset);
    return Math.min(maxScrollY, Math.max(0, rawTarget));
  }

  function hasVisibleInteractiveChild(el) {
    const controls = el.querySelectorAll("button, a, input, summary, select");
    for (let i = 0; i < controls.length; i++) {
      const c = controls[i];
      if (c.hasAttribute("data-cf-jump-files") || c.hasAttribute("data-cf-hidden-dup")) continue;
      const r = c.getBoundingClientRect();
      if (r.width > 4 && r.height > 4) return true;
    }
    return false;
  }

  function findBranchRowActionMount() {
    const branchBtn =
      document.getElementById("ref-picker-repos-header-ref-selector") ||
      document.querySelector(
        'button[data-telemetry-action="code_view.ref_selector.open"], #branch-select-menu, .branch-select-menu'
      );
    if (!branchBtn) return null;

    const branchesOrTagsLink = document.querySelector(
      'a[aria-label="Go to Branches page"], a[aria-label="Go to Tags page"], a[href$="/branches"], a[href$="/tags"]'
    );

    let leftGroup = branchBtn.parentElement;
    if (branchesOrTagsLink) {
      const branchAncestors = new Set();
      let cur = branchBtn;
      while (cur && cur !== document.body) {
        branchAncestors.add(cur);
        cur = cur.parentElement;
      }
      let lca = branchesOrTagsLink;
      while (lca && !branchAncestors.has(lca)) {
        lca = lca.parentElement;
      }
      if (lca && lca !== document.body && !lca.hasAttribute("data-cf-lca-container")) {
        leftGroup = lca;
      }
    }
    if (!leftGroup) return null;

    let rowContainer = leftGroup;
    if (!leftGroup.classList.contains("file-navigation")) {
      const parent = leftGroup.parentElement;
      if (
        parent &&
        parent !== document.body &&
        !parent.hasAttribute("data-cf-lca-container") &&
        !parent.classList.contains("Layout-main")
      ) {
        const parentStyle = window.getComputedStyle(parent);
        const isHorizontalRow =
          (parentStyle.display === "flex" || parentStyle.display === "inline-flex") &&
          parentStyle.flexDirection !== "column";
        if (isHorizontalRow) {
          rowContainer = parent;
        }
      }
    }

    if (rowContainer !== leftGroup) {
      const siblings = Array.from(rowContainer.children);
      for (let i = siblings.length - 1; i >= 0; i--) {
        const sib = siblings[i];
        if (sib === leftGroup || sib.hasAttribute("data-cf-jump-files")) continue;
        if (hasVisibleInteractiveChild(sib)) {
          const sibStyle = window.getComputedStyle(sib);
          if (
            (sibStyle.display === "flex" || sibStyle.display === "inline-flex") &&
            sibStyle.flexDirection !== "column"
          ) {
            return {
              container: sib,
              insertBeforeEl: null,
              placement: "branch",
              pushRight: false,
            };
          }
          return {
            container: rowContainer,
            insertBeforeEl: null,
            placement: "branch",
            pushRight: false,
          };
        }
      }
    }

    return {
      container: rowContainer,
      insertBeforeEl: null,
      placement: "branch",
      pushRight: true,
    };
  }

  function findReadmeHeaderActionMount() {
    const mdArticle = document.querySelector("article.markdown-body");
    const readmeRoot =
      document.querySelector('[data-cf-readme-branch="true"]') ||
      document.getElementById("readme") ||
      document.querySelector('[data-testid="readme"]') ||
      (mdArticle && mdArticle.parentElement && mdArticle.parentElement.parentElement);
    if (!readmeRoot) return null;

    const outlineBtn = readmeRoot.querySelector(
      'button[data-telemetry-action="repo.overview.open_outline_menu"], button[aria-label="Outline"], button[aria-label="Table of contents"], summary[aria-label="Table of Contents"]'
    );
    const editBtn = readmeRoot.querySelector(
      'a[aria-label="Edit file"], a[aria-label="Edit this file"], button[aria-label="Edit file"]'
    );
    const copilotBtn = readmeRoot.querySelector(
      'button[aria-label*="Copilot" i], button[data-testid*="copilot" i]'
    );
    const slotEl = readmeRoot.querySelector('[class*="readmeHeaderSlot"]');
    const navEl = readmeRoot.querySelector('nav[aria-label="Repository files"]');

    const headerRow =
      (slotEl && slotEl.parentElement) ||
      (navEl && navEl.parentElement) ||
      (outlineBtn && outlineBtn.closest('.Box-header, [itemtype="https://schema.org/abstract"]')) ||
      (outlineBtn && outlineBtn.parentElement) ||
      readmeRoot.querySelector(".Box-header, .js-sticky");

    if (!headerRow) return null;

    const rightActionCandidates = [editBtn, copilotBtn, outlineBtn].filter(
      (el) => Boolean(el && headerRow.contains(el))
    );

    if (rightActionCandidates.length > 0) {
      const directChildren = Array.from(headerRow.children);
      let earliestChild = null;
      let earliestIdx = Number.POSITIVE_INFINITY;

      for (let i = 0; i < rightActionCandidates.length; i++) {
        let node = rightActionCandidates[i];
        while (node && node.parentElement !== headerRow) {
          node = node.parentElement;
        }
        if (!node) continue;
        if (slotEl && node === slotEl) {
          return { container: slotEl, insertBeforeEl: slotEl.firstChild, placement: "readme", pushRight: false };
        }
        const idx = directChildren.indexOf(node);
        if (idx >= 0 && idx < earliestIdx) {
          earliestIdx = idx;
          earliestChild = node;
        }
      }
      if (earliestChild) {
        return { container: headerRow, insertBeforeEl: earliestChild, placement: "readme", pushRight: false };
      }
    }

    if (slotEl) {
      return { container: slotEl, insertBeforeEl: null, placement: "readme", pushRight: false };
    }

    return { container: headerRow, insertBeforeEl: null, placement: "readme", pushRight: false };
  }

  function handleJumpToFilesClick() {
    const filesTarget = findFilesScrollTarget();
    if (!filesTarget) return;

    const targetY = computeClampedFilesScrollY(filesTarget, 64);
    const prefersReducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    window.scrollTo({
      top: targetY,
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });

    clearJumpFilesHighlight();
    const highlightTarget = document.querySelector(".cf-miller-wrapper") || filesTarget;
    if (highlightTarget && highlightTarget.getBoundingClientRect().height > 0) {
      highlightTarget.setAttribute("data-cf-files-highlight", "true");
      jumpFilesHighlightedEl = highlightTarget;
    }
    setJumpFilesUiState("jumping");

    jumpFilesHighlightTimer = window.setTimeout(() => {
      clearJumpFilesHighlight();
      if (jumpFilesUiState === "jumping") {
        setJumpFilesUiState("ready");
      }
    }, 1500);
  }

  function enhanceJumpToFilesButton() {
    const filesTarget = findFilesScrollTarget();
    const mount = findBranchRowActionMount() || findReadmeHeaderActionMount();
    const shouldShow = Boolean(
      currentSettings.prioritizeReadme && isRepoFrontPage() && filesTarget && mount
    );

    const existingBtns = Array.from(document.querySelectorAll('[data-cf-jump-files="true"]'));

    if (!shouldShow || !mount) {
      existingBtns.forEach((btn) => btn.remove());
      clearJumpFilesHighlight();
      if (
        jumpFilesUiState !== "hidden" ||
        (document.documentElement && !document.documentElement.hasAttribute("data-cf-jump-files-state"))
      ) {
        setJumpFilesUiState("hidden");
      }
      return;
    }

    let activeBtn = existingBtns.find((btn) => btn.parentElement === mount.container) || null;
    existingBtns.forEach((btn) => {
      if (btn !== activeBtn) btn.remove();
    });

    if (!activeBtn) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cf-jump-files-btn";
      btn.setAttribute("data-cf-jump-files", "true");
      btn.setAttribute("data-testid", "cf-jump-to-files-btn");
      btn.setAttribute("aria-label", "Jump to files list");
      btn.title = "Scroll down to repository files";
      btn.innerHTML =
        '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M1.75 1A1.75 1.75 0 0 0 0 2.75v10.5C0 14.216.784 15 1.75 15h12.5A1.75 1.75 0 0 0 16 13.25v-8.5A1.75 1.75 0 0 0 14.25 3H7.5a.25.25 0 0 1-.2-.1l-.9-1.2C6.07 1.26 5.55 1 5 1H1.75Z"></path></svg>' +
        "<span>Files</span>" +
        '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M13.03 8.22a.75.75 0 0 1 0 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L3.47 9.28a.751.751 0 0 1 .018-1.042.751.751 0 0 1 1.042-.018l2.97 2.97V3.75a.75.75 0 0 1 1.5 0v7.44l2.97-2.97a.75.75 0 0 1 1.06 0Z"></path></svg>';
      btn.addEventListener("click", handleJumpToFilesClick);

      if (mount.insertBeforeEl && mount.insertBeforeEl.parentElement === mount.container) {
        mount.container.insertBefore(btn, mount.insertBeforeEl);
      } else {
        mount.container.appendChild(btn);
      }
      activeBtn = btn;
    }

    activeBtn.setAttribute("data-cf-jump-placement", mount.placement);
    activeBtn.setAttribute("data-cf-push-right", String(mount.pushRight));

    if (jumpFilesUiState === "hidden") {
      setJumpFilesUiState("ready");
    }
  }

  function enhanceStackedLanguages() {
    const headings = Array.from(document.querySelectorAll("h2, h3"));
    const langHeading = headings.find(
      (el) => el.textContent && el.textContent.trim() === "Languages"
    );
    const section =
      (langHeading && langHeading.closest('[class*="sidebarSection"], .BorderGrid-row, .BorderGrid-cell')) ||
      (langHeading && langHeading.parentElement);
    if (!section) return;

    section.setAttribute("data-cf-lang-section", "true");
    const list = section.querySelector("ul");
    if (list && !list.hasAttribute("data-cf-lang-list")) {
      list.setAttribute("data-cf-lang-list", "true");
    }
  }

  function clearAllAlignedFileAnchors() {
    document.querySelectorAll('[data-cf-files-aligned="true"]').forEach((el) => {
      el.style.marginTop = "";
      el.removeAttribute("data-cf-files-aligned");
    });
  }

  function alignLanguagesWithFileBrowser(settings) {
    const langSection = document.querySelector('[data-cf-lang-section="true"]');
    const filesAnchor = findVisibleFileBrowserAnchor();
    if (!langSection || !filesAnchor) return;

    if (!settings.prioritizeReadme) {
      if (langSection.hasAttribute("data-cf-lang-aligned")) {
        langSection.style.marginTop = "";
        langSection.removeAttribute("data-cf-lang-aligned");
      }
      clearAllAlignedFileAnchors();
      return;
    }

    document.querySelectorAll('[data-cf-files-aligned="true"]').forEach((el) => {
      if (el !== filesAnchor) {
        el.style.marginTop = "";
        el.removeAttribute("data-cf-files-aligned");
      }
    });

    const currentLangMargin = parseFloat(window.getComputedStyle(langSection).marginTop || "0") || 0;
    const currentFilesMargin = parseFloat(window.getComputedStyle(filesAnchor).marginTop || "0") || 0;
    const langRect = langSection.getBoundingClientRect();
    const filesRect = filesAnchor.getBoundingClientRect();

    if (
      filesRect.height === 0 ||
      langRect.height === 0 ||
      Math.abs(langRect.left - filesRect.left) < 80
    ) {
      if (langSection.hasAttribute("data-cf-lang-aligned")) {
        langSection.style.marginTop = "";
        langSection.removeAttribute("data-cf-lang-aligned");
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
        langSection.style.marginTop = delta + "px";
        langSection.setAttribute("data-cf-lang-aligned", "true");
      }
    } else {
      const absDelta = Math.abs(delta);
      if (langSection.hasAttribute("data-cf-lang-aligned")) {
        langSection.style.marginTop = "";
        langSection.removeAttribute("data-cf-lang-aligned");
      }
      if (Math.abs(currentFilesMargin - absDelta) > 2) {
        filesAnchor.style.marginTop = absDelta + "px";
        filesAnchor.setAttribute("data-cf-files-aligned", "true");
      }
    }
  }

  function resolveReleaseCompareRef(branch) {
    const trimmed = (branch || "").trim();
    const isCommitSha = /^[0-9a-f]{7,40}$/i.test(trimmed);
    if (!trimmed || isCommitSha || /\\s/.test(trimmed)) {
      return { ref: "HEAD", displayTarget: "the default branch" };
    }
    return { ref: trimmed, displayTarget: trimmed };
  }

  function enhanceReleasesSection() {
    const headings = Array.from(document.querySelectorAll("h2, h3"));
    const aboutHeading = headings.find((el) => el.textContent && el.textContent.trim() === "About");
    const releasesHeading = headings.find((el) => {
      const txt = el.textContent ? el.textContent.trim() : "";
      return txt === "Releases" || txt.indexOf("Releases ") === 0 || Boolean(el.querySelector('a[href$="/releases"]'));
    });

    const aboutSection =
      (aboutHeading && aboutHeading.closest('[class*="sidebarSection"], .BorderGrid-row, .BorderGrid-cell')) ||
      (aboutHeading && aboutHeading.parentElement);
    const releasesSection =
      (releasesHeading && releasesHeading.closest('[class*="sidebarSection"], .BorderGrid-row, .BorderGrid-cell')) ||
      (releasesHeading && releasesHeading.parentElement);

    if (!releasesSection || !releasesSection.parentElement) return;

    const sidebarGrid = releasesSection.parentElement;
    sidebarGrid.setAttribute("data-cf-sidebar-grid", "true");
    releasesSection.setAttribute("data-cf-releases-section", "true");
    if (aboutSection && aboutSection.parentElement === sidebarGrid) {
      aboutSection.setAttribute("data-cf-about-section", "true");
    }

    const tagLink = releasesSection.querySelector('a[href*="/releases/tag/"]:not(.cf-release-notes-full-link)');
    if (!tagLink) return;

    tagLink.setAttribute("data-cf-release-card", "true");

    if (releasesSection.querySelector(".cf-release-enhancements")) return;

    const tagHref = tagLink.getAttribute("href") || "";
    const tagMatch = tagHref.match(/^\\/([^/]+)\\/([^/]+)\\/releases\\/tag\\/(.+)$/);
    if (!tagMatch) return;

    const owner = tagMatch[1];
    const repo = tagMatch[2];
    const rawTag = decodeURIComponent(tagMatch[3]);
    const meta = resolveRepoMetadata();
    const compareTarget = resolveReleaseCompareRef(meta && meta.branch);
    const encodedRef = compareTarget.ref.split("/").map(encodeURIComponent).join("/");
    const encodedTag = rawTag.split("/").map(encodeURIComponent).join("/");

    const enhancements = document.createElement("div");
    enhancements.className = "cf-release-enhancements";

    const changelogBtn = document.createElement("button");
    changelogBtn.type = "button";
    changelogBtn.className = "cf-release-action-btn";
    changelogBtn.setAttribute("data-testid", "cf-release-notes-toggle");
    changelogBtn.setAttribute("aria-expanded", "false");
    changelogBtn.title = "Preview changelog for " + rawTag;
    const changelogLabel = document.createElement("span");
    changelogLabel.textContent = "Changelog";
    changelogBtn.innerHTML =
      '<svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="currentColor"><path d="M0 1.75A.75.75 0 0 1 .75 1h4.253c1.227 0 2.317.59 3 1.501A3.743 3.743 0 0 1 11.006 1h4.245a.75.75 0 0 1 .75.75v10.5a.75.75 0 0 1-.75.75h-4.507a2.25 2.25 0 0 0-1.591.659l-.622.621a.75.75 0 0 1-1.06 0l-.622-.621A2.25 2.25 0 0 0 5.258 13H.75a.75.75 0 0 1-.75-.75Zm7.251 10.324.004-5.073-.002-2.253A2.25 2.25 0 0 0 5.003 2.5H1.5v9h3.757a3.75 3.75 0 0 1 1.994.574ZM8.755 4.75l-.004 7.322a3.752 3.752 0 0 1 1.992-.572H14.5v-9h-3.495a2.25 2.25 0 0 0-2.25 2.25Z"></path></svg>';
    changelogBtn.appendChild(changelogLabel);

    const compareLink = document.createElement("a");
    compareLink.className = "cf-release-action-btn";
    compareLink.setAttribute("data-testid", "cf-release-compare-link");
    compareLink.href = "/" + owner + "/" + repo + "/compare/" + encodedTag + "..." + encodedRef;
    compareLink.title = "Compare commits on " + compareTarget.displayTarget + " since " + rawTag;
    compareLink.innerHTML =
      '<svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="currentColor"><path d="M9.573.677 7.177 3.073a.25.25 0 0 0 0 .354l2.396 2.396A.25.25 0 0 0 10 5.646V4h1a1 1 0 0 1 1 1v5.628a2.251 2.251 0 1 0 1.5 0V5A2.5 2.5 0 0 0 11 2.5h-1V.854a.25.25 0 0 0-.427-.177ZM6 12v-1.646a.25.25 0 0 1 .427-.177l2.396 2.396a.25.25 0 0 1 0 .354l-2.396 2.396A.25.25 0 0 1 6 15.146V13.5H5A2.5 2.5 0 0 1 2.5 11V5.372a2.25 2.25 0 1 1 1.5 0V11a1 1 0 0 0 1 1Zm6.75 0a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5ZM4 3.25a.75.75 0 1 0-1.5 0 .75.75 0 0 0 1.5 0Z"></path></svg><span>Compare</span>';

    const drawer = document.createElement("div");
    drawer.className = "cf-release-notes-drawer";
    drawer.setAttribute("data-testid", "cf-release-notes-drawer");
    drawer.setAttribute("data-cf-drawer-state", "closed");

    const drawerBody = document.createElement("div");
    drawerBody.className = "cf-release-notes-body";

    const drawerFooter = document.createElement("div");
    drawerFooter.className = "cf-release-notes-footer";
    const fullReleaseLink = document.createElement("a");
    fullReleaseLink.className = "cf-release-notes-full-link";
    fullReleaseLink.href = tagHref;
    fullReleaseLink.textContent = "Full release & assets ↗";
    drawerFooter.appendChild(fullReleaseLink);

    drawer.appendChild(drawerBody);
    drawer.appendChild(drawerFooter);

    let drawerState = "closed";
    let cachedSummary = null;

    function setDrawerState(next) {
      drawerState = next;
      drawer.setAttribute("data-cf-drawer-state", next);
      const isExpanded = next !== "closed";
      changelogBtn.setAttribute("aria-expanded", String(isExpanded));
      changelogBtn.setAttribute("aria-label", isExpanded ? "Hide changelog" : "Show changelog");
      changelogLabel.textContent = "Changelog";
    }

    changelogBtn.addEventListener("click", async () => {
      if (drawerState !== "closed") {
        setDrawerState("closed");
        requestAnimationFrame(() => alignLanguagesWithFileBrowser(currentSettings));
        return;
      }

      if (cachedSummary !== null) {
        drawerBody.textContent = cachedSummary;
        setDrawerState("open");
        requestAnimationFrame(() => alignLanguagesWithFileBrowser(currentSettings));
        return;
      }

      drawerBody.textContent = "Loading changelog for " + rawTag + "…";
      setDrawerState("loading");

      try {
        const res = await fetch(tagHref, { credentials: "same-origin" });
        if (res.ok) {
          const html = await res.text();
          const doc = new DOMParser().parseFromString(html, "text/html");
          const mdBody = doc.querySelector(".markdown-body");
          const text = mdBody && mdBody.textContent ? mdBody.textContent.trim() : "";
          cachedSummary = text
            ? text.slice(0, 600) + (text.length > 600 ? "…" : "")
            : "No inline notes found for " + rawTag + ".";
        } else {
          cachedSummary = "Could not preview notes for " + rawTag + ".";
        }
      } catch (e) {
        cachedSummary = "Could not preview notes for " + rawTag + ".";
      }

      if (drawerState === "loading") {
        drawerBody.textContent = cachedSummary;
        setDrawerState("open");
        requestAnimationFrame(() => alignLanguagesWithFileBrowser(currentSettings));
      }
    });

    enhancements.appendChild(changelogBtn);
    enhancements.appendChild(compareLink);

    tagLink.insertAdjacentElement("afterend", enhancements);
    enhancements.insertAdjacentElement("afterend", drawer);
  }

  const originalControlLocation = new WeakMap();

  function rememberOriginalLocation(el) {
    if (!originalControlLocation.has(el) && el.parentElement) {
      originalControlLocation.set(el, {
        parent: el.parentElement,
        nextSibling: el.nextSibling
      });
    }
  }

  function restoreMovedControlsFromWrapper(wrapper) {
    const movedNodes = Array.from(
      wrapper.querySelectorAll('[data-cf-in-miller="gotofile"], [data-cf-in-miller="addfile"], [data-cf-moved-gotofile="true"], [data-cf-moved-addfile="true"]')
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

  function removeMillerWrapperSafely(wrapper) {
    restoreMovedControlsFromWrapper(wrapper);
    wrapper.remove();
  }

  let hydrationFallbackTimer = null;
  let hydrationTimedOut = false;

  function isReactAppHydrating() {
    if (hydrationTimedOut) return false;
    const reactApp = document.querySelector('react-app[app-name="code-view"], react-app[data-ssr="true"]');
    if (!reactApp) return false;
    if (reactApp.classList.contains("loaded")) return false;

    const dirContent = document.querySelector('[data-testid="directory-content"]');
    if (dirContent && Object.keys(dirContent).some((k) => k.indexOf("__reactFiber$") === 0)) {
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

  const GITHUB_OCTICON_SPECS = {
    directory: {
      octiconClass: "octicon-file-directory-fill",
      roleClass: "icon-directory cf-miller-icon-dir",
      domSelectors: ["svg.octicon-file-directory-fill", "svg.octicon-file-directory"],
      fallbackPaths: [
        "M1.75 1A1.75 1.75 0 0 0 0 2.75v10.5C0 14.216.784 15 1.75 15h12.5A1.75 1.75 0 0 0 16 13.25v-8.5A1.75 1.75 0 0 0 14.25 3H7.5a.25.25 0 0 1-.2-.1l-.9-1.2C6.07 1.26 5.55 1 5 1H1.75Z"
      ]
    },
    directory_open: {
      octiconClass: "octicon-file-directory-open-fill",
      roleClass: "icon-directory cf-miller-icon-dir",
      domSelectors: ["svg.octicon-file-directory-open-fill"],
      fallbackPaths: [
        "M.513 1.513A1.75 1.75 0 0 1 1.75 1h3.5c.55 0 1.07.26 1.4.7l.9 1.2a.25.25 0 0 0 .2.1H13a1 1 0 0 1 1 1v.5H2.75a.75.75 0 0 0 0 1.5h11.978a1 1 0 0 1 .994 1.117L15 13.25A1.75 1.75 0 0 1 13.25 15H1.75A1.75 1.75 0 0 1 0 13.25V2.75c0-.464.184-.91.513-1.237Z"
      ]
    },
    file: {
      octiconClass: "octicon-file",
      roleClass: "color-fg-muted cf-miller-icon-file",
      domSelectors: ["svg.octicon-file"],
      fallbackPaths: [
        "M2 1.75C2 .784 2.784 0 3.75 0h6.586c.464 0 .909.184 1.237.513l2.914 2.914c.329.328.513.773.513 1.237v9.586A1.75 1.75 0 0 1 13.25 16h-9.5A1.75 1.75 0 0 1 2 14.25Zm1.75-.25a.25.25 0 0 0-.25.25v12.5c0 .138.112.25.25.25h9.5a.25.25 0 0 0 .25-.25V6h-2.75A1.75 1.75 0 0 1 9 4.25V1.5Zm6.75.062V4.25c0 .138.112.25.25.25h2.688l-.011-.013-2.914-2.914-.013-.011Z"
      ]
    },
    submodule: {
      octiconClass: "octicon-file-submodule",
      roleClass: "icon-directory cf-miller-icon-dir",
      domSelectors: ["svg.octicon-file-submodule"],
      fallbackPaths: [
        "M0 2.75C0 1.784.784 1 1.75 1H5c.55 0 1.07.26 1.4.7l.9 1.2a.25.25 0 0 0 .2.1h6.75c.966 0 1.75.784 1.75 1.75v8.5A1.75 1.75 0 0 1 14.25 15H1.75A1.75 1.75 0 0 1 0 13.25Zm9.42 9.36 2.883-2.677a.25.25 0 0 0 0-.366L9.42 6.39a.249.249 0 0 0-.42.183V8.5H4.75a.75.75 0 0 0 0 1.5H9v1.927c0 .218.26.331.42.183Z"
      ]
    },
    symlink_directory: {
      octiconClass: "octicon-file-symlink-directory",
      roleClass: "icon-directory cf-miller-icon-dir",
      domSelectors: ["svg.octicon-file-symlink-directory", "svg.octicon-file-directory-symlink"],
      fallbackPaths: [
        "M1.75 1A1.75 1.75 0 0 0 0 2.75v10.5C0 14.216.784 15 1.75 15h12.5A1.75 1.75 0 0 0 16 13.25v-8.5A1.75 1.75 0 0 0 14.25 3H7.5a.25.25 0 0 1-.2-.1l-.9-1.2C6.07 1.26 5.55 1 5 1H1.75Zm4 11a.75.75 0 0 1-.75-.75v-1.5a.75.75 0 0 1 1.5 0v.69l1.72-1.72a.75.75 0 1 1 1.06 1.06L7.56 11.5h.69a.75.75 0 0 1 0 1.5h-2.5Z"
      ]
    },
    symlink_file: {
      octiconClass: "octicon-file-symlink-file",
      roleClass: "color-fg-muted cf-miller-icon-file",
      domSelectors: ["svg.octicon-file-symlink-file"],
      fallbackPaths: [
        "M2 1.75C2 .784 2.784 0 3.75 0h6.586c.464 0 .909.184 1.237.513l2.914 2.914c.329.328.513.773.513 1.237v9.586A1.75 1.75 0 0 1 13.25 16h-9.5A1.75 1.75 0 0 1 2 14.25Zm1.75-.25a.25.25 0 0 0-.25.25v12.5c0 .138.112.25.25.25h9.5a.25.25 0 0 0 .25-.25V6h-2.75A1.75 1.75 0 0 1 9 4.25V1.5Zm6.75.062V4.25c0 .138.112.25.25.25h2.688l-.011-.013-2.914-2.914-.013-.011ZM5.75 12a.75.75 0 0 1-.75-.75v-1.5a.75.75 0 0 1 1.5 0v.69l1.72-1.72a.75.75 0 1 1 1.06 1.06L7.56 11.5h.69a.75.75 0 0 1 0 1.5h-2.5Z"
      ]
    },
    chevron_right: {
      octiconClass: "octicon-chevron-right",
      roleClass: "cf-miller-chevron",
      domSelectors: ["svg.octicon-chevron-right"],
      fallbackPaths: [
        "M6.22 3.22a.75.75 0 0 1 1.06 0l4.25 4.25a.75.75 0 0 1 0 1.06l-4.25 4.25a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L9.94 8 6.22 4.28a.75.75 0 0 1 0-1.06Z"
      ]
    },
    link_external: {
      octiconClass: "octicon-link-external",
      roleClass: "cf-miller-open-icon",
      domSelectors: ["svg.octicon-link-external"],
      fallbackPaths: [
        "M3.75 2h3.5a.75.75 0 0 1 0 1.5h-3.5a.25.25 0 0 0-.25.25v8.5c0 .138.112.25.25.25h8.5a.25.25 0 0 0 .25-.25v-3.5a.75.75 0 0 1 1.5 0v3.5A1.75 1.75 0 0 1 12.25 14h-8.5A1.75 1.75 0 0 1 2 12.25v-8.5C2 2.784 2.784 2 3.75 2Zm6.854-1h4.146a.25.25 0 0 1 .25.25v4.146a.25.25 0 0 1-.427.177L13.03 4.03 9.28 7.78a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042l3.75-3.75-1.543-1.543A.25.25 0 0 1 10.604 1Z"
      ]
    },
    repo: {
      octiconClass: "octicon-repo",
      roleClass: "cf-miller-repo-icon",
      domSelectors: ["svg.octicon-repo"],
      fallbackPaths: [
        "M2 2.5A2.5 2.5 0 0 1 4.5 0h8.75a.75.75 0 0 1 .75.75v12.5a.75.75 0 0 1-.75.75h-2.5a.75.75 0 0 1 0-1.5h1.75v-2h-8a1 1 0 0 0-.714 1.7.75.75 0 1 1-1.072 1.05A2.495 2.495 0 0 1 2 11.5Zm10.5-1h-8a1 1 0 0 0-1 1v6.708A2.486 2.486 0 0 1 4.5 9h8ZM5 12.25a.25.25 0 0 1 .25-.25h3.5a.25.25 0 0 1 .25.25v3.25a.25.25 0 0 1-.4.2l-1.45-1.087a.249.249 0 0 0-.3 0L5.4 15.7a.25.25 0 0 1-.4-.2Z"
      ]
    }
  };

  const SVG_NS = "http://www.w3.org/2000/svg";
  const SAFE_SVG_TAGS = new Set(["path", "circle", "rect", "polygon", "polyline", "line", "ellipse", "g"]);
  const SAFE_SVG_ATTRS = new Set([
    "d", "cx", "cy", "r", "rx", "ry", "x", "y", "width", "height",
    "points", "x1", "y1", "x2", "y2", "fill-rule", "clip-rule", "transform"
  ]);
  const githubDomOcticonCache = new Map();

  function normalizeTreeEntryContentType(rawContentType, fallbackType) {
    if (
      rawContentType === "directory" ||
      rawContentType === "submodule" ||
      rawContentType === "symlink_directory" ||
      rawContentType === "symlink_file" ||
      rawContentType === "file"
    ) {
      return rawContentType;
    }
    return fallbackType === "dir" ? "directory" : "file";
  }

  function detectTableRowContentType(row, fallbackType) {
    if (row.querySelector("svg.octicon-file-submodule")) return "submodule";
    if (row.querySelector("svg.octicon-file-symlink-directory, svg.octicon-file-directory-symlink")) {
      return "symlink_directory";
    }
    if (row.querySelector("svg.octicon-file-symlink-file")) return "symlink_file";
    return fallbackType === "dir" ? "directory" : "file";
  }

  function resolveFileBrowserIconKind(entry, isSelected) {
    const normalized = normalizeTreeEntryContentType(entry && entry.contentType, entry ? entry.type : "file");
    if (normalized === "submodule") return "submodule";
    if (normalized === "symlink_directory") return "symlink_directory";
    if (normalized === "symlink_file") return "symlink_file";
    if (normalized === "directory") return isSelected ? "directory_open" : "directory";
    return "file";
  }

  function cloneSafeSvgGeometry(source, target) {
    let copiedAny = false;
    const children = Array.from(source.children || []);
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      const tag = (child.tagName || "").toLowerCase();
      if (!SAFE_SVG_TAGS.has(tag)) continue;
      const cloned = document.createElementNS(SVG_NS, tag);
      const attrs = Array.from(child.attributes || []);
      for (let j = 0; j < attrs.length; j++) {
        const name = attrs[j].name.toLowerCase();
        if (SAFE_SVG_ATTRS.has(name)) {
          cloned.setAttribute(name, attrs[j].value);
        }
      }
      if (tag === "g") {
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

  function createGitHubOcticon(kind, size) {
    const iconSize = typeof size === "number" ? size : 16;
    const spec = GITHUB_OCTICON_SPECS[kind] || GITHUB_OCTICON_SPECS.file;
    let template = githubDomOcticonCache.get(kind) || null;
    let source = template ? "github_dom" : "fallback";

    if (!template && typeof document.querySelectorAll === "function") {
      for (let s = 0; s < spec.domSelectors.length; s++) {
        const candidates = Array.from(document.querySelectorAll(spec.domSelectors[s]));
        const nativeSvg = candidates.find(
          (el) => !el.closest || !el.closest(".cf-miller-wrapper, .cf-file-modal-backdrop, .cf-sidebar-miller-bar")
        );
        if (!nativeSvg) continue;
        const cleanTemplate = document.createElementNS(SVG_NS, "svg");
        cleanTemplate.setAttribute("viewBox", nativeSvg.getAttribute("viewBox") || "0 0 16 16");
        if (cloneSafeSvgGeometry(nativeSvg, cleanTemplate)) {
          githubDomOcticonCache.set(kind, cleanTemplate);
          template = cleanTemplate;
          source = "github_dom";
          break;
        }
      }
    }

    let svg;
    if (template) {
      svg = template.cloneNode(true);
    } else {
      svg = document.createElementNS(SVG_NS, "svg");
      svg.setAttribute("viewBox", "0 0 16 16");
      for (let p = 0; p < spec.fallbackPaths.length; p++) {
        const path = document.createElementNS(SVG_NS, "path");
        path.setAttribute("d", spec.fallbackPaths[p]);
        svg.appendChild(path);
      }
    }

    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.setAttribute("width", String(iconSize));
    svg.setAttribute("height", String(iconSize));
    svg.setAttribute("fill", "currentColor");
    svg.setAttribute("class", "octicon " + spec.octiconClass + " cf-miller-icon " + spec.roleClass);
    svg.setAttribute("data-cf-icon-kind", kind);
    svg.setAttribute("data-cf-icon-source", source);
    return svg;
  }

  function findRootFilesTable() {
    return (
      document.querySelector('table[aria-labelledby="folders-and-files"]') ||
      document.querySelector('[data-testid="directory-content"] table')
    );
  }

  function isInTreeView() {
    if (
      document.querySelector(
        '#repos-file-tree, #repos-file-tree-sidebar, [data-testid="repos-file-tree-container"], nav[aria-label="File Tree Navigation"]'
      )
    ) {
      return true;
    }
    if (/^\\/[^/]+\\/[^/]+\\/blob\\//.test(window.location.pathname)) {
      return true;
    }
    const table = findRootFilesTable();
    if (table) {
      if (
        table.querySelector('[data-testid="up-tree"], a[aria-label="Parent directory"]') ||
        Array.from(table.querySelectorAll("tbody tr a")).some((a) => (a.textContent || "").trim() === "..")
      ) {
        return true;
      }
      return false;
    }
    return false;
  }

  function resolveRepoMetadata() {
    const pathParts = window.location.pathname.split("/").filter(Boolean);
    if (pathParts.length < 2) return null;
    const owner = pathParts[0];
    const repo = pathParts[1];

    let branch = "";
    const embeddedEl = document.querySelector('script[data-target="react-app.embeddedData"]');
    if (embeddedEl && embeddedEl.textContent) {
      try {
        const parsed = JSON.parse(embeddedEl.textContent);
        const p = (parsed && parsed.payload) ? parsed.payload : {};
        const refInfo =
          p.refInfo ||
          (p.codeViewTreeRoute && p.codeViewTreeRoute.refInfo) ||
          (p.codeViewLayoutRoute && p.codeViewLayoutRoute.refInfo) ||
          (p.codeViewRepoRoute && p.codeViewRepoRoute.refInfo);
        if (refInfo && typeof refInfo.name === "string" && refInfo.name) {
          branch = refInfo.name;
        }
      } catch (e) {}
    }

    if (!branch) {
      const branchBtn = document.querySelector(
        '#repos-file-tree button[id*="ref-picker"], #ref-picker-repos-header-ref-selector, [data-hotkey="w"]'
      );
      const btnText = branchBtn && branchBtn.textContent ? branchBtn.textContent.trim() : "";
      if (btnText) branch = btnText;
    }

    if (!branch) {
      branch = pathParts[3] ? decodeURIComponent(pathParts[3]) : "main";
    }

    const encodedBranch = branch.split("/").map(encodeURIComponent).join("/");
    return {
      owner,
      repo,
      branch,
      treeBaseUrl: "/" + owner + "/" + repo + "/tree/" + encodedBranch + "/",
      blobBaseUrl: "/" + owner + "/" + repo + "/blob/" + encodedBranch + "/"
    };
  }

  function parseRepoContextFromTable(table) {
    const meta = resolveRepoMetadata();
    if (!meta) return null;
    let owner = meta.owner;
    let repo = meta.repo;
    let branch = meta.branch;
    let treeBaseUrl = meta.treeBaseUrl;
    let blobBaseUrl = meta.blobBaseUrl;

    const rows = Array.from(table.querySelectorAll("tbody tr"));
    const seen = new Set();
    const rootEntries = [];

    for (const row of rows) {
      if (row.getAttribute("data-testid") === "view-all-files-row") continue;
      const links = Array.from(row.querySelectorAll('a[href*="/tree/"], a[href*="/blob/"]'));
      const link = links.find((a) => {
        const txt = a.textContent ? a.textContent.trim() : "";
        return Boolean(txt && txt !== "..");
      });
      if (!link) continue;

      const rawHref = link.getAttribute("href") || "";
      const href = rawHref.replace(/^https?:\\/\\/github\\.com/, "");
      const visibleName = link.textContent ? link.textContent.trim() : "";
      if (!href || !visibleName || visibleName === "..") continue;

      const typeMatch = href.match(/^\\/([^/]+)\\/([^/]+)\\/(tree|blob)\\/(.+)$/);
      if (!typeMatch) continue;

      const itemType = typeMatch[3] === "tree" ? "dir" : "file";
      const refAndPath = typeMatch[4];
      let itemPath = visibleName;
      const decodedRefAndPath = decodeURIComponent(refAndPath);

      if (decodedRefAndPath.endsWith("/" + visibleName)) {
        branch = decodedRefAndPath.slice(0, decodedRefAndPath.length - visibleName.length - 1);
        itemPath = visibleName;
      } else {
        const slashIdx = decodedRefAndPath.indexOf("/");
        if (slashIdx !== -1) {
          branch = decodedRefAndPath.slice(0, slashIdx);
          itemPath = decodedRefAndPath.slice(slashIdx + 1);
        }
      }

      const encodedBranch = branch.split("/").map(encodeURIComponent).join("/");
      treeBaseUrl = "/" + owner + "/" + repo + "/tree/" + encodedBranch + "/";
      blobBaseUrl = "/" + owner + "/" + repo + "/blob/" + encodedBranch + "/";

      if (seen.has(itemPath)) continue;
      seen.add(itemPath);
      rootEntries.push({
        name: visibleName,
        path: itemPath,
        type: itemType,
        contentType: detectTableRowContentType(row, itemType),
        url: href
      });
    }

    const embeddedEl = document.querySelector('script[data-target="react-app.embeddedData"]');
    if (embeddedEl && embeddedEl.textContent) {
      try {
        const parsed = JSON.parse(embeddedEl.textContent);
        const p = (parsed && parsed.payload) ? parsed.payload : {};
        const routePath =
          (p.codeViewTreeRoute && p.codeViewTreeRoute.path) ||
          (p.codeViewRepoRoute && p.codeViewRepoRoute.path) ||
          "";
        if (!routePath || routePath === "/") {
          const tempCtx = { owner, repo, branch, treeBaseUrl, blobBaseUrl, rootEntries: [] };
          const fromPayload = extractTreeItemsFromPayload(parsed, tempCtx, "");
          if (fromPayload) {
            for (const item of fromPayload) {
              if (!seen.has(item.path)) {
                seen.add(item.path);
                rootEntries.push(item);
              }
            }
          }
        }
      } catch (e) {}
    }

    if (rootEntries.length === 0) return null;
    rootEntries.sort((a, b) => {
      if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    return { owner, repo, branch, treeBaseUrl, blobBaseUrl, rootEntries };
  }

  function extractTreeItemsFromPayload(data, repoCtx, parentPath) {
    const payload = (data && data.payload) ? data.payload : data;
    if (!payload || typeof payload !== "object") return null;

    const treeObj =
      payload.tree ||
      (payload.codeViewTreeRoute && payload.codeViewTreeRoute.tree) ||
      (payload.codeViewLayoutRoute && payload.codeViewLayoutRoute.tree) ||
      (payload.codeViewRepoRoute && payload.codeViewRepoRoute.tree);

    const rawItems = treeObj && treeObj.items;
    if (!Array.isArray(rawItems) || rawItems.length === 0) return null;

    const entries = rawItems.map((it) => {
      const isDir =
        it.contentType === "directory" ||
        it.contentType === "submodule" ||
        it.contentType === "symlink_directory";
      const name = it.name || (it.path ? it.path.split("/").pop() : "unknown");
      const fullPath =
        it.path && (!parentPath || it.path.indexOf(parentPath + "/") === 0)
          ? it.path
          : parentPath
            ? parentPath + "/" + name
            : name;
      const encodedPath = fullPath.split("/").map(encodeURIComponent).join("/");
      const fallbackType = isDir ? "dir" : "file";
      return {
        name,
        path: fullPath,
        type: fallbackType,
        contentType: normalizeTreeEntryContentType(it.contentType, fallbackType),
        url: (isDir ? repoCtx.treeBaseUrl : repoCtx.blobBaseUrl) + encodedPath
      };
    });

    entries.sort((a, b) => {
      if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    return entries;
  }

  async function fetchDirectoryChildren(dirEntry, repoCtx) {
    if (folderEntriesCache.has(dirEntry.url)) {
      return folderEntriesCache.get(dirEntry.url);
    }

    // Strategy 1: Same-origin GitHub JSON request (works on Private & Public repos with session cookies)
    try {
      const res = await fetch(dirEntry.url, {
        headers: {
          Accept: "application/json",
          "X-Requested-With": "XMLHttpRequest"
        },
        credentials: "same-origin"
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
        } catch (e) {
          const doc = new DOMParser().parseFromString(text, "text/html");
          const scriptEl = doc.querySelector('script[data-target="react-app.embeddedData"]');
          if (scriptEl && scriptEl.textContent) {
            try {
              const extracted = extractTreeItemsFromPayload(JSON.parse(scriptEl.textContent), repoCtx, dirEntry.path);
              if (extracted && extracted.length > 0) {
                folderEntriesCache.set(dirEntry.url, extracted);
                return extracted;
              }
            } catch (err) {}
          }
        }
      }
    } catch (e) {}

    // Strategy 2: Same-origin HTML page scrape (embeddedData or table rows)
    try {
      const htmlRes = await fetch(dirEntry.url, { credentials: "same-origin" });
      if (htmlRes.ok) {
        const htmlText = await htmlRes.text();
        const doc = new DOMParser().parseFromString(htmlText, "text/html");
        const scriptEl = doc.querySelector('script[data-target="react-app.embeddedData"]');
        if (scriptEl && scriptEl.textContent) {
          try {
            const extracted = extractTreeItemsFromPayload(JSON.parse(scriptEl.textContent), repoCtx, dirEntry.path);
            if (extracted && extracted.length > 0) {
              folderEntriesCache.set(dirEntry.url, extracted);
              return extracted;
            }
          } catch (err) {}
        }

        const subTable = doc.querySelector('table[aria-labelledby="folders-and-files"]');
        if (subTable) {
          const rows = Array.from(subTable.querySelectorAll("tbody tr"));
          const scraped = [];
          for (const row of rows) {
            const links = Array.from(row.querySelectorAll('a[href*="/tree/"], a[href*="/blob/"]'));
            const link = links.find((a) => {
              const txt = a.textContent ? a.textContent.trim() : "";
              return Boolean(txt && txt !== "..");
            });
            const name = link && link.textContent ? link.textContent.trim() : "";
            const href = link ? (link.getAttribute("href") || "") : "";
            if (!name || name === ".." || !href) continue;
            const isDir = href.includes("/tree/");
            const fullPath = dirEntry.path ? (dirEntry.path + "/" + name) : name;
            const fallbackType = isDir ? "dir" : "file";
            scraped.push({
              name,
              path: fullPath,
              type: fallbackType,
              contentType: detectTableRowContentType(row, fallbackType),
              url: href
            });
          }
          if (scraped.length > 0) {
            scraped.sort((a, b) => (a.type !== b.type ? (a.type === "dir" ? -1 : 1) : a.name.localeCompare(b.name)));
            folderEntriesCache.set(dirEntry.url, scraped);
            return scraped;
          }
        }
      }
    } catch (e) {}

    // Strategy 3: Public GitHub Contents API fallback
    try {
      const apiPath = dirEntry.path ? ("/" + dirEntry.path) : "";
      const apiRes = await fetch(
        "https://api.github.com/repos/" + repoCtx.owner + "/" + repoCtx.repo + "/contents" + apiPath + "?ref=" + encodeURIComponent(repoCtx.branch)
      );
      if (apiRes.ok) {
        const items = await apiRes.json();
        if (Array.isArray(items)) {
          const mapped = items.map((it) => {
            const isDir = it.type === "dir" || it.type === "submodule";
            const fallbackType = isDir ? "dir" : "file";
            const contentType =
              it.type === "submodule"
                ? "submodule"
                : it.type === "symlink"
                  ? "symlink_file"
                  : fallbackType === "dir"
                    ? "directory"
                    : "file";
            const encodedPath = it.path.split("/").map(encodeURIComponent).join("/");
            return {
              name: it.name,
              path: it.path,
              type: fallbackType,
              contentType,
              url: (isDir ? repoCtx.treeBaseUrl : repoCtx.blobBaseUrl) + encodedPath
            };
          });
          mapped.sort((a, b) => (a.type !== b.type ? (a.type === "dir" ? -1 : 1) : a.name.localeCompare(b.name)));
          folderEntriesCache.set(dirEntry.url, mapped);
          return mapped;
        }
      }
    } catch (e) {}

    return [];
  }

  /* ==========================================================================
   * Performant Virtualized File Preview Modal (Double-Click File in Browser)
   * ========================================================================== */
  const CF_MAX_PREVIEW_BYTES = 512 * 1024;
  const CF_MAX_PREVIEW_LINES = 10000;
  const CF_MAX_ENVELOPE_BYTES = 6 * 1024 * 1024;
  const CF_CODE_ROW_HEIGHT = 20;
  const CF_VIRTUAL_OVERSCAN = 24;
  const CF_PREVIEW_CACHE_LIMIT = 12;
  const CF_SAFE_PL_CLASS_RE = /^pl-[a-z0-9-]+(?:\\s+pl-[a-z0-9-]+)*$/i;
  const CF_MARKDOWN_FILE_RE = /\\.(?:md|markdown|mdown|mkd|mkdn|mkdown|mdx)$/i;
  const CF_ROOT_README_RE = /^readme(?:\\.(?:md|markdown|mdown|mkd|mkdn|mkdown|mdx))?$/i;
  const CF_SAFE_DATA_IMAGE_RE = /^data:image\\/(?:png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=\\s]+$/i;
  const CF_URL_CTRL_RE = /[\\u0000-\\u001f\\u007f]+/g;

  const CF_SAFE_MD_TAGS = new Set([
    "article", "section", "div", "span", "p", "br", "hr",
    "h1", "h2", "h3", "h4", "h5", "h6",
    "a", "strong", "b", "em", "i", "del", "s", "ins", "mark", "small", "sub", "sup", "kbd", "abbr", "q", "cite",
    "ul", "ol", "li", "dl", "dt", "dd",
    "blockquote", "pre", "code", "var", "samp",
    "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "colgroup", "col",
    "details", "summary",
    "img", "picture", "source", "figure", "figcaption",
    "input"
  ]);

  const CF_SAFE_SVG_TAGS = new Set([
    "svg", "g", "path", "circle", "rect", "line", "polyline", "polygon", "title"
  ]);

  const CF_DROP_SUBTREE_TAGS = new Set([
    "script", "style", "iframe", "object", "embed", "applet", "form", "textarea",
    "select", "option", "button", "meta", "link", "base", "template", "noscript",
    "foreignobject", "math"
  ]);

  const CF_SAFE_MD_ATTRS = new Set([
    "class", "id", "dir", "lang", "title", "alt", "align", "valign",
    "width", "height", "colspan", "rowspan", "scope", "start", "reversed",
    "open", "role", "aria-label", "aria-hidden", "aria-labelledby", "itemprop",
    "tabindex", "href", "src", "srcset", "media", "type", "checked", "disabled",
    "viewbox", "d", "fill", "fill-rule", "clip-rule", "stroke", "stroke-width",
    "cx", "cy", "r", "x", "y", "rx", "ry", "x1", "y1", "x2", "y2", "points",
    "loading", "decoding"
  ]);

  const filePreviewCache = new Map();

  function isMarkdownPreviewFile(filename, language) {
    if (typeof language === "string" && /^markdown$/i.test(language.trim())) return true;
    return typeof filename === "string" && CF_MARKDOWN_FILE_RE.test(filename.trim());
  }

  function isRootReadmeFilePath(path) {
    if (typeof path !== "string") return false;
    const trimmed = path.trim().replace(/^\\/+/, "");
    if (!trimmed || trimmed.indexOf("/") !== -1) return false;
    return CF_ROOT_README_RE.test(trimmed);
  }

  function sanitizeMarkdownUrl(rawUrl, kind) {
    if (typeof rawUrl !== "string") return null;
    const cleaned = rawUrl.replace(CF_URL_CTRL_RE, "").trim();
    if (!cleaned || cleaned.startsWith("//")) return null;
    if (
      cleaned.startsWith("#") ||
      cleaned.startsWith("/") ||
      cleaned.startsWith("./") ||
      cleaned.startsWith("../") ||
      cleaned.startsWith("?")
    ) {
      return cleaned;
    }
    if (kind === "src" && CF_SAFE_DATA_IMAGE_RE.test(cleaned)) {
      return cleaned;
    }
    const schemeMatch = cleaned.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
    if (!schemeMatch) return cleaned;
    const scheme = schemeMatch[1].toLowerCase();
    if (scheme === "https" || scheme === "http") return cleaned;
    if (kind === "href" && scheme === "mailto") return cleaned;
    return null;
  }

  function buildSanitizedMarkdownFragment(rawHtml) {
    const frag = document.createDocumentFragment();
    if (!rawHtml || typeof rawHtml !== "string") return frag;

    const parsedDoc = new DOMParser().parseFromString(rawHtml, "text/html");
    const SVG_NS = "http://www.w3.org/2000/svg";

    function sanitizeNode(node, insideSvg) {
      if (node.nodeType === 3) {
        return document.createTextNode(node.textContent || "");
      }
      if (node.nodeType !== 1) {
        return null;
      }

      const tag = node.tagName.toLowerCase();
      if (CF_DROP_SUBTREE_TAGS.has(tag)) return null;

      const isSvgTag = CF_SAFE_SVG_TAGS.has(tag);
      const isHtmlTag = !insideSvg && CF_SAFE_MD_TAGS.has(tag);

      if (!isSvgTag && !isHtmlTag) {
        const wrapperFrag = document.createDocumentFragment();
        const kids = Array.from(node.childNodes);
        for (let i = 0; i < kids.length; i++) {
          const cleanChild = sanitizeNode(kids[i], insideSvg);
          if (cleanChild) wrapperFrag.appendChild(cleanChild);
        }
        return wrapperFrag;
      }

      if (tag === "input") {
        const typeVal = (node.getAttribute("type") || "").trim().toLowerCase();
        if (typeVal !== "checkbox") return null;
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.disabled = true;
        if (node.hasAttribute("checked")) checkbox.checked = true;
        const cls = node.getAttribute("class");
        if (cls) checkbox.className = cls;
        return checkbox;
      }

      const dstEl = isSvgTag
        ? document.createElementNS(SVG_NS, tag)
        : document.createElement(tag);

      let hasExternalHref = false;
      const attrs = Array.from(node.attributes);
      for (let i = 0; i < attrs.length; i++) {
        const attr = attrs[i];
        const lower = attr.name.toLowerCase();
        if (lower.startsWith("on") || !CF_SAFE_MD_ATTRS.has(lower)) continue;

        if (lower === "href") {
          const safeHref = sanitizeMarkdownUrl(attr.value, "href");
          if (!safeHref) continue;
          dstEl.setAttribute("href", safeHref);
          if (/^https?:\\/\\//i.test(safeHref)) hasExternalHref = true;
          continue;
        }

        if (lower === "src") {
          const safeSrc = sanitizeMarkdownUrl(attr.value, "src");
          if (!safeSrc) continue;
          dstEl.setAttribute("src", safeSrc);
          continue;
        }

        if (lower === "srcset") {
          const safeEntries = attr.value
            .split(",")
            .map((p) => p.trim())
            .filter(Boolean)
            .map((entry) => {
              const parts = entry.split(/\\s+/);
              const safeUrl = sanitizeMarkdownUrl(parts[0], "src");
              return safeUrl ? [safeUrl].concat(parts.slice(1)).join(" ") : null;
            })
            .filter(Boolean);
          if (safeEntries.length > 0) {
            dstEl.setAttribute("srcset", safeEntries.join(", "));
          }
          continue;
        }

        const outAttrName = lower === "viewbox" ? "viewBox" : lower;
        dstEl.setAttribute(outAttrName, attr.value);
      }

      if (tag === "a" && hasExternalHref) {
        dstEl.setAttribute("target", "_blank");
        dstEl.setAttribute("rel", "noopener noreferrer");
      }

      const nextInsideSvg = insideSvg || isSvgTag;
      const children = Array.from(node.childNodes);
      for (let i = 0; i < children.length; i++) {
        const cleanChild = sanitizeNode(children[i], nextInsideSvg);
        if (cleanChild) dstEl.appendChild(cleanChild);
      }
      return dstEl;
    }

    const bodyChildren = Array.from(parsedDoc.body.childNodes);
    for (let i = 0; i < bodyChildren.length; i++) {
      const clean = sanitizeNode(bodyChildren[i], false);
      if (clean) frag.appendChild(clean);
    }
    return frag;
  }

  function findOnPageRenderedReadme(item) {
    if (!isRootReadmeFilePath(item.path)) return null;
    const article =
      document.querySelector('[data-cf-readme-branch="true"] article.markdown-body') ||
      document.querySelector("#readme article.markdown-body") ||
      document.querySelector('[data-testid="readme"] article.markdown-body') ||
      document.querySelector('article.markdown-body[itemprop="text"]');
    if (!article) return null;
    if (article.closest && article.closest(".cf-file-modal-backdrop")) return null;
    const html = article.outerHTML;
    return html && html.trim().length > 0 ? html : null;
  }

  function formatPreviewBytes(bytes) {
    if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return "Unknown size";
    if (bytes < 1024) return Math.round(bytes) + " B";
    if (bytes < 1024 * 1024) {
      const kb = bytes / 1024;
      return (kb >= 100 ? Math.round(kb) : Number(kb.toFixed(1))) + " KB";
    }
    return Number((bytes / (1024 * 1024)).toFixed(2)) + " MB";
  }

  function parsePreviewSizeLabel(label) {
    if (!label || typeof label !== "string") return null;
    const match = label.trim().match(/^([\\d,.]+)\\s*(bytes?|b|kb|kib|mb|mib|gb|gib)$/i);
    if (!match) return null;
    const num = Number(match[1].replace(/,/g, ""));
    if (!Number.isFinite(num) || num < 0) return null;
    const unit = match[2].toLowerCase();
    if (unit === "b" || unit === "byte" || unit === "bytes") return Math.round(num);
    if (unit === "kb" || unit === "kib") return Math.round(num * 1024);
    if (unit === "mb" || unit === "mib") return Math.round(num * 1024 * 1024);
    if (unit === "gb" || unit === "gib") return Math.round(num * 1024 * 1024 * 1024);
    return null;
  }

  function estimatePreviewLinesBytes(lines) {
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

  function hasBinaryCharacters(lines) {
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

  function extractEmbeddedBlobJsonFast(html) {
    if (!html) return null;
    let markerIdx = html.indexOf('data-target="react-app.embeddedData"');
    if (markerIdx === -1) markerIdx = html.indexOf("data-target='react-app.embeddedData'");
    if (markerIdx === -1) return null;
    const openEnd = html.indexOf(">", markerIdx);
    if (openEnd === -1) return null;
    const closeTag = "</" + "script>";
    const closeIdx = html.indexOf(closeTag, openEnd + 1);
    if (closeIdx === -1) return null;
    const raw = html.slice(openEnd + 1, closeIdx).trim();
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }

  function hasUsableGitHubDirectives(directives) {
    if (!Array.isArray(directives) || directives.length === 0) return false;
    for (let i = 0; i < directives.length; i++) {
      const row = directives[i];
      if (!Array.isArray(row) || row.length === 0) continue;
      for (let j = 0; j < row.length; j++) {
        const token = row[j];
        const rawClass = Array.isArray(token)
          ? token[2]
          : token && typeof token === "object"
            ? token.cssClass || token.className
            : undefined;
        if (typeof rawClass === "string" && CF_SAFE_PL_CLASS_RE.test(rawClass.trim())) {
          return true;
        }
      }
    }
    return false;
  }

  const CF_COLORIZED_SPAN_PROBE_RE = /<span\\b[^>]*\\bclass\\s*=\\s*(?:"pl-[a-z0-9-\\s]+"|'pl-[a-z0-9-\\s]+'|pl-[a-z0-9-]+)/i;

  function hasUsableColorizedLines(colorizedLines) {
    if (!Array.isArray(colorizedLines) || colorizedLines.length === 0) return false;
    for (let i = 0; i < colorizedLines.length; i++) {
      const line = colorizedLines[i];
      if (typeof line === "string" && CF_COLORIZED_SPAN_PROBE_RE.test(line)) {
        return true;
      }
    }
    return false;
  }

  function decodeBasicHtmlEntities(text) {
    if (!text || text.indexOf("&") === -1) return text;
    return text.replace(/&(?:#x([0-9a-fA-F]+)|#(\\d+)|(lt|gt|amp|quot|apos|nbsp));/g, (full, hex, dec, named) => {
      if (hex) {
        const cp = parseInt(hex, 16);
        return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
      }
      if (dec) {
        const cp = parseInt(dec, 10);
        return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
      }
      if (named === "lt") return "<";
      if (named === "gt") return ">";
      if (named === "amp") return "&";
      if (named === "quot") return '"';
      if (named === "apos") return "'";
      if (named === "nbsp") return "\\u00a0";
      return full;
    });
  }

  function appendColorizedLineNodes(target, colorizedHtml, fallbackText) {
    if (!colorizedHtml) {
      target.textContent = fallbackText || " ";
      return;
    }
    const classStack = [];
    const len = colorizedHtml.length;
    let pos = 0;
    let appended = 0;

    function emitChunk(rawChunk) {
      if (!rawChunk) return;
      const decoded = decodeBasicHtmlEntities(rawChunk);
      if (!decoded) return;
      appended += decoded.length;
      const activeClass = classStack.length > 0 ? classStack[classStack.length - 1] : null;
      if (activeClass) {
        const spanEl = document.createElement("span");
        spanEl.className = activeClass;
        spanEl.textContent = decoded;
        target.appendChild(spanEl);
      } else {
        target.appendChild(document.createTextNode(decoded));
      }
    }

    while (pos < len) {
      const lt = colorizedHtml.indexOf("<", pos);
      if (lt === -1) {
        emitChunk(colorizedHtml.slice(pos));
        break;
      }
      if (lt > pos) {
        emitChunk(colorizedHtml.slice(pos, lt));
      }
      const gt = colorizedHtml.indexOf(">", lt + 1);
      if (gt === -1) {
        emitChunk(colorizedHtml.slice(lt));
        break;
      }
      const tagBody = colorizedHtml.slice(lt + 1, gt).trim();
      if (/^\\/span\\b/i.test(tagBody)) {
        if (classStack.length > 0) classStack.pop();
      } else if (/^span\\b/i.test(tagBody)) {
        const m = tagBody.match(/\\bclass\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>\\x60]+))/i);
        const rawCls = m ? String(m[1] || m[2] || m[3] || "").trim() : "";
        const validCls = rawCls && CF_SAFE_PL_CLASS_RE.test(rawCls) ? rawCls : null;
        const inherited = classStack.length > 0 ? classStack[classStack.length - 1] : null;
        classStack.push(validCls || inherited);
      }
      pos = gt + 1;
    }

    if (appended === 0) {
      target.textContent = " ";
    }
  }

  function parseGitHubEmbeddedBlob(rootJson, fallbackFilename) {
    if (!rootJson || typeof rootJson !== "object") return null;
    const payload = rootJson.payload && typeof rootJson.payload === "object" ? rootJson.payload : rootJson;
    const layoutRoute = payload.codeViewBlobLayoutRoute && typeof payload.codeViewBlobLayoutRoute === "object"
      ? payload.codeViewBlobLayoutRoute
      : null;
    const styledBlob = payload["codeViewBlobLayoutRoute.StyledBlob"] && typeof payload["codeViewBlobLayoutRoute.StyledBlob"] === "object"
      ? payload["codeViewBlobLayoutRoute.StyledBlob"]
      : null;
    const legacyBlob = payload.blob && typeof payload.blob === "object" ? payload.blob : null;
    const blobMeta = (layoutRoute && layoutRoute.blob && typeof layoutRoute.blob === "object" ? layoutRoute.blob : null) || legacyBlob;

    if (!blobMeta && !styledBlob) return null;

    const rawLinesSource = (styledBlob && styledBlob.rawLines) || (legacyBlob && legacyBlob.rawLines) || (blobMeta && blobMeta.rawLines);
    const rawLines = Array.isArray(rawLinesSource)
      ? rawLinesSource.map((l) => (typeof l === "string" ? l : String(l == null ? "" : l)))
      : [];

    const directivesSource = (styledBlob && styledBlob.stylingDirectives) || (legacyBlob && legacyBlob.stylingDirectives) || (blobMeta && blobMeta.stylingDirectives);
    const stylingDirectives = Array.isArray(directivesSource) ? directivesSource : null;

    const colorizedSource = (styledBlob && styledBlob.colorizedLines) || (legacyBlob && legacyBlob.colorizedLines) || (blobMeta && blobMeta.colorizedLines);
    const colorizedLines = Array.isArray(colorizedSource)
      ? colorizedSource.map((l) => (typeof l === "string" ? l : String(l == null ? "" : l)))
      : null;

    const headerInfo = blobMeta && blobMeta.headerInfo && typeof blobMeta.headerInfo === "object" ? blobMeta.headerInfo : null;
    const blobSizeLabel = headerInfo && typeof headerInfo.blobSize === "string" ? headerInfo.blobSize.trim() : null;
    const parsedLabelBytes = parsePreviewSizeLabel(blobSizeLabel);
    const estimatedBytes = rawLines.length > 0 ? estimatePreviewLinesBytes(rawLines) : null;
    const byteSize = parsedLabelBytes !== null && estimatedBytes !== null
      ? Math.max(parsedLabelBytes, estimatedBytes)
      : (parsedLabelBytes !== null ? parsedLabelBytes : estimatedBytes);

    const lineInfo = headerInfo && headerInfo.lineInfo && typeof headerInfo.lineInfo === "object" ? headerInfo.lineInfo : null;
    const reportedLoc = lineInfo && typeof lineInfo.truncatedLoc === "string" && /^\\d+$/.test(lineInfo.truncatedLoc)
      ? Number(lineInfo.truncatedLoc)
      : null;
    const lineCount = rawLines.length > 0 ? rawLines.length : (reportedLoc !== null ? reportedLoc : 0);

    const isImage = Boolean(blobMeta && blobMeta.image);
    const viewable = blobMeta ? blobMeta.viewable : undefined;
    const isLarge = Boolean(blobMeta && blobMeta.large);
    const isTruncated = Boolean(blobMeta && blobMeta.truncated);
    const isBinary = isImage || Boolean(blobMeta && blobMeta.isBinary) || (viewable === false && !isLarge && !isTruncated && rawLines.length === 0);

    const language = blobMeta && typeof blobMeta.language === "string" && blobMeta.language.trim()
      ? blobMeta.language.trim()
      : null;
    const rawTab = Number(blobMeta && blobMeta.tabSize);
    const tabSize = Number.isFinite(rawTab) && rawTab >= 1 && rawTab <= 16 ? Math.round(rawTab) : 4;
    const rawBlobUrl = blobMeta && typeof blobMeta.rawBlobUrl === "string" && blobMeta.rawBlobUrl.trim()
      ? blobMeta.rawBlobUrl.trim()
      : null;
    const filename = blobMeta && typeof blobMeta.displayName === "string" && blobMeta.displayName.trim()
      ? blobMeta.displayName.trim()
      : fallbackFilename;

    const blobRoute = payload.codeViewBlobRoute && typeof payload.codeViewBlobRoute === "object"
      ? payload.codeViewBlobRoute
      : null;
    const rawRichText =
      (blobRoute && typeof blobRoute.richText === "string" && blobRoute.richText.trim())
        ? blobRoute.richText.trim()
        : (layoutRoute && typeof layoutRoute.richText === "string" && layoutRoute.richText.trim())
          ? layoutRoute.richText.trim()
          : (blobMeta && typeof blobMeta.richText === "string" && blobMeta.richText.trim())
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
      mode: (hasUsableGitHubDirectives(stylingDirectives) || hasUsableColorizedLines(colorizedLines)) ? "highlighted" : "plaintext",
      isMarkdown,
      renderedHtml,
      renderedSource: renderedHtml ? "github_richtext" : null,
      isLarge,
      isTruncated,
      isBinary,
      isImage
    };
  }

  function appendHighlightedLineNodes(target, lineText, directives) {
    if (!lineText) {
      target.textContent = " ";
      return;
    }
    if (!Array.isArray(directives) || directives.length === 0) {
      target.textContent = lineText;
      return;
    }

    const len = lineText.length;
    const spans = [];
    for (let i = 0; i < directives.length; i++) {
      const item = directives[i];
      let rawStart;
      let rawEnd;
      let rawClass;
      if (Array.isArray(item)) {
        rawStart = Number(item[0]);
        rawEnd = Number(item[1]);
        rawClass = item[2];
      } else if (item && typeof item === "object") {
        rawStart = Number(item.start);
        rawEnd = Number(item.end);
        rawClass = item.cssClass || item.className;
      } else {
        continue;
      }
      if (!Number.isFinite(rawStart) || !Number.isFinite(rawEnd)) continue;
      const start = Math.max(0, Math.min(len, Math.floor(rawStart)));
      const end = Math.max(0, Math.min(len, Math.floor(rawEnd)));
      if (end <= start) continue;
      if (typeof rawClass !== "string") continue;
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
      const spanEl = document.createElement("span");
      spanEl.className = sp.cls;
      spanEl.textContent = lineText.slice(start, sp.end);
      target.appendChild(spanEl);
      cursor = sp.end;
    }
    if (cursor < len) {
      target.appendChild(document.createTextNode(lineText.slice(cursor)));
    }
  }

  const filePreviewCtrl = {
    state: "closed",
    viewMode: "raw",
    rawLoadState: "idle",
    requestId: 0,
    abortController: null,
    target: null,
    preview: null,
    triggerEl: null,
    priorBodyOverflow: "",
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
    keydownBound: false
  };

  function cachePreviewOutcome(url, outcome) {
    if (filePreviewCache.has(url)) {
      filePreviewCache.delete(url);
    } else if (filePreviewCache.size >= CF_PREVIEW_CACHE_LIMIT) {
      const oldest = filePreviewCache.keys().next().value;
      if (oldest) filePreviewCache.delete(oldest);
    }
    filePreviewCache.set(url, outcome);
  }

  function renderVirtualFileSlice(force) {
    const preview = filePreviewCtrl.preview;
    const viewport = filePreviewCtrl.viewportEl;
    const slice = filePreviewCtrl.sliceEl;
    if (!preview || !viewport || !slice || filePreviewCtrl.state !== "ready") return;

    const totalLines = preview.rawLines.length;
    if (totalLines === 0) {
      if (force || filePreviewCtrl.renderedStart !== 0 || filePreviewCtrl.renderedEnd !== 0) {
        filePreviewCtrl.renderedStart = 0;
        filePreviewCtrl.renderedEnd = 0;
        slice.style.transform = "translateY(0px)";
        slice.innerHTML = "";
        const emptyRow = document.createElement("div");
        emptyRow.className = "cf-file-line";
        emptyRow.setAttribute("data-row-parity", "odd");
        const ln = document.createElement("span");
        ln.className = "cf-file-ln";
        ln.textContent = "1";
        const code = document.createElement("span");
        code.className = "cf-file-code";
        code.textContent = "(Empty file)";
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
    slice.style.transform = "translateY(" + (startIndex * CF_CODE_ROW_HEIGHT) + "px)";

    const frag = document.createDocumentFragment();
    const useDirectives = preview.mode === "highlighted" && hasUsableGitHubDirectives(preview.stylingDirectives);
    const useColorized = preview.mode === "highlighted" && !useDirectives && Array.isArray(preview.colorizedLines);

    for (let i = startIndex; i < endIndex; i++) {
      const row = document.createElement("div");
      row.className = "cf-file-line";
      row.setAttribute("data-line-number", String(i + 1));
      row.setAttribute("data-row-parity", (i + 1) % 2 === 0 ? "even" : "odd");

      const ln = document.createElement("span");
      ln.className = "cf-file-ln";
      ln.textContent = String(i + 1);

      const code = document.createElement("span");
      code.className = "cf-file-code";
      const lineText = preview.rawLines[i] != null ? preview.rawLines[i] : "";
      if (useDirectives) {
        appendHighlightedLineNodes(code, lineText, preview.stylingDirectives[i]);
      } else if (useColorized) {
        appendColorizedLineNodes(code, preview.colorizedLines[i] || "", lineText);
      } else {
        code.textContent = lineText || " ";
      }

      row.appendChild(ln);
      row.appendChild(code);
      frag.appendChild(row);
    }

    if (typeof slice.replaceChildren === "function") {
      slice.replaceChildren(frag);
    } else {
      slice.innerHTML = "";
      slice.appendChild(frag);
    }
  }

  function setFilePreviewViewMode(nextView) {
    const hasRendered = Boolean(filePreviewCtrl.preview && filePreviewCtrl.preview.renderedHtml);
    const effectiveView = nextView === "rendered" && hasRendered ? "rendered" : "raw";
    filePreviewCtrl.viewMode = effectiveView;

    if (filePreviewCtrl.backdropEl) {
      filePreviewCtrl.backdropEl.setAttribute("data-cf-preview-view", effectiveView);
      filePreviewCtrl.backdropEl.setAttribute("data-cf-has-rendered", hasRendered ? "true" : "false");
    }
    if (filePreviewCtrl.renderedBtn) {
      filePreviewCtrl.renderedBtn.setAttribute("aria-pressed", effectiveView === "rendered" ? "true" : "false");
    }
    if (filePreviewCtrl.rawBtn) {
      filePreviewCtrl.rawBtn.setAttribute("aria-pressed", effectiveView === "raw" ? "true" : "false");
    }

    updateFilePreviewMetaLine();

    if (
      filePreviewCtrl.state === "ready" &&
      effectiveView === "raw" &&
      filePreviewCtrl.rawLoadState === "ready"
    ) {
      renderVirtualFileSlice(true);
      requestAnimationFrame(() => renderVirtualFileSlice(false));
      if (filePreviewCtrl.viewportEl) filePreviewCtrl.viewportEl.focus();
    } else if (filePreviewCtrl.state === "ready" && effectiveView === "rendered") {
      if (filePreviewCtrl.markdownViewportEl) filePreviewCtrl.markdownViewportEl.focus();
    }
  }

  function setFilePreviewRawLoadState(nextRawState) {
    filePreviewCtrl.rawLoadState = nextRawState;
    if (filePreviewCtrl.backdropEl) {
      filePreviewCtrl.backdropEl.setAttribute("data-cf-raw-state", nextRawState);
    }
    if (filePreviewCtrl.copyBtn) {
      filePreviewCtrl.copyBtn.disabled = nextRawState !== "ready";
    }
  }

  function updateFilePreviewMetaLine() {
    const preview = filePreviewCtrl.preview;
    if (!preview || !filePreviewCtrl.metaEl || filePreviewCtrl.state !== "ready") return;

    const metaParts = [];
    if (filePreviewCtrl.viewMode === "rendered" && preview.renderedHtml) {
      metaParts.push(preview.language || "Markdown");
      if (preview.lineCount > 0) {
        metaParts.push(preview.lineCount.toLocaleString() + (preview.lineCount === 1 ? " line" : " lines"));
      }
      if (preview.formattedSize) metaParts.push(preview.formattedSize);
      metaParts.push(
        preview.renderedSource === "page_dom" ? "Rendered from GitHub page" : "Rendered Markdown"
      );
    } else {
      if (preview.mode === "highlighted" && preview.language) {
        metaParts.push(preview.language);
      } else if (preview.mode === "plaintext") {
        metaParts.push(preview.language && preview.language !== "Text" ? preview.language + " (Plaintext)" : "Plaintext");
      }
      metaParts.push(preview.lineCount.toLocaleString() + (preview.lineCount === 1 ? " line" : " lines"));
      if (preview.formattedSize) metaParts.push(preview.formattedSize);
      metaParts.push(preview.mode === "highlighted" ? "GitHub syntax" : "Striped plaintext");
    }
    filePreviewCtrl.metaEl.textContent = metaParts.join(" · ");
  }

  function setFilePreviewModalState(nextState) {
    const wasClosed = filePreviewCtrl.state === "closed";
    filePreviewCtrl.state = nextState;

    if (filePreviewCtrl.backdropEl) {
      filePreviewCtrl.backdropEl.setAttribute("data-cf-preview-state", nextState);
    }
    if (document.documentElement) {
      document.documentElement.setAttribute("data-cf-file-preview-state", nextState);
    }

    if (nextState !== "closed" && wasClosed && document.body) {
      filePreviewCtrl.priorBodyOverflow = document.body.style.overflow || "";
      document.body.style.overflow = "hidden";
    } else if (nextState === "closed" && !wasClosed && document.body) {
      document.body.style.overflow = filePreviewCtrl.priorBodyOverflow;
    }
  }

  function closeFilePreviewModal() {
    if (filePreviewCtrl.state === "closed") return;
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
      clearTimeout(filePreviewCtrl.copyTimerId);
      filePreviewCtrl.copyTimerId = null;
    }
    const restoreEl = filePreviewCtrl.triggerEl;
    filePreviewCtrl.target = null;
    filePreviewCtrl.preview = null;
    filePreviewCtrl.triggerEl = null;
    filePreviewCtrl.renderedStart = -1;
    filePreviewCtrl.renderedEnd = -1;
    if (filePreviewCtrl.sliceEl) {
      filePreviewCtrl.sliceEl.innerHTML = "";
    }
    if (filePreviewCtrl.markdownInnerEl) {
      if (typeof filePreviewCtrl.markdownInnerEl.replaceChildren === "function") {
        filePreviewCtrl.markdownInnerEl.replaceChildren();
      } else {
        filePreviewCtrl.markdownInnerEl.innerHTML = "";
      }
    }
    setFilePreviewRawLoadState("idle");
    setFilePreviewViewMode("raw");
    setFilePreviewModalState("closed");
    if (restoreEl && restoreEl.isConnected) {
      try {
        restoreEl.focus();
      } catch (e) {}
    }
  }

  function ensureFilePreviewModalMounted() {
    if (!document.body) return;

    if (!filePreviewCtrl.keydownBound) {
      filePreviewCtrl.keydownBound = true;
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && filePreviewCtrl.state !== "closed") {
          e.preventDefault();
          e.stopPropagation();
          closeFilePreviewModal();
        }
      });
    }

    if (filePreviewCtrl.backdropEl && filePreviewCtrl.backdropEl.isConnected) return;

    const backdrop = document.createElement("div");
    backdrop.className = "cf-file-modal-backdrop";
    backdrop.setAttribute("data-testid", "cf-file-preview-backdrop");
    backdrop.setAttribute("data-cf-preview-state", "closed");
    backdrop.setAttribute("data-cf-preview-mode", "plaintext");
    backdrop.setAttribute("data-cf-preview-view", "raw");
    backdrop.setAttribute("data-cf-has-rendered", "false");
    backdrop.setAttribute("data-cf-raw-state", "idle");
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeFilePreviewModal();
    });

    const dialog = document.createElement("div");
    dialog.className = "cf-file-modal-dialog";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "cf-file-modal-title");
    dialog.setAttribute("data-testid", "cf-file-preview-modal");

    const header = document.createElement("div");
    header.className = "cf-file-modal-header";

    const titleGroup = document.createElement("div");
    titleGroup.className = "cf-file-modal-title-group";

    const titleRow = document.createElement("div");
    titleRow.className = "cf-file-modal-title-row";
    titleRow.appendChild(createGitHubOcticon("file", 15));

    const titleEl = document.createElement("h2");
    titleEl.id = "cf-file-modal-title";
    titleEl.className = "cf-file-modal-title";
    titleEl.setAttribute("data-testid", "cf-file-preview-title");
    titleRow.appendChild(titleEl);

    const metaEl = document.createElement("div");
    metaEl.className = "cf-file-modal-meta";
    metaEl.setAttribute("data-testid", "cf-file-preview-meta");

    titleGroup.appendChild(titleRow);
    titleGroup.appendChild(metaEl);

    const actions = document.createElement("div");
    actions.className = "cf-file-modal-actions";

    const viewToggleEl = document.createElement("div");
    viewToggleEl.className = "cf-file-modal-view-toggle";
    viewToggleEl.setAttribute("role", "group");
    viewToggleEl.setAttribute("aria-label", "Markdown view mode");
    viewToggleEl.setAttribute("data-testid", "cf-file-preview-view-toggle");

    const renderedBtn = document.createElement("button");
    renderedBtn.type = "button";
    renderedBtn.className = "cf-file-modal-view-btn";
    renderedBtn.setAttribute("data-testid", "cf-file-preview-btn-rendered");
    renderedBtn.setAttribute("aria-pressed", "false");
    renderedBtn.textContent = "Rendered";
    renderedBtn.addEventListener("click", () => setFilePreviewViewMode("rendered"));

    const rawBtn = document.createElement("button");
    rawBtn.type = "button";
    rawBtn.className = "cf-file-modal-view-btn";
    rawBtn.setAttribute("data-testid", "cf-file-preview-btn-raw");
    rawBtn.setAttribute("aria-pressed", "true");
    rawBtn.textContent = "Raw";
    rawBtn.addEventListener("click", () => setFilePreviewViewMode("raw"));

    viewToggleEl.appendChild(renderedBtn);
    viewToggleEl.appendChild(rawBtn);

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "cf-file-modal-btn";
    copyBtn.setAttribute("data-cf-modal-copy", "true");
    copyBtn.setAttribute("data-testid", "cf-file-preview-copy");
    copyBtn.textContent = "Copy";
    copyBtn.addEventListener("click", async () => {
      const preview = filePreviewCtrl.preview;
      if (!preview || filePreviewCtrl.rawLoadState !== "ready") return;
      const text = preview.rawLines.join("\\n");
      try {
        await navigator.clipboard.writeText(text);
        copyBtn.textContent = "Copied";
      } catch (e) {
        copyBtn.textContent = "Copy failed";
      }
      if (filePreviewCtrl.copyTimerId !== null) {
        clearTimeout(filePreviewCtrl.copyTimerId);
      }
      filePreviewCtrl.copyTimerId = setTimeout(() => {
        if (filePreviewCtrl.copyBtn) filePreviewCtrl.copyBtn.textContent = "Copy";
        filePreviewCtrl.copyTimerId = null;
      }, 1800);
    });

    const openOriginalLink = document.createElement("a");
    openOriginalLink.className = "cf-file-modal-btn";
    openOriginalLink.setAttribute("data-testid", "cf-file-preview-open-original");
    openOriginalLink.textContent = "Open on GitHub ↗";

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "cf-file-modal-btn cf-file-modal-btn-close";
    closeBtn.setAttribute("data-testid", "cf-file-preview-close");
    closeBtn.setAttribute("aria-label", "Close file preview");
    closeBtn.title = "Close (Esc)";
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", closeFilePreviewModal);

    actions.appendChild(viewToggleEl);
    actions.appendChild(copyBtn);
    actions.appendChild(openOriginalLink);
    actions.appendChild(closeBtn);

    header.appendChild(titleGroup);
    header.appendChild(actions);

    const body = document.createElement("div");
    body.className = "cf-file-modal-body";

    const loadingBox = document.createElement("div");
    loadingBox.className = "cf-file-modal-loading";
    loadingBox.setAttribute("data-testid", "cf-file-preview-loading");
    const loadingText = document.createElement("div");
    loadingText.className = "cf-file-modal-loading-text";
    loadingBox.appendChild(loadingText);
    const widths = [42, 68, 55, 78, 36, 64, 72, 48, 60, 30];
    for (let i = 0; i < widths.length; i++) {
      const skel = document.createElement("div");
      skel.className = "cf-file-modal-skeleton-line";
      skel.style.width = widths[i] + "%";
      loadingBox.appendChild(skel);
    }

    const noticeBox = document.createElement("div");
    noticeBox.className = "cf-file-modal-notice";
    noticeBox.setAttribute("data-testid", "cf-file-preview-notice");
    const noticeTitle = document.createElement("h3");
    noticeTitle.className = "cf-file-modal-notice-title";
    const noticeDesc = document.createElement("p");
    noticeDesc.className = "cf-file-modal-notice-desc";
    const noticeMeta = document.createElement("div");
    noticeMeta.className = "cf-file-modal-notice-meta";
    const noticeActions = document.createElement("div");
    noticeActions.className = "cf-file-modal-notice-actions";

    const noticeOriginalLink = document.createElement("a");
    noticeOriginalLink.className = "cf-file-modal-btn cf-file-modal-btn-primary";
    noticeOriginalLink.setAttribute("data-testid", "cf-file-preview-notice-original");
    noticeOriginalLink.textContent = "Open original view on GitHub ↗";

    const noticeRetryBtn = document.createElement("button");
    noticeRetryBtn.type = "button";
    noticeRetryBtn.className = "cf-file-modal-btn";
    noticeRetryBtn.setAttribute("data-cf-modal-retry", "true");
    noticeRetryBtn.setAttribute("data-testid", "cf-file-preview-retry");
    noticeRetryBtn.textContent = "Retry";
    noticeRetryBtn.addEventListener("click", () => {
      if (filePreviewCtrl.target) {
        openFilePreviewModal(filePreviewCtrl.target, filePreviewCtrl.triggerEl);
      }
    });

    noticeActions.appendChild(noticeOriginalLink);
    noticeActions.appendChild(noticeRetryBtn);
    noticeBox.appendChild(noticeTitle);
    noticeBox.appendChild(noticeDesc);
    noticeBox.appendChild(noticeMeta);
    noticeBox.appendChild(noticeActions);

    const markdownViewport = document.createElement("div");
    markdownViewport.className = "cf-file-modal-markdown-viewport";
    markdownViewport.setAttribute("role", "region");
    markdownViewport.setAttribute("aria-label", "Rendered Markdown preview");
    markdownViewport.setAttribute("tabindex", "0");
    markdownViewport.setAttribute("data-testid", "cf-file-preview-markdown");

    const markdownInner = document.createElement("div");
    markdownInner.className = "cf-file-modal-markdown-inner";
    markdownViewport.appendChild(markdownInner);

    markdownViewport.addEventListener("click", (e) => {
      const targetEl = e.target;
      const anchor = targetEl && targetEl.closest ? targetEl.closest('a[href^="#"]') : null;
      if (!anchor) return;
      const hash = anchor.getAttribute("href") || "";
      let rawId = "";
      try {
        rawId = decodeURIComponent(hash.slice(1));
      } catch (err) {
        rawId = hash.slice(1);
      }
      if (!rawId) return;
      const candidates = [rawId, "user-content-" + rawId];
      for (let i = 0; i < candidates.length; i++) {
        const escaped = typeof CSS !== "undefined" && typeof CSS.escape === "function"
          ? CSS.escape(candidates[i])
          : candidates[i].replace(/"/g, '\\\\"');
        const dest = markdownInner.querySelector('[id="' + escaped + '"]');
        if (dest && typeof dest.scrollIntoView === "function") {
          e.preventDefault();
          dest.scrollIntoView({ behavior: "smooth", block: "start" });
          return;
        }
      }
    });

    const viewport = document.createElement("div");
    viewport.className = "cf-file-modal-viewport";
    viewport.setAttribute("role", "region");
    viewport.setAttribute("aria-label", "File contents");
    viewport.setAttribute("tabindex", "0");
    viewport.setAttribute("data-testid", "cf-file-preview-viewport");

    const spacer = document.createElement("div");
    spacer.className = "cf-file-modal-spacer";
    const slice = document.createElement("div");
    slice.className = "cf-file-modal-slice";
    slice.setAttribute("data-testid", "cf-file-preview-slice");
    spacer.appendChild(slice);
    viewport.appendChild(spacer);

    viewport.addEventListener(
      "scroll",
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

  function mountSanitizedMarkdown(renderedHtml) {
    if (!filePreviewCtrl.markdownInnerEl || !filePreviewCtrl.markdownViewportEl) return;
    const inner = filePreviewCtrl.markdownInnerEl;
    if (!renderedHtml) {
      if (typeof inner.replaceChildren === "function") inner.replaceChildren();
      else inner.innerHTML = "";
      return;
    }
    const frag = buildSanitizedMarkdownFragment(renderedHtml);
    const firstEl = frag.firstElementChild;
    if (firstEl && firstEl.classList && firstEl.classList.contains("markdown-body")) {
      if (typeof inner.replaceChildren === "function") inner.replaceChildren(frag);
      else { inner.innerHTML = ""; inner.appendChild(frag); }
    } else {
      const article = document.createElement("article");
      article.className = "markdown-body entry-content";
      article.appendChild(frag);
      if (typeof inner.replaceChildren === "function") inner.replaceChildren(article);
      else { inner.innerHTML = ""; inner.appendChild(article); }
    }
    filePreviewCtrl.markdownViewportEl.scrollTop = 0;
    filePreviewCtrl.markdownViewportEl.scrollLeft = 0;
  }

  function configureRawViewportMetrics(preview) {
    if (!filePreviewCtrl.viewportEl || !filePreviewCtrl.spacerEl) return;
    const digits = Math.max(2, String(Math.max(1, preview.lineCount)).length);
    const gutterWidth = Math.max(46, digits * 8 + 24);
    filePreviewCtrl.viewportEl.style.setProperty("--cf-file-gutter-w", gutterWidth + "px");
    filePreviewCtrl.viewportEl.style.setProperty("--cf-file-tab-size", String(preview.tabSize));
    const totalRows = Math.max(1, preview.rawLines.length);
    filePreviewCtrl.spacerEl.style.height = (totalRows * CF_CODE_ROW_HEIGHT) + "px";
    filePreviewCtrl.viewportEl.scrollTop = 0;
    filePreviewCtrl.viewportEl.scrollLeft = 0;
  }

  function applyFilePreviewOutcome(item, outcome, preserveViewMode) {
    const backdrop = filePreviewCtrl.backdropEl;
    if (!backdrop) return;

    if (outcome.kind === "ready") {
      const preview = outcome.preview;
      filePreviewCtrl.preview = preview;
      filePreviewCtrl.renderedStart = -1;
      filePreviewCtrl.renderedEnd = -1;

      backdrop.setAttribute("data-cf-preview-mode", preview.mode);
      if (filePreviewCtrl.copyBtn) {
        filePreviewCtrl.copyBtn.textContent = "Copy";
      }
      configureRawViewportMetrics(preview);
      setFilePreviewRawLoadState("ready");
      if (!preserveViewMode || !(filePreviewCtrl.markdownInnerEl && filePreviewCtrl.markdownInnerEl.childNodes.length)) {
        mountSanitizedMarkdown(preview.renderedHtml);
      }

      const nextView = preserveViewMode
        ? filePreviewCtrl.viewMode
        : (preview.renderedHtml ? "rendered" : "raw");
      setFilePreviewModalState("ready");
      setFilePreviewViewMode(nextView);
      return;
    }

    filePreviewCtrl.preview = null;
    backdrop.setAttribute("data-cf-preview-mode", "plaintext");
    setFilePreviewRawLoadState("idle");
    setFilePreviewViewMode("raw");

    if (outcome.kind === "too_large") {
      if (filePreviewCtrl.metaEl) {
        filePreviewCtrl.metaEl.textContent = formatPreviewBytes(outcome.byteSize) + " · Exceeds " + formatPreviewBytes(CF_MAX_PREVIEW_BYTES) + " modal limit";
      }
      if (filePreviewCtrl.noticeTitleEl) {
        filePreviewCtrl.noticeTitleEl.textContent = "File too large for quick preview";
      }
      if (filePreviewCtrl.noticeDescEl) {
        filePreviewCtrl.noticeDescEl.textContent = outcome.reason;
      }
      if (filePreviewCtrl.noticeMetaEl) {
        const parts = [
          outcome.byteSize !== null ? "Size: " + formatPreviewBytes(outcome.byteSize) : null,
          outcome.lineCount > 0 ? outcome.lineCount.toLocaleString() + " lines" : null,
          "Quick-preview limit: " + formatPreviewBytes(CF_MAX_PREVIEW_BYTES) + " / " + CF_MAX_PREVIEW_LINES.toLocaleString() + " lines"
        ].filter(Boolean);
        filePreviewCtrl.noticeMetaEl.textContent = parts.join(" · ");
      }
      setFilePreviewModalState("too_large");
      if (filePreviewCtrl.noticeOriginalLink) filePreviewCtrl.noticeOriginalLink.focus();
      return;
    }

    if (filePreviewCtrl.metaEl) {
      filePreviewCtrl.metaEl.textContent = (outcome.isImage ? "Image" : "Binary") + " · " + formatPreviewBytes(outcome.byteSize);
    }
    if (filePreviewCtrl.noticeTitleEl) {
      filePreviewCtrl.noticeTitleEl.textContent = outcome.isImage
        ? "Image file preview"
        : "Binary file cannot be previewed as text";
    }
    if (filePreviewCtrl.noticeDescEl) {
      filePreviewCtrl.noticeDescEl.textContent = outcome.reason;
    }
    if (filePreviewCtrl.noticeMetaEl) {
      filePreviewCtrl.noticeMetaEl.textContent = item.path + (outcome.byteSize !== null ? " · " + formatPreviewBytes(outcome.byteSize) : "");
    }
    setFilePreviewModalState("binary");
    if (filePreviewCtrl.noticeOriginalLink) filePreviewCtrl.noticeOriginalLink.focus();
  }

  async function readResponseWithByteCap(res, maxBytes) {
    const headerLen = Number(res.headers.get("content-length") || "0");
    if (headerLen > maxBytes) {
      try {
        if (res.body && typeof res.body.cancel === "function") await res.body.cancel();
      } catch (e) {}
      return { ok: false, tooLarge: true };
    }

    if (res.body && typeof res.body.getReader === "function") {
      const reader = res.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let total = 0;
      const chunks = [];
      while (true) {
        const step = await reader.read();
        if (step.done) break;
        total += step.value.byteLength;
        if (total > maxBytes) {
          try { await reader.cancel(); } catch (e) {}
          return { ok: false, tooLarge: true };
        }
        chunks.push(decoder.decode(step.value, { stream: true }));
      }
      chunks.push(decoder.decode());
      return { ok: true, text: chunks.join("") };
    }

    const text = await res.text();
    if (text.length > maxBytes) {
      return { ok: false, tooLarge: true };
    }
    return { ok: true, text };
  }

  async function openFilePreviewModal(item, triggerEl) {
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
    filePreviewCtrl.triggerEl = triggerEl || null;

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
      applyFilePreviewOutcome(item, cached, false);
      return;
    }

    const onPageReadmeHtml = findOnPageRenderedReadme(item);
    const openedFromPageDom = Boolean(onPageReadmeHtml);

    if (onPageReadmeHtml) {
      filePreviewCtrl.preview = {
        filename: item.name,
        language: "Markdown",
        byteSize: null,
        formattedSize: null,
        lineCount: 0,
        tabSize: 4,
        rawBlobUrl: null,
        rawLines: [],
        stylingDirectives: null,
        colorizedLines: null,
        mode: "plaintext",
        isMarkdown: true,
        renderedHtml: onPageReadmeHtml,
        renderedSource: "page_dom",
        isLarge: false,
        isTruncated: false,
        isBinary: false,
        isImage: false
      };
      filePreviewCtrl.backdropEl.setAttribute("data-cf-preview-mode", "plaintext");
      if (filePreviewCtrl.loadingTextEl) {
        filePreviewCtrl.loadingTextEl.textContent = "Loading raw text for " + item.name + "…";
      }
      mountSanitizedMarkdown(onPageReadmeHtml);
      setFilePreviewRawLoadState("loading");
      setFilePreviewModalState("ready");
      setFilePreviewViewMode("rendered");
    } else {
      filePreviewCtrl.preview = null;
      if (filePreviewCtrl.metaEl) {
        filePreviewCtrl.metaEl.textContent = "Loading preview…";
      }
      if (filePreviewCtrl.loadingTextEl) {
        filePreviewCtrl.loadingTextEl.textContent = "Loading " + item.name + "…";
      }
      setFilePreviewRawLoadState("loading");
      setFilePreviewViewMode("raw");
      setFilePreviewModalState("loading");
    }

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    filePreviewCtrl.abortController = controller;

    try {
      const fetchOpts = { credentials: "same-origin" };
      if (controller) fetchOpts.signal = controller.signal;
      const res = await fetch(item.url, fetchOpts);
      if (reqId !== filePreviewCtrl.requestId) return;

      if (res.status === 413) {
        if (openedFromPageDom) {
          if (filePreviewCtrl.noticeTitleEl) {
            filePreviewCtrl.noticeTitleEl.textContent = "Raw text exceeds quick-preview limit";
          }
          if (filePreviewCtrl.noticeDescEl) {
            filePreviewCtrl.noticeDescEl.textContent = "Raw source exceeds the " + formatPreviewBytes(CF_MAX_PREVIEW_BYTES) + " quick-preview limit. Switch back to Rendered or open directly on GitHub.";
          }
          if (filePreviewCtrl.noticeMetaEl) {
            filePreviewCtrl.noticeMetaEl.textContent = item.path;
          }
          setFilePreviewRawLoadState("error");
          return;
        }
        const outcome = {
          kind: "too_large",
          reason: "This file exceeds the " + formatPreviewBytes(CF_MAX_PREVIEW_BYTES) + " quick-preview limit. Open it directly on GitHub for the full view.",
          byteSize: null,
          lineCount: 0
        };
        cachePreviewOutcome(item.url, outcome);
        applyFilePreviewOutcome(item, outcome, false);
        return;
      }

      if (!res.ok) {
        throw new Error("GitHub returned HTTP " + res.status);
      }

      const readResult = await readResponseWithByteCap(res, CF_MAX_ENVELOPE_BYTES);
      if (reqId !== filePreviewCtrl.requestId) return;

      if (!readResult.ok) {
        if (openedFromPageDom) {
          setFilePreviewRawLoadState("error");
          return;
        }
        const outcome = {
          kind: "too_large",
          reason: "This file response exceeded the " + formatPreviewBytes(CF_MAX_PREVIEW_BYTES) + " quick-preview safety threshold.",
          byteSize: null,
          lineCount: 0
        };
        cachePreviewOutcome(item.url, outcome);
        applyFilePreviewOutcome(item, outcome, false);
        return;
      }

      const contentType = (res.headers.get("content-type") || "").toLowerCase();
      const rawBody = readResult.text;
      let parsed = null;

      if (contentType.includes("application/json")) {
        try {
          parsed = parseGitHubEmbeddedBlob(JSON.parse(rawBody), item.name);
        } catch (e) {
          parsed = null;
        }
      } else if (
        contentType.includes("text/html") ||
        rawBody.includes("react-app.embeddedData") ||
        rawBody.trimStart().startsWith("<")
      ) {
        const embedded = extractEmbeddedBlobJsonFast(rawBody);
        if (embedded) {
          parsed = parseGitHubEmbeddedBlob(embedded, item.name);
        }
      }

      if (!parsed && !contentType.includes("text/html") && !rawBody.trimStart().startsWith("<")) {
        const normalized = rawBody.replace(/\\r\\n?/g, "\\n");
        const rawLines = normalized.length === 0 ? [] : normalized.split("\\n");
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
          mode: "plaintext",
          isMarkdown: isMarkdownPreviewFile(item.name, null),
          renderedHtml: null,
          renderedSource: null,
          isLarge: false,
          isTruncated: false,
          isBinary: hasBinaryCharacters(rawLines),
          isImage: false
        };
      }

      if (!parsed) {
        throw new Error("Could not parse file contents from GitHub response.");
      }

      if (openedFromPageDom && onPageReadmeHtml) {
        parsed = Object.assign({}, parsed, {
          isMarkdown: true,
          renderedHtml: onPageReadmeHtml,
          renderedSource: "page_dom"
        });
      }

      let outcome;
      if (parsed.isImage || parsed.isBinary || hasBinaryCharacters(parsed.rawLines)) {
        outcome = {
          kind: "binary",
          reason: parsed.isImage
            ? "Image files are best viewed directly in GitHub’s native media viewer."
            : "Binary or non-text files cannot be previewed as source text.",
          byteSize: parsed.byteSize,
          isImage: parsed.isImage
        };
      } else if (
        parsed.isLarge ||
        parsed.isTruncated ||
        (parsed.byteSize !== null && parsed.byteSize > CF_MAX_PREVIEW_BYTES) ||
        parsed.lineCount > CF_MAX_PREVIEW_LINES
      ) {
        outcome = {
          kind: "too_large",
          reason: "This file (" + formatPreviewBytes(parsed.byteSize) + ") exceeds the " + formatPreviewBytes(CF_MAX_PREVIEW_BYTES) + " / " + CF_MAX_PREVIEW_LINES.toLocaleString() + "-line quick-preview limit.",
          byteSize: parsed.byteSize,
          lineCount: parsed.lineCount
        };
      } else {
        outcome = { kind: "ready", preview: parsed };
      }

      cachePreviewOutcome(item.url, outcome);
      applyFilePreviewOutcome(item, outcome, openedFromPageDom);
    } catch (err) {
      if (reqId !== filePreviewCtrl.requestId) return;
      if (err && err.name === "AbortError") return;
      const msg = err && err.message ? err.message : "Unable to load file preview.";
      if (filePreviewCtrl.noticeTitleEl) {
        filePreviewCtrl.noticeTitleEl.textContent = openedFromPageDom
          ? "Could not load raw source text"
          : "Could not load file preview";
      }
      if (filePreviewCtrl.noticeDescEl) {
        filePreviewCtrl.noticeDescEl.textContent = msg;
      }
      if (filePreviewCtrl.noticeMetaEl) {
        filePreviewCtrl.noticeMetaEl.textContent = item.path;
      }
      if (openedFromPageDom) {
        setFilePreviewRawLoadState("error");
      } else {
        if (filePreviewCtrl.metaEl) {
          filePreviewCtrl.metaEl.textContent = "Preview unavailable";
        }
        setFilePreviewRawLoadState("error");
        setFilePreviewModalState("error");
      }
    } finally {
      if (filePreviewCtrl.abortController === controller) {
        filePreviewCtrl.abortController = null;
      }
    }
  }

  function createMillerColumnsElement(repoCtx, initialLoadingRoot) {
    const wrapper = document.createElement("div");
    wrapper.className = "cf-miller-wrapper";
    wrapper.setAttribute("data-testid", "cf-miller-live");
    wrapper.setAttribute("data-cf-repo-key", repoCtx.owner + "/" + repoCtx.repo + "@" + repoCtx.branch);

    const childrenByPath = new Map();
    childrenByPath.set("", repoCtx.rootEntries);

    let selectedDirs = [];
    let loadingDirPath = initialLoadingRoot ? "" : null;

    const header = document.createElement("div");
    header.className = "cf-miller-header";

    const breadcrumbsEl = document.createElement("div");
    breadcrumbsEl.className = "cf-miller-breadcrumbs";
    breadcrumbsEl.setAttribute("data-cf-miller-breadcrumbs", "true");

    const controlsEl = document.createElement("div");
    controlsEl.className = "cf-miller-header-controls";
    controlsEl.setAttribute("data-testid", "cf-miller-header-controls");

    header.appendChild(breadcrumbsEl);
    header.appendChild(controlsEl);

    const grid = document.createElement("div");
    grid.className = "cf-miller-root";

    wrapper.appendChild(header);
    wrapper.appendChild(grid);

    function updateAddFileLinks() {
      const encodedBranch = repoCtx.branch.split("/").map(encodeURIComponent).join("/");
      const activeDir = selectedDirs.length > 0 ? selectedDirs[selectedDirs.length - 1].path : "";
      const encodedDir = activeDir ? "/" + activeDir.split("/").map(encodeURIComponent).join("/") : "";
      const newLink = controlsEl.querySelector('[data-cf-addfile-action="new"]');
      if (newLink) {
        newLink.href = "/" + repoCtx.owner + "/" + repoCtx.repo + "/new/" + encodedBranch + encodedDir;
      }
      const uploadLink = controlsEl.querySelector('[data-cf-addfile-action="upload"]');
      if (uploadLink) {
        uploadLink.href = "/" + repoCtx.owner + "/" + repoCtx.repo + "/upload/" + encodedBranch + encodedDir;
      }
    }

    function renderBreadcrumbs() {
      breadcrumbsEl.innerHTML = "";
      const rootBtn = document.createElement("button");
      rootBtn.type = "button";
      rootBtn.className = "cf-miller-btn";
      rootBtn.appendChild(createGitHubOcticon("repo", 13));
      const rootLabel = document.createElement("span");
      rootLabel.textContent = repoCtx.repo + " (" + repoCtx.branch + ")";
      rootBtn.appendChild(rootLabel);
      rootBtn.addEventListener("click", () => {
        selectedDirs = [];
        renderColumns();
      });
      breadcrumbsEl.appendChild(rootBtn);

      selectedDirs.forEach((dirEntry, idx) => {
        const sep = document.createElement("span");
        sep.textContent = " / ";
        sep.style.margin = "0 4px";
        breadcrumbsEl.appendChild(sep);

        const segBtn = document.createElement("button");
        segBtn.type = "button";
        segBtn.className = "cf-miller-btn";
        segBtn.textContent = dirEntry.name;
        segBtn.addEventListener("click", () => {
          selectedDirs = selectedDirs.slice(0, idx + 1);
          renderColumns();
        });
        breadcrumbsEl.appendChild(segBtn);
      });

      updateAddFileLinks();
    }

    function renderColumns() {
      grid.innerHTML = "";
      renderBreadcrumbs();

      const allDescriptors = [{ path: "", label: "/ (root)" }].concat(
        selectedDirs.map((d) => ({
          path: d.path,
          label: "/" + d.path,
          url: d.url
        }))
      );

      const startIdx = Math.max(0, allDescriptors.length - 3);
      const visibleSlots = [
        allDescriptors[startIdx] !== undefined ? allDescriptors[startIdx] : null,
        allDescriptors[startIdx + 1] !== undefined ? allDescriptors[startIdx + 1] : null,
        allDescriptors[startIdx + 2] !== undefined ? allDescriptors[startIdx + 2] : null
      ];

      visibleSlots.forEach((slot, slotIdx) => {
        const col = document.createElement("div");
        col.className = "cf-miller-column";
        const title = document.createElement("div");
        title.className = "cf-miller-col-title";

        if (slot === null) {
          title.textContent = "—";
          col.appendChild(title);
          grid.appendChild(col);
          return;
        }

        const depthIndex = startIdx + slotIdx;
        const isLoading = loadingDirPath === slot.path;
        const items = childrenByPath.get(slot.path) || [];

        const labelSpan = document.createElement("span");
        labelSpan.textContent = slot.label;

        const rightHeader = document.createElement("span");
        rightHeader.style.display = "inline-flex";
        rightHeader.style.alignItems = "center";
        rightHeader.style.gap = "6px";
        rightHeader.textContent = isLoading ? "…" : String(items.length);

        if (slot.url) {
          const openFolderLink = document.createElement("a");
          openFolderLink.href = slot.url;
          openFolderLink.className = "cf-miller-open-link";
          openFolderLink.title = "Open " + slot.label + " page on GitHub";
          openFolderLink.setAttribute("aria-label", "Open " + slot.label + " page on GitHub");
          openFolderLink.appendChild(createGitHubOcticon("link_external", 12));
          rightHeader.appendChild(openFolderLink);
        }

        title.appendChild(labelSpan);
        title.appendChild(rightHeader);
        col.appendChild(title);

        if (isLoading) {
          const loadingMsg = document.createElement("div");
          loadingMsg.style.padding = "12px 8px";
          loadingMsg.style.fontSize = "12px";
          loadingMsg.style.color = "#8b949e";
          loadingMsg.textContent = "Loading " + slot.label + "...";
          col.appendChild(loadingMsg);
          grid.appendChild(col);
          return;
        }

        if (items.length === 0) {
          const emptyMsg = document.createElement("div");
          emptyMsg.style.padding = "12px 8px";
          emptyMsg.style.fontSize = "12px";
          emptyMsg.style.color = "#8b949e";
          emptyMsg.textContent = "Empty directory";
          col.appendChild(emptyMsg);
          grid.appendChild(col);
          return;
        }

        const selectedInThisCol =
          (selectedDirs[depthIndex] && selectedDirs[depthIndex].path) || "";

        items.forEach((item) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "cf-miller-item";
          const isSelected = selectedInThisCol === item.path;
          btn.setAttribute("aria-selected", String(isSelected));
          btn.setAttribute("data-cf-item-type", item.type);
          btn.setAttribute("data-cf-item-path", item.path);
          if (item.type === "file") {
            btn.title = "Double-click to preview file in modal";
          }

          const left = document.createElement("span");
          left.className = "cf-miller-item-label";
          const iconKind = resolveFileBrowserIconKind(item, isSelected);
          left.appendChild(createGitHubOcticon(iconKind, 16));
          const nameSpan = document.createElement("span");
          nameSpan.className = "cf-miller-item-name";
          nameSpan.textContent = item.name;
          left.appendChild(nameSpan);

          const right = document.createElement("span");
          right.className = "cf-miller-chevron-wrap";
          if (item.type === "dir") {
            right.appendChild(createGitHubOcticon("chevron_right", 14));
          }

          btn.appendChild(left);
          btn.appendChild(right);

          btn.addEventListener("click", async () => {
            if (item.type !== "dir") {
              col.querySelectorAll('.cf-miller-item[aria-selected="true"]').forEach((el) => {
                el.setAttribute("aria-selected", "false");
              });
              btn.setAttribute("aria-selected", "true");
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

          btn.addEventListener("dblclick", (e) => {
            e.preventDefault();
            if (item.type === "file") {
              openFilePreviewModal(item, btn);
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
      setRootEntries: (entries) => {
        repoCtx.rootEntries = entries;
        childrenByPath.set("", entries);
        loadingDirPath = null;
        renderColumns();
      }
    };
  }

  function setSidebarMillerButtonContent(btn, active) {
    btn.setAttribute("data-active", String(active));
    btn.replaceChildren();
    btn.appendChild(createGitHubOcticon(active ? "directory_open" : "directory", 14));
    const label = document.createElement("span");
    label.textContent = active ? "Exit Root Miller Columns" : "View from Root (Miller Columns)";
    btn.appendChild(label);
  }

  function closeTreeViewMillerColumns() {
    document.querySelectorAll('.cf-miller-wrapper[data-cf-tree-mode="true"]').forEach((el) => {
      removeMillerWrapperSafely(el);
    });
    document.querySelectorAll('[data-cf-miller-hidden="true"]').forEach((el) => {
      el.removeAttribute("data-cf-miller-hidden");
    });
    const sidebarBtn = document.querySelector('[data-testid="cf-sidebar-root-miller-btn"]');
    if (sidebarBtn) {
      setSidebarMillerButtonContent(sidebarBtn, false);
    }
  }

  async function openTreeViewMillerColumnsFromRoot() {
    const meta = resolveRepoMetadata();
    if (!meta) return;

    const existing = document.querySelector('.cf-miller-wrapper[data-cf-tree-mode="true"]');
    if (existing) {
      closeTreeViewMillerColumns();
      return;
    }

    const targetContainer =
      document.querySelector('[data-testid="directory-content"]') ||
      document.querySelector('table[aria-labelledby="folders-and-files"]') ||
      document.querySelector('[data-component="PageLayout.Content"] > div') ||
      document.querySelector('#repos-file-tree-sidebar + div > div') ||
      document.querySelector("#repo-content-pjax-container, #repo-content-turbo-frame");

    if (!targetContainer || !targetContainer.parentElement) return;

    const repoCtx = Object.assign({}, meta, { rootEntries: [] });
    const created = createMillerColumnsElement(repoCtx, true);
    created.wrapper.setAttribute("data-cf-tree-mode", "true");

    targetContainer.setAttribute("data-cf-miller-hidden", "true");
    targetContainer.parentElement.insertBefore(created.wrapper, targetContainer);
    moveFileControlsIntoFileBrowser();

    const sidebarBtn = document.querySelector('[data-testid="cf-sidebar-root-miller-btn"]');
    if (sidebarBtn) {
      setSidebarMillerButtonContent(sidebarBtn, true);
    }

    const encodedBranch = meta.branch.split("/").map(encodeURIComponent).join("/");
    let rootEntries = await fetchDirectoryChildren(
      {
        name: "",
        path: "",
        type: "dir",
        url: "/" + meta.owner + "/" + meta.repo + "/tree/" + encodedBranch
      },
      repoCtx
    );

    if (rootEntries.length === 0) {
      rootEntries = await fetchDirectoryChildren(
        {
          name: "",
          path: "",
          type: "dir",
          url: "/" + meta.owner + "/" + meta.repo
        },
        repoCtx
      );
    }

    created.setRootEntries(rootEntries);
  }

  function ensureSidebarRootMillerButton() {
    const treeContainer =
      document.querySelector('[data-testid="repos-file-tree-container"]') ||
      document.querySelector("#repos-file-tree");

    if (!treeContainer) return;

    const treeNav = treeContainer.querySelector('nav[aria-label="File Tree Navigation"]');
    if (treeNav && !treeNav.hasAttribute("data-cf-nav-bound")) {
      treeNav.setAttribute("data-cf-nav-bound", "true");
      treeNav.addEventListener("click", () => {
        closeTreeViewMillerColumns();
      });
    }

    if (treeContainer.querySelector(".cf-sidebar-miller-bar")) return;

    const bar = document.createElement("div");
    bar.className = "cf-sidebar-miller-bar";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cf-sidebar-root-miller-btn";
    btn.setAttribute("data-testid", "cf-sidebar-root-miller-btn");
    setSidebarMillerButtonContent(btn, false);
    btn.addEventListener("click", () => {
      openTreeViewMillerColumnsFromRoot();
    });

    bar.appendChild(btn);

    if (treeNav && treeNav.parentElement === treeContainer) {
      treeContainer.insertBefore(bar, treeNav);
    } else {
      treeContainer.insertBefore(bar, treeContainer.firstChild);
    }
  }

  function mountMillerColumnsBrowser() {
    if (window.location.pathname !== lastObservedPathname) {
      lastObservedPathname = window.location.pathname;
      closeTreeViewMillerColumns();
    }

    if (isInTreeView()) {
      document
        .querySelectorAll('.cf-miller-wrapper:not([data-cf-tree-mode="true"])')
        .forEach((el) => removeMillerWrapperSafely(el));
      document
        .querySelectorAll('[data-cf-replaced="true"]')
        .forEach((el) => {
          el.removeAttribute("data-cf-replaced");
          el.removeAttribute("data-cf-miller-hidden");
        });

      ensureSidebarRootMillerButton();
      return;
    }

    if (isReactAppHydrating()) return;

    const table = findRootFilesTable();
    if (!table || !table.parentElement) return;

    const repoCtx = parseRepoContextFromTable(table);
    if (!repoCtx) return;

    const expectedKey = repoCtx.owner + "/" + repoCtx.repo + "@" + repoCtx.branch;
    const existingWrappers = Array.from(
      document.querySelectorAll('.cf-miller-wrapper:not([data-cf-tree-mode="true"])')
    );

    if (
      existingWrappers.length === 1 &&
      existingWrappers[0].getAttribute("data-cf-repo-key") === expectedKey &&
      table.parentElement.contains(existingWrappers[0])
    ) {
      table.setAttribute("data-cf-replaced", "true");
      table.setAttribute("data-cf-miller-hidden", "true");
      return;
    }

    existingWrappers.forEach((el) => removeMillerWrapperSafely(el));

    table.setAttribute("data-cf-replaced", "true");
    table.setAttribute("data-cf-miller-hidden", "true");

    const created = createMillerColumnsElement(repoCtx, false);
    table.parentElement.insertBefore(created.wrapper, table);
  }

  function applyCustomUserMods(settings) {
    const existingStyle = document.getElementById("cf-user-custom-css");
    if (!settings.enableCustomUserMods || !settings.customUserCss || !settings.customUserCss.trim()) {
      if (existingStyle) existingStyle.textContent = "";
      return;
    }
    let styleEl = existingStyle;
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = "cf-user-custom-css";
      styleEl.setAttribute("data-testid", "cf-user-custom-css");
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
        } catch (e) {}
      }
    }
  }

  function createForksListItemElement(forksUrl, forksLabel, owner, repo) {
    const link = document.createElement("a");
    link.className = "cf-fork-submenu-item SelectMenu-item";
    link.href = forksUrl;
    link.setAttribute("role", "menuitem");
    link.setAttribute("data-cf-forks-list-link", "true");
    link.setAttribute("data-testid", "cf-forks-list-submenu-link");
    link.title = "View list of forks for " + owner + "/" + repo;

    const iconSpan = document.createElement("span");
    iconSpan.className = "cf-fork-submenu-icon";
    iconSpan.innerHTML =
      '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M5 5.372v.878c0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75v-.878a2.25 2.25 0 1 1 1.5 0v.878a2.25 2.25 0 0 1-2.25 2.25h-1.5v2.128a2.251 2.251 0 1 1-1.5 0V8.5h-1.5A2.25 2.25 0 0 1 3.5 6.25v-.878a2.25 2.25 0 1 1 1.5 0ZM5 3.25a.75.75 0 1 0-1.5 0 .75.75 0 0 0 1.5 0Zm6.75.75a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Zm-3 8.75a.75.75 0 1 0-1.5 0 .75.75 0 0 0 1.5 0Z"></path></svg>';

    const textCol = document.createElement("span");
    textCol.className = "cf-fork-submenu-text";

    const titleSpan = document.createElement("span");
    titleSpan.className = "cf-fork-submenu-title";
    titleSpan.textContent = forksLabel;

    const subSpan = document.createElement("span");
    subSpan.className = "cf-fork-submenu-sub";
    subSpan.textContent = "Browse all forks of " + owner + "/" + repo;

    textCol.appendChild(titleSpan);
    textCol.appendChild(subSpan);
    link.appendChild(iconSpan);
    link.appendChild(textCol);

    link.addEventListener(
      "click",
      (e) => {
        e.stopPropagation();
        window.location.href = forksUrl;
      },
      true
    );

    return link;
  }

  function replaceForkSubmenuCreateWithForksList() {
    const meta = resolveRepoMetadata();
    if (!meta) return;

    const forksUrl = "/" + meta.owner + "/" + meta.repo + "/forks";

    const forkBtn = document.querySelector(
      '#fork-button, [data-testid="fork-button"], a[href$="/fork"].btn-with-count, button[id*="fork-button"]'
    );
    const counterEl =
      (forkBtn && forkBtn.querySelector('[data-component="CounterLabel"], .Counter')) ||
      document.querySelector(
        '#repo-network-counter, a[href$="/forks"] strong, a[href$="/network/members"] strong'
      );
    const forkCount = counterEl && counterEl.textContent ? counterEl.textContent.trim() : "";
    const forksLabel = forkCount ? "List of forks (" + forkCount + ")" : "List of forks";

    const candidates = Array.from(
      document.querySelectorAll(
        [
          'details a[href$="/fork"]',
          'details a[href*="/fork?"]',
          'details-menu a[href$="/fork"]',
          'details-menu a[href*="/fork?"]',
          '.SelectMenu a[href$="/fork"]',
          '.SelectMenu a[href*="/fork?"]',
          '[role="menu"] a[href$="/fork"]',
          '[role="menu"] a[href*="/fork?"]',
          '[role="menuitem"]',
          '[role="menuitemradio"]',
          '.SelectMenu-item',
          '[class*="ActionList"] a',
          '[class*="ActionList"] button',
          '[class*="ActionList"] li',
          'details a',
          'details button'
        ].join(", ")
      )
    );

    for (const el of candidates) {
      if (
        el === forkBtn ||
        el.id === "fork-button" ||
        el.getAttribute("data-testid") === "fork-button" ||
        el.closest('#fork-button, [data-testid="fork-button"]')
      ) {
        continue;
      }
      if (el.hasAttribute("data-cf-forks-list-link") || el.querySelector('[data-cf-forks-list-link="true"]')) {
        continue;
      }

      const rawText = (el.textContent || "").replace(/\\s+/g, " ").trim();
      const href = el.getAttribute("href") || "";
      const isCreateForkText = /create\\s+(a\\s+)?new\\s+fork/i.test(rawText);
      const isForkHrefInMenu =
        Boolean(
          el.closest('details, details-menu, .SelectMenu, [role="menu"], [class*="ActionList"]')
        ) && /\\/fork(\\?|$)/.test(href);

      if (!isCreateForkText && !isForkHrefInMenu) {
        continue;
      }

      const menuRoot = el.closest('details-menu, .SelectMenu-list, .SelectMenu-modal, [role="menu"], [class*="ActionList"]');
      const existingInjected = menuRoot ? menuRoot.querySelector('[data-cf-forks-list-link="true"]') : null;
      if (existingInjected && existingInjected !== el) {
        el.setAttribute("data-cf-hidden-dup", "true");
        el.style.display = "none";
        continue;
      }

      const replacement = createForksListItemElement(forksUrl, forksLabel, meta.owner, meta.repo);
      el.replaceWith(replacement);
    }

    const forkContainer = (forkBtn && (forkBtn.closest("li") || forkBtn.parentElement)) || null;
    const nativeMenus = Array.from(
      document.querySelectorAll(
        '#my-forks-menu, details-menu[src*="my_forks"], details-menu[src*="/fork"], [id*="fork"] .SelectMenu-modal, [id*="fork"] [role="menu"]'
      )
    );
    if (forkContainer) {
      forkContainer
        .querySelectorAll('details:not(.cf-fork-submenu-details) details-menu, details:not(.cf-fork-submenu-details) .SelectMenu-modal, details:not(.cf-fork-submenu-details) [role="menu"]')
        .forEach((m) => {
          if (nativeMenus.indexOf(m) === -1) nativeMenus.push(m);
        });
      const triggerWithControls = forkContainer.querySelector("[aria-controls]");
      const controlledId = triggerWithControls ? triggerWithControls.getAttribute("aria-controls") : null;
      if (controlledId) {
        const controlledEl = document.getElementById(controlledId);
        if (controlledEl && nativeMenus.indexOf(controlledEl) === -1) {
          nativeMenus.push(controlledEl);
        }
      }
    }

    for (const menu of nativeMenus) {
      if (!menu.querySelector('[data-cf-forks-list-link="true"]')) {
        const listTarget =
          menu.querySelector('.SelectMenu-list, [class*="ActionList"], [role="menu"]') ||
          menu.querySelector(".SelectMenu-modal") ||
          menu;
        const item = createForksListItemElement(forksUrl, forksLabel, meta.owner, meta.repo);
        listTarget.appendChild(item);
      } else {
        const existing = menu.querySelector('a[data-cf-forks-list-link="true"]');
        if (existing) {
          existing.href = forksUrl;
          const titleSpan = existing.querySelector(".cf-fork-submenu-title");
          if (titleSpan) titleSpan.textContent = forksLabel;
        }
      }
    }

    if (!forkBtn || !forkContainer) return;

    const nativeSubmenuTriggers = Array.from(
      forkContainer.querySelectorAll(
        'details:not(.cf-fork-submenu-details), summary:not(.cf-fork-submenu-summary), button[aria-haspopup], [data-component="IconButton"]'
      )
    ).filter((el) => el !== forkBtn && !forkBtn.contains(el));

    if (nativeSubmenuTriggers.length > 0) return;

    let customDetails = forkContainer.querySelector(".cf-fork-submenu-details");
    if (!customDetails) {
      forkContainer.setAttribute("data-cf-fork-split", "true");

      customDetails = document.createElement("details");
      customDetails.className = "cf-fork-submenu-details";
      customDetails.setAttribute("data-testid", "cf-fork-submenu");

      const summary = document.createElement("summary");
      summary.className = "cf-fork-submenu-summary";
      summary.setAttribute("aria-label", "Fork submenu");
      summary.title = "Open Fork submenu";
      summary.innerHTML =
        '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="m4.427 7.427 3.396 3.396a.25.25 0 0 0 .354 0l3.396-3.396A.25.25 0 0 0 11.396 7H4.604a.25.25 0 0 0-.177.427Z"></path></svg>';

      const dropdown = document.createElement("div");
      dropdown.className = "cf-fork-submenu-dropdown";
      dropdown.setAttribute("role", "menu");

      const link = createForksListItemElement(forksUrl, forksLabel, meta.owner, meta.repo);
      dropdown.appendChild(link);

      customDetails.appendChild(summary);
      customDetails.appendChild(dropdown);
      forkBtn.after(customDetails);
    } else {
      const existingLink = customDetails.querySelector('a[data-cf-forks-list-link="true"]');
      if (existingLink) {
        existingLink.href = forksUrl;
        const titleSpan = existingLink.querySelector(".cf-fork-submenu-title");
        if (titleSpan) titleSpan.textContent = forksLabel;
      }
    }
  }

  function moveGreenCodeButtonBesideStar() {
    if (isReactAppHydrating()) return;

    const actionsList = document.querySelector(
      'ul[data-testid="repo-header-actions"], ul.pagehead-actions, #repository-details-container ul'
    );
    if (!actionsList) return;
    if (actionsList.querySelector('[data-cf-header-code-btn="true"]')) return;

    const codeBtn = Array.from(
      document.querySelectorAll('button[data-variant="primary"], button.prc-Button-ButtonBase-9n-Xk, summary.btn-primary')
    ).find((btn) => {
      if (actionsList.contains(btn)) return false;
      const text = (btn.textContent || "").replace(/\\s+/g, " ").trim();
      const hasCodeOcticon = Boolean(btn.querySelector(".octicon-code"));
      return text === "Code" || (hasCodeOcticon && /\\bCode\\b/i.test(text));
    });

    if (!codeBtn) return;

    const starItem =
      Array.from(actionsList.children).find((li) =>
        Boolean(
          li.querySelector(
            '.starring-container, [data-ga-click*="star"], button[aria-label*="Star"], a[href$="/stargazers"], .octicon-star, .octicon-star-fill'
          )
        )
      ) || actionsList.lastElementChild;

    const codeLi = document.createElement("li");
    codeLi.className = "cf-header-code-li";
    codeLi.setAttribute("data-testid", "cf-header-code-li");
    codeBtn.setAttribute("data-cf-header-code-btn", "true");

    const detailsWrapper = codeBtn.closest("details, get-repo, react-partial");
    if (
      detailsWrapper &&
      !actionsList.contains(detailsWrapper) &&
      (detailsWrapper.tagName.toLowerCase() === "details" || detailsWrapper.tagName.toLowerCase() === "get-repo")
    ) {
      codeLi.appendChild(detailsWrapper);
    } else {
      codeLi.appendChild(codeBtn);
    }

    if (starItem) {
      starItem.after(codeLi);
    } else {
      actionsList.appendChild(codeLi);
    }
  }

  // Secure Code Dropdown — "Agents" Section (T3 Code Prompt Link Builder)
  const CF_T3_PROMPT_BASE_URL = "https://app.t3.codes/new";
  const CF_T3_PROMPT_MAX_LENGTH = 8000;
  const CF_T3_MODEL_MAX_LENGTH = 80;
  const CF_ALLOWED_AGENT_HOSTS = new Set(["app.t3.codes"]);
  const CF_ALLOWED_T3_PROVIDERS = new Set(["", "codex", "claude", "antigravity", "grok", "opencode"]);
  const CF_BIDI_TROJAN_RE = /[\\u202A-\\u202E\\u2066-\\u2069\\u200E\\u200F\\u061C\\uFEFF]/g;
  const CF_CTRL_MULTILINE_RE = /[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F-\\u009F]/g;
  const CF_CTRL_SINGLELINE_RE = /[\\u0000-\\u001F\\u007F-\\u009F]/g;
  const CF_GH_OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
  const CF_GH_REPO_RE = /^[A-Za-z0-9._-]{1,100}$/;
  const CF_GIT_BRANCH_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/;
  const CF_MODEL_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,79}$/;
  const CF_PR_NUM_RE = /^[1-9][0-9]{0,7}$/;
  const CF_AGENT_PRESETS = [
    { id: "architecture", label: "Explain architecture", prompt: "Map out the architecture, key entry points, and data flow of this repository." },
    { id: "security", label: "Security review", prompt: "Audit this repository for security risks, untrusted input boundaries, and unsafe defaults." },
    { id: "bugs", label: "Find bugs & gaps", prompt: "Review the core logic for edge-case bugs, race conditions, and missing test coverage." },
    { id: "onboard", label: "Quickstart guide", prompt: "Summarize how to run, test, and safely make changes in this codebase." },
  ];
  const CF_SVG_SPARKLE = "M7.53 1.282a.5.5 0 0 1 .94 0l1.148 3.21a2.5 2.5 0 0 0 1.509 1.509l3.21 1.148a.5.5 0 0 1 0 .94l-3.21 1.148a2.5 2.5 0 0 0-1.509 1.509l-1.148 3.21a.5.5 0 0 1-.94 0l-1.148-3.21a2.5 2.5 0 0 0-1.509-1.509L1.663 8.089a.5.5 0 0 1 0-.94l3.21-1.148a2.5 2.5 0 0 0 1.509-1.509Z";
  const CF_SVG_COPY = "M0 6.75C0 5.784.784 5 1.75 5h1.5a.75.75 0 0 1 0 1.5h-1.5a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 0 0 .25-.25v-1.5a.75.75 0 0 1 1.5 0v1.5A1.75 1.75 0 0 1 9.25 16h-7.5A1.75 1.75 0 0 1 0 14.25ZM5 1.75C5 .784 5.784 0 6.75 0h7.5C15.216 0 16 .784 16 1.75v7.5A1.75 1.75 0 0 1 14.25 11h-7.5A1.75 1.75 0 0 1 5 9.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z";
  const CF_SVG_EXTERNAL = "M3.75 2h3.5a.75.75 0 0 1 0 1.5h-3.5a.25.25 0 0 0-.25.25v8.5c0 .138.112.25.25.25h8.5a.25.25 0 0 0 .25-.25v-3.5a.75.75 0 0 1 1.5 0v3.5A1.75 1.75 0 0 1 12.25 14h-8.5A1.75 1.75 0 0 1 2 12.25v-8.5C2 2.784 2.784 2 3.75 2Zm6.854-1h4.146a.25.25 0 0 1 .25.25v4.146a.25.25 0 0 1-.427.177L13.03 4.03 9.28 7.78a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042l3.75-3.75-1.543-1.543A.25.25 0 0 1 10.604 1Z";
  const CF_SVG_TERMINAL = "M0 2.75C0 1.784.784 1 1.75 1h12.5c.966 0 1.75.784 1.75 1.75v10.5A1.75 1.75 0 0 1 14.25 15H1.75A1.75 1.75 0 0 1 0 13.25Zm1.75-.25a.25.25 0 0 0-.25.25v10.5c0 .138.112.25.25.25h12.5a.25.25 0 0 0 .25-.25V2.75a.25.25 0 0 0-.25-.25ZM7.25 8a.749.749 0 0 1-.22.53l-2.25 2.25a.749.749 0 0 1-1.275-.326.749.749 0 0 1 .215-.734L5.44 8 3.72 6.28a.749.749 0 0 1 .326-1.275.749.749 0 0 1 .734.215l2.25 2.25c.141.14.22.331.22.53Zm1.5 1.5h3a.75.75 0 0 1 0 1.5h-3a.75.75 0 0 1 0-1.5Z";
  const CF_SVG_FILE = "M2 1.75C2 .784 2.784 0 3.75 0h6.586c.464 0 .909.184 1.237.513l2.914 2.914c.329.328.513.773.513 1.237v9.586A1.75 1.75 0 0 1 13.25 16h-9.5A1.75 1.75 0 0 1 2 14.25Zm1.75-.25a.25.25 0 0 0-.25.25v12.5c0 .138.112.25.25.25h9.5a.25.25 0 0 0 .25-.25V6h-2.75A1.75 1.75 0 0 1 9 4.25V1.5Zm6.75.062V4.25c0 .138.112.25.25.25h2.688l-.011-.013-2.914-2.914-.013-.011Z";

  function cfSanitizeAgentText(raw, multiline, maxLen) {
    const normalized = (raw || "").replace(/\\r\\n?/g, "\\n");
    const stripped = normalized
      .replace(CF_BIDI_TROJAN_RE, "")
      .replace(multiline ? CF_CTRL_MULTILINE_RE : CF_CTRL_SINGLELINE_RE, "");
    return stripped.length > maxLen ? stripped.slice(0, maxLen) : stripped;
  }

  function cfValidateRepoSlug(owner, repo) {
    const o = (owner || "").trim();
    const r = (repo || "").trim();
    if (!CF_GH_OWNER_RE.test(o) || !CF_GH_REPO_RE.test(r)) return null;
    if (r === "." || r === ".." || r.indexOf("..") !== -1) return null;
    return o + "/" + r;
  }

  function cfValidateGitBranch(branch) {
    const b = (branch || "").trim();
    if (!b) return null;
    if (b.startsWith("-") || b.startsWith("/") || b.endsWith("/")) return null;
    if (b.indexOf("..") !== -1 || b.indexOf("//") !== -1 || b.indexOf("@{") !== -1) return null;
    if (!CF_GIT_BRANCH_RE.test(b)) return null;
    return b;
  }

  function cfIsAllowedExternalAgentUrl(rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== "https:") return false;
      if (parsed.username || parsed.password) return false;
      const host = parsed.hostname.toLowerCase();
      if (!CF_ALLOWED_AGENT_HOSTS.has(host)) return false;
      if (host === "app.t3.codes" && parsed.pathname !== "/new") return false;
      return true;
    } catch (_e) {
      return false;
    }
  }

  function cfBuildT3PromptLink(input) {
    const cleanedPrompt = (input.prompt || "")
      .replace(/\\r\\n?/g, "\\n")
      .replace(CF_BIDI_TROJAN_RE, "")
      .replace(CF_CTRL_MULTILINE_RE, "")
      .trim();
    const charCount = cleanedPrompt.length;

    if (charCount > CF_T3_PROMPT_MAX_LENGTH) {
      return { status: "invalid", message: "Prompt exceeds T3 Code's 8,000 character limit.", charCount };
    }

    const slug = cfValidateRepoSlug(input.owner, input.repo);
    if (input.includeRepo && !slug) {
      return { status: "invalid", message: "Repository name could not be validated safely.", charCount };
    }

    const rawPr = (input.prNumber || "").trim().replace(/^#/, "");
    let formattedPr = null;
    if (rawPr) {
      if (!CF_PR_NUM_RE.test(rawPr) || !slug) {
        return { status: "invalid", message: "PR number must be a positive integer.", charCount };
      }
      formattedPr = slug + "/" + rawPr;
    }

    if (!cleanedPrompt && !formattedPr) {
      return { status: "invalid", message: "Enter a prompt or PR number to create a T3 Code link.", charCount };
    }

    const cleanProvider = (input.provider || "").trim().toLowerCase();
    if (!CF_ALLOWED_T3_PROVIDERS.has(cleanProvider)) {
      return { status: "invalid", message: "Select a supported T3 Code provider.", charCount };
    }

    const cleanModel = cfSanitizeAgentText(input.model || "", false, CF_T3_MODEL_MAX_LENGTH + 1).trim();
    if (cleanModel && (cleanModel.length > CF_T3_MODEL_MAX_LENGTH || !CF_MODEL_ID_RE.test(cleanModel))) {
      return { status: "invalid", message: 'Model ID may only use letters, numbers, ".", "_", ":", "/", and "-".', charCount };
    }

    const url = new URL(CF_T3_PROMPT_BASE_URL);
    if (cleanedPrompt) url.searchParams.set("prompt", cleanedPrompt);
    if (input.includeRepo && slug) url.searchParams.set("repo", slug);
    if (formattedPr) url.searchParams.set("pr", formattedPr);
    if (cleanProvider) url.searchParams.set("provider", cleanProvider);
    if (cleanModel) url.searchParams.set("model", cleanModel);

    const finalUrl = url.toString();
    if (!cfIsAllowedExternalAgentUrl(finalUrl)) {
      return { status: "invalid", message: "Generated link failed URL safety validation.", charCount };
    }
    return { status: "ready", url: finalUrl, charCount };
  }

  function cfDetectCurrentPrNumber() {
    const m = window.location.pathname.match(/^\\/[^/]+\\/[^/]+\\/pull\\/([1-9][0-9]{0,7})(?:\\/|$)/);
    return m ? m[1] : "";
  }

  function cfCopyTextFallback(text) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "true");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      ta.style.pointerEvents = "none";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return Boolean(ok);
    } catch (_e) {
      return false;
    }
  }

  function cfCopyTextSafely(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(text).then(
        () => true,
        () => cfCopyTextFallback(text)
      );
    }
    return Promise.resolve(cfCopyTextFallback(text));
  }

  function cfCreateStaticSvgIcon(pathD, size) {
    const px = size || 14;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("width", String(px));
    svg.setAttribute("height", String(px));
    svg.setAttribute("fill", "currentColor");
    svg.setAttribute("aria-hidden", "true");
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", pathD);
    svg.appendChild(p);
    return svg;
  }

  function stopGitHubHotkeysInsideForm(el) {
    const stopIfNotEscape = (e) => {
      if (e.key !== "Escape") e.stopPropagation();
    };
    el.addEventListener("keydown", stopIfNotEscape);
    el.addEventListener("keypress", stopIfNotEscape);
    el.addEventListener("keyup", stopIfNotEscape);
  }

  function createAgentsPanelElement(meta) {
    const panel = document.createElement("div");
    panel.className = "cf-agents-panel";
    panel.setAttribute("data-cf-agents-panel", "true");
    panel.setAttribute("data-testid", "cf-agents-panel");
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-label", "Agents");
    stopGitHubHotkeysInsideForm(panel);

    const slug = cfValidateRepoSlug(meta.owner, meta.repo);

    const header = document.createElement("div");
    header.className = "cf-agents-header";
    const titleWrap = document.createElement("div");
    titleWrap.className = "cf-agents-title-wrap";
    titleWrap.appendChild(cfCreateStaticSvgIcon(CF_SVG_SPARKLE, 15));
    const titleSpan = document.createElement("span");
    titleSpan.textContent = "T3 Code prompt link";
    titleWrap.appendChild(titleSpan);
    const trustNote = document.createElement("span");
    trustNote.className = "cf-agents-trust-note";
    trustNote.textContent = "Draft only · never auto-runs";
    header.appendChild(titleWrap);
    header.appendChild(trustNote);
    panel.appendChild(header);

    const presetsWrap = document.createElement("div");
    presetsWrap.className = "cf-agents-presets";
    presetsWrap.setAttribute("aria-label", "Prompt presets");

    const form = document.createElement("form");
    form.noValidate = true;
    form.className = "cf-agents-field";
    form.style.gap = "10px";
    form.addEventListener("submit", (e) => e.preventDefault());

    const promptField = document.createElement("div");
    promptField.className = "cf-agents-field";
    const promptLabelRow = document.createElement("div");
    promptLabelRow.className = "cf-agents-label-row";
    const promptLabel = document.createElement("label");
    promptLabel.htmlFor = "cf-t3-prompt-input";
    promptLabel.textContent = "Prompt";
    const counterEl = document.createElement("span");
    counterEl.className = "cf-agents-counter";
    counterEl.textContent = "0 / 8,000";
    promptLabelRow.appendChild(promptLabel);
    promptLabelRow.appendChild(counterEl);

    const promptTextarea = document.createElement("textarea");
    promptTextarea.id = "cf-t3-prompt-input";
    promptTextarea.className = "cf-agents-textarea";
    promptTextarea.placeholder = "Describe the task for T3 Code (creates a shareable draft link)...";
    promptTextarea.setAttribute("data-testid", "cf-t3-prompt-input");
    promptTextarea.maxLength = CF_T3_PROMPT_MAX_LENGTH + 50;
    promptField.appendChild(promptLabelRow);
    promptField.appendChild(promptTextarea);

    const grid = document.createElement("div");
    grid.className = "cf-agents-grid";

    const providerField = document.createElement("div");
    providerField.className = "cf-agents-field";
    const providerLabel = document.createElement("label");
    providerLabel.htmlFor = "cf-t3-provider-select";
    providerLabel.className = "cf-agents-label-row";
    providerLabel.textContent = "Provider";
    const providerSelect = document.createElement("select");
    providerSelect.id = "cf-t3-provider-select";
    providerSelect.className = "cf-agents-select";
    providerSelect.setAttribute("data-testid", "cf-t3-provider-select");
    [
      { value: "", label: "Default" },
      { value: "codex", label: "Codex" },
      { value: "claude", label: "Claude" },
      { value: "antigravity", label: "Antigravity" },
      { value: "grok", label: "Grok" },
      { value: "opencode", label: "OpenCode" },
    ].forEach((opt) => {
      const option = document.createElement("option");
      option.value = opt.value;
      option.textContent = opt.label;
      providerSelect.appendChild(option);
    });
    providerField.appendChild(providerLabel);
    providerField.appendChild(providerSelect);

    const modelField = document.createElement("div");
    modelField.className = "cf-agents-field";
    const modelLabel = document.createElement("label");
    modelLabel.htmlFor = "cf-t3-model-input";
    modelLabel.className = "cf-agents-label-row";
    modelLabel.textContent = "Model (optional)";
    const modelInput = document.createElement("input");
    modelInput.id = "cf-t3-model-input";
    modelInput.type = "text";
    modelInput.className = "cf-agents-input";
    modelInput.placeholder = "e.g. gpt-5.4";
    modelInput.maxLength = CF_T3_MODEL_MAX_LENGTH;
    modelInput.autocomplete = "off";
    modelInput.spellcheck = false;
    modelInput.setAttribute("data-testid", "cf-t3-model-input");
    modelField.appendChild(modelLabel);
    modelField.appendChild(modelInput);
    grid.appendChild(providerField);
    grid.appendChild(modelField);

    const metaRow = document.createElement("div");
    metaRow.className = "cf-agents-meta-row";
    const repoCheckboxLabel = document.createElement("label");
    repoCheckboxLabel.className = "cf-agents-checkbox-label";
    const repoCheckbox = document.createElement("input");
    repoCheckbox.type = "checkbox";
    repoCheckbox.checked = Boolean(slug);
    repoCheckbox.disabled = !slug;
    repoCheckbox.setAttribute("data-testid", "cf-t3-include-repo");
    const repoCheckboxText = document.createElement("span");
    repoCheckboxText.textContent = slug ? "Attach " + slug : "Attach repo";
    repoCheckboxLabel.appendChild(repoCheckbox);
    repoCheckboxLabel.appendChild(repoCheckboxText);

    const prWrap = document.createElement("label");
    prWrap.className = "cf-agents-pr-wrap";
    const prText = document.createElement("span");
    prText.textContent = "PR #";
    const prInput = document.createElement("input");
    prInput.type = "text";
    prInput.inputMode = "numeric";
    prInput.className = "cf-agents-input cf-agents-pr-input";
    prInput.placeholder = "optional";
    prInput.maxLength = 8;
    prInput.value = cfDetectCurrentPrNumber();
    prInput.setAttribute("aria-label", "Pull request number");
    prInput.setAttribute("data-testid", "cf-t3-pr-input");
    prWrap.appendChild(prText);
    prWrap.appendChild(prInput);
    metaRow.appendChild(repoCheckboxLabel);
    metaRow.appendChild(prWrap);

    const previewInput = document.createElement("input");
    previewInput.type = "text";
    previewInput.readOnly = true;
    previewInput.className = "cf-code-readonly-input";
    previewInput.setAttribute("aria-label", "Generated T3 Code prompt link");
    previewInput.setAttribute("data-testid", "cf-t3-url-preview");
    previewInput.placeholder = "https://app.t3.codes/new?prompt=...";

    const statusEl = document.createElement("div");
    statusEl.className = "cf-agents-status";
    statusEl.setAttribute("role", "status");
    statusEl.setAttribute("data-testid", "cf-t3-status");

    const actionsRow = document.createElement("div");
    actionsRow.className = "cf-agents-actions";
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "cf-agents-btn-secondary";
    copyBtn.setAttribute("data-testid", "cf-t3-copy-btn");
    copyBtn.appendChild(cfCreateStaticSvgIcon(CF_SVG_COPY, 13));
    const copyBtnText = document.createElement("span");
    copyBtnText.textContent = "Copy link";
    copyBtn.appendChild(copyBtnText);

    const openLink = document.createElement("a");
    openLink.className = "cf-agents-btn-primary";
    openLink.target = "_blank";
    openLink.rel = "noopener noreferrer";
    openLink.setAttribute("data-testid", "cf-t3-open-link");
    openLink.appendChild(cfCreateStaticSvgIcon(CF_SVG_EXTERNAL, 13));
    const openLinkText = document.createElement("span");
    openLinkText.textContent = "Open in T3 Code";
    openLink.appendChild(openLinkText);
    actionsRow.appendChild(copyBtn);
    actionsRow.appendChild(openLink);

    let latestValidUrl = null;
    let copyTimer = null;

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
      counterEl.textContent = res.charCount.toLocaleString() + " / 8,000";
      if (res.status === "ready") {
        latestValidUrl = res.url;
        previewInput.value = res.url;
        statusEl.setAttribute("data-cf-t3-status", "ready");
        statusEl.textContent = "Verified https://app.t3.codes/new link ready.";
        copyBtn.disabled = false;
        openLink.href = res.url;
        openLink.removeAttribute("aria-disabled");
      } else {
        latestValidUrl = null;
        previewInput.value = "";
        const isUntouchedEmpty =
          !promptTextarea.value.trim() && !prInput.value.trim() && !modelInput.value.trim();
        statusEl.setAttribute("data-cf-t3-status", isUntouchedEmpty ? "idle" : "invalid");
        statusEl.textContent = isUntouchedEmpty
          ? "Pick a preset or enter a prompt / PR # to generate a link."
          : res.message;
        copyBtn.disabled = true;
        openLink.removeAttribute("href");
        openLink.setAttribute("aria-disabled", "true");
      }
    };

    CF_AGENT_PRESETS.forEach((preset) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "cf-agents-preset-btn";
      chip.textContent = preset.label;
      chip.setAttribute("data-cf-preset-id", preset.id);
      chip.addEventListener("click", () => {
        promptTextarea.value = preset.prompt;
        syncT3LinkState();
        promptTextarea.focus();
      });
      presetsWrap.appendChild(chip);
    });

    copyBtn.addEventListener("click", () => {
      if (!latestValidUrl || !cfIsAllowedExternalAgentUrl(latestValidUrl)) return;
      cfCopyTextSafely(latestValidUrl).then((ok) => {
        if (!ok) return;
        copyBtnText.textContent = "Copied!";
        if (copyTimer !== null) window.clearTimeout(copyTimer);
        copyTimer = window.setTimeout(() => {
          copyBtnText.textContent = "Copy link";
          copyTimer = null;
        }, 1800);
      });
    });

    promptTextarea.addEventListener("input", syncT3LinkState);
    providerSelect.addEventListener("change", syncT3LinkState);
    modelInput.addEventListener("input", syncT3LinkState);
    repoCheckbox.addEventListener("change", syncT3LinkState);
    prInput.addEventListener("input", syncT3LinkState);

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

  function findNativeCodeOverlay() {
    const overlays = document.querySelectorAll(
      '[class*="AnchoredOverlay"], .Overlay, [role="dialog"], get-repo details[open] .dropdown-menu, get-repo [data-target="get-repo.modal"]'
    );
    for (let i = 0; i < overlays.length; i++) {
      const el = overlays[i];
      if (el.classList && el.classList.contains("cf-code-popover")) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 120 || rect.height < 80) continue;
      const text = el.textContent || "";
      if (
        (text.indexOf("Clone") !== -1 &&
          (text.indexOf("HTTPS") !== -1 || text.indexOf("SSH") !== -1 || text.indexOf("GitHub CLI") !== -1)) ||
        text.indexOf("Download ZIP") !== -1
      ) {
        return el;
      }
    }
    return null;
  }

  function enhanceNativeCodeOverlay(overlay, meta) {
    if (overlay.getAttribute("data-cf-code-overlay") === "true") return;
    overlay.setAttribute("data-cf-code-overlay", "true");
    overlay.setAttribute("data-cf-code-active-tab", "native");

    const agentsPanel = createAgentsPanelElement(meta);
    const nativeTabs = Array.from(overlay.querySelectorAll('[role="tab"], button, a')).filter((el) => {
      const t = (el.textContent || "").trim();
      return t === "Local" || t === "Codespaces";
    });

    if (nativeTabs.length >= 2) {
      const tabList = nativeTabs[0].closest('[role="tablist"], ul, nav') || nativeTabs[0].parentElement;
      if (tabList) {
        let host = tabList;
        while (host && host.parentElement && host.parentElement !== overlay) {
          host = host.parentElement;
        }
        if (host && host.parentElement === overlay) {
          host.setAttribute("data-cf-code-tabs-host", "true");
        }

        const agentsTabBtn = document.createElement("button");
        agentsTabBtn.type = "button";
        agentsTabBtn.className = "cf-code-tab-btn";
        agentsTabBtn.setAttribute("role", "tab");
        agentsTabBtn.setAttribute("aria-selected", "false");
        agentsTabBtn.setAttribute("data-cf-code-agents-tab", "true");
        agentsTabBtn.setAttribute("data-testid", "cf-code-tab-agents");
        agentsTabBtn.textContent = "Agents";

        const activateAgents = () => {
          overlay.setAttribute("data-cf-code-active-tab", "agents");
          agentsTabBtn.setAttribute("aria-selected", "true");
          nativeTabs.forEach((nt) => nt.setAttribute("aria-selected", "false"));
          Array.from(overlay.children || []).forEach((child) => {
            if (
              child &&
              child !== agentsPanel &&
              !child.contains(tabList) &&
              !(child.classList && child.classList.contains("sentinel"))
            ) {
              child.setAttribute("data-cf-native-tabpanel-hidden", "true");
            }
          });
        };

        const activateNative = () => {
          overlay.setAttribute("data-cf-code-active-tab", "native");
          agentsTabBtn.setAttribute("aria-selected", "false");
          overlay.querySelectorAll('[data-cf-native-tabpanel-hidden="true"]').forEach((el) => {
            el.removeAttribute("data-cf-native-tabpanel-hidden");
          });
        };

        agentsTabBtn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          activateAgents();
        });
        nativeTabs.forEach((nt) => nt.addEventListener("click", activateNative));

        if (tabList.tagName.toLowerCase() === "ul") {
          const li = document.createElement("li");
          li.setAttribute("role", "presentation");
          li.appendChild(agentsTabBtn);
          tabList.appendChild(li);
        } else {
          tabList.appendChild(agentsTabBtn);
        }
        overlay.appendChild(agentsPanel);
        return;
      }
    }

    const tabBar = document.createElement("div");
    tabBar.className = "cf-code-tabs";
    tabBar.setAttribute("role", "tablist");
    tabBar.setAttribute("data-cf-code-tabs-host", "true");

    const localTab = document.createElement("button");
    localTab.type = "button";
    localTab.className = "cf-code-tab-btn";
    localTab.setAttribute("role", "tab");
    localTab.setAttribute("aria-selected", "true");
    localTab.setAttribute("data-testid", "cf-code-tab-local");
    localTab.textContent = "Local";

    const agentsTab = document.createElement("button");
    agentsTab.type = "button";
    agentsTab.className = "cf-code-tab-btn";
    agentsTab.setAttribute("role", "tab");
    agentsTab.setAttribute("aria-selected", "false");
    agentsTab.setAttribute("data-cf-code-agents-tab", "true");
    agentsTab.setAttribute("data-testid", "cf-code-tab-agents");
    agentsTab.textContent = "Agents";

    localTab.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      overlay.setAttribute("data-cf-code-active-tab", "native");
      localTab.setAttribute("aria-selected", "true");
      agentsTab.setAttribute("aria-selected", "false");
    });
    agentsTab.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      overlay.setAttribute("data-cf-code-active-tab", "agents");
      localTab.setAttribute("aria-selected", "false");
      agentsTab.setAttribute("aria-selected", "true");
    });

    tabBar.appendChild(localTab);
    tabBar.appendChild(agentsTab);
    const firstNonSentinel = Array.from(overlay.children || []).find(
      (c) => !(c && c.classList && c.classList.contains("sentinel"))
    );
    if (firstNonSentinel) {
      overlay.insertBefore(tabBar, firstNonSentinel);
    } else {
      overlay.prepend(tabBar);
    }
    overlay.appendChild(agentsPanel);
  }

  let activeFallbackCodePopover = null;
  let activeFallbackCodeTrigger = null;
  let fallbackCodeDismissBound = false;

  function closeFallbackCodePopover() {
    if (activeFallbackCodePopover) {
      activeFallbackCodePopover.remove();
      activeFallbackCodePopover = null;
    }
    if (activeFallbackCodeTrigger) {
      activeFallbackCodeTrigger.setAttribute("aria-expanded", "false");
      activeFallbackCodeTrigger = null;
    }
  }

  function buildFallbackCodePopover(meta) {
    const slug = cfValidateRepoSlug(meta.owner, meta.repo) || meta.owner + "/" + meta.repo;
    const safeBranch = cfValidateGitBranch(meta.branch) || "main";

    const pop = document.createElement("div");
    pop.className = "cf-code-popover";
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", "Code options");
    pop.setAttribute("data-testid", "cf-code-popover");
    pop.addEventListener("click", (e) => e.stopPropagation());

    const tabBar = document.createElement("div");
    tabBar.className = "cf-code-tabs";
    tabBar.setAttribute("role", "tablist");

    const localTab = document.createElement("button");
    localTab.type = "button";
    localTab.className = "cf-code-tab-btn";
    localTab.setAttribute("role", "tab");
    localTab.setAttribute("aria-selected", "true");
    localTab.setAttribute("data-testid", "cf-code-tab-local");
    localTab.textContent = "Local";

    const csTab = document.createElement("button");
    csTab.type = "button";
    csTab.className = "cf-code-tab-btn";
    csTab.setAttribute("role", "tab");
    csTab.setAttribute("aria-selected", "false");
    csTab.setAttribute("data-testid", "cf-code-tab-codespaces");
    csTab.textContent = "Codespaces";

    const agentsTab = document.createElement("button");
    agentsTab.type = "button";
    agentsTab.className = "cf-code-tab-btn";
    agentsTab.setAttribute("role", "tab");
    agentsTab.setAttribute("aria-selected", "false");
    agentsTab.setAttribute("data-cf-code-agents-tab", "true");
    agentsTab.setAttribute("data-testid", "cf-code-tab-agents");
    agentsTab.textContent = "Agents";

    tabBar.appendChild(localTab);
    tabBar.appendChild(csTab);
    tabBar.appendChild(agentsTab);
    pop.appendChild(tabBar);

    const localPanel = document.createElement("div");
    localPanel.className = "cf-code-local-panel";
    localPanel.setAttribute("role", "tabpanel");

    const cloneTitle = document.createElement("div");
    cloneTitle.className = "cf-code-section-title";
    cloneTitle.appendChild(cfCreateStaticSvgIcon(CF_SVG_TERMINAL, 14));
    const cloneTitleText = document.createElement("span");
    cloneTitleText.textContent = "Clone";
    cloneTitle.appendChild(cloneTitleText);

    const cloneUrls = {
      https: "https://github.com/" + slug + ".git",
      ssh: "git@github.com:" + slug + ".git",
      cli: "gh repo clone " + slug,
    };

    const seg = document.createElement("div");
    seg.className = "cf-code-segmented";
    const cloneInput = document.createElement("input");
    cloneInput.type = "text";
    cloneInput.readOnly = true;
    cloneInput.className = "cf-code-readonly-input";
    cloneInput.value = cloneUrls.https;
    cloneInput.setAttribute("aria-label", "Clone URL");

    const segBtns = [];
    [
      { key: "https", label: "HTTPS" },
      { key: "ssh", label: "SSH" },
      { key: "cli", label: "GitHub CLI" },
    ].forEach((item, idx) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "cf-code-seg-btn";
      b.textContent = item.label;
      b.setAttribute("aria-pressed", idx === 0 ? "true" : "false");
      b.addEventListener("click", () => {
        cloneInput.value = cloneUrls[item.key];
        segBtns.forEach((s) => s.btn.setAttribute("aria-pressed", s.key === item.key ? "true" : "false"));
      });
      segBtns.push({ key: item.key, btn: b });
      seg.appendChild(b);
    });

    const copyRow = document.createElement("div");
    copyRow.className = "cf-code-copy-row";
    const copyCloneBtn = document.createElement("button");
    copyCloneBtn.type = "button";
    copyCloneBtn.className = "cf-code-icon-btn";
    copyCloneBtn.setAttribute("aria-label", "Copy clone URL");
    copyCloneBtn.textContent = "Copy";
    copyCloneBtn.addEventListener("click", () => {
      cfCopyTextSafely(cloneInput.value).then((ok) => {
        if (!ok) return;
        copyCloneBtn.textContent = "Copied";
        window.setTimeout(() => { copyCloneBtn.textContent = "Copy"; }, 1500);
      });
    });
    copyRow.appendChild(cloneInput);
    copyRow.appendChild(copyCloneBtn);

    const localDivider = document.createElement("div");
    localDivider.className = "cf-code-divider";

    const zipLink = document.createElement("a");
    zipLink.className = "cf-code-action-link";
    const encodedBranch = safeBranch.split("/").map(encodeURIComponent).join("/");
    const zipHref = "https://github.com/" + slug + "/archive/refs/heads/" + encodedBranch + ".zip";
    if (cfIsAllowedExternalAgentUrl(zipHref)) zipLink.href = zipHref;
    zipLink.target = "_blank";
    zipLink.rel = "noopener noreferrer";
    zipLink.appendChild(cfCreateStaticSvgIcon(CF_SVG_FILE, 14));
    const zipText = document.createElement("span");
    zipText.textContent = "Download ZIP";
    zipLink.appendChild(zipText);

    localPanel.appendChild(cloneTitle);
    localPanel.appendChild(seg);
    localPanel.appendChild(copyRow);
    localPanel.appendChild(localDivider);
    localPanel.appendChild(zipLink);

    const csPanel = document.createElement("div");
    csPanel.className = "cf-code-codespaces-panel";
    csPanel.setAttribute("role", "tabpanel");
    csPanel.style.display = "none";
    const csLink = document.createElement("a");
    csLink.className = "cf-agents-btn-secondary";
    const csHref = "https://github.com/codespaces/new?hide_repo_select=true&ref=" + encodeURIComponent(safeBranch);
    if (cfIsAllowedExternalAgentUrl(csHref)) csLink.href = csHref;
    csLink.target = "_blank";
    csLink.rel = "noopener noreferrer";
    csLink.textContent = "Open GitHub Codespaces ↗";
    csPanel.appendChild(csLink);

    const agentsPanel = createAgentsPanelElement(meta);
    agentsPanel.style.display = "none";

    const setActiveTab = (tab) => {
      localTab.setAttribute("aria-selected", tab === "local" ? "true" : "false");
      csTab.setAttribute("aria-selected", tab === "codespaces" ? "true" : "false");
      agentsTab.setAttribute("aria-selected", tab === "agents" ? "true" : "false");
      localPanel.style.display = tab === "local" ? "flex" : "none";
      csPanel.style.display = tab === "codespaces" ? "flex" : "none";
      agentsPanel.style.display = tab === "agents" ? "flex" : "none";
    };

    localTab.addEventListener("click", () => setActiveTab("local"));
    csTab.addEventListener("click", () => setActiveTab("codespaces"));
    agentsTab.addEventListener("click", () => setActiveTab("agents"));

    pop.appendChild(localPanel);
    pop.appendChild(csPanel);
    pop.appendChild(agentsPanel);
    return pop;
  }

  function enhanceCodeDropdownAgents() {
    const meta = resolveRepoMetadata();
    if (!meta) return;

    const nativeOverlay = findNativeCodeOverlay();
    if (nativeOverlay) {
      closeFallbackCodePopover();
      enhanceNativeCodeOverlay(nativeOverlay, meta);
    }

    const codeBtn =
      document.querySelector(".cf-header-code-li button, .cf-header-code-li summary") ||
      document.querySelector('[data-cf-header-code-btn="true"]');

    if (codeBtn && codeBtn.getAttribute("data-cf-agents-trigger-bound") !== "true") {
      codeBtn.setAttribute("data-cf-agents-trigger-bound", "true");
      codeBtn.addEventListener("click", (e) => {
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
          if (codeBtn.getAttribute("aria-expanded") === "true") return;
          const latestMeta = resolveRepoMetadata();
          if (!latestMeta) return;
          const hostLi = codeBtn.closest(".cf-header-code-li") || codeBtn.parentElement;
          if (!hostLi) return;
          const pop = buildFallbackCodePopover(latestMeta);
          hostLi.appendChild(pop);
          codeBtn.setAttribute("aria-expanded", "true");
          activeFallbackCodePopover = pop;
          activeFallbackCodeTrigger = codeBtn;
        });
      });
    }

    if (!fallbackCodeDismissBound) {
      fallbackCodeDismissBound = true;
      document.addEventListener("click", (e) => {
        if (!activeFallbackCodePopover) return;
        const target = e.target;
        if (
          target &&
          (activeFallbackCodePopover.contains(target) ||
            (activeFallbackCodeTrigger && activeFallbackCodeTrigger.contains(target)))
        ) {
          return;
        }
        closeFallbackCodePopover();
      });
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && activeFallbackCodePopover) {
          closeFallbackCodePopover();
        }
      });
    }
  }

  function moveFileControlsIntoFileBrowser() {
    if (isReactAppHydrating()) return;

    const millerHeaderControls = document.querySelector(".cf-miller-wrapper .cf-miller-header-controls");
    if (!millerHeaderControls) return;

    const meta = resolveRepoMetadata();

    if (!millerHeaderControls.querySelector('[data-cf-in-miller="gotofile"]')) {
      const searchInput = document.querySelector(
        'input[aria-label="Go to file"], input[placeholder*="Go to file"], [data-hotkey="t"] input'
      );
      const searchContainer =
        (searchInput &&
          (searchInput.closest('[class*="FileResultsList"], [class*="FilesSearchBox"]') ||
            searchInput.parentElement)) ||
        document.querySelector('a[data-hotkey="t"], button[data-hotkey="t"]');

      if (searchContainer && !millerHeaderControls.contains(searchContainer)) {
        rememberOriginalLocation(searchContainer);
        searchContainer.setAttribute("data-cf-in-miller", "gotofile");
        millerHeaderControls.appendChild(searchContainer);
      } else if (meta) {
        const fallbackForm = document.createElement("form");
        fallbackForm.className = "cf-fallback-gotofile";
        fallbackForm.setAttribute("data-cf-in-miller", "gotofile");
        const input = document.createElement("input");
        input.type = "search";
        input.className = "cf-gotofile-input";
        input.placeholder = "Go to file";
        input.setAttribute("aria-label", "Go to file");
        fallbackForm.appendChild(input);
        fallbackForm.addEventListener("submit", (e) => {
          e.preventDefault();
          const q = input.value.trim();
          const encodedBranch = meta.branch.split("/").map(encodeURIComponent).join("/");
          window.location.href = q
            ? "/" + meta.owner + "/" + meta.repo + "/find/" + encodedBranch + "?q=" + encodeURIComponent(q)
            : "/" + meta.owner + "/" + meta.repo + "/find/" + encodedBranch;
        });
        millerHeaderControls.appendChild(fallbackForm);
      }
    }

    if (!millerHeaderControls.querySelector('[data-cf-in-miller="addfile"]')) {
      const nativeAddFileBtn = Array.from(
        document.querySelectorAll('button, summary, a[href*="/new/"], a[href*="/upload/"]')
      ).find((el) => {
        if (millerHeaderControls.contains(el)) return false;
        const txt = (el.textContent || "").replace(/\\s+/g, " ").trim();
        return /^Add file$/i.test(txt);
      });

      if (nativeAddFileBtn) {
        const wrapper = nativeAddFileBtn.closest("details, action-menu") || nativeAddFileBtn;
        rememberOriginalLocation(wrapper);
        wrapper.setAttribute("data-cf-in-miller", "addfile");
        millerHeaderControls.appendChild(wrapper);
      } else if (meta) {
        const encodedBranch = meta.branch.split("/").map(encodeURIComponent).join("/");
        const addDetails = document.createElement("details");
        addDetails.className = "cf-add-file-details";
        addDetails.setAttribute("data-cf-in-miller", "addfile");
        addDetails.setAttribute("data-testid", "cf-miller-add-file");

        const summary = document.createElement("summary");
        summary.className = "cf-add-file-summary";
        summary.innerHTML =
          '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M7.75 2a.75.75 0 0 1 .75.75V7h4.25a.75.75 0 0 1 0 1.5H8.5v4.25a.75.75 0 0 1-1.5 0V8.5H2.75a.75.75 0 0 1 0-1.5H7V2.75A.75.75 0 0 1 7.75 2Z"></path></svg>' +
          '<span>Add file</span>' +
          '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="m4.427 7.427 3.396 3.396a.25.25 0 0 0 .354 0l3.396-3.396A.25.25 0 0 0 11.396 7H4.604a.25.25 0 0 0-.177.427Z"></path></svg>';

        const dropdown = document.createElement("div");
        dropdown.className = "cf-add-file-dropdown";
        dropdown.setAttribute("role", "menu");

        const createNewLink = document.createElement("a");
        createNewLink.className = "cf-add-file-item";
        createNewLink.href = "/" + meta.owner + "/" + meta.repo + "/new/" + encodedBranch;
        createNewLink.setAttribute("role", "menuitem");
        createNewLink.setAttribute("data-cf-addfile-action", "new");
        createNewLink.innerHTML =
          '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M7.75 2a.75.75 0 0 1 .75.75V7h4.25a.75.75 0 0 1 0 1.5H8.5v4.25a.75.75 0 0 1-1.5 0V8.5H2.75a.75.75 0 0 1 0-1.5H7V2.75A.75.75 0 0 1 7.75 2Z"></path></svg>' +
          '<span>Create new file</span>';

        const uploadLink = document.createElement("a");
        uploadLink.className = "cf-add-file-item";
        uploadLink.href = "/" + meta.owner + "/" + meta.repo + "/upload/" + encodedBranch;
        uploadLink.setAttribute("role", "menuitem");
        uploadLink.setAttribute("data-cf-addfile-action", "upload");
        uploadLink.innerHTML =
          '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M2.75 14A1.75 1.75 0 0 1 1 12.25v-2.5a.75.75 0 0 1 1.5 0v2.5c0 .138.112.25.25.25h10.5a.25.25 0 0 0 .25-.25v-2.5a.75.75 0 0 1 1.5 0v2.5A1.75 1.75 0 0 1 13.25 14Z"></path><path d="M11.78 4.72a.749.749 0 1 1-1.06 1.06L8.75 3.811V9.5a.75.75 0 0 1-1.5 0V3.811L5.28 5.78a.749.749 0 1 1-1.06-1.06l3.25-3.25a.749.749 0 0 1 1.06 0l3.25 3.25Z"></path></svg>' +
          '<span>Upload files</span>';

        dropdown.appendChild(createNewLink);
        dropdown.appendChild(uploadLink);
        addDetails.appendChild(summary);
        addDetails.appendChild(dropdown);
        millerHeaderControls.appendChild(addDetails);
      }
    }
  }

  function isRepoFrontPage() {
    const pathParts = window.location.pathname.split("/").filter(Boolean);
    if (pathParts.length < 2) return false;
    if (isInTreeView()) return false;
    if (pathParts.length === 2) return true;
    if (pathParts[2] === "tree") {
      return Boolean(
        document.querySelector('article.markdown-body, #readme, [data-testid="readme"]') ||
          findRootFilesTable()
      );
    }
    return false;
  }

  let lastCleanedReadmeHref = "";

  function cleanReadmeFrontPageUrl() {
    if (!currentSettings.prioritizeReadme || !isRepoFrontPage()) return;
    if (window.location.href === lastCleanedReadmeHref) return;
    try {
      const parsed = new URL(window.location.href);
      if (parsed.searchParams.get("tab") !== "readme-ov-file") return;
      parsed.searchParams.delete("tab");
      const cleaned = parsed.href;
      lastCleanedReadmeHref = cleaned;
      window.history.replaceState(window.history.state, "", cleaned);
    } catch (e) {}
  }

  function enhanceRepoSidebarClutter() {
    if (!isRepoFrontPage()) return;
    const sidebarRoot =
      document.querySelector('[data-cf-sidebar-grid="true"]') ||
      document.querySelector('[class*="PageLayout-Pane"] .BorderGrid') ||
      document.querySelector('[class*="PageLayout-Pane"]') ||
      document.querySelector(".Layout-sidebar");
    if (!sidebarRoot) return;

    sidebarRoot
      .querySelectorAll('a[href="#readme-ov-file"], a[href$="#readme"]')
      .forEach((link) => {
        const container = link.closest(".mt-2, div, li") || link;
        if (container !== sidebarRoot && !container.querySelector("h2, p")) {
          container.setAttribute("data-cf-sidebar-clutter", "true");
        } else {
          link.setAttribute("data-cf-sidebar-clutter", "true");
        }
      });

    const hasEditControls = Boolean(
      sidebarRoot.querySelector('[aria-label="Edit repository metadata"], summary[aria-label*="Edit"]')
    );
    if (!hasEditControls) {
      sidebarRoot
        .querySelectorAll('[class*="noDescription"], .f4.my-3.color-fg-muted.text-italic')
        .forEach((el) => el.setAttribute("data-cf-sidebar-clutter", "true"));
    }

    sidebarRoot
      .querySelectorAll('[class*="sidebarSection"], .BorderGrid-row, .BorderGrid-cell')
      .forEach((section) => {
        const heading = section.querySelector("h2");
        if (!heading) return;
        const hText = (heading.textContent || "").trim().toLowerCase();
        if (hText.indexOf("releases") === 0) {
          const hasReleases = Boolean(
            section.querySelector('.octicon-tag, .octicon-release, a[href*="/releases/tag/"], a[href*="releases/new"]')
          );
          if (!hasReleases) {
            section.setAttribute("data-cf-sidebar-clutter", "true");
          } else {
            section.querySelectorAll('a[href$="/releases"]').forEach((link) => {
              if (link.closest("h2, h3")) return;
              if (/^\\+\\s*[\\d,]+/.test((link.textContent || "").trim())) {
                const container = link.closest(".mt-3, .mt-2, div") || link;
                if (container !== section && !container.querySelector('h2, [data-cf-release-card="true"]')) {
                  container.setAttribute("data-cf-sidebar-clutter", "true");
                } else {
                  link.setAttribute("data-cf-sidebar-clutter", "true");
                }
              }
            });
          }
        } else if (hText.indexOf("packages") === 0) {
          const hasPackages = Boolean(
            section.querySelector('a[href*="/packages/"], a[href*="packages/new"]')
          );
          if (!hasPackages) section.setAttribute("data-cf-sidebar-clutter", "true");
        }
      });
  }

  function parseBackticksInElement(el) {
    if (el.getAttribute("data-cf-backticks-parsed") === "true") return;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    let node = walker.nextNode();
    while (node) {
      if (
        node.nodeValue &&
        node.nodeValue.indexOf("\`") !== -1 &&
        !(node.parentElement && node.parentElement.closest('code, pre, script, style, a[href*="/releases/new"]'))
      ) {
        textNodes.push(node);
      }
      node = walker.nextNode();
    }
    for (const textNode of textNodes) {
      const raw = textNode.nodeValue || "";
      const parts = raw.split(/(\`[^\`\\n]+\`)/g);
      if (parts.length <= 1) continue;
      const frag = document.createDocumentFragment();
      for (const part of parts) {
        if (part.length > 2 && part[0] === "\`" && part[part.length - 1] === "\`") {
          const code = document.createElement("code");
          code.className = "cf-inline-backtick";
          code.textContent = part.slice(1, -1);
          frag.appendChild(code);
        } else if (part) {
          frag.appendChild(document.createTextNode(part));
        }
      }
      if (textNode.parentNode) textNode.parentNode.replaceChild(frag, textNode);
    }
    el.setAttribute("data-cf-backticks-parsed", "true");
  }

  function parseBackticksInFrontPage() {
    if (!isRepoFrontPage()) return;
    if (!currentSettings.prioritizeReleases && !currentSettings.cleanRepoSidebar) return;
    document
      .querySelectorAll('[data-cf-about-section="true"] p, [data-cf-releases-section="true"] a[href*="/releases/tag/"] span, .BorderGrid-cell p.f4')
      .forEach((el) => parseBackticksInElement(el));
  }

  function injectRepoHeaderOwnerAvatar() {
    if (!isRepoFrontPage()) return;
    const meta = resolveRepoMetadata();
    if (!meta) return;
    const ownerLink =
      document.querySelector('#repository-container-header a[rel="author"], nav[data-component="Breadcrumbs"] a[href="/' + meta.owner + '"]') ||
      document.querySelector('[itemprop="author"] a[href="/' + meta.owner + '"]');
    if (!ownerLink || ownerLink.querySelector(".cf-repo-owner-avatar")) return;
    const img = document.createElement("img");
    img.className = "cf-repo-owner-avatar";
    img.src = "https://github.com/" + encodeURIComponent(meta.owner) + ".png?size=32";
    img.width = 16;
    img.height = 16;
    img.alt = "@" + meta.owner;
    img.setAttribute("data-testid", "cf-repo-owner-avatar");
    ownerLink.prepend(img);
  }

  function updateStickySidebarEligibility() {
    const pane =
      document.querySelector('[class*="PageLayout-Pane"]') ||
      document.querySelector(".Layout-sidebar");
    if (!pane) return;
    if (!isRepoFrontPage() || !currentSettings.stickyFileHeader) {
      pane.removeAttribute("data-cf-sticky-sidebar-fits");
      return;
    }
    const fitsViewport = pane.scrollHeight > 0 && pane.scrollHeight <= window.innerHeight - 64;
    pane.setAttribute("data-cf-sticky-sidebar-fits", String(fitsViewport));
  }

  function tagBotTimelineItems() {
    const items = document.querySelectorAll('.TimelineItem:not([data-bot-comment="true"])');
    for (const item of items) {
      const hasBotLabel = Array.from(
        item.querySelectorAll('.Label, [data-testid="bot-label"]')
      ).some((label) => (label.textContent || "").trim().toLowerCase() === "bot");
      const hasBotAuthor = Boolean(
        item.querySelector('a.author[href*="[bot]"], a.author[href*="%5Bbot%5D"], a[href^="/apps/"]')
      );
      if (hasBotLabel || hasBotAuthor) {
        item.setAttribute("data-bot-comment", "true");
      }
    }
  }

  const FLOATING_BAR_HEIGHT = 36;
  const FLOATING_MARGIN = 16;
  const floatingCtrl = {
    mode: "disabled",
    pathname: "",
    x: 0,
    y: 0,
    width: 520,
    height: 270,
    hasCustomPosition: false,
    composerEl: null,
    barEl: null,
    fabEl: null,
    lastSelectionText: "",
    resizeObserver: null,
    selectionListenerBound: false
  };

  function isIssueOrPrPagePath(pathname) {
    const clean = (pathname || "").split("?")[0].split("#")[0];
    return /^\\/[^/]+\\/[^/]+\\/(?:issues|pull)\\/\\d+\\/?$/.test(clean);
  }

  function clampFloatingCoords(x, y, width, height) {
    const vw = Math.max(320, window.innerWidth || 1280);
    const vh = Math.max(320, window.innerHeight || 800);
    const minX = FLOATING_MARGIN;
    const maxX = Math.max(minX, vw - width - FLOATING_MARGIN);
    const minY = FLOATING_MARGIN + FLOATING_BAR_HEIGHT;
    const maxY = Math.max(minY, vh - height - FLOATING_MARGIN);
    return {
      x: Math.round(Math.min(maxX, Math.max(minX, Number.isFinite(x) ? x : maxX))),
      y: Math.round(Math.min(maxY, Math.max(minY, Number.isFinite(y) ? y : maxY)))
    };
  }

  function computeDefaultFloatingGeometry(measuredHeight) {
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

  function formatQuoteForTextarea(selectedText, existingDraft) {
    const normalized = (selectedText || "").replace(/\\r\\n?/g, "\\n").trim();
    if (!normalized) return existingDraft || "";
    const quoted = normalized
      .split("\\n")
      .map((line) => (line.trim().length > 0 ? "> " + line : ">"))
      .join("\\n");
    const current = existingDraft || "";
    if (!current.trim()) return quoted + "\\n\\n";
    const sep = current.endsWith("\\n\\n") ? "" : current.endsWith("\\n") ? "\\n" : "\\n\\n";
    return current + sep + quoted + "\\n\\n";
  }

  function findComposerTextarea(composer) {
    return (
      composer.querySelector("textarea#new_comment_field") ||
      composer.querySelector('textarea[placeholder*="comment" i], textarea[aria-label*="comment" i], textarea[aria-label*="Markdown" i]') ||
      composer.querySelector("textarea")
    );
  }

  function setTextareaValueReactSafe(textarea, nextValue) {
    const proto = window.HTMLTextAreaElement && window.HTMLTextAreaElement.prototype;
    const descriptor = proto ? Object.getOwnPropertyDescriptor(proto, "value") : null;
    if (descriptor && typeof descriptor.set === "function") {
      descriptor.set.call(textarea, nextValue);
    } else {
      textarea.value = nextValue;
    }
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    textarea.dispatchEvent(new Event("change", { bubbles: true }));
    textarea.focus();
    try {
      textarea.setSelectionRange(nextValue.length, nextValue.length);
    } catch (e) {}
    textarea.scrollTop = textarea.scrollHeight;
  }

  function findIssueCommentComposer() {
    const directSelectors = [
      '[data-testid="comment-composer"]',
      '[data-testid="issue-comment-composer"]',
      "#issue-comment-box",
      ".timeline-new-comment"
    ];
    for (const sel of directSelectors) {
      const found = document.querySelector(sel);
      if (found && findComposerTextarea(found)) {
        return found;
      }
    }

    const textareas = Array.from(document.querySelectorAll("textarea"));
    const candidate = textareas.reverse().find((ta) => {
      if (ta.id === "customUserCss") return false;
      if (
        ta.closest &&
        ta.closest('.js-comment-update, [data-testid="issue-body"], [data-testid="comment-body"], [data-cf-floating-chrome="true"]')
      ) {
        return false;
      }
      const label = ((ta.placeholder || "") + " " + (ta.getAttribute("aria-label") || "") + " " + (ta.name || "")).toLowerCase();
      return (
        ta.id === "new_comment_field" ||
        label.indexOf("comment") !== -1 ||
        label.indexOf("markdown") !== -1 ||
        label.indexOf("reply") !== -1
      );
    });
    if (!candidate) return null;

    let cur = candidate.parentElement;
    let best = null;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      const tag = cur.tagName.toLowerCase();
      if (
        tag === "main" ||
        cur.id === "issue-timeline" ||
        cur.getAttribute("data-testid") === "issue-viewer-comments-container" ||
        cur.getAttribute("data-testid") === "issue-viewer-issue-container"
      ) {
        break;
      }
      const cls = typeof cur.className === "string" ? cur.className : "";
      const hasSubmitBtn = Boolean(
        cur.querySelector('button[type="submit"], button[data-variant="primary"], button.btn-primary')
      );
      if (
        /CommentComposer|IssueCommentComposer|new-comment/i.test(cls) ||
        (hasSubmitBtn && (tag === "form" || tag === "section" || cur.querySelectorAll("textarea").length === 1))
      ) {
        best = cur;
        if (/CommentComposer|IssueCommentComposer|new-comment/i.test(cls) || tag === "form") {
          break;
        }
      }
      cur = cur.parentElement;
    }

    return best || (candidate.closest ? candidate.closest("form") : null) || candidate.parentElement;
  }

  function updateFloatingComposerDom() {
    const root = document.documentElement;
    if (root) {
      root.setAttribute("data-cf-floating-mode", floatingCtrl.mode);
    }

    const composer = floatingCtrl.composerEl;
    if (composer && composer.isConnected) {
      if (floatingCtrl.mode === "disabled") {
        composer.removeAttribute("data-cf-floating-composer");
        composer.removeAttribute("data-cf-floating-state");
      } else {
        composer.setAttribute("data-cf-floating-composer", "true");
        composer.setAttribute("data-cf-floating-state", floatingCtrl.mode);
      }
    }

    if (root && root.style && typeof root.style.setProperty === "function") {
      if (floatingCtrl.mode === "floating") {
        root.style.setProperty("--cf-fc-left", floatingCtrl.x + "px");
        root.style.setProperty("--cf-fc-top", floatingCtrl.y + "px");
        root.style.setProperty("--cf-fc-width", floatingCtrl.width + "px");
        root.style.setProperty("--cf-fc-bar-top", (floatingCtrl.y - FLOATING_BAR_HEIGHT) + "px");
      } else {
        root.style.removeProperty("--cf-fc-left");
        root.style.removeProperty("--cf-fc-top");
        root.style.removeProperty("--cf-fc-width");
        root.style.removeProperty("--cf-fc-bar-top");
      }
    }

    if (floatingCtrl.barEl) {
      floatingCtrl.barEl.setAttribute("data-cf-floating-visible", String(floatingCtrl.mode === "floating"));
    }

    if (floatingCtrl.fabEl) {
      const showFab = floatingCtrl.mode === "minimized" || floatingCtrl.mode === "docked";
      floatingCtrl.fabEl.setAttribute("data-cf-floating-visible", String(showFab));
      if (showFab) {
        const ta = composer ? findComposerTextarea(composer) : null;
        const hasDraft = Boolean(ta && ta.value && ta.value.trim().length > 0);
        const labelSpan = floatingCtrl.fabEl.querySelector(".cf-floating-fab-label");
        if (labelSpan) {
          if (floatingCtrl.mode === "minimized") {
            labelSpan.textContent = hasDraft ? "Resume reply" : "Reply";
          } else {
            labelSpan.textContent = hasDraft ? "Float draft" : "Float reply";
          }
        }
        floatingCtrl.fabEl.setAttribute(
          "aria-label",
          floatingCtrl.mode === "minimized" ? "Restore floating comment box" : "Float comment box while scrolling"
        );
      }
    }
  }

  function syncFloatingComposerGeometry() {
    if (floatingCtrl.mode !== "floating") return;
    const composer = floatingCtrl.composerEl;
    const measuredHeight =
      composer && composer.isConnected && typeof composer.getBoundingClientRect === "function"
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

  function setFloatingComposerMode(nextMode) {
    floatingCtrl.mode = nextMode;
    if (nextMode === "floating") {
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
    if (nextMode === "floating") {
      requestAnimationFrame(() => syncFloatingComposerGeometry());
    }
  }

  function ensureFloatingChromeMounted() {
    if (!document.body) return;

    if (!floatingCtrl.selectionListenerBound) {
      floatingCtrl.selectionListenerBound = true;
      document.addEventListener("selectionchange", () => {
        const sel = window.getSelection ? window.getSelection() : null;
        const text = sel ? sel.toString().trim() : "";
        if (!text) return;
        const anchorNode = sel && sel.anchorNode;
        const anchorEl = anchorNode && anchorNode.nodeType === 1 ? anchorNode : (anchorNode && anchorNode.parentElement);
        if (anchorEl && floatingCtrl.composerEl && floatingCtrl.composerEl.contains(anchorEl)) {
          return;
        }
        floatingCtrl.lastSelectionText = text;
      });
    }

    if (!floatingCtrl.barEl || !floatingCtrl.barEl.isConnected) {
      const bar = document.createElement("div");
      bar.className = "cf-floating-composer-bar";
      bar.setAttribute("data-cf-floating-chrome", "true");
      bar.setAttribute("data-testid", "cf-floating-composer-bar");
      bar.setAttribute("data-cf-floating-visible", "false");

      const handle = document.createElement("div");
      handle.className = "cf-floating-drag-handle";
      handle.setAttribute("data-testid", "cf-floating-drag-handle");
      handle.title = "Drag to position near any question (double-click to reset)";
      handle.innerHTML =
        '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M10 13a1 1 0 1 1 0-2 1 1 0 0 1 0 2Zm0-4a1 1 0 1 1 0-2 1 1 0 0 1 0 2Zm-4 4a1 1 0 1 1 0-2 1 1 0 0 1 0 2Zm5-9a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM7 8a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM6 5a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z"></path></svg>' +
        '<span>Comment Draft</span>';

      let dragging = false;
      let startPointerX = 0;
      let startPointerY = 0;
      let startBoxX = 0;
      let startBoxY = 0;

      handle.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        dragging = true;
        startPointerX = e.clientX;
        startPointerY = e.clientY;
        startBoxX = floatingCtrl.x;
        startBoxY = floatingCtrl.y;
        bar.setAttribute("data-dragging", "true");
        try {
          handle.setPointerCapture(e.pointerId);
        } catch (err) {}
        e.preventDefault();
      });

      handle.addEventListener("pointermove", (e) => {
        if (!dragging) return;
        const nextX = startBoxX + (e.clientX - startPointerX);
        const nextY = startBoxY + (e.clientY - startPointerY);
        const clamped = clampFloatingCoords(nextX, nextY, floatingCtrl.width, floatingCtrl.height);
        floatingCtrl.x = clamped.x;
        floatingCtrl.y = clamped.y;
        floatingCtrl.hasCustomPosition = true;
        updateFloatingComposerDom();
      });

      const endDrag = (e) => {
        if (!dragging) return;
        dragging = false;
        bar.removeAttribute("data-dragging");
        try {
          handle.releasePointerCapture(e.pointerId);
        } catch (err) {}
      };
      handle.addEventListener("pointerup", endDrag);
      handle.addEventListener("pointercancel", endDrag);
      handle.addEventListener("dblclick", () => {
        floatingCtrl.hasCustomPosition = false;
        syncFloatingComposerGeometry();
      });

      const actions = document.createElement("div");
      actions.className = "cf-floating-bar-actions";

      const quoteBtn = document.createElement("button");
      quoteBtn.type = "button";
      quoteBtn.className = "cf-floating-bar-btn";
      quoteBtn.setAttribute("data-testid", "cf-floating-quote-btn");
      quoteBtn.setAttribute("aria-label", "Quote selected text");
      quoteBtn.title = "Insert highlighted issue text as a Markdown quote";
      quoteBtn.textContent = "Quote";
      quoteBtn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
      });
      quoteBtn.addEventListener("click", () => {
        const composer = floatingCtrl.composerEl;
        const ta = composer ? findComposerTextarea(composer) : null;
        if (!ta) return;
        const liveSel = window.getSelection ? window.getSelection().toString().trim() : "";
        const toQuote = liveSel || floatingCtrl.lastSelectionText;
        if (!toQuote) {
          ta.focus();
          return;
        }
        const nextVal = formatQuoteForTextarea(toQuote, ta.value);
        setTextareaValueReactSafe(ta, nextVal);
        floatingCtrl.lastSelectionText = "";
      });

      const dockBtn = document.createElement("button");
      dockBtn.type = "button";
      dockBtn.className = "cf-floating-bar-btn";
      dockBtn.setAttribute("data-testid", "cf-floating-dock-btn");
      dockBtn.setAttribute("aria-label", "Dock comment box to bottom");
      dockBtn.title = "Return comment box to bottom of issue";
      dockBtn.textContent = "Dock";
      dockBtn.addEventListener("click", () => {
        setFloatingComposerMode("docked");
      });

      const minBtn = document.createElement("button");
      minBtn.type = "button";
      minBtn.className = "cf-floating-bar-btn cf-floating-bar-btn-icon";
      minBtn.setAttribute("data-testid", "cf-floating-minimize-btn");
      minBtn.setAttribute("aria-label", "Minimize comment box");
      minBtn.title = "Minimize comment box";
      minBtn.textContent = "–";
      minBtn.addEventListener("click", () => {
        setFloatingComposerMode("minimized");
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
      const fab = document.createElement("button");
      fab.type = "button";
      fab.className = "cf-floating-composer-fab";
      fab.setAttribute("data-cf-floating-chrome", "true");
      fab.setAttribute("data-testid", "cf-floating-composer-fab");
      fab.setAttribute("data-cf-floating-visible", "false");
      fab.innerHTML =
        '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M1 2.75C1 1.784 1.784 1 2.75 1h10.5c.966 0 1.75.784 1.75 1.75v7.5A1.75 1.75 0 0 1 13.25 12H9.06l-2.573 2.573A1.458 1.458 0 0 1 4 13.543V12H2.75A1.75 1.75 0 0 1 1 10.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h2a.75.75 0 0 1 .75.75v2.19l2.72-2.72a.749.749 0 0 1 .53-.22h4.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z"></path></svg>' +
        '<span class="cf-floating-fab-label">Reply</span>';
      fab.addEventListener("click", () => {
        setFloatingComposerMode("floating");
        const ta = floatingCtrl.composerEl ? findComposerTextarea(floatingCtrl.composerEl) : null;
        if (ta) ta.focus();
      });
      document.body.appendChild(fab);
      floatingCtrl.fabEl = fab;
    }
  }

  function teardownFloatingComposer() {
    if (floatingCtrl.composerEl) {
      floatingCtrl.composerEl.removeAttribute("data-cf-floating-composer");
      floatingCtrl.composerEl.removeAttribute("data-cf-floating-state");
    }
    if (floatingCtrl.resizeObserver) {
      floatingCtrl.resizeObserver.disconnect();
      floatingCtrl.resizeObserver = null;
    }
    floatingCtrl.composerEl = null;
    floatingCtrl.hasCustomPosition = false;
    floatingCtrl.mode = "disabled";
    updateFloatingComposerDom();
  }

  function enhanceFloatingCommentComposer() {
    const pathname = window.location.pathname;
    const available = Boolean(currentSettings.floatingCommentBox) && isIssueOrPrPagePath(pathname);

    if (!available) {
      if (floatingCtrl.mode !== "disabled" || floatingCtrl.composerEl) {
        teardownFloatingComposer();
      } else if (document.documentElement) {
        document.documentElement.setAttribute("data-cf-floating-mode", "disabled");
      }
      return;
    }

    if (floatingCtrl.pathname !== pathname) {
      floatingCtrl.pathname = pathname;
      floatingCtrl.hasCustomPosition = false;
      floatingCtrl.mode = "disabled";
      if (floatingCtrl.composerEl) {
        floatingCtrl.composerEl.removeAttribute("data-cf-floating-composer");
        floatingCtrl.composerEl.removeAttribute("data-cf-floating-state");
        floatingCtrl.composerEl = null;
      }
    }

    const composer = findIssueCommentComposer();
    if (!composer) return;

    ensureFloatingChromeMounted();

    if (floatingCtrl.composerEl !== composer) {
      if (floatingCtrl.composerEl) {
        floatingCtrl.composerEl.removeAttribute("data-cf-floating-composer");
        floatingCtrl.composerEl.removeAttribute("data-cf-floating-state");
      }
      floatingCtrl.composerEl = composer;

      if (typeof ResizeObserver !== "undefined") {
        if (floatingCtrl.resizeObserver) floatingCtrl.resizeObserver.disconnect();
        floatingCtrl.resizeObserver = new ResizeObserver(() => {
          if (floatingCtrl.mode === "floating") {
            syncFloatingComposerGeometry();
          }
        });
        floatingCtrl.resizeObserver.observe(composer);
      }
    }

    if (floatingCtrl.mode === "disabled") {
      setFloatingComposerMode("floating");
    } else {
      updateFloatingComposerDom();
    }
  }

  function runDomPass() {
    applyRootAttributes(currentSettings);
    if (document.documentElement) {
      document.documentElement.setAttribute("data-cf-repo-frontpage", String(isRepoFrontPage()));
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

  applyRootAttributes(currentSettings);

  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.sync) {
    chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
      currentSettings = Object.assign({}, DEFAULT_SETTINGS, stored || {});
      applyRootAttributes(currentSettings);
      if (document.readyState !== "loading") {
        runDomPass();
      }
    });

    if (chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener(() => {
        chrome.storage.sync.get(DEFAULT_SETTINGS, (updated) => {
          currentSettings = Object.assign({}, DEFAULT_SETTINGS, updated || {});
          applyRootAttributes(currentSettings);
          runDomPass();
        });
      });
    }
  }

  if (document.readyState !== "loading") {
    runDomPass();
  } else {
    document.addEventListener("DOMContentLoaded", runDomPass, { once: true });
  }
  window.addEventListener("load", () => {
    runDomPass();
    alignLanguagesWithFileBrowser(currentSettings);
    syncFloatingComposerGeometry();
  });
  window.addEventListener("resize", () => {
    alignLanguagesWithFileBrowser(currentSettings);
    updateStickySidebarEligibility();
    syncFloatingComposerGeometry();
    renderVirtualFileSlice(false);
  });
  function handleNavigationEvent() {
    closeFilePreviewModal();
    closeFallbackCodePopover();
    runDomPass();
  }
  window.addEventListener("popstate", handleNavigationEvent);
  document.addEventListener("turbo:load", handleNavigationEvent);
  document.addEventListener("turbo:render", handleNavigationEvent);
  document.addEventListener("soft-nav:end", handleNavigationEvent);
  document.addEventListener("pjax:end", handleNavigationEvent);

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
    attributeFilter: ["open", "aria-expanded", "class"]
  });
})();
`;

  const popupHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>GitHub UI Mods</title>
    <style>
      :root {
        color-scheme: dark;
      }
      body {
        width: 360px;
        margin: 0;
        padding: 16px;
        background: #0d1117;
        color: #e6edf3;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
        font-size: 13px;
      }
      h1 {
        font-size: 15px;
        font-weight: 600;
        margin: 0 0 4px 0;
      }
      p.sub {
        margin: 0 0 12px 0;
        color: #8b949e;
        font-size: 11px;
        line-height: 1.4;
      }
      .group-title {
        font-size: 11px;
        font-weight: 600;
        color: #8b949e;
        margin: 12px 0 6px;
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }
      label.row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 8px 10px;
        border: 1px solid #21262d;
        border-radius: 6px;
        margin-bottom: 6px;
        background: #161b22;
        cursor: pointer;
      }
      label.row:hover {
        border-color: #30363d;
      }
      .label-text {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .label-title {
        font-weight: 500;
        color: #f0f6fc;
      }
      .label-desc {
        font-size: 11px;
        color: #8b949e;
      }
      .custom-css-box {
        margin-top: 6px;
        padding: 8px;
        border: 1px solid #21262d;
        border-radius: 6px;
        background: #161b22;
      }
      textarea#customUserCss {
        width: 100%;
        min-height: 84px;
        padding: 6px 8px;
        border-radius: 4px;
        border: 1px solid #30363d;
        background: #0d1117;
        color: #e6edf3;
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 11px;
        line-height: 1.4;
        resize: vertical;
        box-sizing: border-box;
      }
      .save-hint {
        margin-top: 4px;
        font-size: 10px;
        color: #8b949e;
        display: flex;
        justify-content: space-between;
      }
    </style>
  </head>
  <body>
    <h1>GitHub UI Mods</h1>
    <p class="sub">Opinionated personal GitHub UI preferences + open-source user customizations</p>

    <div class="group-title">UI Mods</div>
    <label class="row">
      <span class="label-text">
        <span class="label-title">Prioritize README at Top</span>
        <span class="label-desc">Hoists README first, cleans ?tab=readme-ov-file URLs &amp; uses 4-space code tabs</span>
      </span>
      <input type="checkbox" id="prioritizeReadme"${config.prioritizeReadme ? ' checked' : ''} />
    </label>

    <label class="row">
      <span class="label-text">
        <span class="label-title">Prioritize Releases Above About</span>
        <span class="label-desc">Hoists Releases above About with diff, changelog preview &amp; backtick formatting</span>
      </span>
      <input type="checkbox" id="prioritizeReleases"${config.prioritizeReleases ? ' checked' : ''} />
    </label>

    <label class="row">
      <span class="label-text">
        <span class="label-title">Stacked Language Breakdown</span>
        <span class="label-desc">Full-width stacked rows aligned beside file browser</span>
      </span>
      <input type="checkbox" id="stackedLanguages"${config.stackedLanguages ? ' checked' : ''} />
    </label>

    <label class="row">
      <span class="label-text">
        <span class="label-title">Miller Columns File Browser</span>
        <span class="label-desc">3-column explorer with double-click file preview modal, Go to file &amp; Add file</span>
      </span>
      <input type="checkbox" id="millerColumns"${config.millerColumns ? ' checked' : ''} />
    </label>

    <label class="row">
      <span class="label-text">
        <span class="label-title">Floating Issue Comment Box</span>
        <span class="label-desc">Draggable floating reply box with Quote, Minimize &amp; Dock on issues &amp; PRs</span>
      </span>
      <input type="checkbox" id="floatingCommentBox"${config.floatingCommentBox ? ' checked' : ''} />
    </label>

    <label class="row">
      <span class="label-text">
        <span class="label-title">Clean Repo Sidebar &amp; Footer</span>
        <span class="label-desc">Hides redundant Readme/empty sidebar blocks &amp; dims repo footer until hover</span>
      </span>
      <input type="checkbox" id="cleanRepoSidebar"${config.cleanRepoSidebar ? ' checked' : ''} />
    </label>

    <label class="row">
      <span class="label-text">
        <span class="label-title">Repo Header Owner Avatar</span>
        <span class="label-desc">Shows the owner/org avatar beside the repo name on the front page</span>
      </span>
      <input type="checkbox" id="repoHeaderAvatar"${config.repoHeaderAvatar ? ' checked' : ''} />
    </label>

    <label class="row">
      <span class="label-text">
        <span class="label-title">Sticky Headers &amp; Sidebar</span>
        <span class="label-desc">Pins file headers &amp; sticks the repo front-page sidebar when it fits</span>
      </span>
      <input type="checkbox" id="stickyFileHeader"${config.stickyFileHeader ? ' checked' : ''} />
    </label>

    <label class="row">
      <span class="label-text">
        <span class="label-title">Compact File Browser Rows</span>
        <span class="label-desc">Tighter vertical padding in Miller Columns &amp; file tables</span>
      </span>
      <input type="checkbox" id="compactFileRows"${config.compactFileRows ? ' checked' : ''} />
    </label>

    <label class="row">
      <span class="label-text">
        <span class="label-title">Hide Bot &amp; Reaction Noise</span>
        <span class="label-desc">Collapse automated bot comments in PR &amp; issue timelines</span>
      </span>
      <input type="checkbox" id="hideBotNoise"${config.hideBotNoise ? ' checked' : ''} />
    </label>

    <div class="group-title">Your Custom Mods (Open-Source Extensible)</div>
    <label class="row">
      <span class="label-text">
        <span class="label-title">Enable Custom User Mods</span>
        <span class="label-desc">Apply your own CSS rules &amp; custom DOM mod hooks</span>
      </span>
      <input type="checkbox" id="enableCustomUserMods"${config.enableCustomUserMods ? ' checked' : ''} />
    </label>

    <div class="custom-css-box">
      <textarea
        id="customUserCss"
        spellcheck="false"
        placeholder="/* Add your custom GitHub CSS rules here */"
      ></textarea>
      <div class="save-hint">
        <span id="customCssStatus">Synced automatically via chrome.storage.sync</span>
      </div>
    </div>

    <script src="popup.js"></script>
  </body>
</html>`;

  const popupJs = `(() => {
  "use strict";
  const DEFAULT_SETTINGS = ${JSON.stringify(config, null, 2)};
  const BOOLEAN_KEYS = [
    "prioritizeReadme",
    "prioritizeReleases",
    "stackedLanguages",
    "millerColumns",
    "floatingCommentBox",
    "cleanRepoSidebar",
    "repoHeaderAvatar",
    "stickyFileHeader",
    "compactFileRows",
    "hideBotNoise",
    "enableCustomUserMods"
  ];

  function initPopup() {
    const cssTextarea = document.getElementById("customUserCss");
    const statusEl = document.getElementById("customCssStatus");
    if (cssTextarea) {
      cssTextarea.value = DEFAULT_SETTINGS.customUserCss || "";
    }

    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.sync) {
      chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
        const merged = Object.assign({}, DEFAULT_SETTINGS, stored || {});
        BOOLEAN_KEYS.forEach((key) => {
          const el = document.getElementById(key);
          if (el && "checked" in el) {
            el.checked = Boolean(merged[key]);
          }
        });
        if (cssTextarea && typeof merged.customUserCss === "string") {
          cssTextarea.value = merged.customUserCss;
        }
      });
    } else {
      BOOLEAN_KEYS.forEach((key) => {
        const el = document.getElementById(key);
        if (el && "checked" in el) {
          el.checked = Boolean(DEFAULT_SETTINGS[key]);
        }
      });
    }

    BOOLEAN_KEYS.forEach((key) => {
      const el = document.getElementById(key);
      if (!el) return;
      el.addEventListener("change", () => {
        if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.sync) {
          chrome.storage.sync.set({ [key]: Boolean(el.checked) });
        }
      });
    });

    if (cssTextarea) {
      cssTextarea.addEventListener("input", () => {
        if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.sync) {
          chrome.storage.sync.set({ customUserCss: cssTextarea.value });
        }
        if (statusEl) {
          statusEl.textContent = "Saved custom CSS to chrome.storage.sync ✓";
        }
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initPopup, { once: true });
  } else {
    initPopup();
  }
})();
`;

  return [
    { filename: 'manifest.json', content: manifestJson },
    { filename: 'popup.html', content: popupHtml },
    { filename: 'popup.js', content: popupJs },
    { filename: 'styles.css', content: stylesCss },
    { filename: 'content.js', content: contentJs },
    { filename: 'icons/icon16.png', content: base64ToUint8Array(ICON_PNG_BASE64['16']) },
    { filename: 'icons/icon32.png', content: base64ToUint8Array(ICON_PNG_BASE64['32']) },
    { filename: 'icons/icon48.png', content: base64ToUint8Array(ICON_PNG_BASE64['48']) },
    { filename: 'icons/icon128.png', content: base64ToUint8Array(ICON_PNG_BASE64['128']) },
  ];
}

