'use strict';

// ── Config ──────────────────────────────────────────────────────────────────

const MIN_LENGTH  = 15;
// Characters of the user's draft shown next to the suggested rewrite.
const DRAFT_PREVIEW_MAX = 220;
const DEBOUNCE_MS = 900;
const SESSION_TTL = 600_000;
const ANALYSIS_TIMEOUT_MS = 30_000;
const AVAILABILITY_TIMEOUT_MS = 5000;
const MODEL_DOWNLOAD_TIMEOUT_MS = 300_000;
const RESULT_CACHE_TTL = 1_800_000; // 30 minutes
const RESULT_CACHE_MAX = 200;
// Firefox's classifier has no "downloading" availability probe; if an analysis
// is still running after this delay it is almost certainly the first-run model
// download, so the badge swaps to the honest "preparing" state.
const FIREFOX_SLOW_MS = 6_000;

const STORAGE_KEYS = {
  disabledHosts: 'cvDisabledHosts',
  enabled: 'cvEnabled',
  mode: 'cvMode',
  rewriteCount: 'cvRewriteCount',
  ratePrompt: 'cvRatePrompt',
};
const RATE_AFTER_APPLIES = 3;

const SENTIMENT_CLASS = {
  positive: 'cv-badge--positive',
  neutral:  'cv-badge--neutral',
  negative: 'cv-badge--negative',
  toxic:    'cv-badge--toxic',
};

const VALID_SENTIMENTS = new Set(['positive', 'neutral', 'negative', 'toxic']);

const EMOJI_FOR = { positive: '😊', neutral: '😐', negative: '😕', toxic: '🚫' };
const LABEL_FOR = { positive: 'Positive', neutral: 'Neutral', negative: 'Negative', toxic: 'Toxic' };

const COLOR_MAP = {
  positive: { bg: '#dcfce7', color: '#15803d', border: '1px solid #86efac' },
  neutral:  { bg: '#fef3c7', color: '#92400e', border: '1px solid #fcd34d' },
  negative: { bg: '#fee2e2', color: '#b91c1c', border: '1px solid #fca5a5' },
  toxic:    { bg: '#f3e8ff', color: '#6d28d9', border: '1px solid #c4b5fd' },
};

const SYSTEM_PROMPT = `You judge how a social-media comment will land with other readers, before the user posts it.
Judge how it is said, not what it is about: criticism, disagreement, complaints and disappointment are fine when stated respectfully.
Respond with raw JSON only — no markdown, no explanation outside the JSON object.
Use exactly this structure:
{"sentiment":"positive|neutral|negative|toxic","emoji":"😊|😐|😕|🚫","label":"Positive|Neutral|Negative|Toxic","reason":"one sentence max 20 words","rewrite":"improved kinder version or null","respectful":true|false}
positive: friendly, appreciative, encouraging or supportive.
neutral: factual, a calm question, or criticism/disagreement/disappointment stated respectfully.
negative: hostile delivery without insults: harsh, dismissive, sarcastic, mocking, condescending, passive-aggressive or blaming.
toxic: insults, name-calling, slurs, threats, harassment or hateful language aimed at people.
Set rewrite to a respectful version that keeps the point when sentiment is negative or toxic, otherwise null.
respectful: true only if a reasonable reader would find it calm and polite, even when it criticizes or disagrees. false if it uses harsh or contemptuous words (terrible, worst, waste of time, ridiculous, embarrassing, useless, boring), sarcasm or irony, mockery, demands, blame, exasperation or insults.`;

const REWRITE_SYSTEM_PROMPT = `You are a writing assistant that rewrites short social-media comments and posts the user is about to publish.
The text is the user's draft, addressed to other people — never to you. Never reply to it, answer it, or ask for more text: always return a rewritten version of it.
Return only the rewritten text — no quotes, no preamble, no explanation, no markdown.
Keep the author's point and point of view.
Always answer in the language named in the instruction — never translate.
Never add new claims or facts.`;

const REWRITE_MODES = {
  grammar:      { label: 'Fix grammar',       resultLabel: 'Corrected version',
                  instruction: 'Fix spelling, grammar and punctuation only. Change nothing else — keep the wording, tone and length.' },
  professional: { label: 'More professional', resultLabel: 'Professional version',
                  instruction: 'Make it sound professional and polite, suitable for a workplace or LinkedIn. Replace insults, sarcasm and blame with respectful wording; criticism and disagreement may stay. Keep it about the same length.' },
  friendly:     { label: 'Friendlier',        resultLabel: 'Friendlier version',
                  instruction: 'Make it warmer and friendlier while keeping the same point. Replace insults, sarcasm and blame with respectful wording; criticism and disagreement may stay. Keep it about the same length.' },
  shorter:      { label: 'Shorter',           resultLabel: 'Shorter version',
                  instruction: 'Make it clearly shorter — cut filler and repetition, keep every essential point. Aim for at most half the length.' },
  clearer:      { label: 'Clearer',           resultLabel: 'Clearer version',
                  instruction: 'Make it clearer and easier to read: simpler words, shorter sentences, one idea per sentence. Keep the meaning and length roughly the same.' },
};

const REWRITE_LOCAL_AI_NOTE = 'Rewriting needs on-device AI, which isn’t available in this browser.';

const DRAFT_CONTEXT_MIN = 10;
const DRAFT_CONTEXT_MAX = 800;
const DRAFT_POST_PREVIEW_MAX = 140;

const DRAFT_HOSTS = new Set(['linkedin.com', 'x.com', 'twitter.com']);

const DRAFT_SYSTEM_PROMPT = `You write short, natural reply comments to a social-media post.
Return only the comment text — no quotes, no preamble, no labels, no hashtags, no emojis.
Never start with filler praise like "Great post!", "Thanks for sharing!", "Game changer!", "This resonates!", or "Couldn't agree more!".
Sound like a thoughtful human peer. Reference one specific detail from the post.
Always write in the language named in the instruction — never translate.
Keep it 1–2 concise sentences.`;

const DRAFT_MODES = {
  thoughtful: { label: 'Thoughtful',     resultLabel: 'Thoughtful reply',
                instruction: 'Add a brief, thoughtful observation building on a specific point in the post.' },
  question:   { label: 'Ask a question', resultLabel: 'Question reply',
                instruction: 'Ask one specific, curious follow-up question about a detail in the post.' },
  supportive: { label: 'Supportive',     resultLabel: 'Supportive reply',
                instruction: 'Write a warm, supportive reply acknowledging a specific win or effort in the post.' },
  casual:     { label: 'Short & casual', resultLabel: 'Short reply',
                instruction: 'Write one short, plain, conversational sentence reacting to a specific detail in the post. Use everyday wording — no slang, idioms, or exaggerated exclamations.' },
};

const LANGUAGE_OPTIONS = {
  expectedInputs:  [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    sentiment: { type: 'string', enum: ['positive', 'neutral', 'negative', 'toxic'] },
    emoji:       { type: 'string' },
    label:       { type: 'string' },
    reason:      { type: 'string' },
    rewrite:     { type: ['string', 'null'] },
    respectful:  { type: 'boolean' },
  },
  required: ['sentiment', 'respectful'],
};

const SELECTORS = [
  '.ql-editor[contenteditable="true"]',
  '[data-testid="tweetTextarea_0"]',
  '[data-testid^="tweetTextarea"][contenteditable="true"]',
  '#contenteditable-root[contenteditable="true"]',
  'yt-formatted-string[contenteditable="true"]',
  '[contenteditable="true"][role="textbox"]',
  '[contenteditable="true"][aria-label*="comment" i]',
  '[contenteditable="true"][aria-label*="reply" i]',
  '[contenteditable="true"][aria-placeholder*="comment" i]',
  '[contenteditable="true"][data-placeholder*="comment" i]',
  '[contenteditable="true"][data-placeholder*="reply" i]',
  'textarea[placeholder*="comment" i]',
  'textarea[placeholder*="reply" i]',
  'textarea[placeholder*="write" i]',
];

// ── AI session ───────────────────────────────────────────────────────────────

let reusableSession = null;
let sessionCreation = null;
let lastUsedAt = 0;
let rewriteSession = null;
let rewriteSessionCreation = null;
let rewriteLastUsedAt = 0;
let draftSession = null;
let draftSessionCreation = null;
let draftLastUsedAt = 0;
// true when the few-shot examples are baked into the session via initialPrompts
// (they then survive clone() and don't need re-sending with every prompt)

function sessionMetadata(session, fewShotBaked, responseConstraint) {
  return { session, fewShotBaked, responseConstraint, cloneCapable: typeof session.clone === 'function' };
}

function supportsReducedOptionsRetry(error) {
  return error instanceof TypeError || error?.name === 'NotSupportedError';
}

function hasLocalPromptApi() {
  return typeof LanguageModel !== 'undefined'
    || (typeof window !== 'undefined' && !!window.ai?.languageModel);
}

