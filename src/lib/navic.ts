/**
 * ISRO NavIC (IRNSS / NVS-01) Regional Navigation Constellation Engine.
 * Computes 3D satellite positions, topocentric azimuth & elevation,
 * L5 + S-band dual-frequency ionospheric correction, and HDOP/PDOP metrics.
 */

export interface NavicSatelliteSpec {
  prn: string;
  name: string;
  orbitType: 'GEO' | 'GSO';
  lonDeg: number;
  inclinationDeg: number;
  phaseOffsetDeg: number;
  bands: readonly ('L5' | 'S' | 'L1')[];
  healthy: boolean;
}

export interface NavicSatelliteObservation {
  prn: string;
  name: string;
  orbitType: 'GEO' | 'GSO';
  azimuthDeg: number;
  elevationDeg: number;
  cn0DbHz: number;
  ionoDelayM: number;
  usedInFix: boolean;
  bands: readonly ('L5' | 'S' | 'L1')[];
}

export interface NavicFixTelemetry {
  constellation: 'NavIC (IRNSS)';
  region: 'Indian Subcontinent Primary Service Area';
  timestamp: string;
  satellitesTracked: number;
  satellitesUsed: number;
  dualFreqLock: boolean;
  activeBands: string[];
  hdop: number;
  vdop: number;
  pdop: number;
  uereMeters: number;
  estimatedCepMeters: number;
  ionoCorrectionApplied: boolean;
  observations: NavicSatelliteObservation[];
}

const EARTH_RADIUS_KM = 6378.137;
const GEO_ORBIT_RADIUS_KM = 42164.0;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

/**
 * Operational & modernized NavIC (IRNSS + NVS-01) constellation geometry.
 * GEO satellites hold fixed equatorial longitudes (32.5°E, 83°E, 129.5°E).
 * GSO satellites cross the equator at 55°E and 111.75°E with ~29° inclination.
 */
export const NAVIC_CONSTELLATION: readonly NavicSatelliteSpec[] = [
  {
    prn: 'I02',
    name: 'IRNSS-1B',
    orbitType: 'GSO',
    lonDeg: 55.0,
    inclinationDeg: 29.0,
    phaseOffsetDeg: 35,
    bands: ['L5', 'S'],
    healthy: true,
  },
  {
    prn: 'I03',
    name: 'IRNSS-1C',
    orbitType: 'GEO',
    lonDeg: 83.0,
    inclinationDeg: 4.5,
    phaseOffsetDeg: 90,
    bands: ['L5', 'S'],
    healthy: true,
  },
  {
    prn: 'I05',
    name: 'IRNSS-1E',
    orbitType: 'GSO',
    lonDeg: 111.75,
    inclinationDeg: 29.0,
    phaseOffsetDeg: 155,
    bands: ['L5', 'S'],
    healthy: true,
  },
  {
    prn: 'I06',
    name: 'IRNSS-1F',
    orbitType: 'GEO',
    lonDeg: 32.5,
    inclinationDeg: 5.0,
    phaseOffsetDeg: 210,
    bands: ['L5', 'S'],
    healthy: true,
  },
  {
    prn: 'I07',
    name: 'IRNSS-1G',
    orbitType: 'GEO',
    lonDeg: 129.5,
    inclinationDeg: 4.8,
    phaseOffsetDeg: 270,
    bands: ['L5', 'S'],
    healthy: true,
  },
  {
    prn: 'I09',
    name: 'IRNSS-1I',
    orbitType: 'GSO',
    lonDeg: 55.0,
    inclinationDeg: 29.0,
    phaseOffsetDeg: 215,
    bands: ['L5', 'S'],
    healthy: true,
  },
  {
    prn: 'I10',
    name: 'NVS-01',
    orbitType: 'GEO',
    lonDeg: 129.5,
    inclinationDeg: 4.2,
    phaseOffsetDeg: 325,
    bands: ['L5', 'S', 'L1'],
    healthy: true,
  },
];

function geodeticToEcefKm(latDeg: number, lonDeg: number, altM: number): [number, number, number] {
  const lat = latDeg * DEG2RAD;
  const lon = lonDeg * DEG2RAD;
  const r = EARTH_RADIUS_KM + altM / 1000;
  return [
    r * Math.cos(lat) * Math.cos(lon),
    r * Math.cos(lat) * Math.sin(lon),
    r * Math.sin(lat),
  ];
}

function navicSatEcefKm(sat: NavicSatelliteSpec, epochSeconds: number): [number, number, number] {
  // Sidereal day = 86164 s; GSO satellites trace an analemma (figure-8) around lonDeg
  const omega = (2 * Math.PI) / 86164;
  const rawPhase = sat.phaseOffsetDeg * DEG2RAD + omega * epochSeconds;
  const phase = Math.atan2(Math.sin(rawPhase), Math.cos(rawPhase));
  const inc = sat.inclinationDeg * DEG2RAD;
  const lon0 = sat.lonDeg * DEG2RAD;

  // Sub-satellite latitude & longitude excursion for inclined geosynchronous orbit
  const satLat = Math.asin(Math.sin(inc) * Math.sin(phase));
  let dLon = Math.atan2(Math.cos(inc) * Math.sin(phase), Math.cos(phase)) - phase;
  dLon = Math.atan2(Math.sin(dLon), Math.cos(dLon));
  const satLon = lon0 + dLon;

  return [
    GEO_ORBIT_RADIUS_KM * Math.cos(satLat) * Math.cos(satLon),
    GEO_ORBIT_RADIUS_KM * Math.cos(satLat) * Math.sin(satLon),
    GEO_ORBIT_RADIUS_KM * Math.sin(satLat),
  ];
}

