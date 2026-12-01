import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  AlertTriangle,
  LayoutGrid,
  Map as MapIcon,
  Satellite,
  ShieldAlert,
  Video,
} from 'lucide-react';
import {
  detectionsToCsv,
  detectionsToGeoJson,
  evaluateGeoreferencingAccuracy,
  type GeoreferencedDetection,
} from './lib/georeference';
import { computeNavicFix } from './lib/navic';
import {
  computeSafeResponseRoute,
  INITIAL_ZONES,
  rankAndAllocateZones,
  ROAD_SEGMENTS,
  type DisasterZone,
  type RankedZone,
} from './lib/planner';
import {
  buildAgentStages,
  computeFloodExtentKm2,
  computeMissionTotals,
  downloadTextFile,
  generateDetectionFromPose,
  interpolateUavPose,
  mulberry32,
} from './lib/telemetry';
import { TRANSLATIONS, type LanguageCode } from './lib/i18n';
import { ConsoleHeader, type ConsoleExtensionId } from './components/ConsoleHeader';
import { HeroBanner } from './components/HeroBanner';
import { KpiStrip } from './components/KpiStrip';
import { MissionVisualStrip } from './components/MissionVisualStrip';
import { NavicMap, type LegendLayerKey, type MapBackgroundMode } from './components/NavicMap';
import type { GeminiAssessmentResult, MissionLogEntry } from './components/PriorityAndAgentsPanel';

const DroneFeedPanel = lazy(() =>
  import('./components/DroneFeedPanel').then((m) => ({ default: m.DroneFeedPanel })),
);
const NavicConstellationPanel = lazy(() =>
  import('./components/NavicConstellationPanel').then((m) => ({ default: m.NavicConstellationPanel })),
);
const PriorityAndAgentsPanel = lazy(() =>
  import('./components/PriorityAndAgentsPanel').then((m) => ({ default: m.PriorityAndAgentsPanel })),
);

const EXTENSION_TABS: readonly {
  id: ConsoleExtensionId;
  label: string;
  Icon: typeof MapIcon;
}[] = [
  { id: 'map', label: 'Live Map & Recon', Icon: MapIcon },
  { id: 'uav', label: 'UAV Feed & Flood Compare', Icon: Video },
  { id: 'navic', label: 'NavIC & Accuracy', Icon: Satellite },
  { id: 'dispatch', label: 'Priority & AI Dispatch', Icon: ShieldAlert },
  { id: 'all', label: 'All Modules', Icon: LayoutGrid },
];

function getInitialExtension(): ConsoleExtensionId {
  if (typeof window === 'undefined') return 'map';
  const hash = window.location.hash.replace('#', '');
  if (hash === 'map' || hash === 'uav' || hash === 'navic' || hash === 'dispatch' || hash === 'all') {
    return hash;
  }
  return 'map';
}

function ModuleLoadingFallback() {
  return (
    <div
      role="status"
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-xs font-medium text-[var(--ink-muted)]"
    >
      Loading console extension module...
    </div>
  );
}