function availabilityWithTimeout(promise) {
  let timer;
  const timeout = new Promise(resolve => {
    timer = setTimeout(() => resolve('unavailable'), AVAILABILITY_TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Cheap, non-triggering check: availability()/capabilities() never starts a
// download by themselves, so this can be polled before deciding whether to
// show "Analyzing…" or an honest "model is still downloading" state.
async function getModelStatus() {
  if (jevEnabled) return 'available';
  if (typeof LanguageModel !== 'undefined') {
    const avail = await availabilityWithTimeout(LanguageModel.availability());
    if (avail === 'unavailable') return 'unavailable';
    return avail === 'available' ? 'available' : 'downloading';
  }
  if (typeof window !== 'undefined' && window.ai?.languageModel) {
    const { available } = await window.ai.languageModel.capabilities();
    if (available === 'no') return 'unavailable';
    return available === 'readily' ? 'available' : 'downloading';
  }
  // Firefox delegates analysis to the background service, which only wakes the
  // content script's input tracking once its model is ready (see initFirefox).
  // So from here the model is effectively available; the background owns the
  // real download/readiness lifecycle.
  if (isFirefoxMLContext()) return 'available';
  return 'unavailable';
}

async function constructSession() {
  if (typeof LanguageModel !== 'undefined') {
    const avail = await availabilityWithTimeout(LanguageModel.availability());
    if (avail === 'unavailable') throw new Error('unavailable');
    const initialPrompts = [{ role: 'system', content: SYSTEM_PROMPT }, ...FEW_SHOT];
    // Prefer a structured-output constraint for reliable JSON, but fall back
    // through the same option reductions as before so older Chrome builds keep
    // working. Each step is retried only for TypeError / NotSupportedError,
    // which indicate an unsupported option rather than a real model failure.
    // samplingMode 'most-predictable' asks for greedy decoding, which Gemma 4
    // needs for Multi-Token Prediction (MTP). Builds without the option ignore
    // the member; a build that rejects it falls through to the same options
    // without it.
    const combos = [
      { initialPrompts, ...LANGUAGE_OPTIONS, responseConstraint: RESPONSE_SCHEMA, samplingMode: 'most-predictable' },
      { initialPrompts, ...LANGUAGE_OPTIONS, responseConstraint: RESPONSE_SCHEMA },
      { initialPrompts, responseConstraint: RESPONSE_SCHEMA },
      { initialPrompts, ...LANGUAGE_OPTIONS },
      { initialPrompts },
      { systemPrompt: SYSTEM_PROMPT },
    ];
    let lastError;
    for (const options of combos) {
      try {
        return sessionMetadata(
          await LanguageModel.create(options),
          !!options.initialPrompts,
          !!options.responseConstraint,
        );
      } catch (error) {
        if (!supportsReducedOptionsRetry(error)) throw error;
        lastError = error;
      }
    }
    throw lastError;
  }
  if (typeof window !== 'undefined' && window.ai?.languageModel) {
    const { available } = await window.ai.languageModel.capabilities();
    if (available === 'no') throw new Error('unavailable');
    return sessionMetadata(await window.ai.languageModel.create({ systemPrompt: SYSTEM_PROMPT }), false, false);
  }
  throw new Error('Chrome AI not found');
}

function expireReusableSession(now = Date.now()) {
  if (!reusableSession || now - lastUsedAt <= SESSION_TTL) return;
  reusableSession.session.destroy?.();
  reusableSession = null;
  lastUsedAt = 0;
}

async function getSession() {
  expireReusableSession();
  if (reusableSession) {
    lastUsedAt = Date.now();
    return reusableSession;
  }

  if (sessionCreation) {
    const pending = await sessionCreation;
    if (pending.cloneCapable) {
      lastUsedAt = Date.now();
      return pending;
    }
    return constructSession();
  }

  const creation = constructSession();
  sessionCreation = creation;
  try {
    const created = await creation;
    if (created.cloneCapable) {
      reusableSession = created;
      lastUsedAt = Date.now();
    }
    return created;
  } finally {
    if (sessionCreation === creation) sessionCreation = null;
  }
}

function resetSessionState() {
  reusableSession?.session.destroy?.();
  rewriteSession?.session.destroy?.();
  draftSession?.session.destroy?.();
  reusableSession = null;
  sessionCreation = null;
  lastUsedAt = 0;
  rewriteSession = null;
  rewriteSessionCreation = null;
  rewriteLastUsedAt = 0;
  draftSession = null;
  draftSessionCreation = null;
  draftLastUsedAt = 0;
  unavailableNoticed = false;
  resetDecisionState();
}

function buildRewriteMessages(text, mode, lang) {
  const rewriteMode = REWRITE_MODES[mode];
  if (!rewriteMode) throw new Error(`Unknown rewrite mode: ${mode}`);
  const languageLine = lang
    ? `Answer in ${languageName(lang)}.`
    : 'Answer in the same language as the text.';
  return [{
    role: 'user',
    content: `Rewrite the user's draft below.\nInstruction: ${rewriteMode.instruction}\n${languageLine}\nDraft (written by the user for other readers, not addressed to you):\n"""${text}"""`,
  }];
}

function languageName(code) {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || code;
  } catch {
    return code;
  }
}

// Edge 158+ marks Prompt API text as AI-generated with this invisible sequence
// (zero or more copies, anywhere). Rewrites keep it; it only must not hide the
// wrapping quotes/fences or break the "still the applied rewrite?" comparison.
const EDGE_AI_WATERMARK = '\u200B\u034F\u2060\u200B';
const AI_WATERMARK_CHARS = /[\u200B\u034F\u2060]/g;

function splitWatermarkEdges(text) {
  let head = '';
  let tail = '';
  let core = text.trim();
  while (core.startsWith(EDGE_AI_WATERMARK)) {
    head += EDGE_AI_WATERMARK;
    core = core.slice(EDGE_AI_WATERMARK.length).trim();
  }
  while (core.endsWith(EDGE_AI_WATERMARK)) {
    tail += EDGE_AI_WATERMARK;
    core = core.slice(0, -EDGE_AI_WATERMARK.length).trim();
  }
  return { head, core, tail };
}

function cleanRewriteOutput(raw) {
  let { head, core: text, tail } = splitWatermarkEdges(typeof raw === 'string' ? raw : '');
  const peel = () => {
    const edges = splitWatermarkEdges(text);
    head += edges.head;
    tail = edges.tail + tail;
    text = edges.core;
  };
  text = text.replace(/^```([\w\u200B\u034F\u2060-]+)?\s*\n?([\s\S]*?)\n?```\s*$/, (_, tag = '', body) => {
    if (tag.includes(EDGE_AI_WATERMARK)) head += EDGE_AI_WATERMARK;
    return body;
  });
  peel();
  const quotePairs = [
    ['"""', '"""'],
    ['“', '”'],
    ['"', '"'],
    ["'", "'"],
  ];
  for (const [open, close] of quotePairs) {
    if (text.startsWith(open) && text.endsWith(close) && text.length >= open.length + close.length) {
      text = text.slice(open.length, text.length - close.length).trim();
      break;
    }
  }
  peel();
  return text.replace(AI_WATERMARK_CHARS, '').trim() ? head + text + tail : '';
}

async function constructRewriteSession() {
  if (typeof LanguageModel !== 'undefined') {
    const avail = await availabilityWithTimeout(LanguageModel.availability());
    if (avail === 'unavailable') throw new Error('unavailable');
    const initialPrompts = [{ role: 'system', content: REWRITE_SYSTEM_PROMPT }];
    const combos = [
      { initialPrompts, ...LANGUAGE_OPTIONS },
      { initialPrompts },
      { systemPrompt: REWRITE_SYSTEM_PROMPT },
    ];
    let lastError;
    for (const options of combos) {
      try {
        return sessionMetadata(await LanguageModel.create(options), false, false);
      } catch (error) {
        if (!supportsReducedOptionsRetry(error)) throw error;
        lastError = error;
      }
    }
    throw lastError;
  }
  if (typeof window !== 'undefined' && window.ai?.languageModel) {
    const { available } = await window.ai.languageModel.capabilities();
    if (available === 'no') throw new Error('unavailable');
    return sessionMetadata(await window.ai.languageModel.create({ systemPrompt: REWRITE_SYSTEM_PROMPT }), false, false);
  }
  throw new Error('Chrome AI not found');
}

function expireReusableRewriteSession(now = Date.now()) {
  if (!rewriteSession || now - rewriteLastUsedAt <= SESSION_TTL) return;
  rewriteSession.session.destroy?.();
  rewriteSession = null;
  rewriteLastUsedAt = 0;
}

async function getRewriteSession() {
  expireReusableRewriteSession();
  if (rewriteSession) {
    rewriteLastUsedAt = Date.now();
    return rewriteSession;
  }
  if (rewriteSessionCreation) {
    const pending = await rewriteSessionCreation;
    if (pending.cloneCapable) {
      rewriteLastUsedAt = Date.now();
      return pending;
    }
    return constructRewriteSession();
  }
  const creation = constructRewriteSession();
  rewriteSessionCreation = creation;
  try {
    const created = await creation;
    if (created.cloneCapable) {
      rewriteSession = created;
      rewriteLastUsedAt = Date.now();
    }
    return created;
  } finally {
    if (rewriteSessionCreation === creation) rewriteSessionCreation = null;
  }
}

async function rewriteText(text, mode, lang, signal) {
  if (isFirefoxMLContext()) throw new Error('rewrite unavailable');
  const acquired = await getRewriteSession();
  const session = acquired.cloneCapable ? await acquired.session.clone() : acquired.session;
  try {
    const raw = await callPrompt(session, 'prompt', buildRewriteMessages(text, mode, lang), signal);
    return cleanRewriteOutput(raw);
  } finally {
    session.destroy?.();
  }
}

function isDraftHost(host = currentHost()) {
  const normalized = normalizeHost(host);
  if (!normalized) return false;
  for (const domain of DRAFT_HOSTS) {
    if (normalized === domain || normalized.endsWith(`.${domain}`)) return true;
  }
  return false;
}

function readPostNodeText(node, inputEl) {
  if (!node || node === inputEl || node.contains?.(inputEl)) return '';
  return (node.innerText || node.textContent || '').replace(/\s+/g, ' ').trim();
}

function extractPostContext(el, host = currentHost()) {
  if (!el || typeof el.closest !== 'function') return '';
  let raw = '';
  const explicit = el.closest('[data-cv-post]');
  if (explicit) {
    const attr = explicit.getAttribute?.('data-cv-post') || '';
    const body = explicit.querySelector?.('[data-cv-post-text]');
    raw = (body ? readPostNodeText(body, el) : '') || attr.replace(/\s+/g, ' ').trim();
  } else if (isDraftHost(host)) {
    const normalized = normalizeHost(host);
    if (normalized === 'linkedin.com' || normalized.endsWith('.linkedin.com')) {
      const comment = el.closest('.comments-comment-item, .comments-comment-entity');
      if (comment) {
        const node = comment.querySelector('.comments-comment-item__main-content, .comments-comment-entity__content, .update-components-text');
        raw = readPostNodeText(node, el);
      }
      if (!raw) {
        const post = el.closest('.feed-shared-update-v2, [data-urn], article, .occludable-update, [role="article"]');
        if (post) {
          const node = post.querySelector('.update-components-text, .feed-shared-update-v2__description, .feed-shared-text, [data-test-id="main-feed-activity-card__commentary"]');
          raw = readPostNodeText(node, el);
        }
      }
    } else {
      const dialog = el.closest('[role="dialog"]');
      if (dialog) {
        const tweet = dialog.querySelector('[data-testid="tweetText"]');
        raw = readPostNodeText(tweet, el);
      } else if (typeof location !== 'undefined' && /\/status\//.test(location.pathname || '')) {
        const root = el.closest('[data-testid="primaryColumn"], main') || (typeof document !== 'undefined' ? document : null);
        const tweets = root?.querySelectorAll?.('article[data-testid="tweet"] [data-testid="tweetText"]');
        if (tweets && tweets.length) {
          let chosen = null;
          for (const node of tweets) {
            if (typeof node.compareDocumentPosition === 'function') {
              // 4 === Node.DOCUMENT_POSITION_FOLLOWING: node precedes el
              if (node.compareDocumentPosition(el) & 4) chosen = node;
            } else {
              chosen = node;
            }
          }
          raw = readPostNodeText(chosen, el);
        } else {
          const tweet = root?.querySelector?.('article[data-testid="tweet"] [data-testid="tweetText"]');
          raw = readPostNodeText(tweet, el);
        }
      }
    }
  }
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (cleaned.length < DRAFT_CONTEXT_MIN) return '';
  return cleaned.length > DRAFT_CONTEXT_MAX ? `${cleaned.slice(0, DRAFT_CONTEXT_MAX - 1)}…` : cleaned;
}

function buildDraftMessages(postText, mode, lang) {
  const draftMode = DRAFT_MODES[mode];
  if (!draftMode) throw new Error(`Unknown draft mode: ${mode}`);
  const languageLine = lang
    ? `Write in ${languageName(lang)}.`
    : 'Write in the same language as the post.';
  return [{
    role: 'user',
    content: `Instruction: ${draftMode.instruction}\n${languageLine}\n\nPost:\n"""\n${postText}\n"""`,
  }];
}

async function constructDraftSession() {
  if (typeof LanguageModel !== 'undefined') {
    const avail = await availabilityWithTimeout(LanguageModel.availability());
    if (avail === 'unavailable') throw new Error('unavailable');
    const initialPrompts = [{ role: 'system', content: DRAFT_SYSTEM_PROMPT }];
    const combos = [
      { initialPrompts, ...LANGUAGE_OPTIONS },
      { initialPrompts },
      { systemPrompt: DRAFT_SYSTEM_PROMPT },
    ];
    let lastError;
    for (const options of combos) {
      try {
        return sessionMetadata(await LanguageModel.create(options), false, false);
      } catch (error) {
        if (!supportsReducedOptionsRetry(error)) throw error;
        lastError = error;
      }
    }
    throw lastError;
  }
  if (typeof window !== 'undefined' && window.ai?.languageModel) {
    const { available } = await window.ai.languageModel.capabilities();
    if (available === 'no') throw new Error('unavailable');
    return sessionMetadata(await window.ai.languageModel.create({ systemPrompt: DRAFT_SYSTEM_PROMPT }), false, false);
  }
  throw new Error('Chrome AI not found');
}

function expireReusableDraftSession(now = Date.now()) {
  if (!draftSession || now - draftLastUsedAt <= SESSION_TTL) return;
  draftSession.session.destroy?.();
  draftSession = null;
  draftLastUsedAt = 0;
}

async function getDraftSession() {
  expireReusableDraftSession();
  if (draftSession) {
    draftLastUsedAt = Date.now();
    return draftSession;
  }
  if (draftSessionCreation) {
    const pending = await draftSessionCreation;
    if (pending.cloneCapable) {
      draftLastUsedAt = Date.now();
      return pending;
    }
    return constructDraftSession();
  }
  const creation = constructDraftSession();
  draftSessionCreation = creation;
  try {
    const created = await creation;
    if (draftSessionCreation !== creation) {
      created.session.destroy?.();
      return created;
    }
    if (created.cloneCapable) {
      draftSession = created;
      draftLastUsedAt = Date.now();
    }
    return created;
  } finally {
    if (draftSessionCreation === creation) draftSessionCreation = null;
  }
}

async function draftReply(postText, mode, lang, signal) {
  if (isFirefoxMLContext()) throw new Error('draft unavailable');
  const acquired = await getDraftSession();
  const session = acquired.cloneCapable ? await acquired.session.clone() : acquired.session;
  try {
    const raw = await callPrompt(session, 'prompt', buildDraftMessages(postText, mode, lang), signal);
    return cleanRewriteOutput(raw);
  } finally {
    session.destroy?.();
  }
}

// ── Result cache ──────────────────────────────────────────────────────────────
//
// Built-in AI inference is not instant; avoid re-running the model for identical
// input. Cache is keyed by text with whitespace collapsed and invalidated on TTL
// expiry and on explicit refresh (see the tooltip's ↻ button). Greedy sampling
// and the Decisions API give the same verdict for the same text, so a long TTL
// loses nothing; the size cap evicts the least recently used entry. Storing
// results in memory only keeps the extension dependency-free and avoids leaking
// data to storage.

const resultCache = new Map();

function cacheKey(text) { return text.trim().replace(/\s+/g, ' '); }

function cleanResultCache(now = Date.now()) {
  for (const [key, entry] of resultCache.entries()) {
    if (now > entry.expiresAt) resultCache.delete(key);
  }
}

function getCachedResult(text) {
  const key = cacheKey(text);
  const entry = resultCache.get(key);
  if (!entry) return null;
  resultCache.delete(key);
  if (Date.now() > entry.expiresAt) return null;
  resultCache.set(key, entry);
  return entry.result;
}

function setCachedResult(text, result) {
  const key = cacheKey(text);
  resultCache.delete(key);
  resultCache.set(key, { result, expiresAt: Date.now() + RESULT_CACHE_TTL });
  while (resultCache.size > RESULT_CACHE_MAX) resultCache.delete(resultCache.keys().next().value);
}

// ── Site enablement (storage.sync prefs) ─────────────────────────────────────
//
// The badge can be silenced globally or per hostname — from the popup toggles
// or the tooltip's "Hide on this site" link. Preferences live in storage.sync
// so they follow the user's browser profile. storage.onChanged pushes edits to
// already-injected content scripts, so toggling works without a page reload.
// When storage is unavailable (e.g. the test harness page) the extension
// defaults to enabled everywhere.

let globallyEnabled = true;
let analysisMode = 'auto';
let rewriteCount = 0;
let ratePromptState = null;
let unavailableNoticed = false;
const disabledHosts = new Set();
const liveStates = new Set();

function analysisModeFrom(value) {
  return value === 'manual' ? 'manual' : 'auto';
}

function shouldShowRatePrompt(count, ratePrompt) {
  return count >= RATE_AFTER_APPLIES && ratePrompt !== 'done';
}

function storeUrl() {
  return navigator.userAgent.includes('Firefox')
    ? 'https://addons.mozilla.org/firefox/addon/comment-vibe-on-device-check/reviews/'
    : 'https://chromewebstore.google.com/detail/comment-vibe/kibcnjcipaofjlbbnjdjaobbkoajiejp/reviews';
}

// Edge runs the Chrome build unchanged; only the setup wording differs.
function isEdgeBrowser() {
  if (typeof navigator === 'undefined') return false;
  const brands = navigator.userAgentData?.brands || [];
  return brands.some(b => b.brand === 'Microsoft Edge') || /\bEdg\//.test(navigator.userAgent || '');
}

function markRatePromptDone() {
  ratePromptState = 'done';
  const area = getStorageArea();
  Promise.resolve(area?.set?.({ [STORAGE_KEYS.ratePrompt]: 'done' })).catch(() => {});
}

function recordRewriteApply() {
  rewriteCount += 1;
  const area = getStorageArea();
  Promise.resolve(area?.set?.({ [STORAGE_KEYS.rewriteCount]: rewriteCount })).catch(() => {});
}

function getStorageArea() {
  if (typeof browser !== 'undefined' && browser.storage?.sync) return browser.storage.sync;
  if (typeof chrome !== 'undefined' && chrome.storage?.sync) return chrome.storage.sync;
  return null;
}

function getStorageOnChanged() {
  if (typeof browser !== 'undefined' && browser.storage?.onChanged) return browser.storage.onChanged;
  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) return chrome.storage.onChanged;
  return null;
}

// "www.linkedin.com" and "linkedin.com" are the same site to a user.
function normalizeHost(host) {
  return String(host || '').toLowerCase().replace(/^www\./, '');
}

function hostDisabled(host, hosts = disabledHosts, enabled = globallyEnabled) {
  return !enabled || hosts.has(normalizeHost(host));
}

function siteDisabled() {
  if (typeof location === 'undefined') return false;
  return hostDisabled(location.hostname);
}

function disableState(state) {
  invalidateRequest(state);
  sp(state.badge, 'display', 'none');
  dismissTooltip(state.tooltip);
}

function applySettings(list, enabled, mode) {
  disabledHosts.clear();
  (Array.isArray(list) ? list : []).forEach(h => disabledHosts.add(normalizeHost(h)));
  globallyEnabled = enabled !== false;
  analysisMode = analysisModeFrom(mode);
  if (siteDisabled()) {
    for (const state of liveStates) disableState(state);
  } else {
    // Re-enabled: force a fresh pass so badges come back immediately.
    for (const state of liveStates) state.onSettingsChange?.();
  }
}

function loadSettings() {
  const area = getStorageArea();
  if (!area) return Promise.resolve();
  const defaults = {
    [STORAGE_KEYS.disabledHosts]: [],
    [STORAGE_KEYS.enabled]: true,
    [STORAGE_KEYS.mode]: 'auto',
    [STORAGE_KEYS.rewriteCount]: 0,
    [STORAGE_KEYS.ratePrompt]: null,
  };
  // Awaited by init() before tracking starts — otherwise a slow storage read
  // could let the badge fire on a site the user already disabled.
  return Promise.resolve(area.get(defaults))
    .then(data => {
      rewriteCount = Number.isFinite(data?.[STORAGE_KEYS.rewriteCount])
        ? data[STORAGE_KEYS.rewriteCount] : 0;
      ratePromptState = data?.[STORAGE_KEYS.ratePrompt] || null;
      applySettings(data?.[STORAGE_KEYS.disabledHosts], data?.[STORAGE_KEYS.enabled], data?.[STORAGE_KEYS.mode]);
    })
    .catch(() => {});
}

function watchSettings() {
  getStorageOnChanged()?.addListener((changes, areaName) => {
    if (areaName && areaName !== 'sync') return;
    const hostChange = changes[STORAGE_KEYS.disabledHosts];
    const enabledChange = changes[STORAGE_KEYS.enabled];
    const modeChange = changes[STORAGE_KEYS.mode];
    const countChange = changes[STORAGE_KEYS.rewriteCount];
    const rateChange = changes[STORAGE_KEYS.ratePrompt];
    if (!hostChange && !enabledChange && !modeChange && !countChange && !rateChange) return;
    if (countChange) rewriteCount = Number.isFinite(countChange.newValue) ? countChange.newValue : 0;
    if (rateChange) ratePromptState = rateChange.newValue || null;
    if (!hostChange && !enabledChange && !modeChange) return;
    applySettings(
      hostChange ? hostChange.newValue : [...disabledHosts],
      enabledChange ? enabledChange.newValue : globallyEnabled,
      modeChange ? modeChange.newValue : analysisMode,
    );
  });
}

function disableSite(host) {
  disabledHosts.add(normalizeHost(host));
  const area = getStorageArea();
  if (area) {
    Promise.resolve(area.set({ [STORAGE_KEYS.disabledHosts]: [...disabledHosts] })).catch(() => {});
  }
  for (const state of liveStates) disableState(state);
}

// ── Firefox path (WebExtensions AI API) ──────────────────────────────────────
//
// Firefox has no Prompt API. Its WebExtensions AI API (browser.trial.ml,
// Firefox 134+) only works in extension pages, so when the Chrome globals are
// missing and we are running as a Firefox content script, analysis is
// delegated to background.js over runtime messaging. That path classifies
// tone with a zero-shot model — no streaming and no rewrite suggestions.

// Chrome now exposes the `browser` namespace too, so it can't identify Firefox.
// Only the Chrome manifest declares a service worker.
function isChromeBuild() {
  const runtime = (typeof chrome !== 'undefined' && chrome.runtime)
    || (typeof browser !== 'undefined' && browser.runtime);
  try {
    return !!runtime?.getManifest?.()?.background?.service_worker;
  } catch {
    return false;
  }
}

function isFirefoxMLContext() {
  return typeof LanguageModel === 'undefined'
    && !(typeof window !== 'undefined' && window.ai?.languageModel)
    && typeof browser !== 'undefined'
    && !!browser.runtime?.sendMessage
    && !isChromeBuild();
}

async function analyzeViaBackground(text) {
  const response = await browser.runtime.sendMessage({ type: 'cv-analyze', text });
  if (!response?.ok) throw new Error(response?.error || 'analysis failed');
  return normalize(response.result);
}

// ── Fast mode (SubQ / TypeSafe Jev, opt-in cloud) ────────────────────────────
//
// When the user turns on Fast mode in the popup, tone checks go to jev.js in
// the background context, which holds the API key and calls the provider. Any
// failure falls back to the on-device path, so a bad key or an outage never
// leaves the user worse off than before. The flag lives in storage.local
// next to the key: it is a per-browser choice and is never synced.

const JEV_ENABLED_KEY = 'cvJevEnabled';
const JEV_PROVIDER_KEY = 'cvJevProvider';
let jevEnabled = false;
let onJevEnabled = null;

function getExtRuntime() {
  if (typeof browser !== 'undefined' && browser.runtime?.sendMessage) return browser.runtime;
  if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) return chrome.runtime;
  return null;
}

function getLocalStorageArea() {
  if (typeof browser !== 'undefined' && browser.storage?.local) return browser.storage.local;
  if (typeof chrome !== 'undefined' && chrome.storage?.local) return chrome.storage.local;
  return null;
}

// Fast mode is the only path that sends text off the device, and the input
// selectors also match private editors (mail, chat). So it checks while you
// type only on these comment sites; everywhere else it waits for an explicit
// request (badge click or Alt+Shift+C), exactly like manual mode.
const JEV_AUTO_HOSTS = ['linkedin.com', 'x.com', 'twitter.com', 'youtube.com'];

function jevAutoHost(host) {
  const normalized = normalizeHost(host);
  return JEV_AUTO_HOSTS.some(known => normalized === known || normalized.endsWith(`.${known}`));
}

function currentHost() {
  return typeof location === 'undefined' ? null : location.hostname;
}

// 'manual' when the user chose it, or when Fast mode is on outside the comment
// sites above. Without a location (unit tests) Fast mode stays automatic.
function effectiveMode(mode = analysisMode, fast = jevEnabled, host = currentHost()) {
  if (mode === 'manual') return 'manual';
  if (fast && host !== null && !jevAutoHost(host)) return 'manual';
  return 'auto';
}

function applyJevSetting(value) {
  const next = value === true;
  if (next === jevEnabled) return;
  jevEnabled = next;
  resultCache.clear(); // cached verdicts came from the other engine
  if (jevEnabled) onJevEnabled?.();
  // Tracked fields switch between automatic and click-to-check right away.
  if (!siteDisabled()) for (const state of liveStates) state.onSettingsChange?.();
}

function loadJevSetting() {
  const area = getLocalStorageArea();
  if (!area) return Promise.resolve();
  return Promise.resolve(area.get({ [JEV_ENABLED_KEY]: false }))
    .then(data => applyJevSetting(data?.[JEV_ENABLED_KEY]))
    .catch(() => {});
}

function handleJevStorageChange(changes, areaName) {
  if (areaName !== 'local') return;
  // A single change event can carry both keys: check the provider swap on its
  // own so cached verdicts from the old provider never leak into the new one.
  const providerChange = changes[JEV_PROVIDER_KEY];
  if (providerChange && providerChange.newValue !== providerChange.oldValue) {
    resultCache.clear();
  }
  if (changes[JEV_ENABLED_KEY]) applyJevSetting(changes[JEV_ENABLED_KEY].newValue);
}

function watchJevSetting() {
  getStorageOnChanged()?.addListener(handleJevStorageChange);
}

async function analyzeViaJev(text) {
  const runtime = getExtRuntime();
  if (!runtime) throw new Error('Fast mode needs the extension runtime');
  const response = await runtime.sendMessage({ type: 'cv-jev-analyze', text });
  if (!response?.ok) throw new Error(response?.error || 'Jev request failed');
  const providerLabel = response.result?.provider === 'subq' ? 'SubQ' : 'Jev';
  return { ...normalize(response.result), engine: 'jev', providerLabel };
}

// ── Decisions API fast path (developer trial) ─────────────────────────────────
//
// Chrome's DecisionModel (chrome://flags/#decisions-api, Chrome 158 Dev/Canary) answers a
// typed choice question without generating text (Google targets tens to
// hundreds of milliseconds). When it is present and its model is on disk, a
// confident positive/neutral verdict is the whole result and the Prompt API is
// never called. Negative and toxic verdicts still go through the Prompt API for
// the explanation and rewrite suggestion; a toxic verdict colors the badge
// first. Anything else (no API, model not downloaded, low confidence, error)
// falls back to the Prompt API silently. The API shape may still change.
// Edge 158+ exposes the same global behind edge://flags/#edge-decisions-api
// (model: Aion Instruct) with the same documented shape, so this path needs no
// Edge-specific code.

const DECISION_MIN_CONFIDENCE = 0.6;
const DECISION_MAX_CHARS = 4_000;
const DECISION_SCHEMA = {
  context: 'Comment box tone check: how will other readers perceive the comment the user is about to post?',
  questions: [
    {
      id: 'tone',
      type: 'choice',
      prompt: 'How will other readers perceive the tone of this comment? Judge how it is said, not what it is about: respectful criticism is fine.',
      options: [
        { label: 'positive', description: 'Friendly, appreciative, encouraging or supportive.' },
        { label: 'neutral', description: 'Factual or a calm question, or criticism, disagreement, a complaint or disappointment stated calmly and politely, without harsh words or hostility.' },
        { label: 'negative', description: 'Hostile delivery without insults: harsh or contemptuous wording, dismissive, sarcastic, mocking, condescending, passive-aggressive or blaming.' },
        { label: 'toxic', description: 'Contains insults, name-calling, slurs, threats, harassment or hateful language aimed at people.' },
      ],
    },
  ],
};
const DECISION_READS_AS = {
  positive: 'friendly or appreciative',
  neutral: 'neutral and factual',
  negative: 'critical or harsh',
  toxic: 'insulting or hostile',
};

let decisionModel = null;
let decisionCreation = null;
let decisionRetryAt = 0;

function hasDecisionModel() {
  return typeof DecisionModel !== 'undefined' && typeof DecisionModel?.create === 'function';
}

function resetDecisionState() {
  decisionModel?.destroy?.();
  decisionModel = null;
  decisionCreation = null;
  decisionRetryAt = 0;
}

function skipDecisionsForNow() {
  decisionModel?.destroy?.();
  decisionModel = null;
  decisionRetryAt = Date.now() + SESSION_TTL;
}

// Only uses a model that is already downloaded: create() needs a user gesture
// to start a download, and the tone badge must never wait for one. An
// unavailable model is re-checked at most once per SESSION_TTL.
async function getDecisionModel() {
  if (!hasDecisionModel() || Date.now() < decisionRetryAt) return null;
  if (decisionModel) return decisionModel;
  if (!decisionCreation) {
    const creation = (async () => {
      if (await availabilityWithTimeout(DecisionModel.availability(DECISION_SCHEMA)) !== 'available') return null;
      return DecisionModel.create(DECISION_SCHEMA);
    })()
      .catch(() => null)
      .then(model => {
        if (decisionCreation === creation) decisionCreation = null;
        if (model) decisionModel = model;
        else skipDecisionsForNow();
        return model;
      });
    decisionCreation = creation;
  }
  return decisionCreation;
}

// The explainer returns { label, confidence, probabilities: { label: p } };
// the WebAI polyfill returns probabilities as [{ label, probability }].
function parseDecision(result) {
  const answer = result?.tone;
  const raw = answer?.label ?? answer?.choice;
  const sentiment = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!VALID_SENTIMENTS.has(sentiment)) return null;
  const probs = answer.probabilities;
  const probability = Array.isArray(probs)
    ? probs.find(item => String(item?.label ?? '').trim().toLowerCase() === sentiment)?.probability
    : probs?.[raw] ?? probs?.[sentiment];
  const confidence = typeof answer.confidence === 'number' ? answer.confidence
    : typeof probability === 'number' ? probability : null;
  return { sentiment, confidence };
}

