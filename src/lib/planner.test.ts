import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AVAILABLE_TEAMS,
  computeSafeResponseRoute,
  computeZoneScore,
  INITIAL_ZONES,
  rankAndAllocateZones,
} from './planner';

test('Priority score reflects people, damage, population, isolation, and facility distance', () => {
  const low = { ...INITIAL_ZONES[4], peopleFound: 0, buildingsSeen: 10, buildingsDamaged: 0 };
  const high = { ...INITIAL_ZONES[2], peopleFound: 25, buildingsSeen: 10, buildingsDamaged: 8 };
  assert.ok(computeZoneScore(high) > computeZoneScore(low));
});

test('Resource allocation conserves total available fleet exactly', () => {
  const zones = INITIAL_ZONES.map((z, i) => ({
    ...z,
    peopleFound: (5 - i) * 4,
    buildingsSeen: 20,
    buildingsDamaged: (5 - i) * 2,
  }));
  const ranked = rankAndAllocateZones(zones, AVAILABLE_TEAMS);

  const sums = ranked.reduce(
    (acc, z) => ({
      boat: acc.boat + z.allocation.boat,
      ambulance: acc.ambulance + z.allocation.ambulance,
      medical: acc.medical + z.allocation.medical,
      supply: acc.supply + z.allocation.supply,
    }),
    { boat: 0, ambulance: 0, medical: 0, supply: 0 },
  );

  assert.deepEqual(sums, AVAILABLE_TEAMS);
  assert.ok(ranked[0].priorityScore >= ranked[1].priorityScore);
});

test('Safe response route starts at NDRF Relief Base and reaches target zone', () => {
  const target = INITIAL_ZONES[2]; // Low Colony (Velachery)
  const route = computeSafeResponseRoute(target);
  assert.ok(route.length >= 3);
  assert.deepEqual(route[route.length - 1], [target.lat, target.lon]);
});