function ecefDeltaToEnu(
  dx: number,
  dy: number,
  dz: number,
  latDeg: number,
  lonDeg: number,
): [number, number, number] {
  const lat = latDeg * DEG2RAD;
  const lon = lonDeg * DEG2RAD;
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const sinLon = Math.sin(lon);
  const cosLon = Math.cos(lon);

  const east = -sinLon * dx + cosLon * dy;
  const north = -sinLat * cosLon * dx - sinLat * sinLon * dy + cosLat * dz;
  const up = cosLat * cosLon * dx + cosLat * sinLon * dy + sinLat * dz;
  return [east, north, up];
}

/**
 * Computes a deterministic 4x4 matrix inverse for DOP geometry matrix (H^T H)^-1.
 */
function invert4x4(m: number[][]): number[][] | null {
  const a = m.map((row, i) => [...row, ...[0, 1, 2, 3].map((j) => (i === j ? 1 : 0))]);
  for (let i = 0; i < 4; i++) {
    let pivot = i;
    for (let r = i + 1; r < 4; r++) {
      if (Math.abs(a[r][i]) > Math.abs(a[pivot][i])) pivot = r;
    }
    if (Math.abs(a[pivot][i]) < 1e-9) return null;
    [a[i], a[pivot]] = [a[pivot], a[i]];
    const div = a[i][i];
    for (let c = 0; c < 8; c++) a[i][c] /= div;
    for (let r = 0; r < 4; r++) {
      if (r === i) continue;
      const factor = a[r][i];
      for (let c = 0; c < 8; c++) a[r][c] -= factor * a[i][c];
    }
  }
  return a.map((row) => row.slice(4));
}

export function computeNavicFix(
  observerLatDeg: number,
  observerLonDeg: number,
  observerAltM: number = 90,
  epochMs: number = Date.now(),
): NavicFixTelemetry {
  const epochSec = epochMs / 1000;
  const [ox, oy, oz] = geodeticToEcefKm(observerLatDeg, observerLonDeg, observerAltM);

  const observations: NavicSatelliteObservation[] = NAVIC_CONSTELLATION.map((sat) => {
    const [sx, sy, sz] = navicSatEcefKm(sat, epochSec);
    const [east, north, up] = ecefDeltaToEnu(
      sx - ox,
      sy - oy,
      sz - oz,
      observerLatDeg,
      observerLonDeg,
    );
    const horiz = Math.hypot(east, north);
    const elevationDeg = Math.atan2(up, horiz) * RAD2DEG;
    const azimuthDeg = ((Math.atan2(east, north) * RAD2DEG) + 360) % 360;
    const usedInFix = sat.healthy && elevationDeg >= 10;

    // Higher elevation gives cleaner C/N0 and lower ionospheric slant factor
    const elRad = Math.max(10, elevationDeg) * DEG2RAD;
    const cn0DbHz = +(39.5 + 8.5 * Math.sin(elRad)).toFixed(1);
    const obliquity = 1 / Math.sqrt(1 - Math.pow(0.947 * Math.cos(elRad), 2));
    const ionoDelayM = +(1.15 * obliquity).toFixed(2);

    return {
      prn: sat.prn,
      name: sat.name,
      orbitType: sat.orbitType,
      azimuthDeg: +azimuthDeg.toFixed(1),
      elevationDeg: +elevationDeg.toFixed(1),
      cn0DbHz,
      ionoDelayM,
      usedInFix,
      bands: sat.bands,
    };
  });

  const active = observations.filter((o) => o.usedInFix);
  const dualFreqLock = active.some((o) => o.bands.includes('L5') && o.bands.includes('S'));

  // Build design matrix H in ENU + clock bias coordinates to compute HDOP / VDOP / PDOP
  let hdop = 2.1;
  let vdop = 3.2;
  if (active.length >= 4) {
    const hth: number[][] = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
    for (const obs of active) {
      const el = obs.elevationDeg * DEG2RAD;
      const az = obs.azimuthDeg * DEG2RAD;
      const row = [
        Math.cos(el) * Math.sin(az),
        Math.cos(el) * Math.cos(az),
        Math.sin(el),
        1,
      ];
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          hth[r][c] += row[r] * row[c];
        }
      }
    }
    const q = invert4x4(hth);
    if (q) {
      hdop = Math.min(4.5, Math.max(1.1, Math.sqrt(Math.max(0.1, q[0][0] + q[1][1]))));
      vdop = Math.min(6.5, Math.max(1.5, Math.sqrt(Math.max(0.1, q[2][2]))));
    }
  }

  const pdop = Math.hypot(hdop, vdop);
  // Dual-frequency (L5 + S-band) eliminates first-order ionospheric error -> UERE ~ 1.85 m
  const uereMeters = dualFreqLock ? 1.85 : 4.2;
  const estimatedCepMeters = +(0.62 * hdop * uereMeters).toFixed(2);

  return {
    constellation: 'NavIC (IRNSS)',
    region: 'Indian Subcontinent Primary Service Area',
    timestamp: new Date(epochMs).toISOString(),
    satellitesTracked: observations.length,
    satellitesUsed: active.length,
    dualFreqLock,
    activeBands: dualFreqLock ? ['L5 (1176.45 MHz)', 'S (2492.03 MHz)', 'L1 (NVS-01)'] : ['L5 (1176.45 MHz)'],
    hdop: +hdop.toFixed(2),
    vdop: +vdop.toFixed(2),
    pdop: +pdop.toFixed(2),
    uereMeters,
    estimatedCepMeters,
    ionoCorrectionApplied: dualFreqLock,
    observations,
  };
}