export default function App() {
  const [lang, setLang] = useState<LanguageCode>('en');
  const [fontScale, setFontScale] = useState(1);
  const [highContrast, setHighContrast] = useState(false);
  const [paused, setPaused] = useState(false);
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
  const [uavTrail, setUavTrail] = useState<[number, number][]>([[INITIAL_ZONES[0].lat, INITIAL_ZONES[0].lon]]);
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

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % EXTENSION_TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + EXTENSION_TABS.length) % EXTENSION_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = EXTENSION_TABS.length - 1;
    if (nextIdx === null) return;
    e.preventDefault();
    const target = EXTENSION_TABS[nextIdx];
    openExtension(target.id);
    document.getElementById(`tab-${target.id}`)?.focus();
  };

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

      const ranked = rankAndAllocateZones(next);
      setRankedZones(ranked);
      const top = ranked[0];
      if (top) {
        setRouteCoords(computeSafeResponseRoute(top));
        if (prevTopZoneRef.current && prevTopZoneRef.current !== top.id) {
          setAlertMessage(`Priority shifted: ${top.name} now requires immediate dispatch.`);
        }
        prevTopZoneRef.current = top.id;
      }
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

      setUavTimeSec((prev) => {
        const nextSec = prev + 1;
        const pos = interpolateUavPose(INITIAL_ZONES, nextSec);
        setUavTrail((trail) => [...trail, [pos.lat, pos.lon] as [number, number]].slice(-90));
        return nextSec;
      });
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

  const floodExtentKm2 = useMemo(
    () => computeFloodExtentKm2(detections.length),
    [detections.length],
  );

  useEffect(() => {
    setFloodHistory((prev) => [...prev, floodExtentKm2].slice(-36));
  }, [floodExtentKm2]);

  const uavPose = useMemo(() => interpolateUavPose(INITIAL_ZONES, uavTimeSec), [uavTimeSec]);

  const navicFix = useMemo(
    () => computeNavicFix(uavPose.lat, uavPose.lon, 90, Date.now()),
    [uavPose.lat, uavPose.lon],
  );

  const accuracy = useMemo(
    () => evaluateGeoreferencingAccuracy(recentErrors),
    [recentErrors],
  );

  const totals = useMemo(
    () => computeMissionTotals(zones, detections.length),
    [zones, detections.length],
  );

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

  const agentStages = useMemo(
    () =>
      buildAgentStages({
        rankedZones,
        selectedZoneId,
        totals,
        floodExtentKm2,
        navicFix,
        meanErrorM: accuracy.meanErrorM,
        agentStepIndex,
      }),
    [
      rankedZones,
      selectedZoneId,
      totals,
      floodExtentKm2,
      navicFix,
      accuracy.meanErrorM,
      agentStepIndex,
    ],
  );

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
    if (z) setRouteCoords(computeSafeResponseRoute(z));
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

      <ConsoleHeader
        activeExtension={activeExtension}
        onSelectExtension={openExtension}
        exportLabel={t.exportGeoJson}
        onExportGeoJson={() =>
          downloadTextFile(
            'navic-detections.geojson',
            detectionsToGeoJson(detections),
            'application/geo+json',
          )
        }
      />

      <main id="main-content" className="mx-auto max-w-[1360px] space-y-4 px-4 py-4 lg:px-6">
        <HeroBanner
          lang={lang}
          onLangChange={setLang}
          onDecreaseFont={() => setFontScale((s) => Math.max(0.9, +(s - 0.08).toFixed(2)))}
          onIncreaseFont={() => setFontScale((s) => Math.min(1.24, +(s + 0.08).toFixed(2)))}
          highContrast={highContrast}
          onToggleHighContrast={() => setHighContrast((v) => !v)}
          onReadAloud={handleReadAloud}
          onExportCsv={() =>
            downloadTextFile(
              'navic-detections.csv',
              detectionsToCsv(detections),
              'text/csv;charset=utf-8',
            )
          }
          paused={paused}
          onTogglePaused={() => setPaused((p) => !p)}
        />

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

        <KpiStrip totals={totals} floodExtentKm2={floodExtentKm2} lang={lang} />

        {/* Openable Extension Module Switcher with WAI-ARIA Arrow-Key Support */}
        <section aria-label="Console extension modules">
          <div
            role="tablist"
            aria-label="Openable console extensions"
            className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1.5"
          >
            {EXTENSION_TABS.map(({ id, label, Icon }, idx) => {
              const isSelected = activeExtension === id;
              return (
                <button
                  key={id}
                  id={`tab-${id}`}
                  type="button"
                  role="tab"
                  tabIndex={isSelected ? 0 : -1}
                  aria-selected={isSelected}
                  aria-controls={`panel-${id}`}
                  onClick={() => openExtension(id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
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
                uavLat={uavPose.lat}
                uavLon={uavPose.lon}
                uavHeadingDeg={uavPose.hdg}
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
                uavLat={uavPose.lat}
                uavLon={uavPose.lon}
                uavHeadingDeg={uavPose.hdg}
                uavTrail={uavTrail}
                navicFix={navicFix}
                hiddenLayers={hiddenLayers}
                onToggleLayer={handleToggleLayer}
                lang={lang}
                highContrast={highContrast}
              />
            </>
          )}

          {(activeExtension === 'uav' || activeExtension === 'all') && (
            <Suspense fallback={<ModuleLoadingFallback />}>
              <div id="video-section">
                <DroneFeedPanel
                  uavLat={uavPose.lat}
                  uavLon={uavPose.lon}
                  uavHeadingDeg={uavPose.hdg}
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
            </Suspense>
          )}

          {(activeExtension === 'navic' || activeExtension === 'all') && (
            <Suspense fallback={<ModuleLoadingFallback />}>
              <div id="navic-section">
                <NavicConstellationPanel
                  navicFix={navicFix}
                  accuracy={accuracy}
                  recentErrors={recentErrors}
                  detections={detections}
                  floodHistory={floodHistory}
                  edgeStats={edgeStats}
                  uavLat={uavPose.lat}
                  uavLon={uavPose.lon}
                  uavHeadingDeg={uavPose.hdg}
                  lang={lang}
                />
              </div>
            </Suspense>
          )}

          {(activeExtension === 'dispatch' || activeExtension === 'all') && (
            <Suspense fallback={<ModuleLoadingFallback />}>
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
            </Suspense>
          )}
        </div>
      </main>
    </div>
  );
}
