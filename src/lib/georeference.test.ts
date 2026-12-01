import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_UAV_INTRINSICS,
  detectionsToCsv,
  detectionsToGeoJson,
  evaluateGeoreferencingAccuracy,
  haversineMeters,
  projectPixelToWgs84,
} from './georeference';

test('Nadir center pixel projects directly below UAV GNSS position', () => {
  const pose = {
    latDeg: 13.0165,
    lonDeg: 80.2415,
    altAglMeters: 90,
    rollDeg: 0,
    pitchDeg: 0,
    yawDeg: 0,
  };
  const result = projectPixelToWgs84(
    DEFAULT_UAV_INTRINSICS.imageWidthPx / 2,
    DEFAULT_UAV_INTRINSICS.imageHeightPx / 2,
    pose,
  );
  const err = haversineMeters(pose.latDeg, pose.lonDeg, result.lat, result.lon);
  assert.ok(err < 0.25, `Expected nadir error < 0.25m, got ${err}`);
});

test('Off-center pixel shifts ground coordinates according to heading', () => {
  const poseNorth = {
    latDeg: 13.0165,
    lonDeg: 80.2415,
    altAglMeters: 100,
    rollDeg: 0,
    pitchDeg: 0,
    yawDeg: 0,
  };
  const eastPixel = projectPixelToWgs84(1440, 540, poseNorth);
  assert.ok(eastPixel.lon > poseNorth.lonDeg, 'Right of center when facing North should be East');
  assert.ok(eastPixel.groundEastM > 20);
});

test('Accuracy evaluator computes mean, median, RMSE, and 10m compliance', () => {
  const metrics = evaluateGeoreferencingAccuracy([2.0, 4.0, 6.0, 12.0]);
  assert.equal(metrics.count, 4);
  assert.equal(metrics.meanErrorM, 6.0);
  assert.equal(metrics.medianErrorM, 5.0);
  assert.equal(metrics.within10mPct, 75);
  assert.equal(metrics.meetsTarget, true);

  const failing = evaluateGeoreferencingAccuracy([11.0, 15.0]);
  assert.equal(failing.meetsTarget, false);
});

test('GeoJSON and CSV exporters produce valid structured output', () => {
  const sample = [
    {
      id: 'det-1',
      cls: 'person' as const,
      damaged: false,
      confidence: 0.91,
      lat: 13.0165,
      lon: 80.2415,
      zoneId: 'A',
      bboxPx: [120, 240, 18, 22] as [number, number, number, number],
      errorMeters: 3.4,
      timestamp: '2026-11-30T12:00:00.000Z',
      navicIonoCorrected: true,
      simulated: true,
    },
  ];
  const geo = JSON.parse(detectionsToGeoJson(sample));
  assert.equal(geo.type, 'FeatureCollection');
  assert.equal(geo.features.length, 1);
  assert.deepEqual(geo.features[0].geometry.coordinates, [80.2415, 13.0165]);

  const csv = detectionsToCsv(sample);
  const lines = csv.split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].includes('latitude,longitude'));
  assert.ok(lines[1].includes('13.016500,80.241500'));
});

test('Accuracy evaluator handles empty list and computes P95 metric accurately', () => {
  const empty = evaluateGeoreferencingAccuracy([]);
  assert.equal(empty.count, 0);
  assert.equal(empty.p95ErrorM, 0);
  assert.equal(empty.meetsTarget, true);

  const sample = evaluateGeoreferencingAccuracy([1.2, 2.5, 3.1, 4.0, 5.5, 6.2, 7.8, 8.9, 9.4, 14.0]);
  assert.equal(sample.within10mPct, 90);
  assert.ok(sample.p95ErrorM >= 8.9 && sample.p95ErrorM <= 14.0);
  assert.equal(sample.meetsTarget, true);
});

test('Oblique pitch shifts projected ground point forward along UAV heading', () => {
  const pitchedNorth = projectPixelToWgs84(960, 540, {
    latDeg: 13.012,
    lonDeg: 80.236,
    altAglMeters: 90,
    rollDeg: 0,
    pitchDeg: 10,
    yawDeg: 0,
  });
  assert.ok(pitchedNorth.groundNorthM > 10);
  assert.ok(pitchedNorth.lat > 13.012);
});

