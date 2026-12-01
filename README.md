# NavIC Disaster Response Console

An **Agentic AI-Powered Disaster Assessment & Response System** aligned with **ISRO's Disaster Management Support Programme (PromptWars × TechSpark)**. Combines **ISRO NavIC (IRNSS / NVS-01)** regional navigation, open-source **Leaflet / OpenStreetMap / C-Band SAR** mapping (zero map API keys required), onboard UAV pinhole georeferencing (`≤ 10 m` mean positional error), multi-temporal flood extent comparison, and Gemini multi-agent emergency planning.

---

## Key Capabilities & Problem Statement Alignment

- **ISRO NavIC (IRNSS + NVS-01) Regional Navigation (`src/lib/navic.ts`)**:
  Computes 3D satellite ECEF-to-ENU elevation/azimuth geometry across 7 GEO/GSO satellites, dual-frequency L5 + S-band ionospheric delay mitigation, HDOP/PDOP/VDOP, and CEP accuracy estimates.
- **UAV Pinhole Camera + GNSS Georeferencing (`src/lib/georeference.ts`)**:
  Projects 2D bounding-box pixel coordinates through camera intrinsics (`k1` radial undistortion, focal length, sensor geometry) and UAV attitude (roll/pitch/yaw) onto WGS84 ground coordinates, tracking Mean, Median, P95, RMSE, and `≤ 10 m` compliance.
- **Multi-Source Open-Source Mapping (`src/components/NavicMap.tsx`)**:
  Interactive Leaflet map supporting OpenStreetMap, Esri Satellite, and procedural C-band SAR backscatter layers, incremental detection rendering, UAV post-mission flight trail, and flood-avoiding response corridors.
- **Onboard UAV Video Analytics & Annotated Clip Export (`src/components/DroneFeedPanel.tsx`)**:
  Live annotated UAV feed with bounding boxes, Before/After EOS-04 flood comparison slider, local video upload validation, `.webm` annotated clip generation, and live georeferenced detection records (`GeoJSON` / `CSV`).
- **Explainable Multi-Agent Priority & Dispatch (`src/lib/planner.ts`, `src/components/PriorityAndAgentsPanel.tsx`)**:
  Scores zones (`30% people + 25% damage + 20% population + 15% isolation + 10% hospital distance`) with per-factor explainability, allocates fleet assets via Hamilton's largest-remainder method, and integrates server-side **Gemini AI** reasoning (`POST /api/agent/assess`).
- **Accessibility**:
  Multilingual UI (`English`, `हिन्दी`, `தமிழ்`), WAI-ARIA arrow-key tab navigation, font-size scaling, high-contrast mode, speech synthesis summary, and keyboard-accessible controls.

---

## Project Structure

```text
├── server.ts                          # Express API server + Vite/static entry point (port 3000)
├── src/
│   ├── App.tsx                        # Modular extension-tabbed console orchestrator
│   ├── lib/
│   │   ├── navic.ts                   # ISRO NavIC constellation & DOP math
│   │   ├── georeference.ts            # Pinhole camera + attitude WGS84 georeferencing & exporters
│   │   ├── planner.ts                 # Priority scoring, breakdown, Hamilton allocation & routing
│   │   ├── telemetry.ts               # Deterministic simulation, UAV interpolation & aggregation
│   │   ├── validation.ts              # Shared request validation & raster image sanitization
│   │   ├── i18n.ts                    # EN / HI / TA translations
│   │   └── *.test.ts                  # Node test runner unit test suites
│   └── components/
│       ├── ConsoleHeader.tsx          # Top navigation bar
│       ├── HeroBanner.tsx             # Command hero & accessibility/export toolbar
│       ├── KpiStrip.tsx               # Real-time mission KPI cards
│       ├── MissionVisualStrip.tsx     # UAV, NavIC & SAR reconnaissance cards
│       ├── NavicMap.tsx               # Open-source Leaflet map & legend
│       ├── DroneFeedPanel.tsx         # Annotated UAV canvas, Before/After slider & records table
│       ├── NavicConstellationPanel.tsx# NavIC skyplot, <=10m accuracy & ray-ground probe
│       └── PriorityAndAgentsPanel.tsx # Dispatch corridor, explainable score & Gemini briefing
└── package.json
```

---

## Local Development, Testing & Production

### Environment Variables
Copy `.env.example` to `.env` and set your Gemini API key:
```bash
GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
```

### Commands
```bash
# Install dependencies
npm install

# Run unit tests (20+ deterministic checks across NavIC, georeferencing, planner, telemetry, validation)
npm test

# Typecheck
npm run lint

# Build production client bundle into dist/
npm run build

# Start development server (Express + Vite HMR-disabled middleware on port 3000)
npm run dev

# Start production server
NODE_ENV=production npx tsx server.ts
```

### API Endpoints
- `GET /api/health` — Service health probe
- `POST /api/navic/fix` — Computes NavIC 7-SV constellation fix & DOP metrics
- `POST /api/georeference` — Projects `(uPx, vPx)` + UAV pose through camera intrinsics to WGS84
- `POST /api/plan` — Ranks disaster zones and computes fleet allocations + safe route
- `POST /api/agent/assess` — Server-side Gemini multi-agent assessment (rate-limited, schema-validated)
