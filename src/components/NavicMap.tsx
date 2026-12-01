import { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import type { GeoreferencedDetection } from '../lib/georeference';
import type { NavicFixTelemetry } from '../lib/navic';
import {
  FACILITIES,
  FLOOD_EXTENT_POLYGON,
  MAP_CENTER,
  ROAD_SEGMENTS,
  type RankedZone,
} from '../lib/planner';
import type { LanguageCode } from '../lib/i18n';
import { TRANSLATIONS } from '../lib/i18n';

export type MapBackgroundMode = 'map' | 'sat' | 'sar';

export type LegendLayerKey =
  | 'person'
  | 'vehicle'
  | 'building'
  | 'damaged'
  | 'froad'
  | 'hosp'
  | 'shel'
  | 'base'
  | 'top'
  | 'zone'
  | 'route'
  | 'drone';

interface NavicMapProps {
  mode: MapBackgroundMode;
  onModeChange: (mode: MapBackgroundMode) => void;
  zones: RankedZone[];
  selectedZoneId: string | null;
  onSelectZone: (zoneId: string) => void;
  routeCoords: [number, number][];
  detections: GeoreferencedDetection[];
  uavLat: number;
  uavLon: number;
  uavHeadingDeg: number;
  navicFix: NavicFixTelemetry;
  hiddenLayers: Set<LegendLayerKey>;
  onToggleLayer: (key: LegendLayerKey) => void;
  lang: LanguageCode;
  highContrast: boolean;
}

function createProceduralFallbackTileLayer(variant: 'map' | 'sat' | 'sar'): L.GridLayer {
  const LayerClass = L.GridLayer.extend({
    createTile(coords: L.Coords) {
      const tile = document.createElement('canvas');
      const size = this.getTileSize();
      tile.width = size.x;
      tile.height = size.y;
      const ctx = tile.getContext('2d');
      if (!ctx) return tile;

      if (variant === 'sar') {
        // Synthetic Aperture Radar (EOS-04 / RISAT) C-band backscatter texture
        ctx.fillStyle = '#333a40';
        ctx.fillRect(0, 0, size.x, size.y);
        let seed = ((coords.x * 73856093) ^ (coords.y * 19349663) ^ (coords.z * 83492791)) >>> 0;
        const rand = () => {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          return seed / 4294967296;
        };
        for (let i = 0; i < 420; i++) {
          const lum = 24 + Math.floor(rand() * 44);
          ctx.fillStyle = `rgba(${lum},${lum + 4},${lum + 6},0.45)`;
          ctx.fillRect(rand() * size.x, rand() * size.y, 4 + rand() * 14, 3 + rand() * 10);
        }
        // Subtle radar speckle & range grid
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
        ctx.lineWidth = 1;
        ctx.strokeRect(0, 0, size.x, size.y);
        for (let i = 0; i < 650; i++) {
          ctx.fillStyle = `rgba(255,255,255,${(rand() * 0.2).toFixed(2)})`;
          ctx.fillRect(rand() * size.x, rand() * size.y, 1.5, 1.5);
        }
      } else if (variant === 'sat') {
        ctx.fillStyle = '#476148';
        ctx.fillRect(0, 0, size.x, size.y);
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.12)';
        ctx.strokeRect(0, 0, size.x, size.y);
      } else {
        ctx.fillStyle = '#eef2f5';
        ctx.fillRect(0, 0, size.x, size.y);
        ctx.strokeStyle = '#d5dfe6';
        ctx.lineWidth = 1;
        ctx.strokeRect(0, 0, size.x, size.y);
      }
      return tile;
    },
  });
  return new (LayerClass as unknown as new () => L.GridLayer)();
}

function detectionIconSvg(cls: 'person' | 'vehicle' | 'building', damaged: boolean): string {
  if (damaged) {
    return `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><rect x="2" y="2" width="14" height="14" fill="#c93a22" stroke="#0f172a" stroke-width="1.6"/><path d="M5 5L13 13M13 5L5 13" stroke="#ffffff" stroke-width="1.8"/></svg>`;
  }
  if (cls === 'person') {
    return `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5" fill="#d97706" stroke="#0f172a" stroke-width="1.6"/></svg>`;
  }
  if (cls === 'vehicle') {
    return `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5L14.5 8L8 14.5L1.5 8Z" fill="#0284c7" stroke="#0f172a" stroke-width="1.6"/></svg>`;
  }
  return `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="2.5" width="11" height="11" fill="#ffffff" stroke="#0f172a" stroke-width="1.6"/></svg>`;
}

