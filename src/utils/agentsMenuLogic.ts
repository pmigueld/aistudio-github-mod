import { createMachine, assign } from 'xstate';

export type T3ProviderId = '' | 'codex' | 'claude' | 'antigravity' | 'grok' | 'opencode';
export type CodeDropdownTab = 'local' | 'codespaces' | 'agents';

export const T3_PROMPT_BASE_URL = 'https://app.t3.codes/new';
export const T3_PROMPT_MAX_LENGTH = 8000;
export const T3_MODEL_MAX_LENGTH = 80;

export const ALLOWED_AGENT_HOSTS = new Set<string>(['app.t3.codes']);

export const T3_PROVIDERS: ReadonlyArray<{ id: T3ProviderId; label: string }> = [
  { id: '', label: 'Default' },
  { id: 'codex', label: 'Codex' },
  { id: 'claude', label: 'Claude' },
  { id: 'antigravity', label: 'Antigravity' },
  { id: 'grok', label: 'Grok' },
  { id: 'opencode', label: 'OpenCode' },
];

export const ALLOWED_T3_PROVIDER_IDS = new Set<string>(T3_PROVIDERS.map((p) => p.id));

export interface AgentPromptPreset {
  id: string;
  label: string;
  prompt: string;
}

export const AGENT_PROMPT_PRESETS: ReadonlyArray<AgentPromptPreset> = [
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

// Strips NUL, C0/C1 control characters (optionally keeping \n and \t),
// and Unicode bidirectional / Trojan Source formatting characters.
const BIDI_AND_TROJAN_CHARS_RE = /[\u202A-\u202E\u2066-\u2069\u200E\u200F\u061C\uFEFF]/g;
const DISALLOWED_CONTROL_MULTILINE_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
const DISALLOWED_CONTROL_SINGLELINE_RE = /[\u0000-\u001F\u007F-\u009F]/g;

const GITHUB_OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const GITHUB_REPO_RE = /^[A-Za-z0-9._-]{1,100}$/;
const MODEL_ID_SAFE_RE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,79}$/;
const PR_NUMBER_RE = /^[1-9][0-9]{0,7}$/;

export function sanitizeAgentText(
  raw: string,
  options: { multiline?: boolean; maxLength?: number } = {}
): string {
  const multiline = options.multiline ?? true;
  const maxLength = options.maxLength ?? T3_PROMPT_MAX_LENGTH;
  const normalized = (raw || '').replace(/\r\n?/g, '\n');
  const stripped = normalized
    .replace(BIDI_AND_TROJAN_CHARS_RE, '')
    .replace(multiline ? DISALLOWED_CONTROL_MULTILINE_RE : DISALLOWED_CONTROL_SINGLELINE_RE, '');
  return stripped.length > maxLength ? stripped.slice(0, maxLength) : stripped;
}

export function validateRepoSlug(owner: string, repo: string): string | null {
  const cleanOwner = (owner || '').trim();
  const cleanRepo = (repo || '').trim();
  if (!GITHUB_OWNER_RE.test(cleanOwner)) return null;
  if (!GITHUB_REPO_RE.test(cleanRepo)) return null;
  if (cleanRepo === '.' || cleanRepo === '..' || cleanRepo.includes('..')) return null;
  return `${cleanOwner}/${cleanRepo}`;
}

