import { DEFAULT_SETTINGS, ExtensionSettings } from './content';

const BOOLEAN_KEYS: Array<Exclude<keyof ExtensionSettings, 'customUserCss'>> = [
  'prioritizeReadme',
  'prioritizeReleases',
  'stackedLanguages',
  'millerColumns',
  'floatingCommentBox',
  'cleanRepoSidebar',
  'repoHeaderAvatar',
  'stickyFileHeader',
  'compactFileRows',
  'hideBotNoise',
  'enableCustomUserMods',
];

function initPopup(): void {
  const chromeObj = (
    globalThis as unknown as {
      chrome?: {
        storage?: {
          sync?: {
            get: (
              defaults: ExtensionSettings,
              cb: (res: ExtensionSettings) => void
            ) => void;
            set: (val: Partial<ExtensionSettings>) => void;
          };
        };
      };
    }
  ).chrome;

  const cssTextarea = document.getElementById('customUserCss') as HTMLTextAreaElement | null;
  const statusEl = document.getElementById('customCssStatus');

  if (cssTextarea) {
    cssTextarea.value = DEFAULT_SETTINGS.customUserCss;
  }

  if (chromeObj?.storage?.sync) {
    chromeObj.storage.sync.get(DEFAULT_SETTINGS, (stored: ExtensionSettings) => {
      BOOLEAN_KEYS.forEach((key) => {
        const el = document.getElementById(key) as HTMLInputElement | null;
        if (el) {
          el.checked = Boolean(stored[key]);
        }
      });
      if (cssTextarea && typeof stored.customUserCss === 'string') {
        cssTextarea.value = stored.customUserCss;
      }
    });
  }

  BOOLEAN_KEYS.forEach((key) => {
    const el = document.getElementById(key) as HTMLInputElement | null;
    if (!el) return;
    el.addEventListener('change', () => {
      if (chromeObj?.storage?.sync) {
        chromeObj.storage.sync.set({ [key]: el.checked });
      }
    });
  });

  if (cssTextarea) {
    cssTextarea.addEventListener('input', () => {
      if (chromeObj?.storage?.sync) {
        chromeObj.storage.sync.set({ customUserCss: cssTextarea.value });
      }
      if (statusEl) {
        statusEl.textContent = 'Saved custom CSS to chrome.storage.sync ✓';
      }
    });
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', initPopup);
}

