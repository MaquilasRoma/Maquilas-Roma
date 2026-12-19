import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import http from 'http';

const GMAPS_KEY = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
const GMAPS_SOLUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';

interface DbState {
  version: number;
  updatedAt: string;
  store: Record<string, unknown>;
}

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const DB_FILE = path.join(DATA_DIR, 'logistix-db.json');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

function loadDb(): DbState {
  ensureDataDir();
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.store && typeof parsed.store === 'object') {
        return {
          version: Number(parsed.version) || 1,
          updatedAt: String(parsed.updatedAt || new Date().toISOString()),
          store: parsed.store as Record<string, unknown>,
        };
      }
    }
  } catch (err) {
    console.error('Failed to read DB file, initializing fresh store:', err);
  }
  return {
    version: 0,
    updatedAt: new Date().toISOString(),
    store: {},
  };
}

let dbState: DbState = loadDb();

function persistDb() {
  try {
    ensureDataDir();
    const tmpFile = DB_FILE + '.tmp';
    fs.writeFileSync(tmpFile, JSON.stringify(dbState, null, 2), 'utf8');
    fs.renameSync(tmpFile, DB_FILE);
  } catch (err) {
    console.error('Failed to persist DB file:', err);
  }
}

const sseClients = new Set<Response>();

function broadcastSync(updatedKeys: string[], originClientId?: string) {
  const payload = JSON.stringify({
    type: 'sync',
    version: dbState.version,
    updatedAt: dbState.updatedAt,
    updatedKeys,
    store: dbState.store,
    originClientId: originClientId || null,
  });
  for (const client of sseClients) {
    try {
      client.write(`data: ${payload}\n\n`);
    } catch {
      sseClients.delete(client);
    }
  }
}

interface SyncOp {
  type?: string;
  key?: string;
  value?: unknown;
  updates?: Record<string, unknown>;
  item?: Record<string, unknown>;
  prepend?: boolean;
  id?: unknown;
  keys?: string[];
  emptyAsObject?: Record<string, unknown>;
}

function applySingleOp(op: SyncOp, updatedKeys: string[]) {
  const type = String(op.type || 'set');

  if (type === 'set' && typeof op.key === 'string') {
    if (op.key === 'logistix_users_v2' && (!Array.isArray(op.value) || op.value.length === 0)) {
      return;
    }
    dbState.store[op.key] = op.value;
    if (!updatedKeys.includes(op.key)) updatedKeys.push(op.key);
  } else if (type === 'batch_set' && op.updates && typeof op.updates === 'object') {
    for (const [k, v] of Object.entries(op.updates)) {
      if (k === 'logistix_users_v2' && (!Array.isArray(v) || v.length === 0)) {
        continue;
      }
      dbState.store[k] = v;
      if (!updatedKeys.includes(k)) updatedKeys.push(k);
    }
  } else if (type === 'seed_if_missing' && op.updates && typeof op.updates === 'object') {
    for (const [k, v] of Object.entries(op.updates)) {
      const isEmptyUsers = k === 'logistix_users_v2' && Array.isArray(dbState.store[k]) && (dbState.store[k] as unknown[]).length === 0;
      if (dbState.store[k] === undefined || isEmptyUsers) {
        dbState.store[k] = v;
        if (!updatedKeys.includes(k)) updatedKeys.push(k);
      }
    }
  } else if ((type === 'upsert_item' || type === 'upsertItem') && typeof op.key === 'string' && op.item && typeof op.item === 'object') {
    const existing = Array.isArray(dbState.store[op.key]) ? [...(dbState.store[op.key] as Record<string, unknown>[])] : [];
    const item = op.item;
    const itemId = item.id;
    const idx = itemId !== undefined ? existing.findIndex((x) => x && typeof x === 'object' && (x as Record<string, unknown>).id === itemId) : -1;
    if (idx >= 0) {
      existing[idx] = { ...existing[idx], ...item };
    } else if (op.prepend !== false) {
      existing.unshift(item);
    } else {
      existing.push(item);
    }
    dbState.store[op.key] = existing;
    if (!updatedKeys.includes(op.key)) updatedKeys.push(op.key);
  } else if ((type === 'delete_item' || type === 'deleteItem') && typeof op.key === 'string' && op.id !== undefined) {
    const existing = Array.isArray(dbState.store[op.key]) ? (dbState.store[op.key] as Record<string, unknown>[]) : [];
    dbState.store[op.key] = existing.filter((x) => !x || typeof x !== 'object' || (x as Record<string, unknown>).id !== op.id);
    if (!updatedKeys.includes(op.key)) updatedKeys.push(op.key);
  } else if (type === 'reset_keys' && Array.isArray(op.keys)) {
    for (const k of op.keys) {
      if (
        typeof k === 'string' &&
        k !== 'logistix_users_v2' &&
        k !== 'logistix_drivers' &&
        k !== 'logistix_vehicles' &&
        k !== 'logistix_checkins'
      ) {
        dbState.store[k] = op.emptyAsObject && k in op.emptyAsObject ? op.emptyAsObject[k] : [];
        if (!updatedKeys.includes(k)) updatedKeys.push(k);
      }
    }
  }
}

