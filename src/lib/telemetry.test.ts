import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFloodExtentKm2,
  computeMissionTotals,
  generateDetectionFromPose,
  interpolateUavPose,
  mulberry32,
} from './telemetry';
import { INITIAL_ZONES } from './planner';

test('mulberry32 produces deterministic pseudo-random stream', () => {
  const a = mulberry32(12345);
  const b = mulberry32(12345);
  assert.equal(a(), b());
  assert.equal(a(), b());
});

test('generateDetectionFromPose outputs valid georeferenced record within India region', () => {
  const rand = mulberry32(99);
  const det = generateDetectionFromPose(INITIAL_ZONES, rand, 1);
  assert.equal(det.id, 'det-1');
  assert.ok(['person', 'vehicle', 'building'].includes(det.cls));
  assert.ok(det.lat > 12.9 && det.lat < 13.1);
  assert.ok(det.lon > 80.1 && det.lon < 80.35);
  assert.equal(det.bboxPx.length, 4);
  assert.ok(det.errorMeters >= 0 && det.errorMeters < 20);
});

test('interpolateUavPose cycles smoothly across waypoints', () => {
  const p0 = interpolateUavPose(INITIAL_ZONES, 0);
  const p1 = interpolateUavPose(INITIAL_ZONES, 6);
  assert.ok(Math.abs(p0.lat - INITIAL_ZONES[0].lat) < 1e-6);
  assert.ok(p1.hdg >= 0 && p1.hdg < 360);
});

test('computeMissionTotals and computeFloodExtentKm2 aggregate zone counts cleanly', () => {
  const zones = INITIAL_ZONES.map((z, i) => ({
    ...z,
    peopleFound: i === 0 ? 5 : 0,
    vehiclesFound: i === 1 ? 3 : 0,
    buildingsSeen: i === 0 ? 10 : 0,
    buildingsDamaged: i === 0 ? 4 : 0,
  }));
  const totals = computeMissionTotals(zones, 18);
  assert.equal(totals.total, 18);
  assert.equal(totals.people, 5);
  assert.equal(totals.vehicles, 3);
  assert.equal(totals.buildings, 10);
  assert.equal(totals.damagePct, 40);
  assert.ok(computeFloodExtentKm2(18) >= 11.5);
});