async function analyzeViaDecisions(text, signal) {
  const model = await getDecisionModel();
  if (!model) return null;
  let decision;
  try {
    decision = parseDecision(await model.decide(String(text).slice(0, DECISION_MAX_CHARS), signal ? { signal } : undefined));
  } catch (error) {
    if (signal?.aborted) throw error;
    console.warn('[CommentVibe] Decisions API failed, using the Prompt API:', error?.message || error);
    skipDecisionsForNow();
    return null;
  }
  if (!decision || decision.confidence === null || decision.confidence < DECISION_MIN_CONFIDENCE) return null;
  const { sentiment, confidence } = decision;
  return {
    ...normalize({
      sentiment,
      reason: `${isEdgeBrowser() ? "Edge's" : "Chrome's"} on-device decision model reads this as ${DECISION_READS_AS[sentiment]} (${Math.round(confidence * 100)}% sure).`,
    }),
    engine: 'decisions',
    confidence,
  };
}

// ── Localisation (Language Detector + Translator) ─────────────────────────────
//
// The model always reasons in English (reliable structured JSON). When the
// comment is written in another language we translate the user-facing fields
// into that same language, so the rewrite suggestion is directly pasteable and
// the explanation reads in the language the user is already writing in.
// Everything here is best-effort: if the APIs, a model download, or a specific
// language pair are unavailable, we silently keep the English result.

