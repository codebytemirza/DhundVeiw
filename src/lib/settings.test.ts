import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETTINGS,
  exportSettingsJson,
  FILTER_PRESETS,
  parseSettingsJson,
  sanitizeSettings,
} from './settings';

test('export and import round-trip preserves valid settings', () => {
  const custom = structuredClone(DEFAULT_SETTINGS);
  custom.language = 'ur';
  custom.filters.dehazeStrength = 0.64;
  custom.pothole.sensitivity = 0.72;
  const json = exportSettingsJson(custom);
  const parsed = parseSettingsJson(json);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.settings.language, 'ur');
    assert.equal(parsed.settings.filters.dehazeStrength, 0.64);
    assert.equal(parsed.settings.pothole.sensitivity, 0.72);
  }
});

test('sanitizeSettings clamps out-of-range values and handles corrupt JSON', () => {
  const bad = sanitizeSettings({
    language: 'fr',
    filters: { dehazeStrength: 99, contrast: -5, preset: 'bogus' },
    pothole: { horizonHeight: 0.01, cvResolution: '999x999' },
    ai: { inputSize: 512 },
  });
  assert.equal(bad.language, 'en');
  assert.equal(bad.filters.dehazeStrength, 0.95);
  assert.equal(bad.filters.contrast, 0.5);
  assert.equal(bad.pothole.horizonHeight, 0.35);
  assert.equal(bad.pothole.cvResolution, '320x180');
  assert.equal(bad.ai.inputSize, 640);

  const errRes = parseSettingsJson('{not valid json');
  assert.equal(errRes.ok, false);
});

test('off preset zeros out enhancement sliders', () => {
  assert.equal(FILTER_PRESETS.off.dehazeStrength, 0);
  assert.equal(FILTER_PRESETS.off.sharpen, 0);
  assert.equal(FILTER_PRESETS.off.fogLampTint, 0);
  assert.equal(FILTER_PRESETS.off.contrast, 1);
});
