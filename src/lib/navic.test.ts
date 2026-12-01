import test from 'node:test';
import assert from 'node:assert/strict';
import { computeNavicFix, NAVIC_CONSTELLATION } from './navic';

test('NavIC constellation covers Indian subcontinent with >= 6 visible satellites', () => {
  const fix = computeNavicFix(13.012, 80.236, 90, 1700000000000);
  assert.equal(fix.constellation, 'NavIC (IRNSS)');
  assert.equal(fix.satellitesTracked, NAVIC_CONSTELLATION.length);
  assert.ok(fix.satellitesUsed >= 6, `Expected >=6 active satellites, got ${fix.satellitesUsed}`);
  assert.equal(fix.dualFreqLock, true);
  assert.equal(fix.ionoCorrectionApplied, true);
});

test('NavIC HDOP and CEP meet sub-10m regional accuracy target', () => {
  const fix = computeNavicFix(13.012, 80.236, 90, 1700000000000);
  assert.ok(fix.hdop > 0.5 && fix.hdop < 4.5, `Unexpected HDOP: ${fix.hdop}`);
  assert.ok(fix.pdop >= fix.hdop, 'PDOP must be >= HDOP');
  assert.ok(fix.estimatedCepMeters < 10, `Expected CEP < 10m, got ${fix.estimatedCepMeters}`);
});

test('NavIC observations contain valid elevation and azimuth bounds', () => {
  const fix = computeNavicFix(13.012, 80.236, 90, 1700000000000);
  for (const obs of fix.observations) {
    assert.ok(obs.azimuthDeg >= 0 && obs.azimuthDeg < 360);
    assert.ok(obs.elevationDeg >= -90 && obs.elevationDeg <= 90);
    assert.ok(obs.cn0DbHz > 30 && obs.cn0DbHz < 60);
  }
});
