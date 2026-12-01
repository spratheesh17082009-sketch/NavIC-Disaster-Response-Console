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
  rankAndAllocateZones,
} from './src/lib/planner';
import {
  parseBase64Image,
  sanitizeZones,
  validateGeoreferencePayload,
  validateObserverCoords,
} from './src/lib/validation';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Lightweight per-IP rate limiter for AI inference route (15 req / 60s)
const aiRateBuckets = new Map<string, number[]>();
function isAiRateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (aiRateBuckets.get(ip) ?? []).filter((ts) => now - ts < 60_000);
  if (recent.length >= 15) {
    aiRateBuckets.set(ip, recent);
    return true;
  }
  recent.push(now);
  aiRateBuckets.set(ip, recent);
  return false;
}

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

function createSecurityHeadersMiddleware() {
  return (_req: Request, res: Response, next: () => void) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(createSecurityHeadersMiddleware());
  app.use(express.json({ limit: '3mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'navic-disaster-response-console',
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/navic/fix', (req: Request, res: Response) => {
    const validated = validateObserverCoords(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    res.json(computeNavicFix(validated.lat, validated.lon, validated.altM));
  });

  app.post('/api/georeference', (req: Request, res: Response) => {
    const validated = validateGeoreferencePayload(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const projected = projectPixelToWgs84(
      validated.uPx,
      validated.vPx,
      validated.pose,
      DEFAULT_UAV_INTRINSICS,
    );
    res.json({
      ...projected,
      intrinsics: DEFAULT_UAV_INTRINSICS,
    });
  });

  app.post('/api/plan', (req: Request, res: Response) => {
    const sanitizedZones = sanitizeZones(req.body?.zones);
    const ranked = rankAndAllocateZones(sanitizedZones, AVAILABLE_TEAMS);
    const route = ranked.length > 0 ? computeSafeResponseRoute(ranked[0]) : [];
    res.json({ ranked, route });
  });

  app.post('/api/agent/assess', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (isAiRateLimited(clientIp)) {
      res.status(429).json({
        error: 'Too many AI assessment requests. Please wait a few seconds before retrying.',
      });
      return;
    }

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

    const safeZones = sanitizeZones(zones).slice(0, 6);
    const safeNavic = navic && typeof navic === 'object' ? navic : {};
    const safeAccuracy = accuracy && typeof accuracy === 'object' ? accuracy : {};

    try {
      const promptText = `You are the multi-agent coordinator for an ISRO NavIC-enabled Disaster Assessment & Response Console covering the Chennai Adyar/Velachery flood basin.
Analyze the live operational telemetry below (and attached UAV/disaster image if provided) and output concise, actionable, explainable emergency decisions for first responders.

Zone Metrics: ${JSON.stringify(safeZones)}
NavIC GNSS Telemetry: ${JSON.stringify(safeNavic)}
Georeferencing Accuracy: ${JSON.stringify(safeAccuracy)}`;

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      const parsedImage = parseBase64Image(imageBase64);
      if (parsedImage) {
        parts.push({ inlineData: parsedImage });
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
