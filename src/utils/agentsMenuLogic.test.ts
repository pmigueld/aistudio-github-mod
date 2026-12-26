import test from 'node:test';
import assert from 'node:assert/strict';
import { createActor } from 'xstate';
import {
  T3_PROMPT_BASE_URL,
  T3_PROMPT_MAX_LENGTH,
  T3_PROVIDERS,
  AGENT_PROMPT_PRESETS,
  sanitizeAgentText,
  validateRepoSlug,
  isAllowedExternalAgentUrl,
  buildT3CodePromptLink,
  createAgentsMenuMachine,
} from './agentsMenuLogic';

test('buildT3CodePromptLink builds canonical app.t3.codes/new URLs for all supported providers', () => {
  const expectedProviders = ['codex', 'claude', 'antigravity', 'grok', 'opencode'] as const;
  assert.deepEqual(
    T3_PROVIDERS.map((p) => p.id),
    ['', ...expectedProviders]
  );

  for (const provider of expectedProviders) {
    const res = buildT3CodePromptLink({
      prompt: 'Fix the failing build and add tests',
      owner: 'pmigueld',
      repo: 'aistudio-github-mod',
      includeRepo: true,
      provider,
      model: 'gpt-5.4',
      prNumber: '42',
    });

    assert.equal(res.status, 'ready', `provider "${provider}" must succeed`);
    if (res.status !== 'ready') continue;

    const parsed = new URL(res.url);
    assert.equal(parsed.origin + parsed.pathname, T3_PROMPT_BASE_URL);
    assert.equal(parsed.searchParams.get('prompt'), 'Fix the failing build and add tests');
    assert.equal(parsed.searchParams.get('repo'), 'pmigueld/aistudio-github-mod');
    assert.equal(parsed.searchParams.get('pr'), 'pmigueld/aistudio-github-mod/42');
    assert.equal(parsed.searchParams.get('provider'), provider);
    assert.equal(parsed.searchParams.get('model'), 'gpt-5.4');
    assert.equal(isAllowedExternalAgentUrl(res.url), true);
  }
});

