/**
 * Geospatial Disaster Zone Model, Multi-Criteria Priority Scoring,
 * Resource Fleet Allocation, and Flood-Aware Response Routing.
 * Region: Chennai Adyar & Velachery Flood Basin (NavIC Primary Service Area).
 */

export interface DisasterZone {
  id: string;
  name: string;
  lat: number;
  lon: number;
  radiusM: number;
  populationThousands: number;
  isolationFactor: number; // 0 (open) to 1 (completely cut off)
  nearestFacilityKm: number;
  priorWeight: number;
  baseDamageRate: number;
  peopleFound: number;
  buildingsSeen: number;
  buildingsDamaged: number;
  vehiclesFound: number;
}

export interface ResourceAllocation {
  boat: number;
  ambulance: number;
  medical: number;
  supply: number;
}

export interface RankedZone extends DisasterZone {
  priorityScore: number; // 0..1
  priorityPercent: number; // 0..100
  damagePercent: number;
  allocation: ResourceAllocation;
}

export interface FacilityNode {
  id: string;
  kind: 'hospital' | 'shelter' | 'base';
  code: 'H' | 'S' | 'R';
  name: string;
  lat: number;
  lon: number;
}

export interface RoadSegment {
  id: string;
  name: string;
  flooded: boolean;
  coords: [number, number][]; // [lat, lon][]
}

export const MAP_CENTER: [number, number] = [13.012, 80.236];

export const INITIAL_ZONES: readonly DisasterZone[] = [
  {
    id: 'A',
    name: 'Riverside (Kotturpuram)',
    lat: 13.0165,
    lon: 80.2415,
    radiusM: 480,
    populationThousands: 42,
    isolationFactor: 0.82,
    nearestFacilityKm: 3.2,
    priorWeight: 3.0,
    baseDamageRate: 0.6,
    peopleFound: 0,
    buildingsSeen: 0,
    buildingsDamaged: 0,
    vehiclesFound: 0,
  },
  {
    id: 'B',
    name: 'Old Market (Saidapet)',
    lat: 13.0218,
    lon: 80.2235,
    radiusM: 440,
    populationThousands: 65,
    isolationFactor: 0.52,
    nearestFacilityKm: 1.4,
    priorWeight: 2.1,
    baseDamageRate: 0.45,
    peopleFound: 0,
    buildingsSeen: 0,
    buildingsDamaged: 0,
    vehiclesFound: 0,
  },
  {
    id: 'C',
    name: 'Low Colony (Velachery)',
    lat: 12.9895,
    lon: 80.2215,
    radiusM: 520,
    populationThousands: 38,
    isolationFactor: 0.91,
    nearestFacilityKm: 4.1,
    priorWeight: 3.1,
    baseDamageRate: 0.7,
    peopleFound: 0,
    buildingsSeen: 0,
    buildingsDamaged: 0,
    vehiclesFound: 0,
  },
  {
    id: 'D',
    name: 'Harbour Road (Adyar)',
    lat: 13.0065,
    lon: 80.2585,
    radiusM: 420,
    populationThousands: 30,
    isolationFactor: 0.42,
    nearestFacilityKm: 2.0,
    priorWeight: 1.5,
    baseDamageRate: 0.35,
    peopleFound: 0,
    buildingsSeen: 0,
    buildingsDamaged: 0,
    vehiclesFound: 0,
  },
  {
    id: 'E',
    name: 'North Ridge (Guindy)',
    lat: 13.0145,
    lon: 80.2095,
    radiusM: 380,
    populationThousands: 22,
    isolationFactor: 0.2,
    nearestFacilityKm: 0.9,
    priorWeight: 0.7,
    baseDamageRate: 0.15,
    peopleFound: 0,
    buildingsSeen: 0,
    buildingsDamaged: 0,
    vehiclesFound: 0,
  },
];

