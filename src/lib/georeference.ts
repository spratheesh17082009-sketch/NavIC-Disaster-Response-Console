/**
 * UAV Pinhole Camera + NavIC GNSS Georeferencing Engine.
 * Converts 2D image pixel detections into WGS84 real-world coordinates
 * using camera intrinsic parameters, UAV orientation (roll/pitch/yaw),
 * and NavIC GNSS position, then evaluates positional error against <= 10 m target.
 */

export interface CameraIntrinsics {
  focalLengthMm: number;
  sensorWidthMm: number;
  sensorHeightMm: number;
  imageWidthPx: number;
  imageHeightPx: number;
  k1RadialDistortion: number;
}

export interface UavPose {
  latDeg: number;
  lonDeg: number;
  altAglMeters: number;
  rollDeg: number;
  pitchDeg: number;
  yawDeg: number; // Heading clockwise from True North (0 = North, 90 = East)
}

export interface PixelDetectionInput {
  cls: 'person' | 'vehicle' | 'building';
  damaged?: boolean;
  confidence: number;
  uPx: number;
  vPx: number;
  boxWidthPx: number;
  boxHeightPx: number;
  zoneId: string;
  timestamp: string;
}

export interface GeoreferencedDetection {
  id: string;
  cls: 'person' | 'vehicle' | 'building';
  damaged: boolean;
  confidence: number;
  lat: number;
  lon: number;
  zoneId: string;
  bboxPx: [number, number, number, number];
  errorMeters: number;
  timestamp: string;
  navicIonoCorrected: boolean;
  simulated: boolean;
}

export const DEFAULT_UAV_INTRINSICS: CameraIntrinsics = {
  focalLengthMm: 24.0,
  sensorWidthMm: 35.9,
  sensorHeightMm: 24.0,
  imageWidthPx: 1920,
  imageHeightPx: 1080,
  k1RadialDistortion: -0.014,
};

const EARTH_RADIUS_M = 6371000;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

/**
 * Haversine ground distance in meters between two WGS84 coordinates.
 */