export function isAllowedExternalAgentUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (!ALLOWED_AGENT_HOSTS.has(parsed.hostname.toLowerCase())) return false;
    if (parsed.hostname.toLowerCase() === 'app.t3.codes' && parsed.pathname !== '/new') {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export type T3PromptValidationError =
  | 'empty_prompt_and_pr'
  | 'prompt_too_long'
  | 'invalid_repo'
  | 'invalid_provider'
  | 'invalid_model'
  | 'invalid_pr';

export interface T3PromptLinkInput {
  prompt: string;
  owner: string;
  repo: string;
  includeRepo: boolean;
  provider: string;
  model: string;
  prNumber?: string;
}

export type T3PromptLinkResult =
  | {
      status: 'ready';
      url: string;
      charCount: number;
      sanitizedPrompt: string;
      repoSlug: string | null;
    }
  | {
      status: 'invalid';
      reason: T3PromptValidationError;
      message: string;
      charCount: number;
    };

export function buildT3CodePromptLink(input: T3PromptLinkInput): T3PromptLinkResult {
  const normalizedRaw = (input.prompt || '')
    .replace(/\r\n?/g, '\n')
    .replace(BIDI_AND_TROJAN_CHARS_RE, '')
    .replace(DISALLOWED_CONTROL_MULTILINE_RE, '');
  const trimmedPrompt = normalizedRaw.trim();
  const charCount = trimmedPrompt.length;

  if (charCount > T3_PROMPT_MAX_LENGTH) {
    return {
      status: 'invalid',
      reason: 'prompt_too_long',
      message: `Prompt exceeds T3 Code's ${T3_PROMPT_MAX_LENGTH.toLocaleString()} character limit.`,
      charCount,
    };
  }

  const slug = validateRepoSlug(input.owner, input.repo);
  if (input.includeRepo && !slug) {
    return {
      status: 'invalid',
      reason: 'invalid_repo',
      message: 'Repository name could not be validated safely.',
      charCount,
    };
  }

  const rawPr = (input.prNumber || '').trim().replace(/^#/, '');
  let formattedPr: string | null = null;
  if (rawPr) {
    if (!PR_NUMBER_RE.test(rawPr) || !slug) {
      return {
        status: 'invalid',
        reason: 'invalid_pr',
        message: 'PR number must be a positive integer.',
        charCount,
      };
    }
    formattedPr = `${slug}/${rawPr}`;
  }

  if (!trimmedPrompt && !formattedPr) {
    return {
      status: 'invalid',
      reason: 'empty_prompt_and_pr',
      message: 'Enter a prompt or PR number to create a T3 Code link.',
      charCount,
    };
  }

  const cleanProvider = (input.provider || '').trim().toLowerCase();
  if (!ALLOWED_T3_PROVIDER_IDS.has(cleanProvider)) {
    return {
      status: 'invalid',
      reason: 'invalid_provider',
      message: 'Select a supported T3 Code provider.',
      charCount,
    };
  }

  const cleanModel = sanitizeAgentText(input.model || '', {
    multiline: false,
    maxLength: T3_MODEL_MAX_LENGTH + 1,
  }).trim();
  if (cleanModel) {
    if (cleanModel.length > T3_MODEL_MAX_LENGTH || !MODEL_ID_SAFE_RE.test(cleanModel)) {
      return {
        status: 'invalid',
        reason: 'invalid_model',
        message: 'Model ID may only use letters, numbers, ".", "_", ":", "/", and "-".',
        charCount,
      };
    }
  }

  const url = new URL(T3_PROMPT_BASE_URL);
  if (trimmedPrompt) {
    url.searchParams.set('prompt', trimmedPrompt);
  }
  if (input.includeRepo && slug) {
    url.searchParams.set('repo', slug);
  }
  if (formattedPr) {
    url.searchParams.set('pr', formattedPr);
  }
  if (cleanProvider) {
    url.searchParams.set('provider', cleanProvider);
  }
  if (cleanModel) {
    url.searchParams.set('model', cleanModel);
  }

  const finalUrl = url.toString();
  if (!isAllowedExternalAgentUrl(finalUrl)) {
    return {
      status: 'invalid',
      reason: 'invalid_repo',
      message: 'Generated link failed URL safety validation.',
      charCount,
    };
  }

  return {
    status: 'ready',
    url: finalUrl,
    charCount,
    sanitizedPrompt: trimmedPrompt,
    repoSlug: input.includeRepo ? slug : null,
  };
}

export interface AgentsMenuContext {
  activeTab: CodeDropdownTab;
  prompt: string;
  includeRepo: boolean;
  provider: T3ProviderId;
  model: string;
  prNumber: string;
  lastCopiedId: string | null;
}

export type AgentsMenuEvent =
  | { type: 'SELECT_TAB'; tab: CodeDropdownTab }
  | { type: 'SET_PROMPT'; prompt: string }
  | { type: 'APPLY_PRESET'; presetId: string }
  | { type: 'SET_INCLUDE_REPO'; includeRepo: boolean }
  | { type: 'SET_PROVIDER'; provider: T3ProviderId }
  | { type: 'SET_MODEL'; model: string }
  | { type: 'SET_PR_NUMBER'; prNumber: string }
  | { type: 'MARK_COPIED'; id: string }
  | { type: 'CLEAR_COPIED' }
  | { type: 'RESET_FORM' };

export function createAgentsMenuMachine(initialTab: CodeDropdownTab = 'local') {
  return createMachine({
    id: 'agentsMenu',
    initial: 'closed',
    context: {
      activeTab: initialTab,
      prompt: '',
      includeRepo: true,
      provider: '' as T3ProviderId,
      model: '',
      prNumber: '',
      lastCopiedId: null as string | null,
    } as AgentsMenuContext,
    states: {
      closed: {
        on: {
          SELECT_TAB: {
            target: 'open',
            actions: assign({
              activeTab: ({ event }) => event.tab,
            }),
          },
        },
      },
      open: {
        on: {
          SELECT_TAB: {
            actions: assign({
              activeTab: ({ event }) => event.tab,
            }),
          },
          SET_PROMPT: {
            actions: assign({
              prompt: ({ event }) =>
                sanitizeAgentText(event.prompt, {
                  multiline: true,
                  maxLength: T3_PROMPT_MAX_LENGTH + 1,
                }),
            }),
          },
          APPLY_PRESET: {
            actions: assign({
              prompt: ({ context, event }) => {
                const found = AGENT_PROMPT_PRESETS.find((p) => p.id === event.presetId);
                return found ? found.prompt : context.prompt;
              },
            }),
          },
          SET_INCLUDE_REPO: {
            actions: assign({
              includeRepo: ({ event }) => Boolean(event.includeRepo),
            }),
          },
          SET_PROVIDER: {
            actions: assign({
              provider: ({ event }) =>
                ALLOWED_T3_PROVIDER_IDS.has(event.provider) ? event.provider : '',
            }),
          },
          SET_MODEL: {
            actions: assign({
              model: ({ event }) =>
                sanitizeAgentText(event.model, {
                  multiline: false,
                  maxLength: T3_MODEL_MAX_LENGTH + 1,
                }),
            }),
          },
          SET_PR_NUMBER: {
            actions: assign({
              prNumber: ({ event }) => event.prNumber.replace(/[^0-9]/g, '').slice(0, 8),
            }),
          },
          MARK_COPIED: {
            actions: assign({
              lastCopiedId: ({ event }) => event.id,
            }),
          },
          CLEAR_COPIED: {
            actions: assign({
              lastCopiedId: () => null,
            }),
          },
          RESET_FORM: {
            actions: assign({
              prompt: () => '',
              includeRepo: () => true,
              provider: () => '' as T3ProviderId,
              model: () => '',
              prNumber: () => '',
              lastCopiedId: () => null,
            }),
          },
        },
      },
    },
  });
}
