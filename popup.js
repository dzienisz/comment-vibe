'use strict';

const LANG_OPTS = {
  expectedInputs:  [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

const AVAILABILITY_TIMEOUT_MS = 5000;

function availabilityWithTimeout(promise, onTimeout) {
  let timer;
  const timeout = new Promise(resolve => {
    timer = setTimeout(() => {
      onTimeout?.();
      resolve('unavailable');
    }, AVAILABILITY_TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function storeUrl() {
  return navigator.userAgent.includes('Firefox')
    ? 'https://addons.mozilla.org/firefox/addon/comment-vibe-on-device-check/reviews/'
    : 'https://chromewebstore.google.com/detail/comment-vibe/kibcnjcipaofjlbbnjdjaobbkoajiejp/reviews';
}

async function initRatePrompt(api) {
  const storage = api?.storage?.sync;
  if (!storage?.get || !storage?.set) return;

  const data = await Promise.resolve(storage.get({
    cvInstalledAt: null,
    cvPopupOpens: 0,
    cvRatePrompt: '',
    cvRatePromptShown: 0,
  })).catch(() => null);
  if (!data) return;

  const now = Date.now();
  const installedAt = Number.isFinite(data.cvInstalledAt) ? data.cvInstalledAt : now;
  const popupOpens = (Number.isFinite(data.cvPopupOpens) ? data.cvPopupOpens : 0) + 1;
  const ratePromptShown = Number.isFinite(data.cvRatePromptShown) ? data.cvRatePromptShown : 0;
  const state = { ...data, cvInstalledAt: installedAt, cvPopupOpens: popupOpens, cvRatePromptShown: ratePromptShown };
  const shouldShow = CommentVibeRatePrompt.shouldShowRatePrompt(state, now);
  const updates = { cvInstalledAt: installedAt, cvPopupOpens: popupOpens };
  if (shouldShow) updates.cvRatePromptShown = ratePromptShown + 1;

  await Promise.resolve(storage.set(updates)).catch(() => {});
  if (!shouldShow) return;

  const banner = document.getElementById('rate-prompt');
  banner.hidden = false;
  const markDone = async () => {
    banner.hidden = true;
    await Promise.resolve(storage.set({ cvRatePrompt: 'done' })).catch(() => {});
  };

  document.getElementById('rate-prompt-rate').addEventListener('click', async () => {
    await markDone();
    if (api.tabs?.create) api.tabs.create({ url: storeUrl() });
    else window.open(storeUrl(), '_blank', 'noopener');
  });
  document.getElementById('rate-prompt-dismiss').addEventListener('click', markDone);
}

// 'available' | 'downloadable' | 'downloading' | 'unavailable' — the middle
// states matter: telling a user whose model is still downloading that the AI is
// "not available" sends them chasing flags that no longer exist on Chrome 138+,
// and a download already in progress should show its progress, not a button.
async function chromeAIStatus() {
  try {
    if (typeof LanguageModel !== 'undefined') {
      // Pass language options to satisfy the API requirement;
      // fall back without them for older Chrome builds that reject the options.
      let availabilityTimedOut = false;
      let avail = await availabilityWithTimeout(LanguageModel.availability(LANG_OPTS), () => {
        availabilityTimedOut = true;
      });
      if (avail === 'unavailable' && !availabilityTimedOut) {
        avail = await availabilityWithTimeout(LanguageModel.availability());
      }
      if (avail === 'unavailable') return 'unavailable';
      return avail === 'available' || avail === 'downloading' ? avail : 'downloadable';
    }
    if (window.ai?.languageModel) {
      const { available } = await window.ai.languageModel.capabilities();
      if (available === 'no') return 'unavailable';
      return available === 'readily' ? 'available' : 'downloadable';
    }
  } catch {}
  return 'unavailable';
}

function hasChromeAI() {
  return typeof LanguageModel !== 'undefined' || !!window.ai?.languageModel;
}

// Edge runs the Chrome build unchanged; only the setup help differs.
function isEdge() {
  const brands = navigator.userAgentData?.brands || [];
  return brands.some(b => b.brand === 'Microsoft Edge') || /\bEdg\//.test(navigator.userAgent);
}

function aiName() {
  return isEdge() ? 'Edge AI' : 'Chrome AI';
}

function showSetup() {
  document.getElementById(isEdge() ? 'setup-edge' : 'setup').classList.add('visible');
}

// Blocking AI in Firefox's AI controls (148+) turns extensions.ml.enabled off,
// and browser.trial.ml then rejects with "Trial ML API is disabled".
function firefoxSetupHint(error = '') {
  return /trial ml api is disabled/i.test(error)
    ? 'Firefox is blocking AI features: allow them in Settings → AI controls, then try again.'
    : 'Check the steps below and try again.';
}

// The "On-device AI" toggle moved from System to the AI settings page in Chrome 152.
function aiSettingsUrl(userAgent = navigator.userAgent) {
  const major = Number(/Chrome\/(\d+)/.exec(userAgent)?.[1]);
  return major && major < 152 ? 'chrome://settings/system' : 'chrome://settings/ai';
}

// Chrome now exposes `browser` as well; only the Chrome manifest has a service worker.
function isFirefox() {
  if (typeof browser === 'undefined' || !browser.permissions) return false;
  try {
    return !browser.runtime?.getManifest?.()?.background?.service_worker;
  } catch {
    return true;
  }
}

// Real extension context (not a plain page preview): chrome.runtime exists on
// regular web pages too, but only extension pages get an id.
function getExtApi() {
  if (typeof browser !== 'undefined' && browser.runtime?.id) return browser;
  if (typeof chrome !== 'undefined' && chrome.runtime?.id) return chrome;
  return null;
}

function setStatus(els, kind, text) {
  els.statusEl.className = `status status--${kind}`;
  els.statusTxt.textContent = text;
}

// pct === null: progress unknown, show an indeterminate bar.
function showBar(bar, pct) {
  bar.hidden = false;
  bar.classList.toggle('setup-bar--busy', pct === null);
  if (pct === null) bar.removeAttribute('aria-valuenow');
  else bar.setAttribute('aria-valuenow', String(pct));
  bar.firstElementChild.style.width = pct === null ? '' : `${pct}%`;
}

// After the popup reattaches, Chrome's first downloadprogress event can be
// lower than what was shown before it closed. Remember the highest % across
// popup opens so the bar never moves backwards.
const DL_PCT_KEY = 'cvDownloadPct';
function storedPct() {
  try { return Number(localStorage.getItem(DL_PCT_KEY)) || 0; } catch { return 0; }
}
function storePct(pct) {
  try {
    if (pct === null) localStorage.removeItem(DL_PCT_KEY);
    else localStorage.setItem(DL_PCT_KEY, String(pct));
  } catch {}
}

// Progress event shapes differ between Firefox versions — extract a
// percentage from whichever fields are present, or give up (null).
function progressPercent(data) {
  if (typeof data?.progress === 'number') {
    return Math.round(data.progress <= 1 ? data.progress * 100 : data.progress);
  }
  if (typeof data?.totalLoaded === 'number' && typeof data?.total === 'number' && data.total > 0) {
    return Math.round((data.totalLoaded / data.total) * 100);
  }
  return null;
}

const normalizeHost = host => String(host || '').toLowerCase().replace(/^www\./, '');

// Global + per-site enable switches, backed by storage.sync. The content
// script listens to storage.onChanged, so toggles apply without a reload.
async function initPrefs(api) {
  const storage = api.storage?.sync;
  if (!storage) return;
  const data = await Promise.resolve(
    storage.get({ cvDisabledHosts: [], cvEnabled: true, cvMode: 'auto' }),
  ).catch(() => null);
  if (!data) return;

  const prefs     = document.getElementById('prefs');
  const globalBox = document.getElementById('global-enabled');
  const siteRow   = document.getElementById('site-row');
  const siteBox   = document.getElementById('site-enabled');
  const siteLabel = document.getElementById('site-label');
  const modeBox   = document.getElementById('auto-mode');
  prefs.hidden = false;

  const disabled = new Set((data.cvDisabledHosts || []).map(normalizeHost));
  globalBox.checked = data.cvEnabled !== false;
  modeBox.checked = data.cvMode !== 'manual';

  let host = null;
  const tabs = await Promise.resolve(
    api.tabs?.query?.({ active: true, currentWindow: true }),
  ).catch(() => null);
  const url = tabs?.[0]?.url || '';
  if (/^https?:/.test(url)) {
    try { host = normalizeHost(new URL(url).hostname); } catch {}
  }
  if (host) {
    siteRow.hidden = false;
    siteLabel.textContent = `Enabled on ${host}`;
    siteBox.checked = !disabled.has(host);
  }

  globalBox.addEventListener('change', () => {
    Promise.resolve(storage.set({ cvEnabled: globalBox.checked })).catch(() => {});
  });
  modeBox.addEventListener('change', () => {
    Promise.resolve(storage.set({ cvMode: modeBox.checked ? 'auto' : 'manual' })).catch(() => {});
  });
  siteBox.addEventListener('change', async () => {
    // Re-read before writing: `disabled` is a snapshot from popup-open time and
    // another tab or synced device may have edited the list since.
    const fresh = await Promise.resolve(
      storage.get({ cvDisabledHosts: [] }),
    ).catch(() => null);
    const current = new Set(
      (fresh?.cvDisabledHosts ?? [...disabled]).map(normalizeHost),
    );
    if (siteBox.checked) current.delete(host); else current.add(host);
    disabled.clear();
    current.forEach(h => disabled.add(h));
    Promise.resolve(storage.set({ cvDisabledHosts: [...current] })).catch(() => {});
  });
}

// Fast mode (SubQ or TypeSafe Jev — user picks the provider). The key and the
// on/off flag live in storage.local — never synced. Enabling needs the chosen
// provider's host permission, which must be requested straight from the click
// (user gesture), and a key that passes a live test call; jev.js in the
// background does the actual requests.
const FAST_PROVIDERS = {
  subq:     { vendor: 'SubQ',     sendsTo: 'SubQ',        host: 'api.subq.ai',     origin: 'https://api.subq.ai/*',     keyStorage: 'cvSubqKey', consoleUrl: 'https://console.subq.ai' },
  typesafe: { vendor: 'TypeSafe', sendsTo: 'TypeSafe AI', host: 'api.typesafe.ai', origin: 'https://api.typesafe.ai/*', keyStorage: 'cvJevKey',  consoleUrl: 'https://console.typesafe.ai/keys' },
};
// Same list as JEV_DATA_COLLECTION in jev.js (Firefox 140+ data consent).
const FAST_DATA_COLLECTION = ['personalCommunications', 'websiteContent'];
let fastProvider = 'typesafe';
let onFastModeChange = null;

// Same rule as resolveJevProvider in jev.js: a stored choice wins, then a
// saved TypeSafe key marks an existing user, otherwise new installs get SubQ.
function resolveFastProvider(stored, typesafeKey) {
  if (FAST_PROVIDERS[stored]) return stored;
  return typesafeKey ? 'typesafe' : 'subq';
}

function setCloudBadge(on) {
  const vendor = FAST_PROVIDERS[fastProvider].vendor;
  const mark = document.getElementById('private-mark');
  mark.textContent = on ? 'Fast mode' : 'On-device';
  mark.title = on
    ? `Tone checks use ${vendor} (cloud); writing actions stay on this device`
    : 'Your comments stay on this device';
  mark.classList.toggle('private-mark--cloud', on);
  onFastModeChange?.(on);
  const line = document.getElementById('privacy-line');
  if (!line) return;
  line.dataset.local ??= line.textContent;
  line.textContent = on
    ? line.dataset.cloud || `Fast mode sends the text being checked to ${vendor}; writing actions stay on this device.`
    : line.dataset.local;
}

async function initCloud(api) {
  const local = api.storage?.local;
  if (!local || !api.permissions?.request) return null;
  const section     = document.getElementById('cloud');
  const toggle      = document.getElementById('jev-enabled');
  const config      = document.getElementById('jev-config');
  const providerSel = document.getElementById('jev-provider');
  const keyLabel    = document.getElementById('jev-key-label');
  const hostCode    = document.getElementById('jev-host');
  const keyLink     = document.getElementById('jev-key-link');
  const toggleSub   = document.getElementById('jev-toggle-sub');
  const keyBox      = document.getElementById('jev-key');
  const save        = document.getElementById('jev-save');
  const status      = document.getElementById('jev-status');
  section.hidden = false;

  const data = await Promise.resolve(
    local.get({ cvJevEnabled: false, cvJevProvider: '', cvJevKey: '', cvSubqKey: '' }),
  ).catch(() => null);

  // Swap every provider-dependent text in the Fast mode section at once.
  const applyProvider = (provider, storedKey) => {
    const info = FAST_PROVIDERS[provider];
    fastProvider = provider;
    providerSel.value = provider;
    keyLabel.textContent = `${info.vendor} API key`;
    hostCode.textContent = info.host;
    keyLink.href = info.consoleUrl;
    toggleSub.textContent = `Sends the text being checked to ${info.sendsTo}`;
    keyBox.placeholder = storedKey ? 'Key saved — paste to replace' : 'Paste your key';
  };

  // Firefox's consent system is detected up front: permission requests must
  // stay the first await in each click handler (user gesture).
  const all = await Promise.resolve(api.permissions.getAll?.()).catch(() => null);
  const askData = Array.isArray(all?.data_collection);
  const fastQuery = info => askData
    ? { origins: [info.origin], data_collection: FAST_DATA_COLLECTION }
    : { origins: [info.origin] };

  fastProvider = resolveFastProvider(data?.cvJevProvider, data?.cvJevKey);
  const provider = () => providerSel.value;
  const permitted = await Promise.resolve(
    api.permissions.contains(fastQuery(FAST_PROVIDERS[fastProvider])),
  ).catch(() => false);
  const enabled = data?.cvJevEnabled === true && permitted;
  if (data?.cvJevEnabled === true && !permitted) {
    await Promise.resolve(local.set({ cvJevEnabled: false })).catch(() => {});
  }
  toggle.checked = enabled;
  config.hidden = !enabled;
  applyProvider(fastProvider, data?.[FAST_PROVIDERS[fastProvider].keyStorage]);
  setCloudBadge(enabled);

  const say = (kind, text) => {
    status.className = `cloud-status${kind ? ` cloud-status--${kind}` : ''}`;
    status.textContent = text;
  };

  const test = async apiKey => {
    save.disabled = true;
    say('', 'Testing…');
    const result = await Promise.resolve(
      api.runtime.sendMessage({ type: 'cv-jev-test', apiKey, provider: provider() }),
    ).catch(error => ({ ok: false, error: error?.message }));
    save.disabled = false;
    if (!result?.ok) {
      say('err', result?.error || 'Test failed');
      return false;
    }
    say('ok', `Connected · answered in ${result.ms} ms`);
    return true;
  };

  providerSel.addEventListener('change', async () => {
    const next = providerSel.value;
    const info = FAST_PROVIDERS[next];
    if (!toggle.checked) {
      // Permission requests need a user gesture, so request must be the first
      // await — nothing to request while Fast mode is off, just remember it.
      applyProvider(next, (await Promise.resolve(
        local.get({ [info.keyStorage]: '' }),
      ).catch(() => null))?.[info.keyStorage]);
      await Promise.resolve(local.set({ cvJevProvider: next })).catch(() => {});
      return;
    }
    // Fast mode is on: ask for the new provider's host straight from the
    // change event (it is a user gesture); on denial revert the select.
    const granted = await Promise.resolve(
      api.permissions.request(fastQuery(info)),
    ).catch(() => false);
    if (!granted) {
      providerSel.value = fastProvider;
      return;
    }
    await Promise.resolve(local.set({ cvJevProvider: next })).catch(() => {});
    const saved = await Promise.resolve(local.get({ [info.keyStorage]: '' })).catch(() => null);
    applyProvider(next, saved?.[info.keyStorage]);
    if (!saved?.[info.keyStorage]) {
      await Promise.resolve(local.set({ cvJevEnabled: false })).catch(() => {});
      toggle.checked = false; // keep config open: the status + key field explain what's missing
      setCloudBadge(false);
      say('', `Paste your ${info.vendor} API key to finish.`);
      keyBox.focus();
      return;
    }
    if (await test('')) {
      await Promise.resolve(local.set({ cvJevEnabled: true })).catch(() => {});
      setCloudBadge(true);
    } else {
      await Promise.resolve(local.set({ cvJevEnabled: false })).catch(() => {});
      toggle.checked = false;
      setCloudBadge(false);
    }
  });

  toggle.addEventListener('change', async () => {
    if (!toggle.checked) {
      config.hidden = true;
      Promise.resolve(local.set({ cvJevEnabled: false })).catch(() => {});
      setCloudBadge(false);
      return;
    }
    const info = FAST_PROVIDERS[provider()];
    const granted = await Promise.resolve(
      api.permissions.request(fastQuery(info)),
    ).catch(() => false);
    if (!granted) {
      toggle.checked = false;
      return;
    }
    config.hidden = false;
    const saved = await Promise.resolve(local.get({ [info.keyStorage]: '' })).catch(() => null);
    if (!saved?.[info.keyStorage]) {
      say('', `Paste your ${info.vendor} API key to finish.`);
      keyBox.focus();
      return;
    }
    if (await test('')) {
      await Promise.resolve(local.set({ cvJevEnabled: true, cvJevProvider: provider() })).catch(() => {});
      setCloudBadge(true);
    }
  });

  save.addEventListener('click', async () => {
    const apiKey = keyBox.value.trim();
    if (!apiKey && keyBox.placeholder.startsWith('Paste your')) {
      say('err', 'Paste a key first.');
      return;
    }
    const info = FAST_PROVIDERS[provider()];
    const granted = await Promise.resolve(
      api.permissions.request(fastQuery(info)),
    ).catch(() => false);
    if (!granted) return;
    if (!await test(apiKey)) return;
    const update = { cvJevEnabled: true, cvJevProvider: provider() };
    if (apiKey) update[info.keyStorage] = apiKey;
    await Promise.resolve(local.set(update)).catch(() => {});
    keyBox.value = '';
    keyBox.placeholder = 'Key saved — paste to replace';
    toggle.checked = true;
    config.hidden = false;
    setCloudBadge(true);
  });

  return enabled;
}

// The download state gets a real action instead of instructions: create() is
// what triggers the model fetch, and monitor() reports progress on builds that
// support it. The popup closes on any outside click while Chrome keeps
// downloading, so on reopen an in-progress download reattaches to its progress.
function wireDownload(els, inProgress) {
  const button   = document.getElementById('dl-start');
  const progress = document.getElementById('dl-progress');
  const bar      = document.getElementById('dl-bar');
  const factory  = typeof LanguageModel !== 'undefined' ? LanguageModel : window.ai?.languageModel;

  // Closing the popup rejects the pending create(), so only a fresh download
  // (or success) resets the stored %, never the failure path.
  if (!inProgress) storePct(null);

  const start = async fromClick => {
    button.disabled = true;
    progress.hidden = false;
    let best = storedPct();
    const render = pct => {
      showBar(bar, pct);
      progress.textContent = `Downloading model… ${pct}% · you can close this popup`;
    };
    if (best) render(best);
    else {
      progress.textContent = fromClick ? 'Starting download…' : 'Download in progress…';
      showBar(bar, null);
    }
    const monitor = m => m.addEventListener('downloadprogress', e => {
      best = Math.max(best, Math.round((e.loaded || 0) * 100));
      storePct(best);
      render(best);
    });
    try {
      let session;
      try {
        session = await factory.create({ ...LANG_OPTS, monitor });
      } catch (error) {
        if (!(error instanceof TypeError)) throw error;
        session = await factory.create(LANG_OPTS);
      }
      session.destroy?.();
      storePct(null);
      document.getElementById('setup-download').classList.remove('visible');
      setStatus(els, 'ok', `${aiName()} ready ✓`);
    } catch (error) {
      button.disabled = false;
      bar.hidden = true;
      // Without a click Chrome may refuse create() (user activation).
      if (!fromClick && error?.name === 'NotAllowedError') {
        progress.textContent = 'Chrome is downloading the model in the background. You can close this popup.';
        return;
      }
      progress.textContent = `Download failed: ${error?.message || 'unknown error'}. Try again later.`;
    }
  };

  button.addEventListener('click', () => start(true));
  if (inProgress) {
    button.textContent = 'Show progress';
    start(false);
  }
}

async function initFirefoxPopup(els, fastMode) {
  document.getElementById('info').innerHTML =
    "Comment Vibe uses <strong>Firefox's on-device AI runtime</strong> to classify " +
    'the tone of your comments in real time — <span id="privacy-line" ' +
    'data-cloud="except in Fast mode, which sends the text being checked to your chosen cloud provider.">' +
    'completely on-device, no data sent anywhere.</span> ' +
    "Unlike Chrome's generative Gemini Nano, Firefox's AI API is a <em>classifier</em>: " +
    'it judges tone in ~100 languages but cannot write rewrite suggestions — those are ' +
    'Chrome-only for now. ' +
    '<a href="https://dzienko.dev/comment-vibe/#browsers" target="_blank" rel="noopener">Full comparison ↗</a>';

  const granted = await browser.permissions
    .contains({ permissions: ['trialML'] })
    .catch(() => false);

  // The permission survives Settings → AI controls blocking the API, so ask the
  // background script whether Firefox still allows it.
  const blocked = granted && await browser.runtime
    .sendMessage({ type: 'cv-status' })
    .then(status => status?.blocked === true)
    .catch(() => false);

  setCloudBadge(fastMode);
  if (granted && !blocked) {
    setStatus(els, 'ok', 'Firefox AI ready ✓');
    return;
  }

  const offText = blocked ? 'Firefox AI is blocked' : 'On-device AI not enabled';
  onFastModeChange = on => setStatus(els, on ? 'ok' : 'err', on ? 'Fast mode ready ✓' : offText);
  onFastModeChange(fastMode);
  const setupFf  = document.getElementById('setup-firefox');
  const enable   = document.getElementById('ff-enable');
  const progress = document.getElementById('ff-progress');
  const bar      = document.getElementById('ff-bar');
  setupFf.classList.add('visible');
  if (blocked) {
    progress.hidden = false;
    progress.textContent = firefoxSetupHint('Trial ML API is disabled');
  }

  browser.runtime.onMessage.addListener(message => {
    if (message?.type !== 'cv-progress') return;
    const pct = progressPercent(message.data);
    showBar(bar, pct);
    progress.textContent = pct === null ? 'Downloading model…' : `Downloading model… ${pct}%`;
  });

  enable.addEventListener('click', async () => {
    // must be called directly from the click handler (user gesture)
    const ok = await browser.permissions.request({ permissions: ['trialML'] }).catch(() => false);
    if (!ok) return;

    enable.disabled = true;
    progress.hidden = false;
    progress.textContent = 'Preparing model…';
    showBar(bar, null);
    setStatus(els, 'checking', 'Setting up on-device AI…');

    const result = await browser.runtime
      .sendMessage({ type: 'cv-warmup' })
      .catch(error => ({ ok: false, error: error?.message }));

    if (result?.ok) {
      setupFf.classList.remove('visible');
      onFastModeChange = null;
      setStatus(els, 'ok', 'Firefox AI ready ✓');
    } else {
      enable.disabled = false;
      bar.hidden = true;
      progress.textContent = `Setup failed: ${(result?.error || 'unknown error').replace(/\.$/, '')}. ` +
        firefoxSetupHint(result?.error);
      setStatus(els, 'err', 'On-device AI not available');
    }
  });
}

(async () => {
  const els = {
    statusEl:  document.getElementById('status'),
    statusTxt: document.getElementById('status-text'),
  };

  const api = getExtApi();
  document.getElementById('rate-link').href = storeUrl();
  if (api) await initRatePrompt(api);
  // Pages cannot follow chrome:// links; only tabs.create can open them.
  const aiSettings = document.getElementById('open-ai-settings');
  if (api?.tabs?.create) {
    aiSettings.addEventListener('click', () => api.tabs.create({ url: aiSettingsUrl() }));
  } else {
    aiSettings.hidden = true;
  }
  let fastMode = false;
  if (api) {
    initPrefs(api);
    fastMode = await initCloud(api).catch(() => null);
    const version = api.runtime.getManifest?.().version;
    if (version) document.getElementById('version').textContent = ` · v${version}`;
  }

  if (hasChromeAI()) {
    const status = await chromeAIStatus();
    if (status === 'available') {
      setStatus(els, 'ok', `${aiName()} ready ✓`);
    } else if (status === 'downloadable' || status === 'downloading') {
      const inProgress = status === 'downloading';
      setStatus(els, 'checking', inProgress ? 'AI model downloading…' : 'AI model not downloaded yet');
      if (isEdge()) {
        document.getElementById('dl-text').textContent =
          'Edge needs to download its on-device language model once. It is a few GB and normally happens in the background.';
      }
      document.getElementById('setup-download').classList.add('visible');
      wireDownload(els, inProgress);
    } else {
      onFastModeChange = on => setStatus(els, on ? 'ok' : 'err', on ? 'Fast mode ready ✓' : `${aiName()} not available`);
      onFastModeChange(fastMode);
      showSetup();
    }
    return;
  }

  if (isFirefox()) {
    await initFirefoxPopup(els, fastMode === true);
    return;
  }

  onFastModeChange = on => setStatus(els, on ? 'ok' : 'err', on ? 'Fast mode ready ✓' : `${aiName()} not available`);
  onFastModeChange(fastMode);
  showSetup();
})();