export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = (lat2 - lat1) * DEG2RAD;
  const dLon = (lon2 - lon1) * DEG2RAD;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * DEG2RAD) * Math.cos(lat2 * DEG2RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Projects a pixel coordinate (u, v) through camera intrinsics and UAV Euler attitude
 * onto the flat ground plane (z = 0 in ENU) relative to the UAV nadir.
 */
export function projectPixelToWgs84(
  uPx: number,
  vPx: number,
  pose: UavPose,
  intrinsics: CameraIntrinsics = DEFAULT_UAV_INTRINSICS,
): { lat: number; lon: number; groundEastM: number; groundNorthM: number } {
  const cx = intrinsics.imageWidthPx / 2;
  const cy = intrinsics.imageHeightPx / 2;
  const fx = (intrinsics.focalLengthMm / intrinsics.sensorWidthMm) * intrinsics.imageWidthPx;
  const fy = (intrinsics.focalLengthMm / intrinsics.sensorHeightMm) * intrinsics.imageHeightPx;

  // Normalized image plane coordinates with first-order radial undistortion
  let xn = (uPx - cx) / fx;
  let yn = (vPx - cy) / fy;
  const r2 = xn * xn + yn * yn;
  const undistort = 1 - intrinsics.k1RadialDistortion * r2;
  xn *= undistort;
  yn *= undistort;

  // Camera frame: +x right, +y down in image, +z optical axis pointing straight down (nadir)
  // Convert to UAV body frame (East-North-Down when yaw=0, roll=0, pitch=0):
  // Image right -> East (+x), image up (-yn) -> North (+y), optical axis -> Down (-up)
  let vx = xn;
  let vy = -yn;
  let vz = -1.0;

  // Apply roll (around forward/North axis)
  const roll = pose.rollDeg * DEG2RAD;
  const cosR = Math.cos(roll);
  const sinR = Math.sin(roll);
  const vx1 = vx * cosR - vz * sinR;
  const vy1 = vy;
  const vz1 = vx * sinR + vz * cosR;

  // Apply pitch (around right/East axis)
  const pitch = pose.pitchDeg * DEG2RAD;
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const vx2 = vx1;
  const vy2 = vy1 * cosP - vz1 * sinP;
  const vz2 = vy1 * sinP + vz1 * cosP;

  // Apply yaw (heading clockwise from North around Up axis)
  const yaw = pose.yawDeg * DEG2RAD;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const rayEast = vx2 * cosY + vy2 * sinY;
  const rayNorth = -vx2 * sinY + vy2 * cosY;
  const rayUp = vz2;

  // Intersect ray with ground plane at -pose.altAglMeters
  const downComponent = Math.max(0.15, -rayUp);
  const scale = pose.altAglMeters / downComponent;
  const groundEastM = rayEast * scale;
  const groundNorthM = rayNorth * scale;

  const dLat = (groundNorthM / EARTH_RADIUS_M) * RAD2DEG;
  const dLon = (groundEastM / (EARTH_RADIUS_M * Math.cos(pose.latDeg * DEG2RAD))) * RAD2DEG;

  return {
    lat: +(pose.latDeg + dLat).toFixed(6),
    lon: +(pose.lonDeg + dLon).toFixed(6),
    groundEastM: +groundEastM.toFixed(2),
    groundNorthM: +groundNorthM.toFixed(2),
  };
}

export interface AccuracyMetrics {
  count: number;
  meanErrorM: number;
  medianErrorM: number;
  p95ErrorM: number;
  rmseMeters: number;
  within10mPct: number;
  meetsTarget: boolean;
}

export function evaluateGeoreferencingAccuracy(errorsM: readonly number[]): AccuracyMetrics {
  const count = errorsM.length;
  if (count === 0) {
    return {
      count: 0,
      meanErrorM: 0,
      medianErrorM: 0,
      p95ErrorM: 0,
      rmseMeters: 0,
      within10mPct: 0,
      meetsTarget: true,
    };
  }
  const sorted = [...errorsM].sort((a, b) => a - b);
  const sum = errorsM.reduce((acc, v) => acc + v, 0);
  const sumSq = errorsM.reduce((acc, v) => acc + v * v, 0);
  const within10 = errorsM.filter((e) => e <= 10).length;
  const meanErrorM = sum / count;
  const medianErrorM =
    count % 2 === 1 ? sorted[(count - 1) / 2] : (sorted[count / 2 - 1] + sorted[count / 2]) / 2;
  const p95Index = Math.min(count - 1, Math.floor(0.95 * (count - 1)));
  const p95ErrorM = sorted[p95Index];

  return {
    count,
    meanErrorM: +meanErrorM.toFixed(2),
    medianErrorM: +medianErrorM.toFixed(2),
    p95ErrorM: +p95ErrorM.toFixed(2),
    rmseMeters: +Math.sqrt(sumSq / count).toFixed(2),
    within10mPct: Math.round((100 * within10) / count),
    meetsTarget: meanErrorM <= 10.0,
  };
}

export function detectionsToGeoJson(detections: readonly GeoreferencedDetection[]): string {
  const featureCollection = {
    type: 'FeatureCollection',
    metadata: {
      crs: 'urn:ogc:def:crs:OGC:1.3:CRS84',
      navigationSystem: 'ISRO NavIC (IRNSS L5+S Dual-Frequency)',
      generatedAt: new Date().toISOString(),
    },
    features: detections.map((d) => ({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [d.lon, d.lat],
      },
      properties: {
        id: d.id,
        class: d.cls,
        damaged: d.damaged,
        confidence: +d.confidence.toFixed(2),
        zone_id: d.zoneId,
        bbox_px: d.bboxPx,
        positional_error_m: +d.errorMeters.toFixed(2),
        navic_iono_corrected: d.navicIonoCorrected,
        timestamp: d.timestamp,
        simulated: d.simulated,
      },
    })),
  };
  return JSON.stringify(featureCollection, null, 2);
}

export function detectionsToCsv(detections: readonly GeoreferencedDetection[]): string {
  const header = [
    'id',
    'class',
    'damaged',
    'confidence',
    'latitude',
    'longitude',
    'zone_id',
    'bbox_u',
    'bbox_v',
    'bbox_w',
    'bbox_h',
    'positional_error_m',
    'navic_iono_corrected',
    'timestamp',
  ].join(',');

  const rows = detections.map((d) =>
    [
      d.id,
      d.cls,
      d.damaged,
      d.confidence.toFixed(2),
      d.lat.toFixed(6),
      d.lon.toFixed(6),
      d.zoneId,
      d.bboxPx[0],
      d.bboxPx[1],
      d.bboxPx[2],
      d.bboxPx[3],
      d.errorMeters.toFixed(2),
      d.navicIonoCorrected,
      d.timestamp,
    ].join(','),
  );

  return [header, ...rows].join('\n');
}
