import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { computeNavicFix } from './src/lib/navic';
import {
  DEFAULT_UAV_INTRINSICS,
  projectPixelToWgs84,
  type UavPose,
} from './src/lib/georeference';
import {
  AVAILABLE_TEAMS,
  computeSafeResponseRoute,
  INITIAL_ZONES,
  rankAndAllocateZones,
  type DisasterZone,
} from './src/lib/planner';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '3mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'navic-disaster-response-console',
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/navic/fix', (req: Request, res: Response) => {
    const { lat = 13.012, lon = 80.236, altM = 90 } = req.body ?? {};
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
      res.status(400).json({ error: 'Invalid observer coordinates or altitude.' });
      return;
    }
    res.json(computeNavicFix(lat, lon, altM));
  });

  app.post('/api/georeference', (req: Request, res: Response) => {
    const { uPx, vPx, pose } = req.body ?? {};
    if (!isFiniteNumber(uPx) || !isFiniteNumber(vPx) || !pose || typeof pose !== 'object') {
      res.status(400).json({ error: 'uPx, vPx, and pose are required.' });
      return;
    }
    const p = pose as Partial<UavPose>;
    if (
      !isFiniteNumber(p.latDeg) ||
      !isFiniteNumber(p.lonDeg) ||
      !isFiniteNumber(p.altAglMeters) ||
      p.altAglMeters <= 1 ||
      !isFiniteNumber(p.rollDeg) ||
      !isFiniteNumber(p.pitchDeg) ||
      !isFiniteNumber(p.yawDeg)
    ) {
      res.status(400).json({ error: 'Invalid UAV pose parameters.' });
      return;
    }

    const projected = projectPixelToWgs84(
      uPx,
      vPx,
      {
        latDeg: p.latDeg,
        lonDeg: p.lonDeg,
        altAglMeters: p.altAglMeters,
        rollDeg: p.rollDeg,
        pitchDeg: p.pitchDeg,
        yawDeg: p.yawDeg,
      },
      DEFAULT_UAV_INTRINSICS,
    );
    res.json({
      ...projected,
      intrinsics: DEFAULT_UAV_INTRINSICS,
    });
  });

  app.post('/api/plan', (req: Request, res: Response) => {
    const rawZones = Array.isArray(req.body?.zones) ? req.body.zones : INITIAL_ZONES;
    const sanitizedZones: DisasterZone[] = rawZones
      .slice(0, 20)
      .map((z: Partial<DisasterZone>, idx: number) => ({
        id: typeof z.id === 'string' ? z.id.slice(0, 8) : `Z${idx}`,
        name: typeof z.name === 'string' ? z.name.slice(0, 80) : `Zone ${idx + 1}`,
        lat: isFiniteNumber(z.lat) ? z.lat : 13.01,
        lon: isFiniteNumber(z.lon) ? z.lon : 80.23,
        radiusM: isFiniteNumber(z.radiusM) ? Math.max(50, Math.min(5000, z.radiusM)) : 400,
        populationThousands: isFiniteNumber(z.populationThousands)
          ? Math.max(0, z.populationThousands)
          : 20,
        isolationFactor: isFiniteNumber(z.isolationFactor)
          ? Math.max(0, Math.min(1, z.isolationFactor))
          : 0.5,
        nearestFacilityKm: isFiniteNumber(z.nearestFacilityKm)
          ? Math.max(0.1, z.nearestFacilityKm)
          : 2.0,
        priorWeight: isFiniteNumber(z.priorWeight) ? Math.max(0.1, z.priorWeight) : 1.0,
        baseDamageRate: isFiniteNumber(z.baseDamageRate)
          ? Math.max(0, Math.min(1, z.baseDamageRate))
          : 0.3,
        peopleFound: isFiniteNumber(z.peopleFound) ? Math.max(0, Math.round(z.peopleFound)) : 0,
        buildingsSeen: isFiniteNumber(z.buildingsSeen)
          ? Math.max(0, Math.round(z.buildingsSeen))
          : 0,
        buildingsDamaged: isFiniteNumber(z.buildingsDamaged)
          ? Math.max(0, Math.round(z.buildingsDamaged))
          : 0,
        vehiclesFound: isFiniteNumber(z.vehiclesFound)
          ? Math.max(0, Math.round(z.vehiclesFound))
          : 0,
      }));

    const ranked = rankAndAllocateZones(sanitizedZones, AVAILABLE_TEAMS);
    const route = ranked.length > 0 ? computeSafeResponseRoute(ranked[0]) : [];
    res.json({ ranked, route });
  });

  app.post('/api/agent/assess', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable live Gemini multi-agent reasoning.',
      });
      return;
    }

    const { zones, navic, accuracy, imageBase64 } = req.body ?? {};
    if (!Array.isArray(zones) || zones.length === 0) {
      res.status(400).json({ error: 'Zones payload is required for assessment.' });
      return;
    }

    try {
      const promptText = `You are the multi-agent coordinator for an ISRO NavIC-enabled Disaster Assessment & Response Console covering the Chennai Adyar/Velachery flood basin.
Analyze the live operational telemetry below (and attached UAV/disaster image if provided) and output concise, actionable, explainable emergency decisions for first responders.

Zone Metrics: ${JSON.stringify(zones.slice(0, 6))}
NavIC GNSS Telemetry: ${JSON.stringify(navic ?? {})}
Georeferencing Accuracy: ${JSON.stringify(accuracy ?? {})}`;

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (typeof imageBase64 === 'string' && imageBase64.startsWith('data:image/')) {
        const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(imageBase64);
        if (match) {
          parts.push({
            inlineData: {
              mimeType: match[1],
              data: match[2],
            },
          });
        }
      }
      parts.push({ text: promptText });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'Be concise, quantitative, and grounded strictly in the provided telemetry and imagery. Never invent coordinates or teams not present in the data.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              executiveSummary: {
                type: Type.STRING,
                description: 'Two-sentence commander briefing summarizing urgent flood priorities.',
              },
              imageInterpretation: {
                type: Type.STRING,
                description: 'Summary of detected people, vehicles, and damaged buildings.',
              },
              damageAndFloodAnalysis: {
                type: Type.STRING,
                description: 'Assessment of structural damage and inundation impact.',
              },
              spatialAndNavicRouting: {
                type: Type.STRING,
                description: 'Road accessibility, NavIC dual-band fix quality, and safe routing note.',
              },
              dispatchOrders: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 concrete dispatch instructions for rescue teams.',
              },
            },
            required: [
              'executiveSummary',
              'imageInterpretation',
              'damageAndFloodAnalysis',
              'spatialAndNavicRouting',
              'dispatchOrders',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({
        generatedAt: new Date().toISOString(),
        model: 'gemini-4-hydrogen',
        ...parsed,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gemini agent assessment failed.';
      res.status(502).json({ error: message });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NavIC Disaster Response Console listening on http://localhost:${PORT}`);
  });
}

startServer();
