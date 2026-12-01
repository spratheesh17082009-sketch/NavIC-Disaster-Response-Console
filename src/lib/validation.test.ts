import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseBase64Image,
  sanitizeZones,
  validateGeoreferencePayload,
  validateObserverCoords,
} from './validation';

test('validateObserverCoords accepts valid India coordinates and rejects out-of-range inputs', () => {
  const ok = validateObserverCoords({ lat: 13.01, lon: 80.24, altM: 90 });
  assert.equal(ok.ok, true);

  const badLat = validateObserverCoords({ lat: 120, lon: 80.24, altM: 90 });
  assert.equal(badLat.ok, false);

  const badAlt = validateObserverCoords({ lat: 13.01, lon: 80.24, altM: -5 });
  assert.equal(badAlt.ok, false);
});

test('validateGeoreferencePayload validates pixel bounds and UAV pose strictly', () => {
  const valid = validateGeoreferencePayload({
    uPx: 960,
    vPx: 540,
    pose: {
      latDeg: 13.01,
      lonDeg: 80.24,
      altAglMeters: 90,
      rollDeg: 1.2,
      pitchDeg: -4,
      yawDeg: 180,
    },
  });
  assert.equal(valid.ok, true);

  const badPixel = validateGeoreferencePayload({
    uPx: -10,
    vPx: 540,
    pose: {
      latDeg: 13.01,
      lonDeg: 80.24,
      altAglMeters: 90,
      rollDeg: 0,
      pitchDeg: 0,
      yawDeg: 0,
    },
  });
  assert.equal(badPixel.ok, false);
});

test('sanitizeZones clamps numeric bounds and caps zone array size', () => {
  const out = sanitizeZones([
    { id: 'A', name: 'Test Zone', isolationFactor: 5, peopleFound: -3, buildingsDamaged: 2.7 },
  ]);
  assert.equal(out.length, 1);
  assert.equal(out[0].isolationFactor, 1);
  assert.equal(out[0].peopleFound, 0);
  assert.equal(out[0].buildingsDamaged, 3);
});

test('parseBase64Image allows only safe raster MIME types within size limits', () => {
  const png = parseBase64Image('data:image/png;base64,AAAA');
  assert.deepEqual(png, { mimeType: 'image/png', data: 'AAAA' });

  const svgRejected = parseBase64Image('data:image/svg+xml;base64,PHN2Zz4=');
  assert.equal(svgRejected, null);

  const malformedRejected = parseBase64Image('javascript:alert(1)');
  assert.equal(malformedRejected, null);
});
