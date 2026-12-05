'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const chromeManifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const firefoxManifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.firefox.json'), 'utf8'));

test('manifest descriptions fit the 132-character store limit', () => {
  for (const manifest of [chromeManifest, firefoxManifest]) {
    assert.ok(manifest.description.length <= 132, `${manifest.description.length}-character description`);
  }
  assert.equal(
    chromeManifest.description,
    'Draft comments on LinkedIn & X and check tone before posting with free on-device AI. Private, no account, never posts for you.'
  );
  assert.equal(
    firefoxManifest.description,
    "On-device AI checks your comment's tone on LinkedIn, X, YouTube or Reddit and offers a kinder rewrite before posting. Private, free."
  );
});

test('manifest names fit their store limits', () => {
  assert.equal(chromeManifest.name, 'Comment Vibe — Free AI Comment Writer for LinkedIn & X');
  assert.ok(chromeManifest.name.length <= 75, `${chromeManifest.name.length}-character Chrome name`);
  assert.equal(firefoxManifest.name, 'Comment Vibe — Private AI Tone Checker');
  assert.ok(firefoxManifest.name.length <= 45, `${firefoxManifest.name.length}-character Firefox name`);
});

test('Chrome and Firefox manifests use the same version', () => {
  assert.equal(chromeManifest.version, firefoxManifest.version);
});

test('Firefox manifest declares data collection consent matching Fast mode', () => {
  const { JEV_DATA_COLLECTION } = require('../jev.js');
  const gecko = firefoxManifest.browser_specific_settings.gecko;
  assert.equal(gecko.strict_min_version, '140.0');
  assert.deepEqual(gecko.data_collection_permissions, { required: ['none'], optional: JEV_DATA_COLLECTION });
  const popupList = /const FAST_DATA_COLLECTION = (\[[^\]]*\]);/.exec(fs.readFileSync(path.join(root, 'popup.js'), 'utf8'));
  assert.ok(popupList, 'popup.js declares FAST_DATA_COLLECTION');
  assert.deepEqual(JSON.parse(popupList[1].replace(/'/g, '"')), JEV_DATA_COLLECTION);
  assert.equal('data_collection_permissions' in chromeManifest, false);
});
