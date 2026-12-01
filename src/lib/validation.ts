/**
 * Input Validation & Sanitization Utilities shared across API endpoints and UI boundaries.
 */
import type { UavPose } from './georeference';
import { INITIAL_ZONES, type DisasterZone } from './planner';

export function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

export function validateObserverCoords(
  body: unknown,
): { ok: true; lat: number; lon: number; altM: number } | { ok: false; error: string } {
  const raw = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const lat = raw.lat === undefined ? 13.012 : raw.lat;
  const lon = raw.lon === undefined ? 80.236 : raw.lon;
  const altM = raw.altM === undefined ? 90 : raw.altM;

  if (
    !isFiniteNumber(lat) ||
    lat < -90 ||
    lat > 90 ||
    !isFiniteNumber(lon) ||
    lon < -180 ||
    lon > 180 ||
    !isFiniteNumber(altM) ||
    altM < 0 ||
    altM > 50000
  ) {
    return { ok: false, error: 'Invalid observer coordinates or altitude.' };
  }
  return { ok: true, lat, lon, altM };
}

export function validateGeoreferencePayload(
  body: unknown,
): { ok: true; uPx: number; vPx: number; pose: UavPose } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'uPx, vPx, and pose are required.' };
  }
  const { uPx, vPx, pose } = body as Record<string, unknown>;
  if (!isFiniteNumber(uPx) || !isFiniteNumber(vPx) || !pose || typeof pose !== 'object') {
    return { ok: false, error: 'uPx, vPx, and pose are required.' };
  }
  if (uPx < 0 || uPx > 8192 || vPx < 0 || vPx > 8192) {
    return { ok: false, error: 'Pixel coordinates must be within [0, 8192].' };
  }

  const p = pose as Partial<UavPose>;
  if (
    !isFiniteNumber(p.latDeg) ||
    p.latDeg < -90 ||
    p.latDeg > 90 ||
    !isFiniteNumber(p.lonDeg) ||
    p.lonDeg < -180 ||
    p.lonDeg > 180 ||
    !isFiniteNumber(p.altAglMeters) ||
    p.altAglMeters <= 1 ||
    p.altAglMeters > 20000 ||
    !isFiniteNumber(p.rollDeg) ||
    p.rollDeg < -90 ||
    p.rollDeg > 90 ||
    !isFiniteNumber(p.pitchDeg) ||
    p.pitchDeg < -90 ||
    p.pitchDeg > 90 ||
    !isFiniteNumber(p.yawDeg) ||
    p.yawDeg < -360 ||
    p.yawDeg > 720
  ) {
    return { ok: false, error: 'Invalid UAV pose parameters.' };
  }

  return {
    ok: true,
    uPx,
    vPx,
    pose: {
      latDeg: p.latDeg,
      lonDeg: p.lonDeg,
      altAglMeters: p.altAglMeters,
      rollDeg: p.rollDeg,
      pitchDeg: p.pitchDeg,
      yawDeg: p.yawDeg,
    },
  };
}

export function sanitizeZones(rawInput: unknown): DisasterZone[] {
  const rawZones = Array.isArray(rawInput) && rawInput.length > 0 ? rawInput : INITIAL_ZONES;
  return rawZones.slice(0, 20).map((item: unknown, idx: number) => {
    const z = (item && typeof item === 'object' ? item : {}) as Partial<DisasterZone>;
    return {
      id: typeof z.id === 'string' && z.id.trim() ? z.id.trim().slice(0, 8) : `Z${idx}`,
      name: typeof z.name === 'string' && z.name.trim() ? z.name.trim().slice(0, 80) : `Zone ${idx + 1}`,
      lat: isFiniteNumber(z.lat) && z.lat >= -90 && z.lat <= 90 ? z.lat : 13.01,
      lon: isFiniteNumber(z.lon) && z.lon >= -180 && z.lon <= 180 ? z.lon : 80.23,
      radiusM: isFiniteNumber(z.radiusM) ? Math.max(50, Math.min(5000, z.radiusM)) : 400,
      populationThousands: isFiniteNumber(z.populationThousands)
        ? Math.max(0, Math.min(5000, z.populationThousands))
        : 20,
      isolationFactor: isFiniteNumber(z.isolationFactor)
        ? Math.max(0, Math.min(1, z.isolationFactor))
        : 0.5,
      nearestFacilityKm: isFiniteNumber(z.nearestFacilityKm)
        ? Math.max(0.1, Math.min(500, z.nearestFacilityKm))
        : 2.0,
      priorWeight: isFiniteNumber(z.priorWeight) ? Math.max(0.1, Math.min(20, z.priorWeight)) : 1.0,
      baseDamageRate: isFiniteNumber(z.baseDamageRate)
        ? Math.max(0, Math.min(1, z.baseDamageRate))
        : 0.3,
      peopleFound: isFiniteNumber(z.peopleFound) ? Math.max(0, Math.round(z.peopleFound)) : 0,
      buildingsSeen: isFiniteNumber(z.buildingsSeen) ? Math.max(0, Math.round(z.buildingsSeen)) : 0,
      buildingsDamaged: isFiniteNumber(z.buildingsDamaged)
        ? Math.max(0, Math.round(z.buildingsDamaged))
        : 0,
      vehiclesFound: isFiniteNumber(z.vehiclesFound) ? Math.max(0, Math.round(z.vehiclesFound)) : 0,
    };
  });
}

const MAX_BASE64_IMAGE_CHARS = 3_500_000;

export function parseBase64Image(
  imageBase64: unknown,
): { mimeType: 'image/png' | 'image/jpeg' | 'image/webp'; data: string } | null {
  if (typeof imageBase64 !== 'string' || imageBase64.length > MAX_BASE64_IMAGE_CHARS) {
    return null;
  }
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(imageBase64);
  if (!match) return null;
  return {
    mimeType: match[1] as 'image/png' | 'image/jpeg' | 'image/webp',
    data: match[2],
  };
}
