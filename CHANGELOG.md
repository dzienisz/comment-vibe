# Changelog

All notable changes to **Comment Vibe** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed
- **Playground: release status as of 2026-12-29.** Chrome 159 Stable, next Stable 160 on 2027-01-05 (Chromium Dash); Firefox 162, Beta 163, Nightly 164, ESR 153.9.0esr in both playgrounds; Edge 159 Stable, 160 Beta, 161 Dev, 162 Canary. Updated API notes for WebMCP Intent to Ship targeting Chrome 162, Language Detector on Chrome 157 Android, Translator planned for Chrome 161 Android, closed Writer/Rewriter deprecation consultation, and Chrome Enterprise's planned Gemma 4 rollout around Chrome 162.

## [1.14.1] - 2026-12-25

### Changed

- Fast mode (Jev provider) pins TypeSafe's `jev-1.16.0` instead of the `jev-latest` alias (which still points to 1.14). On 60 test comments in five languages 1.16 got 59/60 vs 58/60, resisted a prompt-injection comment that 1.14 misread, and is TypeSafe's first long-term-support model (supported to at least December 2028).

## [1.14.0] - 2026-12-05

### Added
- **On-device "Draft reply" on LinkedIn and X (#78).** Focusing an empty comment or reply box under a LinkedIn or X (Twitter) post shows a `✦ Draft reply` badge. Pick a style (`Thoughtful`, `Ask a question`, `Supportive`, `Short & casual`) to generate a reply locally with Chrome or Edge's on-device Prompt API in the post's language, then review and click `Use this`, `Try again`, or `Copy`. The extension never publishes automatically; tone checking and one-click rewriting remain unchanged.

### Fixed
- **Edge: rewrites with Microsoft's AI watermark.** Since Edge 158 Prompt API text can carry the invisible sequence U+200B U+034F U+2060 U+200B. Rewrites keep it (it is Microsoft's AI-generated disclosure), but `cleanRewriteOutput` now strips wrapping quotes and code fences even when a watermark sits outside them, `normalizeAppliedText` ignores it so the applied/undo state survives editors that drop zero-width characters, and `parseResponse` removes it between JSON tokens before reading a verdict while keeping it inside string values such as the suggestion (#73).

### Changed
- **Chrome & Edge listing title and description (#78).** Renamed Chrome/Edge manifest title to `Comment Vibe — Free AI Comment Writer for LinkedIn & X` and updated the short description and store copy to lead with LinkedIn & X reply drafting alongside tone checking. Firefox keeps `Comment Vibe — Private AI Tone Checker` since Firefox's `browser.trial.ml` path runs a tone classifier rather than a generative model.
- **Firefox: built-in data collection consent; minimum Firefox 140.** `manifest.firefox.json` declares `data_collection_permissions` again: nothing required, and `personalCommunications` + `websiteContent` optional for Fast mode, which the popup now requests together with the provider's host permission. Without that consent the background treats Fast mode as not permitted and tone checks stay on-device, so Firefox users who already use Fast mode re-enable it once. `strict_min_version` moves from 134 to 140 (the key is unsupported below 140, which is why 1.2.1 removed it). Mozilla requires the key for new add-ons and will require it for updates of existing ones.
- **Playground: release status as of 2026-11-30.** Chrome 158 Stable, 159 Beta, next Stable 159 on 2026-12-08 (Chromium Dash). Firefox 161, Beta 162, Nightly 163, ESR 153.8.0esr (product-details), in both playgrounds. The Prompt API `samplingMode` origin trial is extended to Chrome 165; Chrome Status still lists default-on in 160, but the Intent to Ship has no API owner approval yet (see #63). The Edge tab notes Edge 159's website origin trial for Prompt API `topK`/`temperature` (Edge Stable 158, Beta 159, Dev/Canary 160 rechecked).

## [1.13.1] - 2026-11-21

### Added

- **Tests run in CI.** A new `Tests` workflow runs `node --test` and a packaging smoke test on every pull request and push to `main`, and the release workflow now runs the tests before it packages and submits to the stores.

### Changed

- **Edge setup help matches Edge 158.** Microsoft replaced Edge's built-in model with Aion Instruct on 19 November 2026 and renamed the flag. The popup's Edge help, the README, the website FAQ and the playground's Edge tab now say: Edge 158 or later, the _Prompt API_ flag, 3 GB VRAM, performance class Medium or above, 64-bit Linux from Edge 159, and _On-device AI_ turned on in Settings → Copilot and AI. The playground also lists Edge's new Decisions API preview.
- **Fast mode no longer checks automatically outside comment sites.** With Fast mode on, text is sent to the cloud provider while you type only on LinkedIn, X/Twitter and YouTube. On every other site the badge reads "Check tone" and nothing is sent until you click it or press Alt+Shift+C. On-device checks are unchanged.

### Fixed

- **The fast tone verdict names the right browser.** In Edge with the _Decisions API_ flag on, the explanation said "Chrome's on-device decision model". It now says Edge's.
- **An abandoned tone check no longer leaves a timer running.** When a check was replaced by new typing (or its field went away) while the model call never answered, its give-up timer stayed alive for up to five minutes. It is now cancelled with the request. This also brings `node --test` down from several minutes to about 25 seconds.
- **Chrome and Edge packages no longer contain non-extension files.** `scripts/package.sh` built the Chrome zip from a deny-list, so `site/index.html` and `store-secrets.tpl` shipped in every package and a locally built zip also picked up editor and agent folders. Both zips are now staged from one explicit allow-list, and the script fails when a zip contains anything else or when a file referenced by the manifest or `popup.html` is missing.
- **Comment boxes that were hidden when the page built them now get a badge.** A field inserted inside a collapsed container, or one that only became editable after a click, was skipped by the page scan and never picked up again. Comment Vibe now also attaches when such a field receives focus.

## [1.13.0] - 2026-11-04

### Added

- A popup rating prompt can appear after three days and three opens, sharing its dismissal state with the in-page prompt.

## [1.12.1] - 2026-10-29

### Fixed

- Manifest name and description fit store limits (132-character description, 45-character Firefox name), so the 1.12.0 changes reach the stores.

## [1.12.0] - 2026-10-29

### Added

- An optional anonymous Google Form survey opens in the browser after uninstalling.

### Changed

- **Listing and tone card learn from the comment-assistant niche.** Competitor review themes (Grammarly, QuillBot, LanguageTool, Wordtune; Reepl, Replya, Leadmate, Comment Whisper, Englify): users punish sign-in walls, paywall nags and server errors, and the niche listings all lead with the platform and the action, promise "you review before posting", and show the original next to the rewrite. Store title becomes "Comment Vibe — Private AI Tone Checker & Comment Rewriter" and the summary names LinkedIn, X, YouTube and Reddit plus "Private, free". The listing opens with the problem and gets a "You stay in control" block (never posts for you, no account, works offline). The tone card shows the draft next to the suggested rewrite ("Your draft" / "Suggested rewrite") with "Use this rewrite", "Keep mine" and "Copy", so the choice is side by side like the best-rated comment tools. The popup's intro line states the same three promises.

## [1.11.0] - 2026-10-23

### Added

- **Tone check uses Chrome's Decisions API when it is ready.** With `chrome://flags/#decisions-api` (developer trial, Chrome 158 Dev/Canary) and its model already downloaded, the tone check first asks `DecisionModel` one choice question (positive / neutral / negative / toxic), which answers without generating text. A positive or neutral verdict with at least 60% confidence is the whole result, so the Prompt API is not called. Negative and toxic verdicts still go through the Prompt API for the explanation and rewrite suggestion; a toxic verdict colors the badge first. Without the API, before its model is downloaded (Comment Vibe never starts that download: `create()` needs a user gesture), on low confidence or on an error, the tone check uses the Prompt API as before, and re-checks the Decisions API at most every 10 minutes. Checked on Chrome 158 Canary: `DecisionModel` (`availability`, `create`, `decide`, `destroy`) is exposed to extension content scripts with the flag, and `create()` rejects with `NotAllowedError` without a user gesture while the model is `downloadable`.

### Changed

- **Release workflow reads `CWS_*` secret names**, the same as chrome-ssr-csr, so one 1Password item fills every extension repo (`store-secrets.tpl` holds `op://` references for `op inject` + `gh secret set -f`). The old `CHROME_EXTENSION_ID`, `CLIENT_ID`, `CLIENT_SECRET` and `REFRESH_TOKEN` names still work as a fallback.
- **Verdict cache keeps results longer.** Greedy sampling and the Decisions API give the same verdict for the same text, so the in-memory cache now keeps verdicts for 30 minutes instead of 5, ignores whitespace differences, and keeps at most 200 entries (least recently used evicted first).

## [1.10.0] - 2026-10-21

### Added

- **Tone check asks for greedy sampling, ready for Gemma 4 Multi-Token Prediction (MTP).** Chrome Canary's MTP developer trial (`chrome://flags/#on-device-model-speculative-decoding`) only speeds up sessions created with `samplingMode: 'most-predictable'`, so the tone-check session now requests it first. If a build rejects the option, the session is retried with the previous options, and the rest of the fallback chain is unchanged. The rewrite session keeps default sampling, since greedy rewrites tend to repeat themselves. Checked in Chrome 155 and 156 Stable and 158 Canary: without an origin-trial token, `create()` ignores `samplingMode` without an error in web pages, extension pages and content scripts alike. It only reads the option with `chrome://flags/#enable-experimental-web-platform-features`, and then rejects invalid values with a `TypeError`.
- **Playground: MTP note and Prompt API measurement.** The Prompt API page explains MTP, the Canary flags for a before/after comparison (`#on-device-model-speculative-decoding` vs `#gemma4-for-built-in-ai`) and the `samplingMode` requirement. The demo has a sampling selector (greedy by default) and 1/3/5 runs on fresh `clone()`s. For each run it reports session creation time, TTFT, warm decode tok/s and total latency, plus medians that skip the cold first run, and whether the browser actually read `samplingMode`. Tokens are counted with the session's `measureContextUsage()`/`measureInputUsage()` when available, otherwise estimated and labelled as such. The MTP flags are also in Chrome 156 Stable (checked on 156.0.8078.47: with `#on-device-model-speculative-decoding` on, `create()` reads `samplingMode` and greedy runs repeat word for word). The note now says the MTP flag also makes Chrome read `samplingMode`, and that a greedy baseline with only `#gemma4-for-built-in-ai` also needs `#enable-experimental-web-platform-features`, since Chrome otherwise ignores the option. Playground notes that said "155 Stable" now say 156 (Decisions still absent there, Semantic Embedder still behind its flag).
- **Edge: re-publish one tag without re-running the whole release.** The v1.9.0 release uploaded the Edge package but the publish failed with `InProgressSubmission`, because the previous version was still in Microsoft's certification. The manual workflow `edge-publish.yml` rebuilds the Chrome zip from a given tag and runs only `scripts/publish-edge.js`, so Chrome and AMO are not resubmitted. `publish-edge.js` now explains that error and points to the workflow.
- **Firefox AI playground: AMO packaging.** `scripts/package-playground-firefox.sh` builds `firefox-ai-playground-<version>.zip`; the manual workflow `playground-firefox.yml` lints it with `web-ext lint --warnings-as-errors` and signs it on AMO (unlisted by default, signed `.xpi` in the run artifacts) with the existing `AMO_JWT_*` secrets. Listing copy and reviewer notes are in `store-assets/playground-firefox/listing.md`. The add-on is renamed **On-device AI Playground for Firefox**, because AMO rejects names containing "Firefox" unless they read "… for Firefox". Its last `web-ext lint` warning (`innerHTML` in `el()`) is gone: static markup is now parsed with `DOMParser`.
- **Firefox AI playground: public AMO listing from the workflow.** `playground-firefox.yml` with channel `listed` now sends `store-assets/playground-firefox/amo-metadata.json` (summary, description, Web Development category, homepage, support URL, MIT license) via `web-ext sign --amo-metadata`, so the first listed submission no longer has to be made by hand in the Developer Hub. The add-on is bumped to 0.1.1 because AMO already signed 0.1.0 as unlisted.

## [1.9.0] - 2026-10-20

### Added

- **Firefox AI playground.** Firefox exposes none of Chrome's built-in AI web APIs, so the API playground cannot demo anything there. New `playground-firefox/`: a standalone Firefox add-on (not part of Comment Vibe, excluded from both store zips) with one live demo per `browser.trial.ml` task — zero-shot (including Comment Vibe's multilingual model), sentiment, NER, question answering, fill-mask, summarization, translation, Flan-T5, text generation and embeddings — plus model download progress, the raw `runEngine` output, a code sample and a "delete cached models" button. Firefox allows one engine per extension run, so switching task reloads the add-on and reopens the page on that task.
- **Playground: Edge tab.** `playground/#edge` shows each API's state in Microsoft Edge (Stable 155 / Dev 157): Translator and Language Detector on by default since Edge 148, Summarizer on by default in Canary/Dev, Prompt, Writer, Rewriter and Proofreader behind `edge://flags` on Canary/Dev (their origin trials have ended), WebMCP in origin trial, Decisions and Semantic Embedder absent. It also covers Phi-4-mini vs the Aion-1.0-Instruct CPU model, hardware and the admin policy. Edge visitors without the Prompt API get an Edge-specific banner. Edge and Firefox now sit at the bottom of the sidebar under an "Inne przeglądarki" separator.
- **Playground: Firefox tab.** `playground/#firefox` lists the Chrome web APIs as unavailable in Firefox with Mozilla's standards positions, explains the extension-only `browser.trial.ml` API, AI controls and the Firefox 134–139 prefs, and links to the add-on. Firefox visitors get a banner pointing there instead of the Prompt API warning.

### Changed

- **Firefox AI playground: Mozilla model hub and better default examples.** Checked with real inference in Firefox 158. The nine models that Mozilla's model hub mirrors now load from `model-hub.mozilla.org` (`modelHub: 'mozilla'`) instead of Hugging Face; mDeBERTa and distilGPT-2 still come from Hugging Face. The Flan-T5 default prompt ("what is the capital of Poland?" got the answer "en") is now a review-sentiment question it answers correctly, the embeddings example is a paraphrase pair (cosine 0.82 instead of 0.13), NER joins BERT word pieces (`Fire` + `##fo`… → one entity), and distilGPT-2 runs with `repetition_penalty: 1.3` (without it the default prompt ended in a run of empty lines). mDeBERTa and distilGPT-2 were also checked from Hugging Face.
- **Firefox setup help covers AI controls.** Blocking AI features in Firefox Settings → AI controls (Firefox 148+) sets `extensions.ml.enabled` to `false`, so `browser.trial.ml` rejects with "Trial ML API is disabled". The popup's Firefox setup help now says to allow AI features there, and that error gets the same hint instead of "check the about:config flags". The about:config step is limited to Firefox 134–139, since both prefs are on by default from Firefox 140. README, `CLAUDE.md` and the AMO listing copy match, and `test/popup-harness.html?browser=firefox&blocked=1` shows the blocked case.
- **Chrome on-device AI setup help points to `chrome://settings/ai`.** Chrome's _On-device AI_ toggle makes the Prompt API report `unavailable` when it is off, and Chrome Beta, Dev and Canary 157+ start with it off in a fresh profile (checked in fresh profiles: Chrome 155 Stable on, Chrome 158 Dev off). The setup help also no longer renders "Chrome 138+" on its own line. The popup's "not available" help now lists it first and has an **Open On-device AI settings** button (`chrome://settings/system` on Chrome 146–151). `chrome://on-device-internals` stays as an advanced step, with a note that it needs debug pages enabled in `chrome://chrome-urls`. The in-page "AI not ready" notice and console warning mention the setting too.
- **Playground: release status as of 2026-10-20.** Chrome 156 Stable, 157 Beta, next Stable 157 on 2026-11-03 (from Chromium Dash and Chrome Status). Decisions API moves from prototype to developer trial (Chrome 157, `chrome://flags/#decisions-api`; native `DecisionModel` verified in Chrome 158 Dev). WebMCP's origin trial is extended to Chrome 162, the Prompt API `samplingMode` trial to 159, and Chrome Status lists a planned (not confirmed) Language Detector release on Android in 157. The overview, missing-API banner and demo error help now point to the On-device AI toggle in `chrome://settings/ai` and mark `chrome://on-device-internals` as a debug page.

### Fixed

- **Firefox popup notices when AI controls block the API.** The `trialML` permission survives Settings → AI controls blocking AI, so the popup used to say "Firefox AI ready ✓" while every analysis failed. `cv-status` now also reports `blocked`. To check, `background.js` calls `createEngine` with an unknown task; Firefox checks its AI prefs before the task name, so this neither creates an engine nor downloads anything (verified in Firefox 158 with `extensions.ml.enabled` off). The popup then shows "Firefox AI is blocked" with the AI controls hint, and content scripts stop starting tone checks. `test/popup-harness.html?browser=firefox&granted=1&blocked=1` shows it.

## [1.8.1] - 2026-10-16

### Changed

- **Corrected Edge on-device AI guidance.** Tested on real Edge: the Prompt API is a flag-gated developer preview (`edge://flags` → "Prompt API for on-device language model", officially Canary/Dev), not on by default as previously documented. Verified end-to-end on Edge Dev 157 — popup reports "Edge AI ready ✓" and the content script classifies comments via a real `LanguageModel` session. Setup help, README, site FAQ and store copy now describe the flags, hardware requirements, and the CPU-model fallback (prerelease flag) when GPU sessions crash.

### Fixed

- **Edge in-page notices:** the "AI not ready" and "Preparing AI model" notices on the page now give Edge-specific guidance instead of Chrome/Gemini Nano steps.

## [1.8.0] - 2026-10-16

### Added

- **Microsoft Edge support.** Edge takes the Chrome package unchanged; the popup now detects Edge and shows Edge setup help (edge://flags on-device preview requirements, or Fast mode) instead of the Chrome/Gemini Nano steps. The release workflow submits each tag to Edge Add-ons when the `EDGE_PRODUCT_ID`, `EDGE_CLIENT_ID` and `EDGE_API_KEY` secrets are set (`scripts/publish-edge.js`; optional `EDGE_CERTIFICATION_NOTES` secret for reviewer test steps); listing copy in `store-assets/edge/listing.md`.

### Fixed

- **Popup:** automatic checking now stays off after reopening when manual mode is selected.
- **Rewrite tools:** When on-device AI is unavailable, the tooltip explains why rewriting cannot run instead of showing unusable mode chips; the same message appears if the local model is unavailable when a rewrite is requested.
- **On-device AI availability:** Checks no longer hang when the browser exposes the Prompt API but never reports availability; after 5 seconds, the model is treated as unavailable.

## [1.7.0] - 2026-10-13

### Changed

- Applying a rewrite ("Use this rewrite" or a writing-tool chip's "Use this") no longer re-checks the applied text — the badge shows "✓ Rewritten" until you edit the text or press Refresh.
- **Tone criteria now judge delivery, not topic** — respectful criticism counts as neutral; the Nano checker asks for a `respectful` flag (a negative-but-polite verdict remaps to neutral) and the cloud Fast mode criteria match.
- **Rewrite prompt treats the text as the user's draft for other readers** — the model is told never to reply to or answer the draft; "More professional" and "Friendlier" now explicitly replace insults, sarcasm and blame while keeping criticism.

## [1.6.0] - 2026-10-12

### Added

- **Fast mode** can now use [SubQ](https://subq.ai) (`subq-snap-preview` on `api.subq.ai`) as the cloud provider, next to TypeSafe Jev. New installs default to SubQ; saved TypeSafe keys keep working — pick the provider in the popup.

### Fixed

- **Popup:** the Chrome download bar no longer jumps back (e.g. 66% → 22%) when you reopen the popup mid-download; it holds the highest percentage until Chrome passes it.

## [1.5.1] - 2026-10-07

### Changed

- **Popup:** the Gemini Nano (Chrome) and Firefox model downloads now show a progress bar next to the percentage, or an animated bar when Firefox doesn't report a percentage. Chrome also tells you the popup can be closed while the download continues.
- **Firefox:** model download progress is sent to the popup at most every 200 ms instead of on every event, without losing the latest value.

### Fixed

- **Popup:** reopening the popup while Chrome is still downloading Gemini Nano now shows the download progress again instead of a fresh *Download model* button. The download button also works on Chrome builds that expose only the legacy `window.ai.languageModel` namespace.

## [1.5.0] - 2026-10-06

### Added

- Optional **Fast mode** (cloud, off by default): turn on *Fast tone check with Jev* in the popup and paste your own TypeSafe API key to get the tone badge from TypeSafe's Jev decision model instead of the on-device model. The extension asks for `api.typesafe.ai` access only when you enable it, keeps the key in local (never synced) storage, sends only the text being checked, keeps writing actions on-device, and falls back to on-device AI if a Jev call fails.

## [1.4.0] - 2026-09-22

### Added

- **Writing actions** (Chrome). Every tooltip gets an "Improve this text" row:
  Fix grammar · More professional · Friendlier · Shorter · Clearer — preview,
  "Use this", Copy, and Undo after applying. Rewrites always answer in the
  detected language of your text.
- **On-demand analysis.** New popup toggle "Check automatically while I type";
  when off, the badge becomes "✎ Check tone" — click it or press Alt+Shift+C
  to analyze on demand.
- **Honest "AI not ready" notices** in the page when Gemini Nano is unavailable
  or still downloading, with setup hints instead of a silently missing badge.
- **Rate prompt** after three applied rewrites, plus a permanent "Rate ★" link
  in the popup.

## [1.3.1] - 2026-09-21

### Changed

- **Refreshed UI.** Lighter, more readable tone badge and tooltip ("tone
  coach") with a single focused rewrite action and proper dialog focus
  handling; the popup is rebuilt around the on-device privacy story, clearer
  controls, a tone legend and setup instructions, with dark-mode support.
- **Store title carries search keywords.** The extension is now listed as
  "Comment Vibe — Private AI Tone Checker" on both stores; the short
  description is rewritten benefit-first. Same extension ID, same listing URL.
- Chrome Web Store screenshots, promo tiles and detailed description refreshed
  to match the new UI (`store-assets/`).

## [1.3.0] - 2026-09-10

### Added

- **Per-site and global on/off controls.** The tooltip gains a "Hide on this
  site" link and the popup gains "Enable Comment Vibe" + "Enabled on
  <hostname>" toggles, backed by `storage.sync` (new `storage` + `activeTab`
  permissions). Content scripts listen to `storage.onChanged`, so toggling
  applies to already-open pages without a reload.
- **"Use this rewrite" button.** The tooltip can now insert the kinder
  suggestion directly into the field — via the native value setter for
  React-controlled textareas and `execCommand('insertText')` for rich-text
  editors like Quill/Draft — instead of requiring copy → select-all → paste.
- **"Download model" button in the popup.** When `LanguageModel.availability()`
  reports `downloadable`/`downloading`, the popup now says so honestly and can
  start the Gemini Nano download itself (with progress) instead of showing the
  stale `chrome://flags` instructions. The "not available" path was rewritten
  for Chrome 138+ (version/hardware requirements, `chrome://on-device-internals`;
  flags only mentioned for 127–137).
- **Keyboard accessibility.** The badge is a focusable `role="button"`
  (Enter/Space opens the tooltip), Escape dismisses the tooltip, and
  `prefers-reduced-motion` disables the spinner/badge animations.
- **Firefox first-run feedback.** If a `cv-analyze` call is still running
  after a few seconds (almost always the silent first-run model download), the
  badge switches to "Preparing AI model…" instead of spinning "Analyzing…"
  forever.
- Dark-mode styling for the popup (`prefers-color-scheme`), matching the
  already-dark tooltip.

### Changed

- **No more badge flicker while typing.** Re-analysis now keeps the last
  verdict on screen, dimmed with a small spinner, instead of flashing a gray
  "Analyzing…" pill on every keystroke.

## [1.2.6] - 2026-08-03

### Changed

- **Prompt API now uses structured output (`responseConstraint`) for reliable
  JSON.** Following Chrome's built-in AI do's and don'ts, `content.js` requests a
  JSON Schema constraint at session creation and parses the model's full JSON
  response directly, instead of relying on prompt instructions and a fragile
  `"sentiment":` prefill. The code falls back through all older option shapes
  (`initialPrompts` + language options, `initialPrompts` alone, legacy
  `systemPrompt`) so every supported Chrome build keeps working.
- **Pre-warm the model as soon as the user focuses a comment field.** This
  matches the recommendation to start the session once user intent is clear,
  reducing cold-start latency before the first analysis fires after the debounce.
- **Cache recent analyses for identical text.** A short in-memory cache (5-minute
  TTL) avoids re-running the model when the user re-types, edits back to a
  previous phrase, or switches between similar inputs. A new ↻ refresh button in
  the tooltip lets users force a fresh inference when they want one.

### Fixed

- `content.css` now includes tooltip styles for the refresh button so it is
  visually consistent with the existing close control.


### Changed

- **Firefox: tone analysis now works in ~100 languages, not just English.**
  The zero-shot classifier was swapped from the English-only
  `Xenova/distilbert-base-uncased-mnli` to the multilingual
  `Xenova/mDeBERTa-v3-base-xnli-multilingual-nli-2mil7` (q8), and the
  candidate labels/hypothesis were re-tuned for the new model. On a mixed
  English+Polish sample set accuracy improved from 7/16 to 11/16, and
  non-English positive comments no longer collapse to "negative". Trade-off:
  the one-time model download grows from ~65 MB to ~340 MB and inference is
  slightly slower (still well under a second). Verified live on Firefox 152
  with Polish input.
- Firefox: the background now pre-downloads the model right after an
  install/update (when the `trialML` permission is already granted), so a
  model swap doesn't stall the first in-page analysis behind a full download.

## [1.2.4] - 2026-07-19

### Changed

- Release engineering only — the shipped extension is identical to 1.2.3.
  The release workflow now also submits the packaged zips to the Chrome Web
  Store and addons.mozilla.org for review automatically on every `vX.Y.Z`
  tag (skipped when the store API secrets are absent). This version is the
  first store submission carrying the 1.2.3 Firefox event-page fix.

## [1.2.3] - 2026-07-19

### Fixed

- **Firefox: analysis no longer breaks permanently after the background event
  page is suspended.** Firefox keeps the `browser.trial.ml` engine in the
  parent process, where it outlives the MV3 background event page. After the
  event page idled out (~30s) and was rewoken by the next analysis request,
  its fresh `createEngine` call rejected with "Engine already created", every
  subsequent analysis failed, and the badge showed "Analyzing…" then vanished
  until Firefox was restarted. That rejection is now treated as an existing,
  ready engine (`runEngine` transparently revives one closed for inactivity).
  Verified end-to-end on Firefox 152 with the real on-device model.

## [1.2.2] - 2026-07-16

### Changed

- Release engineering only — no changes to the shipped extension (the packaged
  Chrome and Firefox zips are byte-for-byte equivalent to 1.2.1). Packaging is
  now scripted and reproducible: `scripts/package.sh` builds and verifies both
  store zips, `scripts/bump-version.sh` keeps the two manifest versions in sync,
  and a GitHub Actions workflow publishes a release with both zips on every
  `vX.Y.Z` tag. Completed planning scaffolding was removed and the roadmap notes
  refreshed.

## [1.2.1] - 2026-07-15

### Changed

- Removed the `data_collection_permissions` manifest key from the Firefox
  package. It requires Firefox 140+, but the add-on's `strict_min_version` is
  134, so AMO flagged it as unsupported for the declared range. The "no data
  collection" declaration is made through the addons.mozilla.org listing
  instead, which applies to every supported Firefox version.
- Added an MIT `LICENSE` file, matching the project's open-source description.

## [1.2.0] - 2026-07-15

### Added

- **Firefox support** via the WebExtensions AI API (`browser.trial.ml`,
  Firefox 134+). Firefox has no Prompt API, so a new `background.js` runs a
  zero-shot classifier (`Xenova/distilbert-base-uncased-mnli`, Transformers.js)
  over the same four tone categories, and the content script delegates to it
  over runtime messaging when the Chrome AI globals are missing. Differences
  from the Chrome path: no streaming (the badge fills in when classification
  finishes), no generated rewrite suggestions, and no output translation.
- Popup onboarding for Firefox: an "Enable on-device AI" button requests the
  optional `trialML` permission, warms the model with download progress, and
  wakes content scripts in already-open tabs (`cv-ml-ready`).
- `manifest.firefox.json` — the Firefox package manifest (gecko id, event-page
  background script, `trialML` optional permission). The Chrome manifest and
  package are unchanged; `background.js` and the Firefox manifest are excluded
  from the Chrome zip.
- Test coverage: `test/background.test.js`, Firefox-path cases in
  `test/content.test.js`, and a `?api=firefox` mode in `test/harness.html`.

## [1.1.4] - 2026-07-15

### Fixed

- Analysis no longer hangs indefinitely if a model call stalls: a bounded
  give-up timer now clears the badge (30s once the model is ready, 5 minutes
  while it's still downloading, since a real first-run download can
  legitimately take that long).
- The badge now shows an honest "Preparing AI model…" state while the
  on-device model is still downloading, instead of a misleading "Analyzing…"
  spinner that looked stuck.

## [1.1.3] - 2026-07-11

### Fixed

- Editing, shortening, clearing, or removing a comment now cancels pending work
  and prevents stale analysis results from reappearing.
- Model output is normalized before rendering so malformed fields and unsafe
  emoji values cannot inject markup or break the badge and tooltip.
- Dynamic comment-box discovery now scans only added DOM subtrees, cleans up
  removed editors and listeners, and keeps editors working when SPAs move them.
- Tooltip dismissal now uses one document listener instead of leaking one
  listener per tracked editor.
- Modern Prompt API analyses reuse one bounded base session and destroy a fresh
  clone per request. Legacy and no-clone builds now use a fresh, destroyed
  session per analysis, including concurrent requests and failure paths.

## [1.1.2] - 2026-07-11

### Fixed

- Badge placement: the tone badge no longer covers typed text. It now sits above
  the input's top-right corner, flips below when there is no room at the top of
  the viewport, follows scrolling inside nested containers, and repositions as
  the input grows while typing.
- Analysis no longer slows down over time. Few-shots are kept in `initialPrompts`
  and each analysis runs on a fresh `clone()` of the session, preventing context
  growth and quota overflow.
- Analysis now streams via `promptStreaming()`: the badge renders as soon as the
  sentiment is available, while the reason and rewrite fill the tooltip when
  generation finishes.

## [1.1.1] - 2026-07-08

### Changed

- Store listing refresh: benefit-first manifest description ("See how your
  comment sounds before you post…"), new detailed description, and a full set
  of promo images (5 screenshots + small/marquee tiles) generated from HTML
  sources in `store-assets/` via `store-assets/render.sh`.
- The Web Store zip is now minimal: docs, `playground/`, `store-assets/`, and
  `icons/make-icons.html` are excluded from the package. No functional changes.

## [1.1.0] - 2026-06-14

### Added

- **Multilingual output.** Comments are now language-detected with the
  **Language Detector API**, and when the comment isn't in English the badge
  label, the reason, and the rewrite suggestion are translated into the
  comment's language with the **Translator API**. The rewrite therefore comes
  back ready to paste in the language you're writing in. Both APIs are stable
  in Chrome 138+. Detection and translation are best-effort: if the APIs, a
  model download, or a specific language pair are unavailable, the original
  English result is shown unchanged.

### Changed

- README rewritten to reflect that the Prompt API is **stable for Chrome
  Extensions since Chrome 138**. The `chrome://flags` setup is now documented
  only as a fallback for older builds (Chrome 127–137) rather than the default
  path, and a status table covers all built-in AI APIs.

## [1.0.0] - 2026-05-14

### Added

- Initial release. On-device tone analysis (positive / neutral / negative /
  toxic) of comments via Chrome's built-in Prompt API (Gemini Nano), with a
  kinder one-click rewrite suggestion for negative and toxic comments. Works on
  LinkedIn, X/Twitter, and YouTube, plus generic `contenteditable` and
  `textarea` comment fields across other sites. All analysis runs locally — no
  data leaves the device.