export const FACILITIES: readonly FacilityNode[] = [
  { id: 'h1', kind: 'hospital', code: 'H', name: 'Adyar Trauma Hospital', lat: 13.0085, lon: 80.249 },
  { id: 'h2', kind: 'hospital', code: 'H', name: 'Guindy General Hospital', lat: 13.0255, lon: 80.214 },
  { id: 's1', kind: 'shelter', code: 'S', name: 'Besant High-Ground Shelter', lat: 12.999, lon: 80.264 },
  { id: 's2', kind: 'shelter', code: 'S', name: 'Velachery Relief Shelter', lat: 12.9825, lon: 80.236 },
  { id: 'r1', kind: 'base', code: 'R', name: 'NDRF / SDMA Relief Base', lat: 13.0305, lon: 80.2365 },
];

export const FLOOD_EXTENT_POLYGON: readonly [number, number][] = [
  [13.0205, 80.203],
  [13.0225, 80.217],
  [13.021, 80.231],
  [13.0185, 80.245],
  [13.013, 80.265],
  [12.999, 80.267],
  [12.992, 80.251],
  [12.9845, 80.232],
  [12.9835, 80.214],
  [12.995, 80.204],
  [13.008, 80.202],
];

export const BASELINE_RIVER_POLYGON: readonly [number, number][] = [
  [13.015, 80.203],
  [13.0165, 80.222],
  [13.0145, 80.242],
  [13.0095, 80.265],
  [13.0065, 80.265],
  [13.0115, 80.242],
  [13.0135, 80.222],
  [13.012, 80.203],
];

export const ROAD_SEGMENTS: readonly RoadSegment[] = [
  {
    id: 'rd-north',
    name: 'Anna Salai Arterial (Open)',
    flooded: false,
    coords: [
      [13.031, 80.206],
      [13.0305, 80.2365],
      [13.028, 80.262],
    ],
  },
  {
    id: 'rd-west',
    name: 'Guindy Bypass (Open)',
    flooded: false,
    coords: [
      [13.031, 80.209],
      [13.0145, 80.2095],
      [12.996, 80.208],
      [12.981, 80.211],
    ],
  },
  {
    id: 'rd-south',
    name: 'Outer Ring South (Open)',
    flooded: false,
    coords: [
      [12.981, 80.211],
      [12.9825, 80.236],
      [12.988, 80.262],
    ],
  },
  {
    id: 'rd-east',
    name: 'Coastal Avenue (Open)',
    flooded: false,
    coords: [
      [13.028, 80.262],
      [13.0065, 80.2585],
      [12.988, 80.262],
    ],
  },
  {
    id: 'rd-fl-center',
    name: 'Kotturpuram Bridge Corridor (Flooded)',
    flooded: true,
    coords: [
      [13.0218, 80.2235],
      [13.0165, 80.2415],
      [13.003, 80.24],
    ],
  },
  {
    id: 'rd-fl-vel',
    name: 'Velachery Main Road (Flooded)',
    flooded: true,
    coords: [
      [13.014, 80.222],
      [12.9895, 80.2215],
      [12.983, 80.221],
    ],
  },
];

export const AVAILABLE_TEAMS: ResourceAllocation = {
  boat: 4,
  ambulance: 3,
  medical: 2,
  supply: 5,
};

export interface PriorityBreakdown {
  peoplePts: number;
  damagePts: number;
  populationPts: number;
  isolationPts: number;
  facilityPts: number;
  totalPts: number;
}

/**
 * Explainable per-factor breakdown (sums to priority score out of 100):
 * 30% people found + 25% building damage + 20% population + 15% isolation + 10% facility distance.
 */
export function computeZoneBreakdown(z: DisasterZone): PriorityBreakdown {
  const peopleFactor = Math.min(1, z.peopleFound / 25);
  const damageFactor = z.buildingsSeen > 0 ? z.buildingsDamaged / z.buildingsSeen : 0;
  const popFactor = Math.min(1, z.populationThousands / 65);
  const isoFactor = Math.min(1, Math.max(0, z.isolationFactor));
  const facilityFactor = Math.min(1, z.nearestFacilityKm / 4.5);

  const peoplePts = +(30 * peopleFactor).toFixed(1);
  const damagePts = +(25 * damageFactor).toFixed(1);
  const populationPts = +(20 * popFactor).toFixed(1);
  const isolationPts = +(15 * isoFactor).toFixed(1);
  const facilityPts = +(10 * facilityFactor).toFixed(1);
  const totalPts = Math.round(
    30 * peopleFactor +
      25 * damageFactor +
      20 * popFactor +
      15 * isoFactor +
      10 * facilityFactor,
  );

  return {
    peoplePts,
    damagePts,
    populationPts,
    isolationPts,
    facilityPts,
    totalPts,
  };
}

