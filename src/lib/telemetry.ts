/**
 * Pure Telemetry & Mission Simulation Helpers.
 * Decoupled from React UI for deterministic testing and cleaner component boundaries.
 */
import {
  DEFAULT_UAV_INTRINSICS,
  haversineMeters,
  projectPixelToWgs84,
  type GeoreferencedDetection,
} from './georeference';
import type { NavicFixTelemetry } from './navic';
import type { DisasterZone, RankedZone } from './planner';

export function mulberry32(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateDetectionFromPose(
  zones: readonly DisasterZone[],
  rand: () => number,
  counter: number,
): GeoreferencedDetection {
  const totalWeight = zones.reduce((acc, z) => acc + z.priorWeight, 0);
  let r = rand() * totalWeight;
  let targetZone = zones[0];
  for (const z of zones) {
    r -= z.priorWeight;
    if (r <= 0) {
      targetZone = z;
      break;
    }
  }

  const u = rand();
  const cls: 'person' | 'vehicle' | 'building' =
    u < 0.34 ? 'person' : u < 0.58 ? 'vehicle' : 'building';
  const damaged = cls === 'building' && rand() < targetZone.baseDamageRate;

  const angle = rand() * Math.PI * 2;
  const radialM = Math.sqrt(rand()) * (targetZone.radiusM * 0.72);
  const dLat = (radialM * Math.cos(angle)) / 111320;
  const dLon =
    (radialM * Math.sin(angle)) / (111320 * Math.cos((targetZone.lat * Math.PI) / 180));

  const uPx = Math.round(280 + rand() * 1360);
  const vPx = Math.round(180 + rand() * 720);
  const pose = {
    latDeg: targetZone.lat + dLat,
    lonDeg: targetZone.lon + dLon,
    altAglMeters: 90,
    rollDeg: (rand() - 0.5) * 3.0,
    pitchDeg: (rand() - 0.5) * 3.0,
    yawDeg: Math.round(rand() * 360),
  };

  const projected = projectPixelToWgs84(uPx, vPx, pose, DEFAULT_UAV_INTRINSICS);
  const noiseAngle = rand() * Math.PI * 2;
  const noiseDist = Math.abs((rand() + rand() + rand()) / 3 - 0.5) * 16 + rand() * 3.2;
  const trueLat = projected.lat + (noiseDist * Math.cos(noiseAngle)) / 111320;
  const trueLon =
    projected.lon +
    (noiseDist * Math.sin(noiseAngle)) / (111320 * Math.cos((projected.lat * Math.PI) / 180));
  const errorMeters = +haversineMeters(projected.lat, projected.lon, trueLat, trueLon).toFixed(2);
  const boxSize = cls === 'person' ? 18 : cls === 'vehicle' ? 34 : 44;

  return {
    id: `det-${counter}`,
    cls,
    damaged,
    confidence: +(0.66 + rand() * 0.31).toFixed(2),
    lat: projected.lat,
    lon: projected.lon,
    zoneId: targetZone.id,
    bboxPx: [uPx, vPx, boxSize, boxSize],
    errorMeters,
    timestamp: new Date().toISOString(),
    navicIonoCorrected: true,
    simulated: true,
  };
}

export function interpolateUavPose(
  waypoints: readonly DisasterZone[],
  timeSec: number,
  speed = 0.08,
): { lat: number; lon: number; hdg: number } {
  if (waypoints.length === 0) return { lat: 13.012, lon: 80.236, hdg: 0 };
  if (waypoints.length === 1) return { lat: waypoints[0].lat, lon: waypoints[0].lon, hdg: 0 };

  const tNorm = (((timeSec * speed) % waypoints.length) + waypoints.length) % waypoints.length;
  const i0 = Math.floor(tNorm);
  const i1 = (i0 + 1) % waypoints.length;
  const frac = tNorm - i0;
  const smooth = frac * frac * (3 - 2 * frac);
  const z0 = waypoints[i0];
  const z1 = waypoints[i1];
  const lat = z0.lat + (z1.lat - z0.lat) * smooth;
  const lon = z0.lon + (z1.lon - z0.lon) * smooth;
  const hdg = Math.round(
    ((Math.atan2(z1.lon - z0.lon, z1.lat - z0.lat) * 180) / Math.PI + 360) % 360,
  );
  return { lat, lon, hdg };
}

export interface MissionTotals {
  total: number;
  people: number;
  vehicles: number;
  buildings: number;
  damagePct: number;
}

export function computeMissionTotals(
  zones: readonly DisasterZone[],
  detectionCount: number,
): MissionTotals {
  let people = 0;
  let vehicles = 0;
  let buildings = 0;
  let damaged = 0;
  for (const z of zones) {
    people += z.peopleFound;
    vehicles += z.vehiclesFound;
    buildings += z.buildingsSeen;
    damaged += z.buildingsDamaged;
  }
  const damagePct = buildings > 0 ? Math.round((100 * damaged) / buildings) : 0;
  return {
    total: detectionCount,
    people,
    vehicles,
    buildings,
    damagePct,
  };
}

export function computeFloodExtentKm2(detectionCount: number): number {
  const base = 11.8 + Math.min(detectionCount * 0.012, 3.8);
  return +(base + Math.sin(detectionCount / 14) * 0.15).toFixed(1);
}

export interface AgentPipelineStage {
  name: string;
  summary: string;
  active: boolean;
}

export function buildAgentStages(params: {
  rankedZones: readonly RankedZone[];
  selectedZoneId: string | null;
  totals: MissionTotals;
  floodExtentKm2: number;
  navicFix: NavicFixTelemetry;
  meanErrorM: number;
  agentStepIndex: number;
}): AgentPipelineStage[] {
  const { rankedZones, selectedZoneId, totals, floodExtentKm2, navicFix, meanErrorM, agentStepIndex } =
    params;
  const top = rankedZones[0];
  const selected = rankedZones.find((z) => z.id === selectedZoneId) || top;
  const boats = top?.allocation.boat ?? 0;
  const ambs = top?.allocation.ambulance ?? 0;

  return [
    {
      name: '1. Image Interpretation Agent',
      summary: `${totals.people} people, ${totals.vehicles} vehicles, and ${totals.buildings} structures tracked on UAV feed.`,
      active: agentStepIndex === 0,
    },
    {
      name: '2. Damage & Flood Agent',
      summary: `${selected?.name ?? 'Zone A'}: ${selected?.damagePercent ?? 0}% structural damage · ${floodExtentKm2.toFixed(1)} km² flood extent.`,
      active: agentStepIndex === 1,
    },
    {
      name: '3. Spatial & NavIC Georeferencing Agent',
      summary: `NavIC ${navicFix.satellitesUsed}/${navicFix.satellitesTracked} SVs (HDOP ${navicFix.hdop}) · Mean error ${meanErrorM.toFixed(1)} m.`,
      active: agentStepIndex === 2,
    },
    {
      name: '4. Multi-Criteria Prioritisation Agent',
      summary: `${top?.name ?? 'Zone A'} ranked #1 (Score ${top?.priorityPercent ?? 0}/100).`,
      active: agentStepIndex === 3,
    },
    {
      name: '5. Emergency Dispatch Agent',
      summary: `Route avoids flooded corridors · Assigned ${boats} ${boats === 1 ? 'boat' : 'boats'}, ${ambs} ${ambs === 1 ? 'ambulance' : 'ambulances'} to ${top?.name ?? 'Zone A'}.`,
      active: agentStepIndex === 4,
    },
  ];
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
