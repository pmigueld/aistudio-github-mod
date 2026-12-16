export const OPEN_SOURCE_REPO_SLUG = 'pmigueld/aistudio-github-mod';
export const OPEN_SOURCE_REPO_URL = `https://github.com/${OPEN_SOURCE_REPO_SLUG}`;
export const LIVE_APP_URL = 'https://github-ui-mod.ai.studio/';

export const FEATURED_PREVIEW_REPOS = [
  { slug: OPEN_SOURCE_REPO_SLUG, label: OPEN_SOURCE_REPO_SLUG, note: 'GitHub UI Mods source code' },
  { slug: 'mattpocock/skills', label: 'mattpocock/skills', note: 'Nested directories & rich README' },
  {
    slug: 'refined-github/refined-github/issues/7000',
    label: 'refined-github#7000 (Issue)',
    note: 'Live issue with Floating Comment Box',
  },
] as const;

export const DEFAULT_PREVIEW_REPO = OPEN_SOURCE_REPO_SLUG;