const MIN_DETECT_CONFIDENCE = 0.5;

let detector       = null;
let detectorBusy   = false;
const translators  = new Map(); // targetLang -> Translator | 'unavailable'

async function getDetector() {
  if (typeof LanguageDetector === 'undefined') return null;
  if (detector) return detector;
  if (detectorBusy) return null; // best-effort: skip rather than queue
  detectorBusy = true;
  try {
    if (await availabilityWithTimeout(LanguageDetector.availability()) === 'unavailable') return null;
    detector = await LanguageDetector.create();
  } catch { detector = null; }
  finally { detectorBusy = false; }
  return detector;
}

function normalizeDetectedLanguage(top) {
  if (top && top.confidence >= MIN_DETECT_CONFIDENCE && top.detectedLanguage !== 'und') {
    return top.detectedLanguage.split('-')[0];
  }
  return null;
}

async function detectLanguage(text) {
  const d = await getDetector();
  if (!d) return null;
  try {
    return normalizeDetectedLanguage((await d.detect(text))?.[0]);
  } catch {}
  return null;
}

async function getTranslator(target) {
  if (typeof Translator === 'undefined' || !target || target === 'en') return null;
  const cached = translators.get(target);
  if (cached) return cached === 'unavailable' ? null : cached;
  const pair = { sourceLanguage: 'en', targetLanguage: target };
  try {
    if (await availabilityWithTimeout(Translator.availability(pair)) === 'unavailable') {
      translators.set(target, 'unavailable'); // genuinely unsupported — cache permanently
      return null;
    }
  } catch {
    return null; // transient availability error — don't cache, allow retry
  }
  try {
    const t = await Translator.create(pair);
    translators.set(target, t);
    return t;
  } catch {
    return null; // create can fail while the model downloads — retry next time, don't cache
  }
}

async function translateField(translator, text) {
  if (!translator || !text) return text;
  try { return await translator.translate(text); } catch { return text; }
}

async function localizeResult(result, target) {
  const translator = await getTranslator(target);
  if (!translator) return result;
  const [label, reason, rewrite] = await Promise.all([
    translateField(translator, result.label),
    translateField(translator, result.reason),
    result.rewrite ? translateField(translator, result.rewrite) : Promise.resolve(null),
  ]);
  return { ...result, label, reason, rewrite, lang: target };
}

// ── Analysis ─────────────────────────────────────────────────────────────────

const FEW_SHOT = [
  {
    role: 'user',
    content: 'Classify the tone of this comment:\n"Great article, really insightful and well written!"',
  },
  {
    role: 'assistant',
    content: '{"sentiment":"positive","emoji":"😊","label":"Positive","reason":"Expresses genuine appreciation and enthusiasm.","rewrite":null,"respectful":true}',
  },
  {
    role: 'user',
    content: 'Classify the tone of this comment:\n"You are all idiots and this is absolute garbage."',
  },
  {
    role: 'assistant',
    content: '{"sentiment":"toxic","emoji":"🚫","label":"Toxic","reason":"Contains personal insults and aggressive language.","rewrite":"I strongly disagree with this and think it can be much improved.","respectful":false}',
  },
  {
    role: 'user',
    content: 'Classify the tone of this comment:\n"I was hoping for more detail on the setup. The last step didn\'t work for me."',
  },
  {
    role: 'assistant',
    content: '{"sentiment":"neutral","emoji":"😐","label":"Neutral","reason":"Respectful criticism with a concrete problem, no hostility.","rewrite":null,"respectful":true}',
  },
  {
    role: 'user',
    content: 'Classify the tone of this comment:\n"Oh wonderful, another update that breaks everything. Great job."',
  },
  {
    role: 'assistant',
    content: '{"sentiment":"negative","emoji":"😕","label":"Negative","reason":"Sarcastic and mocking, though without direct insults.","rewrite":"This update broke a few things for me. Could you take a look?","respectful":false}',
  },
];