/**
 * Priority Score = 30% people found + 25% building damage + 20% population
 *                + 15% isolation + 10% nearest facility distance
 */
export function computeZoneScore(z: DisasterZone): number {
  const peopleFactor = Math.min(1, z.peopleFound / 25);
  const damageFactor = z.buildingsSeen > 0 ? z.buildingsDamaged / z.buildingsSeen : 0;
  const popFactor = Math.min(1, z.populationThousands / 65);
  const isoFactor = Math.min(1, Math.max(0, z.isolationFactor));
  const facilityFactor = Math.min(1, z.nearestFacilityKm / 4.5);

  return (
    0.3 * peopleFactor +
    0.25 * damageFactor +
    0.2 * popFactor +
    0.15 * isoFactor +
    0.1 * facilityFactor
  );
}

/**
 * Largest-remainder (Hamilton) method so total allocated teams strictly equals fleet supply.
 */
export function rankAndAllocateZones(
  zones: readonly DisasterZone[],
  fleet: ResourceAllocation = AVAILABLE_TEAMS,
): RankedZone[] {
  const scored = zones
    .map((z) => {
      const s = computeZoneScore(z);
      const damagePercent =
        z.buildingsSeen > 0 ? Math.round((100 * z.buildingsDamaged) / z.buildingsSeen) : 0;
      return {
        ...z,
        priorityScore: s,
        priorityPercent: Math.round(s * 100),
        damagePercent,
        allocation: { boat: 0, ambulance: 0, medical: 0, supply: 0 },
      };
    })
    .sort((a, b) => b.priorityScore - a.priorityScore);

  const totalScore = scored.reduce((acc, z) => acc + z.priorityScore, 0) || 1;
  const keys: (keyof ResourceAllocation)[] = ['boat', 'ambulance', 'medical', 'supply'];

  for (const key of keys) {
    const totalUnits = fleet[key];
    const quotas = scored.map((z) => (totalUnits * z.priorityScore) / totalScore);
    const floors = quotas.map(Math.floor);
    const remainder = totalUnits - floors.reduce((a, b) => a + b, 0);

    quotas
      .map((q, idx) => ({ rem: q - floors[idx], idx }))
      .sort((a, b) => b.rem - a.rem)
      .slice(0, remainder)
      .forEach((item) => {
        floors[item.idx] += 1;
      });

    scored.forEach((z, idx) => {
      z.allocation[key] = floors[idx];
    });
  }

  return scored;
}

/**
 * Computes a flood-avoiding response corridor from the Relief Base (R)
 * to the target zone via open perimeter arterial roads.
 */
export function computeSafeResponseRoute(target: DisasterZone): [number, number][] {
  const base = FACILITIES.find((f) => f.kind === 'base')!;
  if (target.id === 'C' || target.id === 'E') {
    // Route west along Anna Salai -> south along Guindy Bypass -> target
    return [
      [base.lat, base.lon],
      [13.031, 80.209],
      [13.0145, 80.2095],
      [target.id === 'E' ? target.lat : 12.992, target.id === 'E' ? target.lon : 80.208],
      [target.lat, target.lon],
    ];
  }
  if (target.id === 'D' || target.id === 'A') {
    // Route east along Anna Salai -> Coastal Avenue -> target
    return [
      [base.lat, base.lon],
      [13.028, 80.262],
      [13.012, 80.26],
      [target.lat, target.lon],
    ];
  }
  // Zone B (Old Market / Saidapet): direct arterial approach from base
  return [
    [base.lat, base.lon],
    [13.029, 80.224],
    [target.lat, target.lon],
  ];
}
