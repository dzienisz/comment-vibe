# Chrome Web Store listing — Comment Vibe

## Store title (ASO)

The store shows the manifest `name`, so a title change ships with the next
upload (any version bump — Chrome update reviews are usually fast). Keep the
brand, append the searchable keywords people actually type:

> **Comment Vibe — Free AI Comment Writer for LinkedIn & X**

Why: "Comment Vibe — Private AI Tone Checker & Comment Rewriter" shipped since
1.12.1 (2026-10-29) and showed no impression lift over 30+ days (Sep 36, Oct 58,
Nov 47 monthly CWS impressions; ~13 weekly active users). Store search research
shows far higher demand for "linkedin comment", "ai comment generator" and
"reply generator" than for "tone checker". The extension now drafts replies on
LinkedIn and X with on-device AI while keeping tone checking and rewrites intact.
Do not fully rename — the listing URL, reviews and existing links stay tied to
the current identity.

### Measuring this title (30-day test)

Compare 30 days after the update goes live against the pre-change baseline
(~50 monthly CWS impressions, ~13 weekly active users). If impressions roughly
double (~100+/month) and weekly users grow, keep investing; otherwise stop
investing in this direction.

Changing `name` or `description` also means updating `test/manifest.test.js`,
which pins the Chrome and Firefox descriptions and the Firefox name.

## Summary (max 132 chars — this is the `description` field in manifest.json)

Recommended (126 chars):
> Draft comments on LinkedIn & X and check tone before posting with free on-device AI. Private, no account, never posts for you.

Why: leads with the main search terms ("Draft comments on LinkedIn & X", "free",
"on-device AI") while keeping tone checking and answering the top complaints in
competitor reviews (sign-in walls, daily limits, paywalls, auto-posting).

## Detailed description (paste into the CWS dashboard — plain text, no markdown)

Write better replies on LinkedIn and X in seconds — and check your tone before you post anywhere. Comment Vibe runs free, private, on-device AI directly in Chrome: no account, no daily limits, no servers, and it never posts for you.

DRAFT REPLIES ON LINKEDIN & X
1. Click into any comment or reply box on LinkedIn or X (Twitter).
2. Click the "✦ Draft reply" badge beside the box.
3. Pick a style: Thoughtful, Ask a question, Supportive, or Short & casual.
4. Review the draft, click "Use this" to insert it (or "Try again" / "Copy"), edit if you like, and post it yourself.

CHECK TONE & REWRITE ANYWHERE
As you type a comment on LinkedIn, X, YouTube, Reddit — or any site with a comment box — a small badge shows how it may land: Positive, Neutral, Negative, or Toxic. If your draft sounds harsh, click the badge for a clear explanation and a kinder rewrite that keeps your point. Everything is powered by Chrome's built-in Gemini Nano model on your device — no account, no servers, and no data collection.

YOU STAY IN CONTROL
• Never posts, edits or sends anything for you — you read every suggestion and decide
• No account, no sign-in, no subscription, no "Pro" nags
• Works offline once Chrome's model is downloaded — no "servers busy" errors
• Hide the guidance on one site directly from the tone card
• Turn Comment Vibe on or off globally, or set a site-specific preference
• Changes apply right away and sync with your signed-in Chrome profile

WRITING TOOLS
Open the tone card to polish any draft, not only the harsh ones: Fix grammar, More professional, Friendlier, Shorter or Clearer. Preview the result, then use it or copy it. A rewrite you apply is marked "✓ Rewritten" and isn't judged again until you edit the text.

FOUR CLEAR TONE LABELS
😊 Positive — constructive and friendly
😐 Neutral — factual, or criticism said calmly and politely
😕 Negative — harsh, sarcastic, dismissive or blaming
🚫 Toxic — potentially aggressive or harmful language

SPEAKS YOUR LANGUAGE
Writing in Polish, Spanish, Japanese — or another language? Comment Vibe detects your language and returns the tone label, explanation, and rewrite in that same language. No translating needed. (Powered by Chrome's on-device Language Detector and Translator APIs.)

WHY PEOPLE USE IT
• Catch a heated tone before it creates friction
• Make your point without making things personal
• Build better communication habits over time
• Write in your own language
• Start without an account or a setup flow

PRIVATE BY DESIGN
By default all analysis happens locally using Chrome's on-device Gemini Nano model, and your comments never leave your device. There is no account, tracking, or analytics — and it continues working offline once the model is downloaded.

OPTIONAL FAST MODE (CLOUD, OFF BY DEFAULT)
If you have a SubQ or TypeSafe API key, you can turn on "Fast tone check in the cloud" in the popup. The tone badge then comes from the provider's decision model in well under a second, even on computers that can't run Gemini Nano. Only the text being checked is sent to the provider, together with your own key, which stays in your browser and is never synced. Rewrites and writing actions still run on your device. Turn it off at any time.

UNINSTALL SURVEY
After uninstalling, your browser opens an optional Google Form. The extension sends no data with it, and the link has no identifiers. Answers are anonymous and covered by Google's Privacy Policy (https://policies.google.com/privacy). This is separate from on-device processing and optional Fast mode.

REQUIREMENTS
• Chrome 138 or later, on desktop (Windows, macOS or Linux)
• Hardware eligible for Gemini Nano — Chrome downloads the on-device model (~2 GB) automatically the first time it's used
• On older builds (Chrome 127–137) only: enable "Prompt API for Gemini Nano" at chrome://flags, then update "Optimization Guide On Device Model" at chrome://components. No flags needed on 138+.

TIP: The very first analysis can take a moment while Chrome loads the model — after that it's instant.

## Privacy practices tab (CWS dashboard) — 1.5.0

**Single purpose:** unchanged (tone check and rewrite suggestions for text you type in comment boxes).

**Permission justification — host permissions `https://api.subq.ai/*` and `https://api.typesafe.ai/*` (optional):**
> Requested only when the user turns on the optional "Fast tone check in the cloud" setting in the popup. They let the extension send the comment the user is checking to the chosen provider's API to classify its tone (positive / neutral / negative / toxic). Off by default; never requested at install.

**Data usage:** tick **Website content** (the comment text the user types), with a note that it is sent only when the user enables Fast mode and only to classify tone. Certify all three statements: not sold to third parties, not used for unrelated purposes, not used for creditworthiness or lending. (Check the live listing: as of 1.7.0 it still declared "will not collect or use your data".)

**Privacy policy URL:** keep the raw README link (https://raw.githubusercontent.com/dzienisz/comment-vibe/main/README.md). Its Privacy section now describes Fast mode.

## Assets in this folder

| File | Size | CWS slot |
|---|---|---|
| shot1-hero.png | 1280×800 | Screenshot 1 — hero (tone card + rewrite) |
| shot2-labels.png | 1280×800 | Screenshot 2 — four tone labels |
| shot3-rewrite.png | 1280×800 | Screenshot 3 — kinder rewrite flow |
| shot4-languages.png | 1280×800 | Screenshot 4 — multilingual (Polish demo) |
| shot5-privacy.png | 1280×800 | Screenshot 5 — on-device privacy |
| shot6-controls.png | 1280×800 | Screenshot 6 — polished per-site & global controls |
| tile-small.png | 440×280 | Small promo tile |
| tile-marquee.png | 1400×560 | Marquee promo tile |

Regenerate after editing `src/*.html`: `./render.sh` (uses headless Chrome).