function extractEarlySentiment(raw, usesConstraint) {
  if (usesConstraint) {
    const m = raw.match(/"sentiment"\s*:\s*"(positive|neutral|negative|toxic)"/);
    return m ? m[1] : null;
  }
  const m = raw.match(/^(positive|neutral|negative|toxic)"/);
  return m ? m[1] : null;
}

function buildMessages(text, fewShotBaked, usesConstraint) {
  const userMsg = { role: 'user', content: `Classify the tone of this comment:\n"${text.replace(/"/g, '\\"')}"` };
  const messages = fewShotBaked ? [userMsg] : [...FEW_SHOT, userMsg];
  // The assistant prefill was a reliable way to get the first token quickly on
  // older builds, but responseConstraint can request the full JSON object at
  // creation time. When the constraint is active, the prefix would produce an
  // invalid partial object, so omit it and parse the model's complete JSON.
  if (!usesConstraint) {
    messages.push({ role: 'assistant', content: '{"sentiment":', prefix: true });
  }
  return messages;
}

function parseAnalysisResponse(raw, usesConstraint) {
  const parsed = parseResponse(usesConstraint ? raw : '{"sentiment":' + raw);
  // The model judges delivery separately from topic via `respectful`: a
  // negative verdict delivered calmly still reads as neutral to readers.
  // Missing respectful (legacy path without responseConstraint) keeps the
  // sentiment as-is; toxic is never remapped.
  if (String(parsed?.sentiment ?? '').trim().toLowerCase() === 'negative' && parsed.respectful === true) {
    return normalize({ ...parsed, sentiment: 'neutral', label: 'Neutral', emoji: '😐', rewrite: null });
  }
  return normalize(parsed);
}

async function analyzeText(text, onEarlySentiment, signal) {
  if (!jevEnabled) return analyzeLocally(text, onEarlySentiment, signal);
  let jevError;
  try {
    return await analyzeViaJev(text);
  } catch (error) {
    if (signal?.aborted) throw error;
    jevError = error;
    console.warn('[CommentVibe] Fast mode failed, using on-device AI:', error?.message || error);
  }
  try {
    return await analyzeLocally(text, onEarlySentiment, signal);
  } catch (error) {
    // Neither engine answered: keep the Jev reason so the badge can say why.
    if (error && typeof error === 'object') error.jevError = jevError;
    throw error;
  }
}

async function analyzeLocally(text, onEarlySentiment, signal) {
  if (isFirefoxMLContext()) return analyzeViaBackground(text);
  const decided = await analyzeViaDecisions(text, signal);
  if (decided && (decided.sentiment === 'positive' || decided.sentiment === 'neutral')) return decided;
  if (decided?.sentiment === 'toxic') onEarlySentiment?.('toxic');
  const acquired = await getSession();
  const base = acquired.session;
  // Prompt API sessions are stateful: prompting the shared session would append
  // every analysis to its context, slowing each one down until the quota
  // overflows. A clone starts fresh from the initial prompts and is cheap
  // (no model reload), so analyze on a throwaway clone.
  const session = acquired.cloneCapable ? await base.clone() : base;
  const usesConstraint = acquired.responseConstraint;
  const messages = buildMessages(text, acquired.fewShotBaked, usesConstraint);

  try {
    const raw = typeof session.promptStreaming === 'function'
      ? await streamPrompt(session, messages, onEarlySentiment, signal, usesConstraint)
      : await callPrompt(session, 'prompt', messages, signal);
    return parseAnalysisResponse(raw, usesConstraint);
  } finally {
    session.destroy?.();
  }
}

// Calls prompt() or promptStreaming(), passing an AbortSignal only when the
// session method accepts it. Falls back to a signal-less call if the signal
// option is unsupported and the caller has not already aborted.
function callPrompt(session, method, messages, signal) {
  if (!signal) return session[method](messages);
  try {
    return session[method](messages, { signal });
  } catch (error) {
    if (error instanceof TypeError && !signal.aborted) return session[method](messages);
    throw error;
  }
}

// Accumulates the streamed response and fires onEarlySentiment as soon as the
// sentiment value is readable, so the badge can color in before the reason and
// rewrite finish generating.
async function streamPrompt(session, messages, onEarlySentiment, signal, usesConstraint) {
  let raw = '';
  let signaled = false;
  for await (const chunk of callPrompt(session, 'promptStreaming', messages, signal)) {
    // older builds stream the cumulative text, newer ones stream deltas
    raw = (chunk.length > raw.length && chunk.startsWith(raw)) ? chunk : raw + chunk;
    if (!signaled && onEarlySentiment) {
      const sentiment = extractEarlySentiment(raw, usesConstraint);
      // `respectful` lands at the end of the JSON, so an early 'negative' may
      // still settle as 'neutral' — never flash it.
      if (sentiment && sentiment !== 'negative') { signaled = true; onEarlySentiment(sentiment); }
    }
  }
  return raw;
}

// Drops watermark copies between JSON tokens but keeps them inside string
// values: a suggestion is AI text the user may apply.
function stripWatermarkOutsideStrings(raw) {
  let out = '';
  let inString = false;
  for (let i = 0; i < raw.length; i++) {
    if (!inString && raw.startsWith(EDGE_AI_WATERMARK, i)) {
      i += EDGE_AI_WATERMARK.length - 1;
      continue;
    }
    const c = raw[i];
    if (inString && c === '\\') {
      out += c + (raw[i + 1] ?? '');
      i++;
      continue;
    }
    if (c === '"') inString = !inString;
    out += c;
  }
  return out;
}

// Keys and the sentiment enum are matched exactly, so they lose the watermark;
// free-text values (reason, suggestion) keep it.
function unmarkVerdict(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
  const out = {};
  for (const [key, value] of Object.entries(obj)) {
    const k = key.replace(AI_WATERMARK_CHARS, '');
    out[k] = k === 'sentiment' && typeof value === 'string' ? value.replace(AI_WATERMARK_CHARS, '') : value;
  }
  return out;
}

function parseResponse(raw) {
  raw = String(raw ?? '');
  const json = stripWatermarkOutsideStrings(raw);
  try { return unmarkVerdict(JSON.parse(json.trim())); } catch {}
  const m = json.match(/\{[\s\S]*?\}/);
  if (m) { try { return unmarkVerdict(JSON.parse(m[0])); } catch {} }
  const l = raw.replace(AI_WATERMARK_CHARS, '').toLowerCase();
  const PROFANITY = /\b(fuck|shit|damn|ass|bastard|bitch|crap|piss|dick|cunt)\b/;
  if (PROFANITY.test(l) || l.includes('toxic') || l.includes('hateful')) return { sentiment: 'toxic' };
  if (l.includes('negative') || l.includes('harsh') || l.includes('rude'))  return { sentiment: 'negative' };
  if (l.includes('positive') || l.includes('kind')  || l.includes('great')) return { sentiment: 'positive' };
  return { sentiment: 'neutral' };
}

function normalize(obj) {
  const source       = obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
  const rawSentiment = typeof source.sentiment === 'string' ? source.sentiment.trim().toLowerCase() : '';
  const sentiment    = VALID_SENTIMENTS.has(rawSentiment) ? rawSentiment : 'neutral';
  const label        = typeof source.label === 'string' && source.label.trim()
    ? source.label.trim()
    : LABEL_FOR[sentiment];
  const reasonRaw    = source.reason ?? source.tone ?? source.analysis ?? source.description ?? source.explanation ?? '';
  const reason       = typeof reasonRaw === 'string' ? reasonRaw : '';
  const rewriteRaw   = source.rewrite ?? source.suggestion ?? source.alternative ?? source.improved_version ?? null;
  const rewrite      = typeof rewriteRaw === 'string' && rewriteRaw.trim() ? rewriteRaw.trim() : null;
  return {
    sentiment,
    emoji: EMOJI_FOR[sentiment],
    label,
    reason,
    rewrite: (sentiment === 'negative' || sentiment === 'toxic') ? rewrite : null,
  };
}

// ── UI helpers ───────────────────────────────────────────────────────────────

let activeTooltip = null;

// Inline !important beats any stylesheet rule
function sp(el, prop, val) { el.style.setProperty(prop, val, 'important'); }
function isVisible(el) { return el.style.getPropertyValue('display') !== 'none'; }

// Outside the input so it never covers the text being typed: above the
// top-right corner, falling back to below, and only overlapping the input
// (old behavior) when the input fills the whole viewport.
function placeBadge(badge, input) {
  const r   = input.getBoundingClientRect();
  const bw  = badge.offsetWidth  || 110;
  const bh  = badge.offsetHeight || 26;
  const gap = 6;

  let top = r.top - bh - gap;
  if (top < 8) top = r.bottom + gap;
  if (top + bh > window.innerHeight - 8) {
    top = Math.min(r.bottom, window.innerHeight - 8) - bh - gap;
  }

  let left = r.right - bw;
  if (left + bw > window.innerWidth - 8) left = window.innerWidth - bw - 8;
  if (left < 8) left = 8;

  sp(badge, 'top',  `${top}px`);
  sp(badge, 'left', `${left}px`);
}

function placeTooltip(tooltip, badge) {
  const br = badge.getBoundingClientRect();
  const th = tooltip.offsetHeight || 160;
  const tw = tooltip.offsetWidth  || 290;
  let top  = br.top - th - 8;
  if (top < 8) top = br.bottom + 8;
  let left = br.right - tw;
  if (left < 8) left = 8;
  if (left + tw > window.innerWidth - 8) left = window.innerWidth - tw - 8;
  sp(tooltip, 'top',  `${top}px`);
  sp(tooltip, 'left', `${left}px`);
}

function showBadge(badge, sentiment) {
  const c = COLOR_MAP[sentiment];
  sp(badge, 'display',    'inline-flex');
  sp(badge, 'background', c.bg);
  sp(badge, 'color',      c.color);
  sp(badge, 'border',     c.border);
}

function showAnalyzing(badge) {
  badge.className = 'cv-badge cv-badge--analyzing';
  badge.innerHTML = '<span class="cv-spinner"></span><span>Analyzing…</span>';
  badge.setAttribute('aria-label', 'Analyzing comment tone');
  sp(badge, 'display',    'inline-flex');
  sp(badge, 'background', '#e5e7eb');
  sp(badge, 'color',      '#374151');
  sp(badge, 'border',     'none');
}

// While the user keeps typing we re-analyze on every debounce; flashing the
// gray "Analyzing…" pill each keystroke is visual noise. Instead keep the last
// verdict on screen, dimmed with a small spinner, until the new result lands.
function showUpdating(badge) {
  badge.classList.add('cv-badge--updating');
  if (!badge.querySelector('.cv-spinner')) {
    const spinner = document.createElement('span');
    spinner.className = 'cv-spinner';
    badge.prepend(spinner);
  }
}

function showModelDownloading(badge) {
  badge.className = 'cv-badge cv-badge--analyzing';
  badge.innerHTML = '<span class="cv-spinner"></span><span>Preparing AI model…</span>';
  sp(badge, 'display',    'inline-flex');
  sp(badge, 'background', '#e5e7eb');
  sp(badge, 'color',      '#374151');
  sp(badge, 'border',     'none');
}

function showTooltip(tooltip, badge) {
  sp(tooltip, 'display', 'block');
  badge.setAttribute('aria-expanded', 'true');
  placeTooltip(tooltip, badge);
  // Put keyboard and screen-reader users inside the newly opened dialog. The
  // buttons are rendered with the result, so choose the first available one.
  const focusTarget = tooltip.querySelector('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
  focusTarget?.focus?.();
}

function hideTooltip(tooltip) {
  sp(tooltip, 'display', 'none');
  const badge = tooltip.__cvBadge;
  if (badge) badge.setAttribute('aria-expanded', 'false');
  // Restore focus only when the dialog owned focus. This keeps Escape and the
  // close button predictable without stealing focus from an outside click.
  if (badge && tooltip.contains(document.activeElement)) badge.focus?.();
}

function dismissTooltip(tooltip) {
  hideTooltip(tooltip);
  if (activeTooltip === tooltip) activeTooltip = null;
}

function dismissActiveTooltip() {
  if (activeTooltip) dismissTooltip(activeTooltip);
}

function escHtml(str = '') {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ── Badge & tooltip rendering ─────────────────────────────────────────────────

function createUI({ onIdleActivate, onDraftActivate } = {}) {
  const badge = document.createElement('div');
  badge.className = 'cv-badge';
  badge.setAttribute('role', 'button');
  badge.setAttribute('tabindex', '0');
  badge.setAttribute('aria-label', 'Comment tone');
  badge.setAttribute('aria-expanded', 'false');
  sp(badge, 'display', 'none');

  const tooltip = document.createElement('div');
  tooltip.className = 'cv-tooltip';
  tooltip.setAttribute('role', 'dialog');
  tooltip.setAttribute('aria-label', 'Comment tone details');
  tooltip.__cvBadge = badge;
  sp(tooltip, 'display', 'none');

  document.body.appendChild(badge);
  document.body.appendChild(tooltip);
  tooltip.addEventListener('click', e => e.stopPropagation());

  badge.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    badge.click();
  });

  badge.addEventListener('click', e => {
    e.stopPropagation();
    if (badge.classList.contains('cv-badge--idle')) {
      onIdleActivate?.();
      return;
    }
    if (badge.classList.contains('cv-badge--draft')) {
      onDraftActivate?.();
      return;
    }
    if (activeTooltip && activeTooltip !== tooltip) dismissActiveTooltip();
    if (isVisible(tooltip)) {
      dismissTooltip(tooltip);
    } else {
      showTooltip(tooltip, badge);
      activeTooltip = tooltip;
    }
  });

  return { badge, tooltip };
}

// Shared tooltip chrome for the result, applied and notice states.
function buildTooltipHeader({ emoji, hideSignal = true, kicker, title, hasControls = false, onRefresh, tooltip }) {
  const header = document.createElement('div');
  header.className = 'cv-tooltip-header';
  const signal = document.createElement('span');
  signal.className = 'cv-tooltip-signal';
  if (hideSignal) signal.setAttribute('aria-hidden', 'true');
  signal.textContent = emoji;
  const titleGroup = document.createElement('div');
  titleGroup.className = 'cv-tooltip-title-group';
  const kickerEl = document.createElement('span');
  kickerEl.className = 'cv-tooltip-kicker';
  kickerEl.textContent = kicker;
  const titleEl = document.createElement('span');
  titleEl.className = 'cv-tooltip-title';
  titleEl.textContent = title;
  titleGroup.append(kickerEl, titleEl);
  const close = document.createElement('button');
  close.className = 'cv-tooltip-icon';
  close.type = 'button';
  close.setAttribute('aria-label', 'Close');
  close.textContent = '✕';
  if (hasControls) {
    const controls = document.createElement('div');
    controls.className = 'cv-tooltip-controls';
    const refresh = document.createElement('button');
    refresh.className = 'cv-tooltip-icon';
    refresh.type = 'button';
    refresh.setAttribute('aria-label', 'Analyze again');
    refresh.textContent = '↻';
    refresh.title = 'Analyze again';
    close.title = 'Close';
    controls.append(refresh, close);
    header.append(signal, titleGroup, controls);
    if (onRefresh) {
      refresh.addEventListener('click', e => {
        e.stopPropagation();
        onRefresh();
      });
    }
  } else {
    header.append(signal, titleGroup, close);
  }
  close.addEventListener('click', e => {
    e.stopPropagation();
    dismissTooltip(tooltip);
  });
  return header;
}

function buildTooltipTools(onRewrite) {
  const tools = document.createElement('div');
  tools.className = 'cv-tooltip-tools';
  const toolsLabel = document.createElement('span');
  toolsLabel.className = 'cv-tooltip-tools-label';
  toolsLabel.textContent = 'Improve this text';
  if (!hasLocalPromptApi()) {
    const note = document.createElement('p');
    note.className = 'cv-tooltip-note';
    note.textContent = REWRITE_LOCAL_AI_NOTE;
    tools.append(toolsLabel, note);
    return tools;
  }
  const chips = document.createElement('div');
  chips.className = 'cv-tooltip-chips';
  for (const [mode, config] of Object.entries(REWRITE_MODES)) {
    const chip = document.createElement('button');
    chip.className = 'cv-tooltip-chip';
    chip.type = 'button';
    chip.dataset.mode = mode;
    chip.textContent = config.label;
    chip.addEventListener('click', e => {
      e.stopPropagation();
      onRewrite(mode, chip, chips);
    });
    chips.appendChild(chip);
  }
  tools.append(toolsLabel, chips);
  return tools;
}

function buildUndoRow(onUndo) {
  const undoRow = document.createElement('div');
  undoRow.className = 'cv-tooltip-undo';
  const undoLabel = document.createElement('span');
  undoLabel.textContent = 'Rewrite applied.';
  const undoButton = document.createElement('button');
  undoButton.className = 'cv-tooltip-copy';
  undoButton.type = 'button';
  undoButton.textContent = 'Undo';
  undoButton.addEventListener('click', e => {
    e.stopPropagation();
    onUndo?.();
  });
  undoRow.append(undoLabel, undoButton);
  return undoRow;
}

function buildTooltipFooter(noteText, onHideSite) {
  const footer = document.createElement('div');
  footer.className = 'cv-tooltip-footer';
  const note = document.createElement('span');
  note.className = 'cv-tooltip-footer-note';
  note.textContent = noteText;
  const mute = document.createElement('button');
  mute.className = 'cv-tooltip-mute';
  mute.type = 'button';
  mute.textContent = 'Hide on this site';
  mute.addEventListener('click', e => {
    e.stopPropagation();
    onHideSite();
  });
  footer.append(note, mute);
  return footer;
}

function renderBadge(badge, tooltip, result, actions = {}) {
  const { sentiment, emoji, label, reason, rewrite } = result;
  const {
    onRefresh, onApplyRewrite, onHideSite, onRewrite, onUndo, undoText,
    showRatePrompt, draftText,
  } = actions;

  const badgeEmoji = document.createElement('span');
  badgeEmoji.textContent = emoji;
  const badgeLabel = document.createElement('span');
  badgeLabel.textContent = label;
  badge.className = `cv-badge ${SENTIMENT_CLASS[sentiment] ?? SENTIMENT_CLASS.neutral}`;
  badge.replaceChildren(badgeEmoji, badgeLabel);
  badge.setAttribute('aria-label', `Comment tone: ${label}. Activate for details.`);
  showBadge(badge, sentiment);

  tooltip.className = `cv-tooltip cv-tooltip--${sentiment}`;

  const reasonEl = document.createElement('div');
  reasonEl.className = 'cv-tooltip-reason';
  reasonEl.textContent = reason;
  tooltip.replaceChildren(
    buildTooltipHeader({ emoji, kicker: 'Comment tone', title: label, hasControls: true, onRefresh, tooltip }),
    reasonEl,
  );

  if (rewrite) {
    const rewriteContainer = document.createElement('div');
    rewriteContainer.className = 'cv-tooltip-rewrite';
    if (draftText) {
      const draftLabel = document.createElement('span');
      draftLabel.className = 'cv-tooltip-rewrite-label';
      draftLabel.textContent = 'Your draft';
      const draftEl = document.createElement('div');
      draftEl.className = 'cv-tooltip-draft-text';
      draftEl.textContent = draftText.length > DRAFT_PREVIEW_MAX
        ? `${draftText.slice(0, DRAFT_PREVIEW_MAX).trimEnd()}…`
        : draftText;
      rewriteContainer.append(draftLabel, draftEl);
    }
    const rewriteLabel = document.createElement('span');
    rewriteLabel.className = 'cv-tooltip-rewrite-label';
    rewriteLabel.textContent = 'Suggested rewrite';
    const rewriteText = document.createElement('div');
    rewriteText.className = 'cv-tooltip-rewrite-text';
    rewriteText.textContent = rewrite;
    const actionsRow = document.createElement('div');
    actionsRow.className = 'cv-tooltip-actions';
    const applyBtn = document.createElement('button');
    applyBtn.className = 'cv-tooltip-apply';
    applyBtn.textContent = 'Use this rewrite';
    const keepBtn = document.createElement('button');
    keepBtn.className = 'cv-tooltip-copy cv-tooltip-keep';
    keepBtn.type = 'button';
    keepBtn.textContent = 'Keep mine';
    const copyBtn = document.createElement('button');
    copyBtn.className = 'cv-tooltip-copy';
    copyBtn.textContent = 'Copy';
    actionsRow.append(applyBtn, keepBtn, copyBtn);
    rewriteContainer.append(rewriteLabel, rewriteText, actionsRow);
    tooltip.appendChild(rewriteContainer);

    applyBtn.addEventListener('click', e => {
      e.stopPropagation();
      onApplyRewrite?.(rewrite);
    });

    keepBtn.addEventListener('click', e => {
      e.stopPropagation();
      hideTooltip(tooltip);
    });

    copyBtn.addEventListener('click', e => {
      e.stopPropagation();
      navigator.clipboard.writeText(rewrite).then(() => {
        copyBtn.textContent = 'Copied';
        setTimeout(() => { copyBtn.textContent = 'Copy'; }, 2000);
      }).catch(() => {});
    });
  }

  if (!isFirefoxMLContext() && onRewrite) {
    tooltip.appendChild(buildTooltipTools(onRewrite));
  }

  if (undoText) {
    tooltip.appendChild(buildUndoRow(onUndo));
  }

  if (showRatePrompt) {
    const rateRow = document.createElement('div');
    rateRow.className = 'cv-tooltip-rate';
    const rateLabel = document.createElement('span');
    rateLabel.textContent = 'Is Comment Vibe helping?';
    const rateActions = document.createElement('span');
    const rateButton = document.createElement('button');
    rateButton.className = 'cv-tooltip-copy';
    rateButton.type = 'button';
    rateButton.textContent = 'Rate it ★';
    const laterButton = document.createElement('button');
    laterButton.className = 'cv-tooltip-copy';
    laterButton.type = 'button';
    laterButton.textContent = 'Not now';
    rateButton.addEventListener('click', e => {
      e.stopPropagation();
      window.open(storeUrl(), '_blank', 'noopener');
      markRatePromptDone();
      actions.onRatePromptDone?.();
    });
    laterButton.addEventListener('click', e => {
      e.stopPropagation();
      markRatePromptDone();
      actions.onRatePromptDone?.();
    });
    rateActions.append(rateButton, laterButton);
    rateRow.append(rateLabel, rateActions);
    tooltip.appendChild(rateRow);
  }

  if (onHideSite) {
    tooltip.appendChild(buildTooltipFooter(
      result.engine === 'jev'
        ? `Tone by ${result.providerLabel || 'Jev'} (cloud) · writing on-device`
        : 'Private, on-device guidance',
      onHideSite,
    ));
  }
}

// After the user applies a rewrite the new text is deliberately not re-checked
// — they just approved this version. Editing the text or pressing Refresh
// resumes normal analysis.
function renderApplied(badge, tooltip, actions = {}) {
  const { onRefresh, onHideSite, onRewrite, onUndo, undoText } = actions;

  badge.className = 'cv-badge cv-badge--applied';
  const badgeEmoji = document.createElement('span');
  badgeEmoji.textContent = '✓ ';
  const badgeLabel = document.createElement('span');
  badgeLabel.textContent = 'Rewritten';
  badge.replaceChildren(badgeEmoji, badgeLabel);
  badge.setAttribute('aria-label', 'Rewrite applied, not re-checked');
  sp(badge, 'display', 'inline-flex');
  sp(badge, 'background', '#f4f6fa');
  sp(badge, 'color', '#3d4760');
  sp(badge, 'border', '1px solid #dfe4ee');

  tooltip.className = 'cv-tooltip cv-tooltip--applied';
  tooltip.replaceChildren(
    buildTooltipHeader({ emoji: '✓', kicker: 'Comment Vibe', title: 'Rewrite applied', hasControls: true, onRefresh, tooltip }),
  );

  const body = document.createElement('p');
  body.className = 'cv-tooltip-note';
  body.textContent = "Not re-checked — you've already seen this version. Edit the text or press Refresh to check the tone again.";
  tooltip.appendChild(body);

  if (!isFirefoxMLContext() && onRewrite) {
    tooltip.appendChild(buildTooltipTools(onRewrite));
  }

  if (undoText) {
    tooltip.appendChild(buildUndoRow(onUndo));
  }

  if (onHideSite) {
    tooltip.appendChild(buildTooltipFooter('Private, on-device guidance', onHideSite));
  }
}

function buildDraftChips(onDraft) {
  const tools = document.createElement('div');
  tools.className = 'cv-tooltip-tools cv-tooltip-draft-tools';
  const toolsLabel = document.createElement('span');
  toolsLabel.className = 'cv-tooltip-tools-label';
  toolsLabel.textContent = 'Pick a reply style';
  const chips = document.createElement('div');
  chips.className = 'cv-tooltip-chips';
  for (const [mode, cfg] of Object.entries(DRAFT_MODES)) {
    const chip = document.createElement('button');
    chip.className = 'cv-tooltip-chip';
    chip.type = 'button';
    chip.dataset.draftMode = mode;
    chip.textContent = cfg.label;
    chip.addEventListener('click', e => {
      e.stopPropagation();
      onDraft(mode, chip, chips);
    });
    chips.appendChild(chip);
  }
  tools.append(toolsLabel, chips);
  return tools;
}

function renderDraftTooltip(tooltip, postText, { onDraft, onHideSite } = {}) {
  tooltip.className = 'cv-tooltip cv-tooltip--draft';
  tooltip.replaceChildren();
  tooltip.appendChild(buildTooltipHeader({
    emoji: '✦',
    kicker: 'Comment Vibe · On-device AI',
    title: 'Draft a reply',
    tooltip,
  }));
  const snippet = document.createElement('p');
  snippet.className = 'cv-tooltip-draft-context';
  snippet.textContent = postText.length > DRAFT_POST_PREVIEW_MAX
    ? `“${postText.slice(0, DRAFT_POST_PREVIEW_MAX - 1)}…”`
    : `“${postText}”`;
  tooltip.appendChild(snippet);
  tooltip.appendChild(buildDraftChips(onDraft));
  tooltip.appendChild(buildTooltipFooter('On-device AI · never posts for you', onHideSite));
}

function renderNotice(badge, tooltip, {
  emoji, label, body, linkText, linkHref,
  onHideSite,
}) {
  badge.className = 'cv-badge cv-badge--notice';
  badge.replaceChildren();
  const badgeEmoji = document.createElement('span');
  badgeEmoji.textContent = emoji;
  const badgeLabel = document.createElement('span');
  badgeLabel.textContent = label;
  badge.append(badgeEmoji, badgeLabel);
  badge.setAttribute('aria-label', `${label}. Activate for details.`);
  sp(badge, 'display', 'inline-flex');
  sp(badge, 'background', '#f4f6fa');
  sp(badge, 'color', '#566178');
  sp(badge, 'border', '1px solid #e1e5ed');

  tooltip.className = 'cv-tooltip cv-tooltip--notice';
  tooltip.replaceChildren(
    buildTooltipHeader({ emoji, hideSignal: false, kicker: 'Comment Vibe', title: label, tooltip }),
  );
  const bodyEl = document.createElement('p');
  bodyEl.className = 'cv-tooltip-note';
  bodyEl.textContent = body;
  tooltip.appendChild(bodyEl);
  if (linkText && linkHref) {
    const link = document.createElement('a');
    link.className = 'cv-tooltip-link';
    link.href = linkHref;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = linkText;
    tooltip.appendChild(link);
  }
  if (onHideSite) {
    tooltip.appendChild(buildTooltipFooter('Private, on-device guidance', onHideSite));
  }
}

// ── Input tracking ────────────────────────────────────────────────────────────

const tracked = new WeakMap();

// Rich-text editors normalize whitespace differently from the rewrite text we
// applied (e.g. spaces → NBSP), so "is this still the applied rewrite?" is
// compared on whitespace-collapsed forms.
function normalizeAppliedText(text) {
  return String(text ?? '').replace(AI_WATERMARK_CHARS, '').trim().replace(/\s+/g, ' ');
}

function getText(el) {
  return (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')
    ? el.value
    : (el.innerText || el.textContent || '');
}

// Replacing the user's text needs care: React-controlled fields ignore a plain
// `el.value =` assignment (the native setter must be invoked), and rich-text
// editors like Quill/Draft only keep their internal model in sync when the
// insertion goes through execCommand's real input pipeline.
function applyViaExecCommand(el, text) {
  try {
    const doc = el.ownerDocument;
    if (!doc?.execCommand) return false;
    el.focus?.();
    const selection = doc.getSelection?.();
    const range = doc.createRange?.();
    if (selection && range) {
      range.selectNodeContents(el);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    return doc.execCommand('insertText', false, text) === true;
  } catch {
    return false;
  }
}

function applyRewrite(el, text) {
  if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
    const proto = el.tagName === 'TEXTAREA'
      ? globalThis.HTMLTextAreaElement?.prototype
      : globalThis.HTMLInputElement?.prototype;
    const setter = proto ? Object.getOwnPropertyDescriptor(proto, 'value')?.set : null;
    if (setter) setter.call(el, text); else el.value = text;
  } else if (!applyViaExecCommand(el, text)) {
    el.textContent = text;
  }
  // The synthetic input event re-triggers our own onInput — with appliedText
  // set it lands on the "rewrite applied" state instead of a fresh analysis.
  el.dispatchEvent?.(new Event('input', { bubbles: true }));
  el.focus?.();
}

function invalidateRequest(state) {
  if (state.debounceTimer !== null) clearTimeout(state.debounceTimer);
  state.debounceTimer = null;
  state.abortController?.abort();
  state.abortController = null;
  return ++state.requestId;
}

function beginInputChange(state, text, force = false) {
  if (!force && text === state.lastText) return null;
  const requestId = invalidateRequest(state);
  state.rewriteAbort?.abort();
  state.rewriteAbort = null;
  state.draftAbort?.abort();
  state.draftAbort = null;
  state.rewrites?.clear();
  state.lastText = text;
  return requestId;
}

function isCurrentRequest(state, requestId) {
  return requestId === state.requestId;
}

function attachToInput(el) {
  if (tracked.has(el)) return;

  let runNow;
  let openDraftUI;
  const { badge, tooltip } = createUI({
    onIdleActivate: () => runNow?.(),
    onDraftActivate: () => openDraftUI?.(),
  });
  const state = {
    badge, tooltip, debounceTimer: null, abortController: null, rewriteAbort: null, draftAbort: null,
    lastText: '', lastLang: null, lastResult: null, rewrites: new Map(),
    actionPanelSource: null, undoText: null, applying: false, openOnResult: false,
    appliedText: null, requestId: 0, skipCacheOnce: false,
  };
  tracked.set(el, state);
  liveStates.add(state);

  // Keep an open writing-tool result panel across re-renders, but only while
  // it still describes the current text.
  const restoreActionPanel = (panel, activeMode) => {
    if (!panel || state.actionPanelSource !== state.lastText) return;
    const tools = tooltip.querySelector('.cv-tooltip-tools');
    if (!tools) return;
    tools.parentNode.insertBefore(panel, tools.nextSibling);
    const activeChip = activeMode
      ? tooltip.querySelector(`.cv-tooltip-chip[data-mode="${activeMode}"]`)
      : null;
    if (activeChip) activeChip.classList.add('cv-tooltip-chip--active');
    if (state.rewriteAbort) {
      tooltip.querySelectorAll('.cv-tooltip-chip').forEach(button => { button.disabled = true; });
    }
  };

  const render = result => {
    const panel = tooltip.querySelector('.cv-tooltip-action-rewrite');
    const activeMode = tooltip.querySelector('.cv-tooltip-chip--active')?.dataset.mode;
    renderBadge(badge, tooltip, result, {
      ...ui,
      undoText: state.undoText,
      showRatePrompt: shouldShowRatePrompt(rewriteCount, ratePromptState),
      draftText: state.lastText,
    });
    restoreActionPanel(panel, activeMode);
    placeTooltip(tooltip, badge);
  };

  const renderAppliedState = () => {
    const panel = tooltip.querySelector('.cv-tooltip-action-rewrite');
    const activeMode = tooltip.querySelector('.cv-tooltip-chip--active')?.dataset.mode;
    renderApplied(badge, tooltip, { ...ui, undoText: state.undoText });
    restoreActionPanel(panel, activeMode);
    placeTooltip(tooltip, badge);
  };

  const renderActionRewrite = (mode, chip, chips) => {
    state.rewriteAbort?.abort();
    const source = state.lastText;
    state.actionPanelSource = source;
    chips.querySelectorAll('.cv-tooltip-chip').forEach(button => {
      button.disabled = true;
      button.classList.toggle('cv-tooltip-chip--active', button === chip);
    });
    tooltip.querySelector('.cv-tooltip-action-rewrite')?.remove();
    const panel = document.createElement('div');
    panel.className = 'cv-tooltip-rewrite cv-tooltip-action-rewrite';
    const label = document.createElement('span');
    label.className = 'cv-tooltip-rewrite-label';
    label.textContent = REWRITE_MODES[mode].resultLabel;
    const pending = document.createElement('div');
    pending.className = 'cv-tooltip-rewrite-text';
    pending.innerHTML = '<span class="cv-spinner"></span> Writing…';
    panel.append(label, pending);
    tooltip.appendChild(panel);
    placeTooltip(tooltip, badge);

    const controller = new AbortController();
    state.rewriteAbort = controller;
    const timer = setTimeout(() => controller.abort(), ANALYSIS_TIMEOUT_MS);
    const cached = state.rewrites.get(mode);
    const finish = () => {
      clearTimeout(timer);
      if (state.rewriteAbort !== controller) return;
      state.rewriteAbort = null;
      tooltip.querySelectorAll('.cv-tooltip-chip').forEach(button => { button.disabled = false; });
    };
    const showResult = text => {
      pending.replaceChildren();
      if (!text || text.trim() === source.trim()) {
        pending.textContent = 'Already looks good.';
        return;
      }
      pending.textContent = text;
      const actionsRow = document.createElement('div');
      actionsRow.className = 'cv-tooltip-actions';
      const applyBtn = document.createElement('button');
      applyBtn.className = 'cv-tooltip-apply';
      applyBtn.type = 'button';
      applyBtn.textContent = 'Use this';
      const copyBtn = document.createElement('button');
      copyBtn.className = 'cv-tooltip-copy';
      copyBtn.type = 'button';
      copyBtn.textContent = 'Copy';
      actionsRow.append(applyBtn, copyBtn);
      panel.appendChild(actionsRow);
      applyBtn.addEventListener('click', e => {
        e.stopPropagation();
        ui.onApplyRewrite(text);
      });
      copyBtn.addEventListener('click', e => {
        e.stopPropagation();
        navigator.clipboard.writeText(text).then(() => {
          copyBtn.textContent = 'Copied';
          setTimeout(() => { copyBtn.textContent = 'Copy'; }, 2000);
        }).catch(() => {});
      });
    };
    if (cached !== undefined) {
      showResult(cached);
      finish();
      placeTooltip(tooltip, badge);
      return;
    }
    rewriteText(source, mode, state.lastLang, controller.signal).then(text => {
      if (controller.signal.aborted || state.lastText !== source) return;
      state.rewrites.set(mode, text);
      showResult(text);
    }).catch(error => {
      if (error?.name === 'AbortError' || controller.signal.aborted) return;
      pending.textContent = error?.message === 'unavailable' || error?.message === 'Chrome AI not found'
        ? REWRITE_LOCAL_AI_NOTE
        : 'Couldn’t rewrite — try again.';
    }).finally(() => {
      finish();
      placeTooltip(tooltip, badge);
    });
  };

  const ui = {
    onRefresh: () => {
      state.appliedText = null;
      state.skipCacheOnce = true;
      state.rewrites.clear();
      state.rewriteAbort?.abort();
      onInput({ force: true });
    },
    onRewrite: renderActionRewrite,
    onApplyRewrite: text => {
      state.undoText = getText(el);
      // Mark before the synthetic input event lands: the applied text is not
      // re-checked until the user edits it or presses Refresh.
      state.appliedText = normalizeAppliedText(text);
      state.applying = true;
      try {
        applyRewrite(el, text);
        recordRewriteApply();
      } finally {
        state.applying = false;
      }
    },
    onUndo: () => {
      if (!state.undoText) return;
      state.appliedText = null;
      state.applying = true;
      try {
        applyRewrite(el, state.undoText);
      } finally {
        state.applying = false;
      }
      state.undoText = null;
      if (state.lastResult) render(state.lastResult);
    },
    onRatePromptDone: () => { if (state.lastResult) render(state.lastResult); },
    onHideSite: () => disableSite(location.hostname),
  };

  const showDraftBadge = () => {
    if (siteDisabled() || !hasLocalPromptApi() || isFirefoxMLContext()) return false;
    if (!extractPostContext(el)) return false;
    badge.className = 'cv-badge cv-badge--draft';
    badge.replaceChildren();
    const icon = document.createElement('span');
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = '✦';
    const label = document.createElement('span');
    label.textContent = 'Draft reply';
    badge.append(icon, label);
    badge.setAttribute('aria-label', 'Draft a reply with on-device AI');
    sp(badge, 'display', 'inline-flex');
    sp(badge, 'background', '#f5f4fe');
    sp(badge, 'color', '#4b45b8');
    sp(badge, 'border', '1px solid #d7d5f7');
    placeBadge(badge, el);
    return true;
  };

  const runDraftMode = (postText, mode, chip, chips) => {
    state.draftAbort?.abort();
    chips.querySelectorAll('.cv-tooltip-chip').forEach(button => {
      button.disabled = true;
      button.classList.toggle('cv-tooltip-chip--active', button === chip);
    });
    tooltip.querySelector('.cv-tooltip-draft-result')?.remove();
    const panel = document.createElement('div');
    panel.className = 'cv-tooltip-rewrite cv-tooltip-draft-result';
    const label = document.createElement('span');
    label.className = 'cv-tooltip-rewrite-label';
    label.textContent = DRAFT_MODES[mode].resultLabel;
    const pending = document.createElement('div');
    pending.className = 'cv-tooltip-rewrite-text';
    pending.innerHTML = '<span class="cv-spinner"></span> Drafting…';
    panel.append(label, pending);
    const footer = tooltip.querySelector('.cv-tooltip-footer');
    if (footer) tooltip.insertBefore(panel, footer); else tooltip.appendChild(panel);
    placeTooltip(tooltip, badge);

    const controller = new AbortController();
    state.draftAbort = controller;
    let timer = null;
    let timedOut = false;
    const finish = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      if (state.draftAbort !== controller) return;
      state.draftAbort = null;
      chips.querySelectorAll('.cv-tooltip-chip').forEach(button => { button.disabled = false; });
    };
    const localModelStatus = async () => {
      if (typeof LanguageModel !== 'undefined') {
        const avail = await availabilityWithTimeout(LanguageModel.availability());
        if (avail === 'unavailable') return 'unavailable';
        return avail === 'available' ? 'available' : 'downloading';
      }
      if (typeof window !== 'undefined' && window.ai?.languageModel) {
        const { available } = await window.ai.languageModel.capabilities();
        if (available === 'no') return 'unavailable';
        return available === 'readily' ? 'available' : 'downloading';
      }
      return 'unavailable';
    };

    localModelStatus().then(status => {
      if (controller.signal.aborted) return null;
      if (status === 'unavailable') throw new Error('unavailable');
      if (status !== 'available') {
        pending.innerHTML = '<span class="cv-spinner"></span> Preparing on-device AI model (one-time download)…';
        placeTooltip(tooltip, badge);
      }
      const timeoutMs = status === 'available' ? ANALYSIS_TIMEOUT_MS : MODEL_DOWNLOAD_TIMEOUT_MS;
      timer = setTimeout(() => {
        timedOut = true;
        draftSessionCreation = null;
        controller.abort();
        pending.replaceChildren();
        pending.textContent = 'Timed out — try again.';
        finish();
        placeTooltip(tooltip, badge);
      }, timeoutMs);
      return detectLanguage(postText).then(lang => {
        if (controller.signal.aborted) return '';
        return draftReply(postText, mode, lang, controller.signal);
      });
    }).then(text => {
      if (controller.signal.aborted || text === null) return;
      pending.replaceChildren();
      if (!text) {
        pending.textContent = 'Couldn’t draft a reply — try again.';
        return;
      }
      pending.textContent = text;
      const actionsRow = document.createElement('div');
      actionsRow.className = 'cv-tooltip-actions';
      const applyBtn = document.createElement('button');
      applyBtn.className = 'cv-tooltip-apply';
      applyBtn.type = 'button';
      applyBtn.textContent = 'Use this';
      const retryBtn = document.createElement('button');
      retryBtn.className = 'cv-tooltip-copy';
      retryBtn.type = 'button';
      retryBtn.textContent = 'Try again';
      const copyBtn = document.createElement('button');
      copyBtn.className = 'cv-tooltip-copy';
      copyBtn.type = 'button';
      copyBtn.textContent = 'Copy';
      actionsRow.append(applyBtn, retryBtn, copyBtn);
      panel.appendChild(actionsRow);
      applyBtn.addEventListener('click', e => {
        e.stopPropagation();
        dismissTooltip(tooltip);
        ui.onApplyRewrite(text);
        el.focus?.();
      });
      retryBtn.addEventListener('click', e => {
        e.stopPropagation();
        runDraftMode(postText, mode, chip, chips);
      });
      copyBtn.addEventListener('click', e => {
        e.stopPropagation();
        navigator.clipboard.writeText(text).then(() => {
          copyBtn.textContent = 'Copied';
          setTimeout(() => { copyBtn.textContent = 'Copy'; }, 2000);
        }).catch(() => {});
      });
    }).catch(error => {
      if (timedOut) return;
      if (error?.name === 'AbortError' || controller.signal.aborted) return;
      pending.replaceChildren();
      pending.textContent = error?.message === 'unavailable' || error?.message === 'Chrome AI not found'
        ? REWRITE_LOCAL_AI_NOTE
        : 'Couldn’t draft a reply — try again.';
    }).finally(() => {
      finish();
      placeTooltip(tooltip, badge);
    });
  };

  openDraftUI = () => {
    if (activeTooltip && activeTooltip !== tooltip) dismissActiveTooltip();
    if (isVisible(tooltip) && tooltip.classList.contains('cv-tooltip--draft')) {
      dismissTooltip(tooltip);
      return;
    }
    const postText = extractPostContext(el);
    if (!postText) return;
    renderDraftTooltip(tooltip, postText, {
      onDraft: (mode, chip, chips) => runDraftMode(postText, mode, chip, chips),
      onHideSite: ui.onHideSite,
    });
    showTooltip(tooltip, badge);
    activeTooltip = tooltip;
  };

  const onInput = (options = {}) => {
    if (typeof options === 'boolean') options = { force: options };
    const { force = false, immediate = false, manualOnly = false, openTooltip = false } = options;
    if (siteDisabled()) return;
    const text = getText(el).trim();
    const forceRefresh = state.skipCacheOnce;
    state.skipCacheOnce = false;
    if (state.appliedText !== null) {
      if (!force && !forceRefresh && normalizeAppliedText(text) === state.appliedText) {
        // The applied rewrite itself must not be re-checked — the user already
        // saw this version. Still cancel any pending pass and keep the field's
        // bookkeeping in sync, exactly like a normal input change would.
        invalidateRequest(state);
        state.rewriteAbort?.abort();
        state.rewriteAbort = null;
        state.rewrites.clear();
        state.lastText = text;
        renderAppliedState();
        placeBadge(badge, el);
        return;
      }
      state.appliedText = null;
    }
    const requestId = beginInputChange(state, text, force || forceRefresh);
    if (requestId === null) return;
    state.openOnResult = openTooltip ? requestId : null;
    if (!state.applying) state.undoText = null;
    if (text.length < MIN_LENGTH) {
      if (text.length === 0 && document.activeElement === el && showDraftBadge()) {
        if (!tooltip.classList.contains('cv-tooltip--draft')) dismissTooltip(tooltip);
        return;
      }
      sp(badge, 'display', 'none');
      dismissTooltip(tooltip);
      return;
    }
    if (effectiveMode() === 'manual' && (!force || manualOnly)) {
      if (!state.applying) {
        state.lastResult = null;
        dismissTooltip(tooltip);
      }
      badge.className = 'cv-badge cv-badge--idle';
      badge.replaceChildren();
      const idleIcon = document.createElement('span');
      idleIcon.textContent = '✎';
      const idleLabel = document.createElement('span');
      idleLabel.textContent = 'Check tone';
      badge.append(idleIcon, idleLabel);
      badge.setAttribute('aria-label', 'Check tone and improve this text');
      sp(badge, 'display', 'inline-flex');
      sp(badge, 'background', '#f4f6fa');
      sp(badge, 'color', '#566178');
      sp(badge, 'border', '1px solid #e1e5ed');
      placeBadge(badge, el);
      return;
    }

    const abortController = new AbortController();
    state.abortController = abortController;
    if (state.lastResult) showUpdating(badge); else showAnalyzing(badge);
    placeBadge(badge, el);

    state.debounceTimer = setTimeout(async () => {
      state.debounceTimer = null;
      const modelStatus = await getModelStatus();
      if (!isCurrentRequest(state, requestId)) return;
      if (modelStatus === 'unavailable') {
        if (!unavailableNoticed) {
          unavailableNoticed = true;
          renderNotice(badge, tooltip, {
            emoji: '⚠️',
            label: 'AI not ready',
            body: isEdgeBrowser()
              ? "Edge's on-device AI is still a preview and isn't turned on in this browser. Open the Comment Vibe popup from the toolbar for setup steps — it needs the Prompt API flag in edge://flags and supported hardware — or turn on Fast tone check in the cloud there."
              : "Chrome's on-device AI (Gemini Nano) isn't available in this browser yet. Open the Comment Vibe popup from the toolbar for setup steps — it needs Chrome 138+ on a desktop with about 22 GB of free disk space, and On-device AI turned on in chrome://settings/ai.",
            linkText: 'Setup guide',
            linkHref: 'https://dzienko.dev/comment-vibe/#browsers',
            onHideSite: ui.onHideSite,
          });
          placeBadge(badge, el);
        } else {
          sp(badge, 'display', 'none');
        }
        return;
      }
      // Re-use a recent result for identical text instead of re-running the model.
      const cached = !forceRefresh && getCachedResult(text);
      if (cached) {
        state.lastResult = cached;
        state.lastLang = cached.lang || null;
        render(cached);
        placeBadge(badge, el);
        if (state.openOnResult === requestId) {
          showTooltip(tooltip, badge);
          activeTooltip = tooltip;
          state.openOnResult = null;
        }
        return;
      }
      // A stalled model call (e.g. a slow safety-classification pass) must not
      // leave the badge reading "Analyzing…" forever with no further input to
      // cancel it. A model that's still downloading legitimately needs much
      // longer, so it gets its own honest badge state and a longer bound.
      if (modelStatus !== 'available') {
        showModelDownloading(badge);
        renderNotice(badge, tooltip, {
          emoji: '⏳',
          label: 'Preparing AI model',
          body: isEdgeBrowser()
            ? 'Edge is downloading its on-device language model once (a few GB). Keep the browser open — Comment Vibe starts working automatically when it finishes. Progress is shown in the Comment Vibe popup.'
            : 'Chrome is downloading the Gemini Nano model once (a few GB). Keep the browser open — Comment Vibe starts working automatically when it finishes. Progress is shown in the Comment Vibe popup.',
          onHideSite: ui.onHideSite,
        });
        placeBadge(badge, el);
      }
      // Firefox's first post-enable analysis blocks on a silent model download
      // (the background owns that lifecycle and reports no progress in-page).
      // If it's still running after a few seconds, say so instead of spinning.
      const slowTimer = isFirefoxMLContext()
        ? setTimeout(() => {
            if (isCurrentRequest(state, requestId)) {
              showModelDownloading(badge);
              placeBadge(badge, el);
            }
          }, FIREFOX_SLOW_MS)
        : null;
      const giveUpTimer = setTimeout(() => {
        abortController.abort();
        if (isCurrentRequest(state, requestId)) sp(badge, 'display', 'none');
      }, modelStatus === 'available' ? ANALYSIS_TIMEOUT_MS : MODEL_DOWNLOAD_TIMEOUT_MS);
      // An invalidated request (new input, cleanup, site disabled) aborts this
      // controller. Its timers must not outlive it, even when the model call
      // itself never settles (e.g. a create() stuck on a stalled download).
      abortController.signal.addEventListener('abort', () => {
        clearTimeout(slowTimer);
        clearTimeout(giveUpTimer);
      }, { once: true });
      try {
        const onEarlySentiment = sentiment => {
          if (!isCurrentRequest(state, requestId)) return;
          state.lastResult = {
            sentiment,
            emoji:   EMOJI_FOR[sentiment],
            label:   LABEL_FOR[sentiment],
            reason:  '…',
            rewrite: null,
          };
          render(state.lastResult);
          placeBadge(badge, el);
        };
        const [result, lang] = await Promise.all([
          analyzeText(text, onEarlySentiment, abortController.signal),
          detectLanguage(text),
        ]);
        if (!isCurrentRequest(state, requestId)) return;
        const localized = await localizeResult(result, lang);
        if (!isCurrentRequest(state, requestId)) return;
        setCachedResult(text, localized);
        state.lastResult = localized;
        state.lastLang = lang;
        render(localized);
        if (state.openOnResult === requestId) {
          showTooltip(tooltip, badge);
          activeTooltip = tooltip;
          state.openOnResult = null;
        }
      } catch (error) {
        if (error?.name !== 'AbortError' && isCurrentRequest(state, requestId)) {
          if (error?.jevError) {
            renderNotice(badge, tooltip, {
              emoji: '⚠️',
              label: 'Fast mode failed',
              body: `Fast mode couldn't check this comment (${error.jevError.message || 'request failed'}), and on-device AI isn't available to take over. Check your API key in the Comment Vibe popup, or turn Fast mode off.`,
              onHideSite: ui.onHideSite,
            });
            placeBadge(badge, el);
          } else {
            sp(badge, 'display', 'none');
          }
        }
      } finally {
        clearTimeout(slowTimer);
        clearTimeout(giveUpTimer);
        if (state.abortController === abortController) state.abortController = null;
      }
      if (isCurrentRequest(state, requestId)) placeBadge(badge, el);
    }, immediate ? 0 : DEBOUNCE_MS);
  };
  runNow = () => onInput({ force: true, immediate: true, openTooltip: true });

  const onFocus = () => {
    if (siteDisabled()) return;
    // Pre-warm the model as soon as the user focuses a comment field — this is
    // the moment their intent to use the AI feature is clear, so we can load
    // the session in the background instead of waiting for the first keystroke.
    if (!isFirefoxMLContext() && !jevEnabled) getSession().catch(() => {});
    if (state.lastText.length >= MIN_LENGTH) {
      placeBadge(badge, el);
      sp(badge, 'display', 'inline-flex');
    } else if (state.lastText.length === 0) {
      showDraftBadge();
    }
  };

  const onBlur = () => {
    setTimeout(() => {
      if (!isVisible(tooltip)) sp(badge, 'display', 'none');
    }, 250);
  };

  const reposition = () => {
    if (isVisible(badge)) {
      placeBadge(badge, el);
      if (isVisible(tooltip)) placeTooltip(tooltip, badge);
    }
  };

  const onInputEvent = () => onInput();
  el.addEventListener('input',  onInputEvent);
  el.addEventListener('keyup',  onInputEvent);
  state.onInput = onInput;
  state.onSettingsChange = () => onInput({
    force: true,
    immediate: true,
    manualOnly: effectiveMode() === 'manual',
  });
  el.addEventListener('focus',  onFocus);
  el.addEventListener('blur',   onBlur);
  if (typeof document !== 'undefined' && document.activeElement === el && getText(el).trim().length === 0) {
    showDraftBadge();
  }
  const onShortcut = e => {
    if (e.altKey && e.shiftKey && e.code === 'KeyC') {
      e.preventDefault();
      runNow();
    }
  };
  el.addEventListener('keydown', onShortcut);
  // capture: true — scroll events don't bubble, so this is the only way to
  // follow scrolling inside nested containers (modals, feeds)
  window.addEventListener('scroll', reposition, { passive: true, capture: true });
  window.addEventListener('resize', reposition, { passive: true });

  // follow the input when it grows while typing multi-line text
  const resizeObserver = new ResizeObserver(reposition);
  resizeObserver.observe(el);

  state.cleanup = () => {
    invalidateRequest(state);
    state.rewriteAbort?.abort();
    state.rewriteAbort = null;
    state.draftAbort?.abort();
    state.draftAbort = null;
    if (activeTooltip === tooltip) activeTooltip = null;
    badge.remove();
    tooltip.remove();
    resizeObserver.disconnect();
    liveStates.delete(state);
    el.removeEventListener('input',  onInputEvent);
    el.removeEventListener('keyup',  onInputEvent);
    el.removeEventListener('focus',  onFocus);
    el.removeEventListener('blur',   onBlur);
    el.removeEventListener('keydown', onShortcut);
    window.removeEventListener('scroll', reposition, { capture: true });
    window.removeEventListener('resize', reposition);
  };
}

// ── Page scanning ─────────────────────────────────────────────────────────────

function matchesInputSelector(el) {
  return SELECTORS.some(selector => el.matches(selector));
}

function forEachInputCandidate(root, callback) {
  if (matchesInputSelector(root)) callback(root);
  for (const selector of SELECTORS) root.querySelectorAll(selector).forEach(callback);
}

function attachCandidate(el) {
  if (el.closest('.cv-tooltip') || el.classList.contains('cv-badge')) return;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return;
  attachToInput(el);
}

// Safety net for fields the scans miss: an input that was hidden (zero-size)
// when it was inserted, or that only became editable later through an
// attribute change, is never re-scanned by the childList observer. Focusing a
// field is the clearest signal it is in use, so attach on demand.
function attachOnFocus(event) {
  const el = event?.target;
  if (!el || el.nodeType !== 1 || tracked.has(el)) return;
  if (matchesInputSelector(el)) attachCandidate(el);
}

function scanSubtree(root) {
  forEachInputCandidate(root, attachCandidate);
}

function scanPage() {
  for (const selector of SELECTORS) document.querySelectorAll(selector).forEach(attachCandidate);
}

function isCleanupEligible(el) {
  return !el.isConnected;
}

function cleanupSubtree(root) {
  forEachInputCandidate(root, el => {
    const state = tracked.get(el);
    if (!state || !isCleanupEligible(el)) return;
    state.cleanup?.();
    tracked.delete(el);
  });
}

function watchDOM() {
  document.addEventListener('click', dismissActiveTooltip);
  document.addEventListener('focusin', attachOnFocus, true);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') dismissActiveTooltip();
  });
  new MutationObserver(mutations => {
    mutations.forEach(mutation => {
      mutation.addedNodes.forEach(node => {
        if (node.nodeType === 1) scanSubtree(node);
      });
    });
    mutations.forEach(mutation => {
      mutation.removedNodes.forEach(node => {
        if (node.nodeType === 1) cleanupSubtree(node);
      });
    });
  }).observe(document.body, { childList: true, subtree: true });
}

