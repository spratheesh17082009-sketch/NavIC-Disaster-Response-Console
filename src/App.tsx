import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  Car,
  Download,
  LayoutGrid,
  Map as MapIcon,
  Pause,
  Play,
  Satellite,
  ShieldAlert,
  Users,
  Video,
  Volume2,
  Waves,
} from 'lucide-react';
import {
  DEFAULT_UAV_INTRINSICS,
  detectionsToCsv,
  detectionsToGeoJson,
  evaluateGeoreferencingAccuracy,
  haversineMeters,
  projectPixelToWgs84,
  type GeoreferencedDetection,
} from './lib/georeference';
import { computeNavicFix } from './lib/navic';
import {
  computeSafeResponseRoute,
  INITIAL_ZONES,
  MAP_CENTER,
  rankAndAllocateZones,
  ROAD_SEGMENTS,
  type DisasterZone,
  type RankedZone,
} from './lib/planner';
import { TRANSLATIONS, type LanguageCode } from './lib/i18n';
import { NavicMap, type LegendLayerKey, type MapBackgroundMode } from './components/NavicMap';
import { MissionVisualStrip } from './components/MissionVisualStrip';
import { DroneFeedPanel } from './components/DroneFeedPanel';
import { NavicConstellationPanel } from './components/NavicConstellationPanel';
import {
  PriorityAndAgentsPanel,
  type AgentStage,
  type GeminiAssessmentResult,
  type MissionLogEntry,
} from './components/PriorityAndAgentsPanel';