test('formal security verification: T3 link builder blocks injection, protocol smuggling, bidi spoofing, unknown providers, and overlong prompts', () => {
  // 1. Empty prompt & no PR must be rejected
  const empty = buildT3CodePromptLink({
    prompt: '   \n\t  ',
    owner: 'pmigueld',
    repo: 'aistudio-github-mod',
    includeRepo: true,
    provider: '',
    model: '',
  });
  assert.equal(empty.status, 'invalid');
  if (empty.status === 'invalid') assert.equal(empty.reason, 'empty_prompt_and_pr');

  // 2. Prompt exceeding 8,000 chars must be rejected
  const tooLong = buildT3CodePromptLink({
    prompt: 'a'.repeat(T3_PROMPT_MAX_LENGTH + 1),
    owner: 'pmigueld',
    repo: 'aistudio-github-mod',
    includeRepo: true,
    provider: '',
    model: '',
  });
  assert.equal(tooLong.status, 'invalid');
  if (tooLong.status === 'invalid') assert.equal(tooLong.reason, 'prompt_too_long');

  // 3. Adversarial prompts (XSS, javascript:, CRLF, bidi overrides, query smuggling) always stay safely URL-encoded on https://app.t3.codes/new
  const hostilePrompts = [
    '<script>alert(1)</script>',
    'javascript:alert(document.cookie)',
    'hello&provider=evil&repo=attacker/pwn#frag',
    'Trojan \u202Ereverse\u202C \u2066isolate\u2069 \u0000nul\u0007bell',
  ];

  for (const hostile of hostilePrompts) {
    const out = buildT3CodePromptLink({
      prompt: hostile,
      owner: 'pmigueld',
      repo: 'aistudio-github-mod',
      includeRepo: true,
      provider: 'antigravity',
      model: 'gemini-3.1-pro',
    });
    assert.equal(out.status, 'ready');
    if (out.status !== 'ready') continue;
    assert.equal(isAllowedExternalAgentUrl(out.url), true);
    const parsed = new URL(out.url);
    assert.equal(parsed.protocol, 'https:');
    assert.equal(parsed.hostname, 'app.t3.codes');
    assert.equal(parsed.pathname, '/new');
    // Query smuggling must NOT override provider or repo params
    assert.equal(parsed.searchParams.get('provider'), 'antigravity');
    assert.equal(parsed.searchParams.get('repo'), 'pmigueld/aistudio-github-mod');
    // Bidi & NUL control chars stripped
    assert.equal(/[\u0000\u0007\u202E\u202C\u2066\u2069]/.test(out.sanitizedPrompt), false);
  }

  // 4. Reject unknown/malicious providers, model injection attempts, invalid repo slugs, and invalid PRs
  const badProviders = ['evil', 'codex&repo=bad', 'grok;ls', '../opencode', '<script>'];
  for (const p of badProviders) {
    const out = buildT3CodePromptLink({
      prompt: 'Audit',
      owner: 'pmigueld',
      repo: 'aistudio-github-mod',
      includeRepo: true,
      provider: p,
      model: '',
    });
    assert.equal(out.status, 'invalid', `provider "${p}" must be rejected`);
    if (out.status === 'invalid') assert.equal(out.reason, 'invalid_provider');
  }

  const badModels = ['gpt-5; rm -rf /', 'model?evil=1', '<img src=x>', '../etc/passwd', 'a'.repeat(81)];
  for (const m of badModels) {
    const out = buildT3CodePromptLink({
      prompt: 'Audit',
      owner: 'pmigueld',
      repo: 'aistudio-github-mod',
      includeRepo: true,
      provider: 'opencode',
      model: m,
    });
    assert.equal(out.status, 'invalid', `model "${m}" must be rejected`);
  }

  const badSlugs: Array<[string, string]> = [
    ['../evil', 'repo'],
    ['owner', '../secret'],
    ['owner', 'repo?foo=bar'],
    ['-leadingdash', 'repo'],
    ['owner with space', 'repo'],
    ['owner', ''],
  ];
  for (const [o, r] of badSlugs) {
    assert.equal(validateRepoSlug(o, r), null, `slug "${o}/${r}" must be rejected`);
  }

  // 5. Strict URL allowlist blocks non-HTTPS, credentials, and unapproved domains
  const blockedUrls = [
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'http://app.t3.codes/new?prompt=hi',
    'https://user:pass@app.t3.codes/new?prompt=hi',
    'https://app.t3.codes/evil?prompt=hi',
    'https://evil.example.com/new?prompt=hi',
    'https://deepwiki.com/pmigueld/aistudio-github-mod',
    'https://gitingest.com/pmigueld/aistudio-github-mod',
    't3code://pair?token=secret',
    'file:///etc/passwd',
  ];
  for (const bad of blockedUrls) {
    assert.equal(isAllowedExternalAgentUrl(bad), false, `URL "${bad}" must be blocked`);
  }
});

test('formal state-machine verification: agentsMenuMachine transitions cleanly across all T3 providers without implicit states', () => {
  const actor = createActor(createAgentsMenuMachine('local'));
  actor.start();

  assert.equal(actor.getSnapshot().value, 'closed');
  assert.equal(actor.getSnapshot().context.activeTab, 'local');

  actor.send({ type: 'SELECT_TAB', tab: 'agents' });
  assert.equal(actor.getSnapshot().value, 'open');
  assert.equal(actor.getSnapshot().context.activeTab, 'agents');

  actor.send({ type: 'APPLY_PRESET', presetId: AGENT_PROMPT_PRESETS[0].id });
  assert.equal(actor.getSnapshot().context.prompt, AGENT_PROMPT_PRESETS[0].prompt);

  for (const provider of ['codex', 'claude', 'antigravity', 'grok', 'opencode'] as const) {
    actor.send({ type: 'SET_PROVIDER', provider });
    assert.equal(actor.getSnapshot().context.provider, provider);
  }

  actor.send({ type: 'SET_MODEL', model: 'grok-code-fast-1' });
  actor.send({ type: 'SET_PR_NUMBER', prNumber: '#128abc' });
  assert.equal(actor.getSnapshot().context.prNumber, '128');

  actor.send({ type: 'MARK_COPIED', id: 't3-link' });
  assert.equal(actor.getSnapshot().context.lastCopiedId, 't3-link');

  actor.send({ type: 'RESET_FORM' });
  assert.equal(actor.getSnapshot().context.prompt, '');
  assert.equal(actor.getSnapshot().context.provider, '');
  assert.equal(actor.getSnapshot().context.model, '');
  assert.equal(actor.getSnapshot().context.prNumber, '');
  assert.equal(actor.getSnapshot().context.lastCopiedId, null);

  assert.equal(sanitizeAgentText('ok\u202Ebad\u0000', { multiline: false }), 'okbad');
  actor.stop();
});