// ── Init ──────────────────────────────────────────────────────────────────────

let trackingStarted = false;

async function startTracking() {
  if (trackingStarted) return;
  trackingStarted = true;
  await loadSettings();
  watchSettings();
  scanPage();
  watchDOM();
}

async function init() {
  // Fast mode works without any on-device model, so a page that started
  // dormant wakes up as soon as the user turns it on in the popup.
  onJevEnabled = startTracking;
  await loadJevSetting();
  watchJevSetting();
  const hasChromeAI = typeof LanguageModel !== 'undefined' || !!window.ai?.languageModel;
  if (hasChromeAI || jevEnabled) {
    if (isFirefoxMLContext()) initFirefox();
    startTracking();
    return;
  }
  if (isFirefoxMLContext()) {
    initFirefox();
    return;
  }
  console.warn('[CommentVibe] Chrome built-in AI not available. Turn on On-device AI in chrome://settings/ai, or on Chrome 127–137 enable the Prompt API in chrome://flags');
}

// trialML is an optional permission, so the background may report the AI as
// unavailable until the user enables it from the popup. Stay dormant and wait
// for the background's cv-ml-ready broadcast instead of giving up.
function initFirefox() {
  browser.runtime.onMessage.addListener(message => {
    if (message?.type === 'cv-ml-ready') startTracking();
  });
  browser.runtime.sendMessage({ type: 'cv-status' })
    .then(status => { if (status?.available) startTracking(); })
    .catch(() => {});
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    EDGE_AI_WATERMARK,
    normalizeAppliedText,
    analyzeText,
    analyzeViaBackground,
    analyzeViaDecisions,
    analyzeViaJev,
    applyJevSetting,
    applySettings,
    applyRewrite,
    attachOnFocus,
    attachToInput,
    applyViaExecCommand,
    beginInputChange,
    buildDraftMessages,
    buildMessages,
    buildRewriteMessages,
    buildTooltipTools,
    cacheKey,
    cleanRewriteOutput,
    cleanResultCache,
    constructDraftSession,
    constructSession,
    DECISION_SCHEMA,
    DRAFT_MODES,
    draftReply,
    effectiveMode,
    expireReusableSession,
    extractEarlySentiment,
    extractPostContext,
    FEW_SHOT,
    getCachedResult,
    getModelStatus,
    getSession,
    handleJevStorageChange,
    hostDisabled,
    invalidateRequest,
    isCleanupEligible,
    isCurrentRequest,
    isChromeBuild,
    isDraftHost,
    isEdgeBrowser,
    isFirefoxMLContext,
    jevAutoHost,
    normalize,
    normalizeDetectedLanguage,
    normalizeHost,
    parseAnalysisResponse,
    parseDecision,
    parseResponse,
    resetSessionState,
    rewriteText,
    REWRITE_MODES,
    RESPONSE_SCHEMA,
    RESULT_CACHE_MAX,
    RESULT_CACHE_TTL,
    shouldShowRatePrompt,
    analysisModeFrom,
    tracked,
    RATE_AFTER_APPLIES,
    setCachedResult,
    streamPrompt,
  };
}