function mulberry32(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateDetectionFromPose(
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

  // UAV hover pose directly above zone neighborhood
  const angle = rand() * Math.PI * 2;
  const radialM = Math.sqrt(rand()) * (targetZone.radiusM * 0.72);
  const dLat = (radialM * Math.cos(angle)) / 111320;
  const dLon = (radialM * Math.sin(angle)) / (111320 * Math.cos((targetZone.lat * Math.PI) / 180));

  // Simulated dual-frequency NavIC + camera attitude residual error (CEP ~ 3.4m, <= 10m target)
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

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type ConsoleExtensionId = 'map' | 'uav' | 'navic' | 'dispatch' | 'all';

function getInitialExtension(): ConsoleExtensionId {
  if (typeof window === 'undefined') return 'map';
  const hash = window.location.hash.replace('#', '');
  if (hash === 'map' || hash === 'uav' || hash === 'navic' || hash === 'dispatch' || hash === 'all') {
    return hash;
  }
  return 'map';
}

export default function App() {
  const [lang, setLang] = useState<LanguageCode>('en');
  const [fontScale, setFontScale] = useState(1);
  const [highContrast, setHighContrast] = useState(false);
  const [paused, setPaused] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [activeExtension, setActiveExtension] = useState<ConsoleExtensionId>(getInitialExtension);

  const [mapMode, setMapMode] = useState<MapBackgroundMode>('map');
  const [hiddenLayers, setHiddenLayers] = useState<Set<LegendLayerKey>>(() => new Set());
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);

  const [zones, setZones] = useState<DisasterZone[]>(() => INITIAL_ZONES.map((z) => ({ ...z })));
  const [rankedZones, setRankedZones] = useState<RankedZone[]>(() =>
    rankAndAllocateZones(INITIAL_ZONES),
  );
  const [routeCoords, setRouteCoords] = useState<[number, number][]>(() =>
    computeSafeResponseRoute(INITIAL_ZONES[0]),
  );

  const [detections, setDetections] = useState<GeoreferencedDetection[]>([]);
  const [recentErrors, setRecentErrors] = useState<number[]>([]);
  const [floodHistory, setFloodHistory] = useState<number[]>([11.8]);
  const [eventLog, setEventLog] = useState<MissionLogEntry[]>([]);
  const [alertMessage, setAlertMessage] = useState<string>(
    'NavIC L5+S regional lock active. Monitoring 5 flood zones in Chennai Adyar Basin.',
  );

  const [uavTimeSec, setUavTimeSec] = useState(0);
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString([], { hour12: false }),
  );
  const [framesCount, setFramesCount] = useState(420);
  const [agentStepIndex, setAgentStepIndex] = useState(0);

  const [geminiReport, setGeminiReport] = useState<GeminiAssessmentResult | null>(null);
  const [geminiError, setGeminiError] = useState<string | null>(null);
  const [geminiLoading, setGeminiLoading] = useState(false);

  const detCounterRef = useRef(1);
  const randRef = useRef(mulberry32(20261130));
  const startMsRef = useRef(Date.now());
  const prevTopZoneRef = useRef<string | null>(null);

  const t = TRANSLATIONS[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    if (highContrast) document.documentElement.setAttribute('data-hc', 'true');
    else document.documentElement.removeAttribute('data-hc');
  }, [highContrast]);

  const openExtension = useCallback((ext: ConsoleExtensionId) => {
    setActiveExtension(ext);
    if (typeof window !== 'undefined' && window.location.hash !== `#${ext}`) {
      window.history.replaceState(null, '', `#${ext}`);
    }
  }, []);

  const ingestDetections = useCallback((batch: GeoreferencedDetection[]) => {
    if (batch.length === 0) return;

    setDetections((prev) => [...prev, ...batch].slice(-400));
    setRecentErrors((prev) => [...prev, ...batch.map((d) => d.errorMeters)].slice(-120));

    setZones((prevZones) => {
      const next = prevZones.map((z) => ({ ...z }));
      for (const d of batch) {
        const z = next.find((item) => item.id === d.zoneId);
        if (!z) continue;
        if (d.cls === 'person') {
          z.peopleFound += 1;
          if (z.peopleFound % 10 === 0) {
            setAlertMessage(`${z.peopleFound} people detected in ${z.name}.`);
          }
        } else if (d.cls === 'vehicle') {
          z.vehiclesFound += 1;
        } else {
          z.buildingsSeen += 1;
          if (d.damaged) z.buildingsDamaged += 1;
        }
      }

      const localRanked = rankAndAllocateZones(next);
      setRankedZones(localRanked);
      const top = localRanked[0];
      if (top) {
        setRouteCoords(computeSafeResponseRoute(top));
        if (prevTopZoneRef.current && prevTopZoneRef.current !== top.id) {
          setAlertMessage(`Priority shifted: ${top.name} now requires immediate dispatch.`);
        }
        prevTopZoneRef.current = top.id;
      }

      fetch('/api/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ zones: next }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.ranked && Array.isArray(data.ranked)) {
            setRankedZones(data.ranked);
          }
          if (data?.route && Array.isArray(data.route)) {
            setRouteCoords(data.route);
          }
        })
        .catch(() => {});

      return next;
    });

    const latest = batch[batch.length - 1];
    const timeStr = new Date().toLocaleTimeString([], { hour12: false });
    setEventLog((prev) =>
      [
        {
          id: `${latest.id}-${Date.now()}`,
          time: timeStr,
          text: `${latest.damaged ? 'Damaged building' : latest.cls} georeferenced in Zone ${
            latest.zoneId
          } (${latest.lat.toFixed(5)}°N, ${latest.lon.toFixed(5)}°E · err ${latest.errorMeters.toFixed(
            1,
          )} m)`,
        },
        ...prev,
      ].slice(0, 8),
    );
  }, []);

  useEffect(() => {
    const initialBatch: GeoreferencedDetection[] = [];
    for (let i = 0; i < 16; i++) {
      initialBatch.push(
        generateDetectionFromPose(INITIAL_ZONES, randRef.current, detCounterRef.current++),
      );
    }
    ingestDetections(initialBatch);
  }, [ingestDetections]);

  useEffect(() => {
    const timer = setInterval(() => {
      setClockText(new Date().toLocaleTimeString([], { hour12: false }));
      if (paused) return;

      setUavTimeSec((prev) => prev + 1);
      setFramesCount((prev) => prev + 25);
      setAgentStepIndex((prev) => (prev + 1) % 5);

      const batchSize = randRef.current() < 0.65 ? 2 : 1;
      const batch: GeoreferencedDetection[] = [];
      for (let i = 0; i < batchSize; i++) {
        batch.push(
          generateDetectionFromPose(INITIAL_ZONES, randRef.current, detCounterRef.current++),
        );
      }
      ingestDetections(batch);
    }, 1400);

    return () => clearInterval(timer);
  }, [paused, ingestDetections]);

  const floodExtentKm2 = useMemo(() => {
    const base = 11.8 + Math.min(detections.length * 0.012, 3.8);
    return +(base + Math.sin(detections.length / 14) * 0.15).toFixed(1);
  }, [detections.length]);

  useEffect(() => {
    setFloodHistory((prev) => [...prev, floodExtentKm2].slice(-36));
  }, [floodExtentKm2]);

  const uavPose = useMemo(() => {
    const waypoints = INITIAL_ZONES;
    const speed = 0.08;
    const tNorm = (uavTimeSec * speed) % waypoints.length;
    const i0 = Math.floor(tNorm);
    const i1 = (i0 + 1) % waypoints.length;
    const frac = tNorm - i0;
    const smooth = frac * frac * (3 - 2 * frac);
    const z0 = waypoints[i0];
    const z1 = waypoints[i1];
    const lat = z0.lat + (z1.lat - z0.lat) * smooth;
    const lon = z0.lon + (z1.lon - z0.lon) * smooth;
    const hdg = Math.round(((Math.atan2(z1.lon - z0.lon, z1.lat - z0.lat) * 180) / Math.PI + 360) % 360);
    return { lat, lon, hdg };
  }, [uavTimeSec]);

  const uavLat = uavPose.lat;
  const uavLon = uavPose.lon;
  const uavHeadingDeg = uavPose.hdg;

  const navicFix = useMemo(
    () => computeNavicFix(uavLat, uavLon, 90, Date.now()),
    [uavLat, uavLon],
  );

  const accuracy = useMemo(
    () => evaluateGeoreferencingAccuracy(recentErrors),
    [recentErrors],
  );

  const totals = useMemo(() => {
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
      total: detections.length,
      people,
      vehicles,
      buildings,
      damagePct,
    };
  }, [zones, detections.length]);

  const edgeStats = useMemo(() => {
    const upSec = Math.floor((Date.now() - startMsRef.current) / 1000);
    return {
      fps: paused ? 0 : 26,
      latencyMs: 36,
      gpuPct: paused ? 12 : 68,
      frames: framesCount,
      tempC: 55,
      uptime: `${Math.floor(upSec / 60)}:${String(upSec % 60).padStart(2, '0')}`,
    };
  }, [framesCount, paused]);

  const agentStages: AgentStage[] = useMemo(() => {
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
        summary: `NavIC ${navicFix.satellitesUsed}/${navicFix.satellitesTracked} SVs (HDOP ${navicFix.hdop}) · Mean error ${accuracy.meanErrorM.toFixed(1)} m.`,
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
  }, [
    rankedZones,
    selectedZoneId,
    totals,
    floodExtentKm2,
    navicFix,
    accuracy.meanErrorM,
    agentStepIndex,
  ]);

  const handleToggleLayer = (key: LegendLayerKey) => {
    setHiddenLayers((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSelectZone = (zoneId: string) => {
    setSelectedZoneId(zoneId);
    const z = rankedZones.find((item) => item.id === zoneId);
    if (z) {
      setRouteCoords(computeSafeResponseRoute(z));
    }
  };

  const handleReadAloud = () => {
    if (!window.speechSynthesis) return;
    const top = rankedZones[0];
    const msg = `${totals.total} detections recorded, including ${totals.people} people and ${totals.damagePct} percent building damage. Highest priority zone is ${top?.name}. Mean NavIC georeferencing error is ${accuracy.meanErrorM.toFixed(1)} metres.`;
    const utterance = new SpeechSynthesisUtterance(msg);
    utterance.lang = lang === 'hi' ? 'hi-IN' : lang === 'ta' ? 'ta-IN' : 'en-IN';
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  };

  const handleRunGeminiAssessment = async (imageBase64?: string) => {
    setGeminiLoading(true);
    setGeminiError(null);
    try {
      const res = await fetch('/api/agent/assess', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          zones: rankedZones,
          navic: {
            satellitesUsed: navicFix.satellitesUsed,
            hdop: navicFix.hdop,
            cepMeters: navicFix.estimatedCepMeters,
            bands: navicFix.activeBands,
          },
          accuracy,
          imageBase64,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setGeminiError(data?.error || 'Failed to run Gemini agent assessment.');
        return;
      }
      setGeminiReport(data);
    } catch (err) {
      setGeminiError(err instanceof Error ? err.message : 'Network error calling Gemini agent.');
    } finally {
      setGeminiLoading(false);
    }
  };

  const floodedRoadCount = useMemo(
    () => ROAD_SEGMENTS.filter((r) => r.flooded).length,
    [],
  );

  return (
    <div
      style={{ fontSize: `${fontScale}rem` }}
      className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)]"
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-[var(--ink-primary)] focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      {/* Top Navigation Bar (3-zone contract on dark command header) */}
      <header className="border-b border-slate-800 bg-[var(--bg-command)] text-white">
        <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-3 px-4 py-3 md:gap-8 lg:px-6">
          <a
            href="#main-content"
            className="flex min-w-0 items-center gap-2 text-base font-extrabold tracking-tight text-white sm:text-lg whitespace-nowrap shrink-0"
          >
            <svg width="28" height="28" viewBox="0 0 64 64" aria-hidden="true" className="shrink-0">
              <rect width="64" height="64" rx="14" fill="#1e293b" stroke="#38bdf8" strokeWidth="2" />
              <path
                d="M4 46c8-6 14 6 22 0s14 6 22 0 10 4 12 2v14H4z"
                fill="#0284c7"
              />
              <circle cx="32" cy="22" r="5" fill="#f59e0b" />
              <path
                d="M20 14l8 6M44 14l-8 6M20 30l8-6M44 30l-8-6"
                stroke="#ffffff"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </svg>
            <span className="truncate">Disaster Console</span>
          </a>

          <nav
            aria-label="Primary sections"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300"
          >
            {(
              [
                ['map', 'Live Map'],
                ['uav', 'UAV Feed'],
                ['navic', 'NavIC & Accuracy'],
                ['dispatch', 'Response Plan'],
              ] as const
            ).map(([id, label]) => (
              <a
                key={id}
                href={`#${id}`}
                onClick={(e) => {
                  e.preventDefault();
                  openExtension(id);
                }}
                className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
                  activeExtension === id
                    ? 'border-b-2 border-amber-400 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  'navic-detections.geojson',
                  detectionsToGeoJson(detections),
                  'application/geo+json',
                )
              }
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-amber-500 px-2.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 sm:px-3.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.exportGeoJson}</span>
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-[1360px] space-y-4 px-4 py-4 lg:px-6">
        {/* Emergency Flood Reconnaissance Hero Banner */}
        <section className="relative overflow-hidden rounded-xl border border-slate-800 bg-slate-950 text-white">
          {!heroImgFailed && (
            <img
              src="/src/assets/images/hero_flood_recon_1796101293120.jpg"
              alt="Aerial flood response view showing rescue boats navigating flooded Indian coastal neighborhoods"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="absolute inset-0 h-full w-full object-cover object-center opacity-55"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-slate-950/95 via-slate-950/80 to-slate-950/45" />

          <div className="relative z-10 flex flex-col justify-between gap-5 p-5 lg:flex-row lg:items-end lg:p-6">
            <div className="max-w-2xl">
              <div className="flex items-center gap-3 text-xs font-semibold text-amber-300">
                {/* Dynamic Radar Sweep Emblem */}
                <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
                  <circle cx="12" cy="12" r="10" fill="none" stroke="rgba(245,158,11,0.4)" strokeWidth="1.5" />
                  <circle cx="12" cy="12" r="5" fill="none" stroke="rgba(245,158,11,0.4)" strokeWidth="1" />
                  <g className="radar-sweep-anim">
                    <path d="M12 12 L12 2 A10 10 0 0 1 20.6 7 Z" fill="rgba(245,158,11,0.45)" />
                    <line x1="12" y1="12" x2="12" y2="2" stroke="#fbbf24" strokeWidth="1.8" />
                  </g>
                </svg>
                <span>PromptWars × TechSpark · ISRO NavIC &amp; EOS-04 Flood Response</span>
              </div>

              <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-white sm:text-4xl [text-wrap:balance]">
                {t.title}
              </h1>
              <p className="mt-1.5 text-sm text-slate-200 max-w-xl">
                {t.subtitle}
              </p>
            </div>

            <div
              role="toolbar"
              aria-label="Accessibility and mission controls"
              className="flex flex-wrap items-center gap-2"
            >
              <select
                aria-label="Language"
                value={lang}
                onChange={(e) => setLang(e.target.value as LanguageCode)}
                className="min-h-[36px] rounded-lg border border-slate-600 bg-slate-900/90 px-2.5 py-1 text-xs font-semibold text-white cursor-pointer"
              >
                <option value="en">English</option>
                <option value="hi">हिन्दी</option>
                <option value="ta">தமிழ்</option>
              </select>

              <button
                type="button"
                onClick={() => setFontScale((s) => Math.max(0.9, +(s - 0.08).toFixed(2)))}
                aria-label="Decrease text size"
                className="min-h-[36px] rounded-lg border border-slate-600 bg-slate-900/90 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                A−
              </button>
              <button
                type="button"
                onClick={() => setFontScale((s) => Math.min(1.24, +(s + 0.08).toFixed(2)))}
                aria-label="Increase text size"
                className="min-h-[36px] rounded-lg border border-slate-600 bg-slate-900/90 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                A+
              </button>

              <button
                type="button"
                aria-pressed={highContrast}
                onClick={() => setHighContrast((v) => !v)}
                className={`min-h-[36px] rounded-lg border px-3 py-1 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  highContrast
                    ? 'border-amber-400 bg-amber-400 text-slate-950'
                    : 'border-slate-600 bg-slate-900/90 text-white hover:bg-slate-800'
                }`}
              >
                {t.highContrast}
              </button>

              <button
                type="button"
                onClick={handleReadAloud}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-900/90 px-3 py-1 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                {t.readAloud}
              </button>

              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    'navic-detections.csv',
                    detectionsToCsv(detections),
                    'text/csv;charset=utf-8',
                  )
                }
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-900/90 px-3 py-1 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {t.exportCsv}
              </button>

              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-sky-400 whitespace-nowrap cursor-pointer"
              >
                {paused ? (
                  <>
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    {t.resume}
                  </>
                ) : (
                  <>
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                    {t.pause}
                  </>
                )}
              </button>
            </div>
          </div>
        </section>

        {/* Live Mission Status Banner */}
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs"
        >
          <span className="flex items-center gap-2 font-semibold text-[var(--ink-primary)]">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--accent-alert)]" aria-hidden="true" />
            <span>{alertMessage}</span>
          </span>
          <span className="font-mono-num text-[var(--ink-muted)]">
            {paused ? 'Telemetry Paused' : 'Live NavIC + UAV Telemetry'} · {clockText}
          </span>
        </div>

        {/* 6-Column KPI Summary Strip with Semantic Disaster Indicators */}
        <section aria-label="Mission totals" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            {
              label: t.detections,
              value: totals.total.toLocaleString(),
              pct: Math.min(100, totals.total * 1.4),
              barColor: 'var(--accent-hydro)',
              Icon: Activity,
            },
            {
              label: t.people,
              value: totals.people.toLocaleString(),
              pct: Math.min(100, totals.people * 4),
              barColor: 'var(--accent-amber)',
              Icon: Users,
            },
            {
              label: t.vehicles,
              value: totals.vehicles.toLocaleString(),
              pct: Math.min(100, totals.vehicles * 5),
              barColor: 'var(--accent-hydro)',
              Icon: Car,
            },
            {
              label: t.buildings,
              value: totals.buildings.toLocaleString(),
              pct: Math.min(100, totals.buildings * 3.5),
              barColor: '#64748b',
              Icon: Building2,
            },
            {
              label: t.damagedBuildings,
              value: `${totals.damagePct}%`,
              pct: totals.damagePct,
              barColor: 'var(--accent-alert)',
              Icon: AlertTriangle,
            },
            {
              label: t.floodExtent,
              value: floodExtentKm2.toFixed(1),
              pct: Math.min(100, (floodExtentKm2 / 18) * 100),
              barColor: 'var(--accent-hydro)',
              Icon: Waves,
            },
          ].map(({ label, value, pct, barColor, Icon }) => (
            <div
              key={label}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5"
            >
              <div className="flex items-center justify-between gap-1 text-xs font-medium text-[var(--ink-muted)]">
                <span className="truncate">{label}</span>
                <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: barColor }} aria-hidden="true" />
              </div>
              <div className="mt-0.5 font-display text-2xl font-extrabold font-mono-num text-[var(--ink-primary)]">
                {value}
              </div>
              <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${pct}%`, backgroundColor: barColor }}
                />
              </div>
            </div>
          ))}
        </section>

        {/* Openable Extension Module Switcher */}
        <section aria-label="Console extension modules">
          <div
            role="tablist"
            aria-label="Openable console extensions"
            className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1.5"
          >
            {(
              [
                { id: 'map', label: 'Live Map & Recon', Icon: MapIcon },
                { id: 'uav', label: 'UAV Feed & Flood Compare', Icon: Video },
                { id: 'navic', label: 'NavIC & Accuracy', Icon: Satellite },
                { id: 'dispatch', label: 'Priority & AI Dispatch', Icon: ShieldAlert },
                { id: 'all', label: 'All Modules', Icon: LayoutGrid },
              ] as const
            ).map(({ id, label, Icon }) => {
              const isSelected = activeExtension === id;
              return (
                <button
                  key={id}
                  id={`tab-${id}`}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls={`panel-${id}`}
                  onClick={() => openExtension(id)}
                  className={`inline-flex min-h-[38px] items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[var(--bg-command)] text-white'
                      : 'text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </section>

        <div
          id={`panel-${activeExtension}`}
          role="tabpanel"
          aria-labelledby={`tab-${activeExtension}`}
          className="space-y-4"
        >
          {(activeExtension === 'map' || activeExtension === 'all') && (
            <>
              <MissionVisualStrip
                uavLat={uavLat}
                uavLon={uavLon}
                uavHeadingDeg={uavHeadingDeg}
                navicFix={navicFix}
                floodExtentKm2={floodExtentKm2}
                floodedRoadCount={floodedRoadCount}
                onSwitchToSar={(mode) => {
                  setMapMode(mode);
                  if (activeExtension !== 'all') openExtension('map');
                }}
              />

              <NavicMap
                mode={mapMode}
                onModeChange={setMapMode}
                zones={rankedZones}
                selectedZoneId={selectedZoneId}
                onSelectZone={handleSelectZone}
                routeCoords={routeCoords}
                detections={detections}
                uavLat={uavLat}
                uavLon={uavLon}
                uavHeadingDeg={uavHeadingDeg}
                navicFix={navicFix}
                hiddenLayers={hiddenLayers}
                onToggleLayer={handleToggleLayer}
                lang={lang}
                highContrast={highContrast}
              />
            </>
          )}

          {(activeExtension === 'uav' || activeExtension === 'all') && (
            <div id="video-section">
              <DroneFeedPanel
                uavLat={uavLat}
                uavLon={uavLon}
                uavHeadingDeg={uavHeadingDeg}
                detections={detections}
                paused={paused}
                floodExtentKm2={floodExtentKm2}
                lang={lang}
                onCaptureFrameForAi={(img) => handleRunGeminiAssessment(img)}
                aiLoading={geminiLoading}
                geminiReport={geminiReport}
                geminiError={geminiError}
                onOpenDispatch={
                  activeExtension === 'uav' ? () => openExtension('dispatch') : undefined
                }
              />
            </div>
          )}

          {(activeExtension === 'navic' || activeExtension === 'all') && (
            <div id="navic-section">
              <NavicConstellationPanel
                navicFix={navicFix}
                accuracy={accuracy}
                recentErrors={recentErrors}
                detections={detections}
                floodHistory={floodHistory}
                edgeStats={edgeStats}
                uavLat={uavLat}
                uavLon={uavLon}
                uavHeadingDeg={uavHeadingDeg}
                lang={lang}
              />
            </div>
          )}

          {(activeExtension === 'dispatch' || activeExtension === 'all') && (
            <div id="priority-section">
              <PriorityAndAgentsPanel
                rankedZones={rankedZones}
                selectedZoneId={selectedZoneId}
                onSelectZone={handleSelectZone}
                agentStages={agentStages}
                geminiReport={geminiReport}
                geminiError={geminiError}
                geminiLoading={geminiLoading}
                onRunGeminiAssessment={() => handleRunGeminiAssessment()}
                eventLog={eventLog}
                lang={lang}
                onOpenMap={activeExtension === 'dispatch' ? () => openExtension('map') : undefined}
              />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