export function NavicMap({
  mode,
  onModeChange,
  zones,
  selectedZoneId,
  onSelectZone,
  routeCoords,
  detections,
  uavLat,
  uavLon,
  uavHeadingDeg,
  navicFix,
  hiddenLayers,
  onToggleLayer,
  lang,
  highContrast,
}: NavicMapProps) {
  const t = TRANSLATIONS[lang];
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const droneGroupRef = useRef<L.LayerGroup | null>(null);
  const onSelectZoneRef = useRef(onSelectZone);
  onSelectZoneRef.current = onSelectZone;

  const counts = useMemo(() => {
    let person = 0;
    let vehicle = 0;
    let building = 0;
    let damaged = 0;
    for (const d of detections) {
      if (d.damaged) damaged++;
      else if (d.cls === 'person') person++;
      else if (d.cls === 'vehicle') vehicle++;
      else building++;
    }
    return { person, vehicle, building, damaged };
  }, [detections]);

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: MAP_CENTER,
      zoom: 13,
      minZoom: 11,
      maxZoom: 18,
      zoomControl: true,
      attributionControl: true,
    });

    const baseGroup = L.layerGroup().addTo(map);
    const overlayGroup = L.layerGroup().addTo(map);
    const droneGroup = L.layerGroup().addTo(map);

    mapRef.current = map;
    baseLayerGroupRef.current = baseGroup;
    overlayGroupRef.current = overlayGroup;
    droneGroupRef.current = droneGroup;

    // Ensure Leaflet recalculates layout after initial paint
    const timer = setTimeout(() => map.invalidateSize(), 150);

    return () => {
      clearTimeout(timer);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Switch open-source map tiles cleanly without API keys
  useEffect(() => {
    const baseGroup = baseLayerGroupRef.current;
    if (!baseGroup) return;
    baseGroup.clearLayers();

    if (mode === 'sar') {
      // ISRO EOS-04 / Sentinel-1 style procedural SAR backscatter layer
      createProceduralFallbackTileLayer('sar').addTo(baseGroup);
      return;
    }

    // Add resilient procedural base first so offline sandboxes still have crisp map grid
    createProceduralFallbackTileLayer(mode).addTo(baseGroup);

    if (mode === 'map') {
      const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors · NavIC Regional Frame',
        crossOrigin: true,
      });
      osm.on('tileerror', () => {
        // Fallback procedural canvas layer remains visible underneath
      });
      osm.addTo(baseGroup);
    } else if (mode === 'sat') {
      const esriSat = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 19,
          attribution: 'Esri World Imagery (Open Access) · NavIC Georeferenced',
          crossOrigin: true,
        },
      );
      esriSat.on('tileerror', () => {});
      esriSat.addTo(baseGroup);
    }
  }, [mode]);

  // Render geospatial overlays (flood polygon, roads, zones, facilities, route, detections)
  useEffect(() => {
    const group = overlayGroupRef.current;
    if (!group) return;
    group.clearLayers();

    // Flood inundation extent polygon
    L.polygon(FLOOD_EXTENT_POLYGON as [number, number][], {
      color: mode === 'sar' ? '#38bdf8' : '#0369a1',
      weight: 2,
      fillColor: mode === 'sar' ? '#020617' : '#0284c7',
      fillOpacity: mode === 'sar' ? 0.72 : 0.28,
    })
      .bindTooltip('Flood inundation extent (NavIC + SAR boundary)', { sticky: true })
      .addTo(group);

    // Road network
    for (const seg of ROAD_SEGMENTS) {
      if (seg.flooded && hiddenLayers.has('froad')) continue;
      L.polyline(seg.coords, {
        color: seg.flooded ? '#c93a22' : highContrast ? '#111827' : '#475569',
        weight: seg.flooded ? 5 : 3.5,
        dashArray: seg.flooded ? '6 8' : undefined,
        opacity: 0.9,
      })
        .bindTooltip(seg.name, { sticky: true })
        .addTo(group);
    }

    // Priority & monitored zones
    const topZoneId = zones[0]?.id;
    for (const z of zones) {
      const isTop = z.id === topZoneId;
      if (isTop && hiddenLayers.has('top')) continue;
      if (!isTop && hiddenLayers.has('zone')) continue;

      const isSelected = z.id === selectedZoneId;
      const circle = L.circle([z.lat, z.lon], {
        radius: z.radiusM,
        color: isTop ? '#c93a22' : isSelected ? '#0369a1' : '#334155',
        weight: isTop || isSelected ? 3.5 : 2,
        dashArray: isTop ? undefined : '6 5',
        fillColor: isTop ? '#c93a22' : '#0284c7',
        fillOpacity: isSelected ? 0.16 : 0.08,
      }).addTo(group);

      circle.on('click', () => onSelectZoneRef.current(z.id));
      circle.bindTooltip(
        `${z.id}: ${z.name} · Score ${z.priorityPercent} · ${z.peopleFound} people`,
        { direction: 'top' },
      );

      // Clean zone label marker
      L.marker([z.lat + 0.0046, z.lon], {
        interactive: true,
        icon: L.divIcon({
          className: 'navic-marker-icon',
          html: `<button type="button" style="background:${
            isTop ? '#c93a22' : '#0f172a'
          };color:#fff;font:700 11px/1.2 'Plus Jakarta Sans',sans-serif;padding:3px 7px;border-radius:4px;white-space:nowrap;border:1.5px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,0.35);cursor:pointer;">${z.id}: ${
            z.name.split(' ')[0]
          }</button>`,
          iconSize: [96, 22],
          iconAnchor: [48, 11],
        }),
      })
        .on('click', () => onSelectZoneRef.current(z.id))
        .addTo(group);
    }

    // Safe response route avoiding flooded corridors
    if (!hiddenLayers.has('route') && routeCoords.length >= 2) {
      L.polyline(routeCoords, {
        color: '#15803d',
        weight: 4.5,
        dashArray: '10 8',
        className: 'navic-route-anim',
      })
        .bindTooltip('Suggested flood-free response corridor from Relief Base', { sticky: true })
        .addTo(group);
    }

    // Critical facilities (Hospitals, Shelters, Relief Base)
    for (const fac of FACILITIES) {
      const layerKey = fac.kind === 'hospital' ? 'hosp' : fac.kind === 'shelter' ? 'shel' : 'base';
      if (hiddenLayers.has(layerKey)) continue;

      const bg =
        fac.kind === 'hospital' ? '#15803d' : fac.kind === 'shelter' ? '#6d28d9' : '#0f172a';
      L.marker([fac.lat, fac.lon], {
        icon: L.divIcon({
          className: 'navic-marker-icon',
          html: `<div style="width:24px;height:24px;border-radius:999px;background:${bg};color:#fff;border:2px solid #fff;display:flex;align-items:center;justify-content:center;font:700 11px 'Plus Jakarta Sans',sans-serif;box-shadow:0 1px 4px rgba(0,0,0,0.35);">${fac.code}</div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        }),
      })
        .bindTooltip(`${fac.name} (${fac.lat.toFixed(4)}°N, ${fac.lon.toFixed(4)}°E)`)
        .addTo(group);
    }

    // Live NavIC-georeferenced detections (last 120 for map clarity)
    for (const d of detections.slice(-120)) {
      const key: LegendLayerKey = d.damaged ? 'damaged' : d.cls;
      if (hiddenLayers.has(key)) continue;

      L.marker([d.lat, d.lon], {
        icon: L.divIcon({
          className: 'navic-marker-icon',
          html: detectionIconSvg(d.cls, d.damaged),
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        }),
      })
        .bindTooltip(
          `${d.damaged ? 'Damaged building' : d.cls} · ${(d.confidence * 100).toFixed(
            0,
          )}% conf · Err ${d.errorMeters.toFixed(1)} m · NavIC ${d.lat.toFixed(5)}, ${d.lon.toFixed(
            5,
          )}`,
        )
        .addTo(group);
    }
  }, [zones, selectedZoneId, routeCoords, detections, hiddenLayers, mode, highContrast]);

  // Update live UAV marker & camera footprint on NavIC coordinates
  useEffect(() => {
    const dGroup = droneGroupRef.current;
    if (!dGroup) return;
    dGroup.clearLayers();
    if (hiddenLayers.has('drone')) return;

    const dLat = 0.0022;
    const dLon = 0.0034;
    L.rectangle(
      [
        [uavLat - dLat, uavLon - dLon],
        [uavLat + dLat, uavLon + dLon],
      ],
      {
        color: '#0369a1',
        weight: 2,
        dashArray: '5 4',
        fillColor: '#0284c7',
        fillOpacity: 0.1,
      },
    ).addTo(dGroup);

    L.marker([uavLat, uavLon], {
      icon: L.divIcon({
        className: 'navic-marker-icon',
        html: `<div style="width:16px;height:16px;border-radius:999px;background:#0f172a;border:2.5px solid #ffffff;box-shadow:0 0 0 2px #0369a1;transform:rotate(${uavHeadingDeg}deg);"></div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      }),
    })
      .bindTooltip(
        `UAV-01 · NavIC Fix (${uavLat.toFixed(5)}°N, ${uavLon.toFixed(5)}°E) · HDOP ${
          navicFix.hdop
        }`,
      )
      .addTo(dGroup);
  }, [uavLat, uavLon, uavHeadingDeg, hiddenLayers, navicFix.hdop]);

  const activeZone = zones.find((z) => z.id === selectedZoneId) || zones[0];
  const topZone = zones[0];

  const legendGroups: Array<{
    title: string;
    items: Array<{
      key?: LegendLayerKey;
      label: string;
      count?: number;
      icon: string;
    }>;
  }> = [
    {
      title: t.grpDetected,
      items: [
        { key: 'person', label: t.personFound, count: counts.person, icon: detectionIconSvg('person', false) },
        { key: 'vehicle', label: t.vehicleFound, count: counts.vehicle, icon: detectionIconSvg('vehicle', false) },
        { key: 'building', label: t.buildingLabel, count: counts.building, icon: detectionIconSvg('building', false) },
        { key: 'damaged', label: t.damagedBuilding, count: counts.damaged, icon: detectionIconSvg('building', true) },
      ],
    },
    {
      title: t.grpWaterRoads,
      items: [
        {
          label: t.floodWater,
          icon: `<svg width="16" height="16" viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11" rx="2" fill="#bae6fd" stroke="#0369a1" stroke-width="1.5"/></svg>`,
        },
        {
          key: 'froad',
          label: t.floodedRoad,
          icon: `<svg width="16" height="16" viewBox="0 0 16 16"><path d="M1 8H15" stroke="#c93a22" stroke-width="3" stroke-dasharray="3 2"/></svg>`,
        },
        {
          label: t.openRoad,
          icon: `<svg width="16" height="16" viewBox="0 0 16 16"><path d="M1 8H15" stroke="#475569" stroke-width="3"/></svg>`,
        },
      ],
    },
    {
      title: t.grpFacilities,
      items: [
        {
          key: 'hosp',
          label: t.hospital,
          icon: `<svg width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="#15803d"/><text x="8" y="11.5" text-anchor="middle" font-size="9.5" font-weight="700" fill="#fff">H</text></svg>`,
        },
        {
          key: 'shel',
          label: t.shelter,
          icon: `<svg width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="#6d28d9"/><text x="8" y="11.5" text-anchor="middle" font-size="9.5" font-weight="700" fill="#fff">S</text></svg>`,
        },
        {
          key: 'base',
          label: t.reliefBase,
          icon: `<svg width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="#0f172a"/><text x="8" y="11.5" text-anchor="middle" font-size="9.5" font-weight="700" fill="#fff">R</text></svg>`,
        },
      ],
    },
    {
      title: t.grpResponse,
      items: [
        {
          key: 'top',
          label: t.topZone,
          icon: `<svg width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" fill="none" stroke="#c93a22" stroke-width="2.5"/></svg>`,
        },
        {
          key: 'zone',
          label: t.otherZone,
          icon: `<svg width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" fill="none" stroke="#475569" stroke-width="1.6" stroke-dasharray="2 2"/></svg>`,
        },
        {
          key: 'route',
          label: t.suggestedRoute,
          icon: `<svg width="16" height="16" viewBox="0 0 16 16"><path d="M2 13L14 3" stroke="#15803d" stroke-width="2.6" stroke-dasharray="4 2"/></svg>`,
        },
        {
          key: 'drone',
          label: t.droneFov,
          icon: `<svg width="16" height="16" viewBox="0 0 16 16"><rect x="2" y="2" width="12" height="12" fill="none" stroke="#0369a1" stroke-dasharray="2 2"/><circle cx="8" cy="8" r="2.5" fill="#0f172a"/></svg>`,
        },
      ],
    },
  ];

  return (
    <section
      id="map-section"
      aria-labelledby="map-heading"
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 lg:p-5"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="map-heading" className="text-lg font-bold tracking-tight text-[var(--ink-primary)]">
            {t.liveMap}
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)] font-mono-num">
            OpenStreetMap / Leaflet (Zero API Key) · NavIC {navicFix.satellitesUsed}/{navicFix.satellitesTracked} SVs ·
            HDOP {navicFix.hdop} · UAV {uavLat.toFixed(5)}°N, {uavLon.toFixed(5)}°E
          </p>
        </div>

        <div
          className="flex flex-wrap items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-1"
          role="group"
          aria-label="Map background layer"
        >
          {(
            [
              ['map', t.mapView],
              ['sat', t.satView],
              ['sar', t.sarView],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onModeChange(id)}
              aria-pressed={mode === id}
              className={`min-h-[34px] rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                mode === id
                  ? 'bg-[var(--ink-primary)] text-[var(--bg-surface)]'
                  : 'text-[var(--ink-primary)] hover:bg-[var(--bg-surface)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2.1fr)_minmax(240px,1fr)]">
        <div>
          <div
            ref={containerRef}
            data-testid="navic-leaflet-map"
            className="h-[420px] w-full overflow-hidden rounded-lg border border-[var(--border-hairline)]"
            aria-label="Interactive open-source Leaflet map showing NavIC georeferenced flood zones, roads, and detections"
          />
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
            <span>
              Regional Datum: WGS84 / NavIC IRNSS L5+S · Open-source Leaflet tile engine (no external key required)
            </span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick zone focus">
              {zones.map((z) => (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => {
                    onSelectZone(z.id);
                    mapRef.current?.panTo([z.lat, z.lon], { animate: true });
                  }}
                  className={`rounded-md border px-2.5 py-1 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    selectedZoneId === z.id || (!selectedZoneId && z.id === topZone?.id)
                      ? 'border-[var(--accent-hydro)] bg-[var(--bg-subtle)] text-[var(--ink-primary)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {z.id}: {z.name.split(' ')[0]}
                </button>
              ))}
            </div>
          </div>
        </div>

        <aside
          aria-label={t.mapLegend}
          className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5"
        >
          <h3 className="text-sm font-bold text-[var(--ink-primary)]">{t.mapLegend}</h3>
          <div className="mt-2 space-y-3">
            {legendGroups.map((grp) => (
              <div key={grp.title}>
                <div className="mb-1 text-xs font-semibold text-[var(--ink-muted)]">{grp.title}</div>
                <div className="space-y-1">
                  {grp.items.map((item) => (
                    <label
                      key={item.label}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded px-1 py-0.5 text-xs hover:bg-[var(--bg-surface)]"
                    >
                      <span className="flex items-center gap-2">
                        {item.key ? (
                          <input
                            type="checkbox"
                            checked={!hiddenLayers.has(item.key)}
                            onChange={() => onToggleLayer(item.key!)}
                            className="h-4 w-4 accent-[var(--accent-hydro)]"
                          />
                        ) : (
                          <span className="inline-block h-4 w-4" aria-hidden="true" />
                        )}
                        <span
                          className="inline-flex h-4 w-4 shrink-0 items-center justify-center"
                          dangerouslySetInnerHTML={{ __html: item.icon }}
                        />
                        <span className="text-[var(--ink-primary)]">{item.label}</span>
                      </span>
                      {typeof item.count === 'number' && (
                        <span className="font-mono-num text-xs font-semibold text-[var(--ink-muted)]">
                          {item.count}
                        </span>
                      )}
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>

      {activeZone && (
        <div
          className="mt-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)]"
          role="region"
          aria-label="Selected zone briefing"
        >
          <span className="font-bold">
            {activeZone.id === topZone?.id ? 'Needs Help First' : 'Selected Zone'}: {activeZone.name}
          </span>
          <span className="mx-2 text-[var(--ink-muted)]">·</span>
          <span className="font-mono-num">
            {activeZone.peopleFound} people found, {activeZone.damagePercent}% building damage, road access{' '}
            {activeZone.isolationFactor > 0.6 ? 'mostly cut off' : 'partly open'}, nearest hospital/shelter{' '}
            {activeZone.nearestFacilityKm} km away
          </span>
          <span className="mx-2 text-[var(--ink-muted)]">·</span>
          <span className="font-semibold text-[var(--accent-hydro)]">
            Dispatch: {activeZone.allocation.boat} boat, {activeZone.allocation.ambulance} ambulance,{' '}
            {activeZone.allocation.medical} medical, {activeZone.allocation.supply} supply
          </span>
        </div>
      )}
    </section>
  );
}