async function startServer() {
  ensureDataDir();
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, version: dbState.version, updatedAt: dbState.updatedAt });
  });

  // Upload image/signature DataURL and persist on disk so all users share lightweight URLs
  app.post('/api/media/upload', (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl.trim() : '';
      const prefix = typeof body.prefix === 'string' ? body.prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) : 'img';
      const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|pjpeg|png|webp|gif|bmp|avif|x-png));base64,([A-Za-z0-9+/=\s_-]+)$/i);
      if (!match) {
        res.status(400).json({ ok: false, error: 'Formato de imagen inválido. Usa JPG, PNG o WebP.' });
        return;
      }
      const mime = match[1].toLowerCase();
      const ext = mime.includes('png')
        ? 'png'
        : mime.includes('webp')
          ? 'webp'
          : mime.includes('gif')
            ? 'gif'
            : 'jpg';
      const base64Clean = match[2].replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
      const buf = Buffer.from(base64Clean, 'base64');
      if (buf.length === 0 || buf.length > 12 * 1024 * 1024) {
        res.status(400).json({ ok: false, error: 'Tamaño de imagen no válido o excede 12 MB' });
        return;
      }
      ensureDataDir();
      const filename = `${prefix || 'img'}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const targetPath = path.join(UPLOADS_DIR, filename);
      fs.writeFileSync(targetPath, buf);
      res.json({ ok: true, url: `/api/media/${filename}`, bytes: buf.length });
    } catch (err) {
      console.error('Failed to store uploaded media:', err);
      res.status(500).json({ ok: false, error: 'No se pudo guardar la imagen en el servidor' });
    }
  });

  app.get('/api/media/:filename', (req: Request, res: Response) => {
    const rawName = path.basename(String(req.params.filename || ''));
    if (!/^[a-zA-Z0-9._-]+$/.test(rawName)) {
      res.status(400).end();
      return;
    }
    const filePath = path.join(UPLOADS_DIR, rawName);
    if (!fs.existsSync(filePath)) {
      res.status(404).end();
      return;
    }
    const lower = rawName.toLowerCase();
    const contentType = lower.endsWith('.png')
      ? 'image/png'
      : lower.endsWith('.webp')
        ? 'image/webp'
        : lower.endsWith('.gif')
          ? 'image/gif'
          : 'image/jpeg';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(filePath);
  });

  let cachedMapsStatus: { key: string; hasKey: boolean; valid: boolean; reason?: string; checkedAt: number } | null = null;

  app.get('/api/maps/status', async (_req: Request, res: Response) => {
    if (!GMAPS_KEY) {
      res.json({ hasKey: false, valid: false, reason: 'missing' });
      return;
    }
    if (
      cachedMapsStatus &&
      cachedMapsStatus.key === GMAPS_KEY &&
      Date.now() - cachedMapsStatus.checkedAt < 5 * 60 * 1000
    ) {
      res.json({
        hasKey: cachedMapsStatus.hasKey,
        valid: cachedMapsStatus.valid,
        reason: cachedMapsStatus.reason,
      });
      return;
    }
    try {
      const qs = new URLSearchParams({ address: 'Mexico', key: GMAPS_KEY });
      const checkRes = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?${qs.toString()}`, {
        headers: { 'X-Goog-Maps-Solution-ID': GMAPS_SOLUTION_ID },
      });
      const checkData = await checkRes.json().catch(() => ({}));
      const errMsg = String(checkData?.error_message || '');
      const isInvalidKey =
        checkData?.status === 'REQUEST_DENIED' &&
        (/provided API key is invalid/i.test(errMsg) || /API key not valid/i.test(errMsg));
      cachedMapsStatus = {
        key: GMAPS_KEY,
        hasKey: true,
        valid: !isInvalidKey,
        reason: isInvalidKey ? 'invalid_key' : undefined,
        checkedAt: Date.now(),
      };
    } catch {
      cachedMapsStatus = {
        key: GMAPS_KEY,
        hasKey: true,
        valid: true,
        checkedAt: Date.now(),
      };
    }
    res.json({
      hasKey: cachedMapsStatus.hasKey,
      valid: cachedMapsStatus.valid,
      reason: cachedMapsStatus.reason,
    });
  });

  // Google Maps Routes API v2 proxy (with OSRM fallback when GMAPS_KEY is not configured)
  app.post('/api/maps/routes', async (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const origin = body.origin;
      const destination = body.destination;
      const intermediates = Array.isArray(body.intermediates) ? body.intermediates : [];
      if (
        !origin ||
        !destination ||
        !Number.isFinite(Number(origin.lat)) ||
        !Number.isFinite(Number(origin.lng)) ||
        !Number.isFinite(Number(destination.lat)) ||
        !Number.isFinite(Number(destination.lng))
      ) {
        res.status(400).json({ ok: false, error: 'Coordenadas de origen o destino inválidas' });
        return;
      }

      const computeOsrmFallback = async () => {
        const pts = [
          { lat: Number(origin.lat), lng: Number(origin.lng) },
          ...intermediates
            .filter((p: { lat?: unknown; lng?: unknown }) => p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)))
            .slice(0, 15)
            .map((p: { lat: unknown; lng: unknown }) => ({ lat: Number(p.lat), lng: Number(p.lng) })),
          { lat: Number(destination.lat), lng: Number(destination.lng) },
        ];
        const coordsParam = pts.map((p) => `${p.lng},${p.lat}`).join(';');
        try {
          const osrmRes = await fetch(
            `https://router.project-osrm.org/route/v1/driving/${coordsParam}?overview=full&geometries=polyline&steps=true`
          );
          const osrmData = await osrmRes.json().catch(() => null);
          const osrmRoute = osrmData?.routes?.[0];
          if (osrmRes.ok && osrmRoute?.geometry) {
            const steps = Array.isArray(osrmRoute.legs)
              ? osrmRoute.legs.map((leg: any) => ({
                  steps: Array.isArray(leg.steps)
                    ? leg.steps.map((st: any) => ({
                        distanceMeters: Math.round(Number(st.distance || 0)),
                        staticDuration: `${Math.round(Number(st.duration || 0))}s`,
                        navigationInstruction: {
                          instructions:
                            st.name && st.maneuver?.type
                              ? `${st.maneuver.type === 'arrive' ? 'Llegar a' : 'Continuar por'} ${st.name}`
                              : st.name || 'Continuar por la ruta',
                          maneuver: String(st.maneuver?.modifier || st.maneuver?.type || '').toUpperCase(),
                        },
                      }))
                    : [],
                }))
              : [];
            return {
              ok: true,
              provider: 'osrm',
              route: {
                distanceMeters: Math.round(Number(osrmRoute.distance || 0)),
                duration: `${Math.round(Number(osrmRoute.duration || 0))}s`,
                staticDuration: `${Math.round(Number(osrmRoute.duration || 0))}s`,
                polyline: { encodedPolyline: osrmRoute.geometry },
                legs: steps,
              },
            };
          }
        } catch {
          // Fall through to straight-line fallback
        }
        return { ok: true, provider: 'fallback', route: null };
      };

      if (!GMAPS_KEY) {
        res.json(await computeOsrmFallback());
        return;
      }

      const routePayload: Record<string, unknown> = {
        origin: { location: { latLng: { latitude: Number(origin.lat), longitude: Number(origin.lng) } } },
        destination: { location: { latLng: { latitude: Number(destination.lat), longitude: Number(destination.lng) } } },
        travelMode: 'DRIVE',
        routingPreference: 'TRAFFIC_AWARE',
        polylineQuality: 'HIGH_QUALITY',
        extraComputations: ['TRAFFIC_ON_POLYLINE'],
        languageCode: 'es',
        units: 'METRIC',
      };

      const avoidTolls = Boolean(body.avoidTolls);
      const avoidHighways = Boolean(body.avoidHighways);
      if (avoidTolls || avoidHighways) {
        routePayload.routeModifiers = {
          avoidTolls,
          avoidHighways,
        };
      }

      const validIntermediates = intermediates
        .filter((p: { lat?: unknown; lng?: unknown }) => p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)))
        .slice(0, 15)
        .map((p: { lat: unknown; lng: unknown }) => ({
          location: { latLng: { latitude: Number(p.lat), longitude: Number(p.lng) } },
        }));

      if (validIntermediates.length > 0) {
        routePayload.intermediates = validIntermediates;
      }

      const upstream = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': GMAPS_KEY,
          'X-Goog-Maps-Solution-ID': GMAPS_SOLUTION_ID,
          'X-Goog-FieldMask':
            'routes.duration,routes.staticDuration,routes.distanceMeters,routes.polyline.encodedPolyline,routes.travelAdvisory.speedReadingIntervals,routes.legs.steps.distanceMeters,routes.legs.steps.staticDuration,routes.legs.steps.navigationInstruction,routes.legs.steps.startLocation,routes.legs.steps.endLocation',
        },
        body: JSON.stringify(routePayload),
      });

      const data = await upstream.json().catch(() => ({}));
      const errStatus = data?.error?.status;
      if (upstream.status === 429 || errStatus === 'RESOURCE_EXHAUSTED') {
        res.status(429).json({
          ok: false,
          quotaExceeded: true,
          error: data?.error?.message || 'Límite de cuota alcanzado en Google Routes API',
        });
        return;
      }
      if (!upstream.ok) {
        const msg = String(data?.error?.message || '');
        if (
          upstream.status === 400 ||
          upstream.status === 401 ||
          upstream.status === 403 ||
          /api key/i.test(msg) ||
          errStatus === 'PERMISSION_DENIED'
        ) {
          res.json(await computeOsrmFallback());
          return;
        }
        res.status(upstream.status).json({
          ok: false,
          error: data?.error?.message || `Error en Routes API (${upstream.status})`,
        });
        return;
      }
      res.json({ ok: true, route: data?.routes?.[0] || null });
    } catch (err) {
      console.error('Routes proxy failed:', err);
      res.status(500).json({ ok: false, error: 'Error al calcular la ruta en Google Routes' });
    }
  });

  // Google Maps Weather API proxy (current conditions + active public weather alerts)
  app.get('/api/maps/weather', async (req: Request, res: Response) => {
    if (!GMAPS_KEY) {
      res.json({ ok: true, current: null, alerts: [], provider: 'none' });
      return;
    }
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      res.status(400).json({ ok: false, error: 'Latitud/longitud inválidas para clima' });
      return;
    }
    try {
      const qs = new URLSearchParams({
        key: GMAPS_KEY,
        'location.latitude': String(lat),
        'location.longitude': String(lng),
        unitsSystem: 'METRIC',
        languageCode: 'es',
      });
      const headers = { 'X-Goog-Maps-Solution-ID': GMAPS_SOLUTION_ID };
      const [curRes, alertsRes] = await Promise.all([
        fetch(`https://weather.googleapis.com/v1/currentConditions:lookup?${qs.toString()}`, { headers }),
        fetch(`https://weather.googleapis.com/v1/publicAlerts:lookup?${qs.toString()}`, { headers }),
      ]);

      const curData = await curRes.json().catch(() => ({}));
      if (curRes.status === 429 || curData?.error?.status === 'RESOURCE_EXHAUSTED') {
        res.status(429).json({ ok: false, quotaExceeded: true, error: 'Límite de cuota en Weather API' });
        return;
      }

      const alertsData = alertsRes.ok ? await alertsRes.json().catch(() => ({})) : {};
      if (alertsRes.status === 429 || alertsData?.error?.status === 'RESOURCE_EXHAUSTED') {
        res.status(429).json({ ok: false, quotaExceeded: true, error: 'Límite de cuota en Weather Alerts API' });
        return;
      }

      res.json({
        ok: curRes.ok,
        current: curRes.ok ? curData : null,
        alerts: Array.isArray(alertsData?.weatherAlerts) ? alertsData.weatherAlerts : [],
        regionCode: alertsData?.regionCode || null,
        error: curRes.ok ? undefined : curData?.error?.message || 'Clima no disponible',
      });
    } catch (err) {
      console.error('Weather proxy failed:', err);
      res.status(500).json({ ok: false, error: 'Error al consultar Weather API' });
    }
  });

  // Google Maps Geocoding REST API proxy (with Nominatim fallback when GMAPS_KEY is not configured)
  app.get('/api/maps/geocode', async (req: Request, res: Response) => {
    const address = typeof req.query.address === 'string' ? req.query.address.trim() : '';
    const latlng = typeof req.query.latlng === 'string' ? req.query.latlng.trim() : '';
    if (!address && !latlng) {
      res.status(400).json({ ok: false, error: 'Se requiere address o latlng' });
      return;
    }
    const nominatimFallback = async () => {
      try {
        if (address) {
          const qs = new URLSearchParams({
            q: address,
            format: 'json',
            limit: '1',
            countrycodes: 'mx',
          });
          const nomRes = await fetch(`https://nominatim.openstreetmap.org/search?${qs.toString()}`, {
            headers: { 'User-Agent': 'LogistiXPro/1.0' },
          });
          const nomData = await nomRes.json().catch(() => []);
          const first = Array.isArray(nomData) ? nomData[0] : null;
          if (first && Number.isFinite(Number(first.lat)) && Number.isFinite(Number(first.lon))) {
            return {
              ok: true,
              status: 'OK',
              provider: 'nominatim',
              lat: Number(first.lat),
              lng: Number(first.lon),
              formattedAddress: first.display_name || address,
            };
          }
        } else if (latlng) {
          const [la, ln] = latlng.split(',').map((s) => Number(s.trim()));
          if (Number.isFinite(la) && Number.isFinite(ln)) {
            const nomRes = await fetch(
              `https://nominatim.openstreetmap.org/reverse?lat=${la}&lon=${ln}&format=json`,
              { headers: { 'User-Agent': 'LogistiXPro/1.0' } }
            );
            const nomData = await nomRes.json().catch(() => null);
            if (nomData?.display_name) {
              return {
                ok: true,
                status: 'OK',
                provider: 'nominatim',
                lat: la,
                lng: ln,
                formattedAddress: nomData.display_name,
              };
            }
          }
        }
        return { ok: false, status: 'ZERO_RESULTS', lat: null, lng: null };
      } catch {
        return { ok: false, status: 'ERROR', lat: null, lng: null };
      }
    };

    if (!GMAPS_KEY) {
      res.json(await nominatimFallback());
      return;
    }
    try {
      const qs = new URLSearchParams({
        key: GMAPS_KEY,
        language: 'es',
        region: 'mx',
      });
      if (address) qs.set('address', address);
      if (latlng) qs.set('latlng', latlng);

      const upstream = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?${qs.toString()}`, {
        headers: { 'X-Goog-Maps-Solution-ID': GMAPS_SOLUTION_ID },
      });
      const data = await upstream.json().catch(() => ({}));
      if (upstream.status === 429 || data?.status === 'OVER_QUERY_LIMIT' || data?.status === 'OVER_DAILY_LIMIT') {
        res.status(429).json({ ok: false, quotaExceeded: true, status: data?.status || 'OVER_QUERY_LIMIT' });
        return;
      }
      const first = Array.isArray(data?.results) ? data.results[0] : null;
      if (first && first.geometry?.location) {
        res.json({
          ok: true,
          status: data.status,
          lat: Number(first.geometry.location.lat),
          lng: Number(first.geometry.location.lng),
          formattedAddress: first.formatted_address || address,
        });
        return;
      }

      // Fallback to Places API (New) searchText when Geocoding REST API is not enabled on the project key
      if (address && (data?.status === 'REQUEST_DENIED' || data?.status === 'ZERO_RESULTS')) {
        const pRes = await fetch('https://places.googleapis.com/v1/places:searchText', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': GMAPS_KEY,
            'X-Goog-Maps-Solution-ID': GMAPS_SOLUTION_ID,
            'X-Goog-FieldMask': 'places.formattedAddress,places.location,places.displayName',
          },
          body: JSON.stringify({ textQuery: address, languageCode: 'es', regionCode: 'MX', maxResultCount: 1 }),
        });
        const pData = await pRes.json().catch(() => ({}));
        if (pRes.status === 429 || pData?.error?.status === 'RESOURCE_EXHAUSTED') {
          res.status(429).json({ ok: false, quotaExceeded: true, status: 'RESOURCE_EXHAUSTED' });
          return;
        }
        const pFirst = Array.isArray(pData?.places) ? pData.places[0] : null;
        if (pFirst?.location && Number.isFinite(Number(pFirst.location.latitude)) && Number.isFinite(Number(pFirst.location.longitude))) {
          res.json({
            ok: true,
            status: 'OK',
            lat: Number(pFirst.location.latitude),
            lng: Number(pFirst.location.longitude),
            formattedAddress: pFirst.formattedAddress || pFirst.displayName?.text || address,
          });
          return;
        }
      }

      // Fallback for reverse latlng via Places API (New) searchNearby
      if (latlng && data?.status === 'REQUEST_DENIED') {
        const [la, ln] = latlng.split(',').map((s) => Number(s.trim()));
        if (Number.isFinite(la) && Number.isFinite(ln)) {
          const nRes = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Goog-Api-Key': GMAPS_KEY,
              'X-Goog-Maps-Solution-ID': GMAPS_SOLUTION_ID,
              'X-Goog-FieldMask': 'places.formattedAddress,places.shortFormattedAddress,places.displayName',
            },
            body: JSON.stringify({
              languageCode: 'es',
              maxResultCount: 1,
              locationRestriction: { circle: { center: { latitude: la, longitude: ln }, radius: 500.0 } },
            }),
          });
          const nData = await nRes.json().catch(() => ({}));
          if (nRes.status === 429 || nData?.error?.status === 'RESOURCE_EXHAUSTED') {
            res.status(429).json({ ok: false, quotaExceeded: true, status: 'RESOURCE_EXHAUSTED' });
            return;
          }
          const nFirst = Array.isArray(nData?.places) ? nData.places[0] : null;
          if (nFirst) {
            res.json({
              ok: true,
              status: 'OK',
              lat: la,
              lng: ln,
              formattedAddress: nFirst.formattedAddress || nFirst.shortFormattedAddress || nFirst.displayName?.text || `${la.toFixed(5)}, ${ln.toFixed(5)}`,
            });
            return;
          }
        }
      }

      if (data?.status === 'REQUEST_DENIED' || /api key/i.test(String(data?.error_message || ''))) {
        res.json(await nominatimFallback());
        return;
      }

      res.json({
        ok: false,
        status: data?.status || 'ZERO_RESULTS',
        error: data?.error_message || undefined,
        lat: null,
        lng: null,
      });
    } catch (err) {
      console.error('Geocode proxy failed:', err);
      res.status(500).json({ ok: false, error: 'Error al geocodificar dirección' });
    }
  });

  app.get('/api/sync/state', (req: Request, res: Response) => {
    const sinceVersion = Number(req.query.sinceVersion);
    if (Number.isFinite(sinceVersion) && sinceVersion > 0 && sinceVersion === dbState.version && dbState.version > 0) {
      res.json({
        unchanged: true,
        version: dbState.version,
        updatedAt: dbState.updatedAt,
      });
      return;
    }
    res.json({
      version: dbState.version,
      updatedAt: dbState.updatedAt,
      store: dbState.store,
    });
  });

  app.get('/api/sync/events', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    sseClients.add(res);

    const initPayload = JSON.stringify({
      type: 'init',
      version: dbState.version,
      updatedAt: dbState.updatedAt,
      store: dbState.store,
    });
    res.write(`data: ${initPayload}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  app.post('/api/sync/mutate', (req: Request, res: Response) => {
    const body = req.body || {};
    const type = String(body.type || 'set');
    const clientId = typeof body.clientId === 'string' ? body.clientId : undefined;
    const updatedKeys: string[] = [];

    if (type === 'multi' && Array.isArray(body.ops)) {
      for (const op of body.ops as SyncOp[]) {
        if (op && typeof op === 'object') {
          applySingleOp(op, updatedKeys);
        }
      }
    } else {
      applySingleOp(body as SyncOp, updatedKeys);
    }

    if (updatedKeys.length > 0) {
      dbState.version += 1;
      dbState.updatedAt = new Date().toISOString();
      persistDb();
      broadcastSync(updatedKeys, clientId);
    }

    res.json({
      ok: true,
      version: dbState.version,
      updatedAt: dbState.updatedAt,
      updatedKeys,
      store: dbState.store,
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`LogistiX server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server error:', err);
  process.exit(1);
});
