/// <reference types="google.maps" />
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  InfoWindow,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  calcDistanceKm,
  decodePolyline,
  estimateEtaMinutes,
  type ComputedRouteResult,
  type MapIncidentItem,
  type MapStopItem,
  type RouteSpeedInterval,
  type RouteStepInfo,
  type TrackedDriverLocation,
  type TrackingMapController,
  type TrackingMapData,
} from './trackingMap';
import { LeafletFallbackMap } from './components/LeafletFallbackMap';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
const SOLUTION_ATTRIBUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';
const GEOCODE_CACHE_KEY = 'logistix_gmaps_geocode_v2';

const INCIDENT_META: Record<
  MapIncidentItem['type'],
  { label: string; emoji: string; color: string; bg: string }
> = {
  manifestacion: { label: 'Manifestación / Bloqueo', emoji: '✊', color: '#dc2626', bg: '#fef2f2' },
  trafico_pesado: { label: 'Tráfico Pesado', emoji: '🚦', color: '#ea580c', bg: '#fff7ed' },
  calle_cerrada: { label: 'Calle Cerrada', emoji: '🚧', color: '#b91c1c', bg: '#fef2f2' },
  lluvia_fuerte: { label: 'Lluvia / Encharcamiento', emoji: '🌧️', color: '#0284c7', bg: '#f0f9ff' },
  accidente: { label: 'Accidente Vial', emoji: '💥', color: '#991b1b', bg: '#fef2f2' },
  desvio_ruta: { label: 'Desvío de Ruta', emoji: '⚠️', color: '#d97706', bg: '#fffbeb' },
};

interface WeatherCacheEntry {
  fetchedAt: number;
  current: any;
  alerts: any[];
}

const weatherMemoryCache = new Map<string, WeatherCacheEntry>();
const geocodeInFlight = new Set<string>();

function loadGeocodeCache(): Record<string, { lat: number; lng: number }> {
  try {
    const raw = localStorage.getItem(GEOCODE_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {}
  return {};
}

function saveGeocodeCache(cache: Record<string, { lat: number; lng: number }>) {
  try {
    localStorage.setItem(GEOCODE_CACHE_KEY, JSON.stringify(cache));
  } catch {}
}

function notifyQuotaExceeded() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}

function parseDurationSeconds(dur?: string): number {
  if (!dur || typeof dur !== 'string') return 0;
  const m = dur.match(/^([\d.]+)s$/);
  return m ? Math.round(Number(m[1])) : 0;
}

function formatDurationShort(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '—';
  const mins = Math.max(1, Math.round(sec / 60));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${h} h ${rem} min` : `${h} h`;
}

function formatDistanceShort(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '—';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function getManeuverArrow(maneuver?: string): string {
  const m = (maneuver || '').toUpperCase();
  if (m.includes('LEFT')) return '↰';
  if (m.includes('RIGHT')) return '↱';
  if (m.includes('UTURN')) return '↶';
  if (m.includes('ROUNDABOUT')) return '⟳';
  if (m.includes('MERGE') || m.includes('RAMP')) return '↗';
  return '↑';
}

const ModernUnitSvg: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M2 7.5A2.5 2.5 0 0 1 4.5 5H14a1.5 1.5 0 0 1 1.5 1.5V16H9.25M4.75 16H3.5A1.5 1.5 0 0 1 2 14.5v-7Z"
      fill="currentColor"
      fillOpacity="0.18"
    />
    <path d="M15.5 8h3.15a2 2 0 0 1 1.78 1.09l1.3 2.56a2 2 0 0 1 .27 1V14.5a1.5 1.5 0 0 1-1.5 1.5h-.75" />
    <path d="M16.5 9.8h2.5l1 2.1h-3.5Z" fill="currentColor" fillOpacity="0.32" stroke="none" />
    <path d="M4.8 10.5h7.2" strokeOpacity="0.65" />
    <circle cx="7" cy="16.5" r="2.25" />
    <circle cx="17.5" cy="16.5" r="2.25" />
  </svg>
);

function resolveStopCoords(
  stop: MapStopItem,
  cache: Record<string, { lat: number; lng: number }>
): { lat: number; lng: number } | null {
  if (
    stop.lat !== null &&
    stop.lat !== undefined &&
    stop.lng !== null &&
    stop.lng !== undefined &&
    Number.isFinite(Number(stop.lat)) &&
    Number.isFinite(Number(stop.lng)) &&
    Math.abs(Number(stop.lat)) > 0.01
  ) {
    return { lat: Number(stop.lat), lng: Number(stop.lng) };
  }
  const key = (stop.address || '').trim();
  if (key && cache[key]) return cache[key];
  return null;
}

interface InnerProps {
  data: TrackingMapData;
  fitCounter: number;
  focusTarget: { lat: number; lng: number; zoom: number; seq: number } | null;
}

const MapContent: React.FC<InnerProps> = ({ data, fitCounter, focusTarget }) => {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const markerLib = useMapsLibrary('marker');

  const [geocodeCache, setGeocodeCache] = useState<Record<string, { lat: number; lng: number }>>(() =>
    loadGeocodeCache()
  );
  const [showTraffic, setShowTraffic] = useState<boolean>(data.showTrafficLayer ?? true);
  const [showStepsDrawer, setShowStepsDrawer] = useState<boolean>(false);
  const [selectedPin, setSelectedPin] = useState<
    | { kind: 'stop'; stop: MapStopItem; coords: { lat: number; lng: number } }
    | { kind: 'driver'; driver: any; live: TrackedDriverLocation; plate: string; model: string; speed: number; isFresh: boolean; isMoving: boolean }
    | { kind: 'incident'; incident: MapIncidentItem }
    | { kind: 'base'; lat: number; lng: number; name: string; address: string }
    | null
  >(null);

  const [computedRoute, setComputedRoute] = useState<ComputedRouteResult | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [weatherState, setWeatherState] = useState<{ current: any; alerts: any[] } | null>(null);

  const trafficLayerRef = useRef<google.maps.TrafficLayer | null>(null);
  const routePolylinesRef = useRef<google.maps.Polyline[]>([]);
  const quotaHaltedRef = useRef<boolean>(false);
  const lastRouteKeyRef = useRef<string>('');
  const lastWeatherKeyRef = useRef<string>('');
  const hasAutoFittedRef = useRef<boolean>(false);

  const prevPosRef = useRef<Map<string, { lat: number; lng: number; facingLeft: boolean }>>(new Map());

  const activePinType = data.pinningIncidentType ?? null;

  useEffect(() => {
    if (data.showTrafficLayer !== undefined) {
      setShowTraffic(data.showTrafficLayer);
    }
  }, [data.showTrafficLayer]);

  // Toggle Google Maps TrafficLayer
  useEffect(() => {
    if (!map || !mapsLib) return;
    if (!trafficLayerRef.current) {
      trafficLayerRef.current = new mapsLib.TrafficLayer();
    }
    trafficLayerRef.current.setMap(showTraffic ? map : null);
    return () => {
      trafficLayerRef.current?.setMap(null);
    };
  }, [map, mapsLib, showTraffic]);

  // Base location ("Punto Madre" fijo en Romabox)
  const baseLocation = useMemo(() => {
    const lat = Number(data.baseLocation?.lat);
    const lng = Number(data.baseLocation?.lng);
    return {
      lat: Number.isFinite(lat) && Math.abs(lat) > 0.01 ? lat : 19.635616199999998,
      lng: Number.isFinite(lng) && Math.abs(lng) > 0.01 ? lng : -99.1642459,
      name: data.baseLocation?.name || 'Romabox',
      address:
        data.baseLocation?.address ||
        'C. Lago Mayor 15-Bodega 3, Cueyamil, 54918 Tultitlán de Mariano Escobedo, Méx.',
    };
  }, [data.baseLocation?.lat, data.baseLocation?.lng, data.baseLocation?.name, data.baseLocation?.address]);

  const drivers = data.drivers || [];
  const vehicles = data.vehicles || [];
  const stops = data.stops || [];
  const liveLocations = data.liveLocations || [];
  const incidents = (data.mapIncidents || []).filter((inc) => !inc.resolved);
  const selectedDriverId = data.selectedDriverId || 'all';
  const selectedStopId = data.selectedStopId || null;

  // Geocode stops that don't have coordinates yet using server /api/maps/geocode proxy
  useEffect(() => {
    if (quotaHaltedRef.current) return;
    const missing = stops.filter((st) => {
      if (resolveStopCoords(st, geocodeCache)) return false;
      const addr = (st.address || '').trim();
      return addr.length >= 5 && !geocodeInFlight.has(addr);
    });
    if (missing.length === 0) return;

    let cancelled = false;
    (async () => {
      for (const st of missing.slice(0, 6)) {
        if (cancelled || quotaHaltedRef.current) break;
        const addr = (st.address || '').trim();
        if (!addr || geocodeInFlight.has(addr)) continue;
        geocodeInFlight.add(addr);
        try {
          const res = await fetch(`/api/maps/geocode?address=${encodeURIComponent(addr)}`);
          if (res.status === 429) {
            quotaHaltedRef.current = true;
            notifyQuotaExceeded();
            break;
          }
          const json = await res.json().catch(() => null);
          if (json?.quotaExceeded) {
            quotaHaltedRef.current = true;
            notifyQuotaExceeded();
            break;
          }
          if (json?.ok && Number.isFinite(Number(json.lat)) && Number.isFinite(Number(json.lng))) {
            setGeocodeCache((prev) => {
              const next = { ...prev, [addr]: { lat: Number(json.lat), lng: Number(json.lng) } };
              saveGeocodeCache(next);
              return next;
            });
          }
        } catch {
          // ignore network hiccup without retry loop
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [stops, geocodeCache]);

  const visibleStops = useMemo(() => {
    const filtered =
      selectedDriverId && selectedDriverId !== 'all'
        ? stops.filter((s) => !s.driverId || s.driverId === selectedDriverId)
        : stops;
    return filtered.length > 0 ? filtered : stops;
  }, [stops, selectedDriverId]);

  const stopEntries = useMemo(() => {
    return visibleStops
      .map((stop, idx) => {
        const coords = resolveStopCoords(stop, geocodeCache);
        return coords ? { stop, coords, idx } : null;
      })
      .filter((x): x is { stop: MapStopItem; coords: { lat: number; lng: number }; idx: number } => Boolean(x));
  }, [visibleStops, geocodeCache]);

  const driverEntries = useMemo(() => {
    const nowMs = Date.now();
    const list =
      selectedDriverId && selectedDriverId !== 'all'
        ? drivers.filter((d) => d.id === selectedDriverId)
        : drivers;

    const out: Array<{
      driver: any;
      live: TrackedDriverLocation;
      plate: string;
      model: string;
      speed: number;
      isFresh: boolean;
      isMoving: boolean;
      facingLeft: boolean;
    }> = [];

    list.forEach((drv) => {
      const live = liveLocations.find((loc) => loc.driverId === drv.id || loc.id === drv.id);
      if (!live || !Number.isFinite(Number(live.lat)) || !Number.isFinite(Number(live.lng))) return;
      const lat = Number(live.lat);
      const lng = Number(live.lng);
      const veh = vehicles.find((v) => v.id === (live.vehicleId || drv.assignedVehicleId));
      const plate = live.vehiclePlate || veh?.plate || 'SIN-PLACA';
      const model = live.vehicleModel || veh?.model || 'Unidad';
      const ageSec = live.updatedAtMs ? Math.round((nowMs - live.updatedAtMs) / 1000) : 0;
      const isFresh = ageSec <= 120;
      const speed = Math.round(Number(live.speedKmh || 0));

      const prev = prevPosRef.current.get(drv.id);
      let facingLeft = prev?.facingLeft ?? false;
      let moved = false;
      if (prev) {
        const dLng = lng - prev.lng;
        const dLat = lat - prev.lat;
        if (Math.abs(dLng) > 0.00001 || Math.abs(dLat) > 0.00001) moved = true;
        if (Math.abs(dLng) > 0.00001) facingLeft = dLng < 0;
      }
      prevPosRef.current.set(drv.id, { lat, lng, facingLeft });
      const isMoving = speed > 2 || live.status === 'en_movimiento' || moved;

      out.push({
        driver: drv,
        live: { ...live, lat, lng },
        plate,
        model,
        speed,
        isFresh,
        isMoving,
        facingLeft,
      });
    });

    // Telemetry fallback if no registered driver is live yet
    if (
      out.length === 0 &&
      data.telemetry &&
      Number.isFinite(Number(data.telemetry.lat)) &&
      Number.isFinite(Number(data.telemetry.lng)) &&
      (data.telemetry.status === 'en_movimiento' || Number(data.telemetry.speedKmh || 0) > 2)
    ) {
      const tLat = Number(data.telemetry.lat);
      const tLng = Number(data.telemetry.lng);
      const mainVeh = vehicles[0];
      out.push({
        driver: { id: 'telemetry-unit', name: 'Unidad Activa' },
        live: {
          id: 'telemetry-unit',
          driverId: 'telemetry-unit',
          driverName: 'Unidad Activa',
          lat: tLat,
          lng: tLng,
          speedKmh: Number(data.telemetry.speedKmh || 0),
          status: data.telemetry.status || 'en_movimiento',
          updatedAt: data.telemetry.lastUpdated || 'Activo',
        },
        plate: mainVeh?.plate || 'UNIDAD',
        model: mainVeh?.model || 'Unidad de reparto',
        speed: Math.round(Number(data.telemetry.speedKmh || 0)),
        isFresh: true,
        isMoving: true,
        facingLeft: false,
      });
    }

    return out;
  }, [drivers, vehicles, liveLocations, selectedDriverId, data.telemetry]);

  const activeDriverOrigin = useMemo(() => {
    const first =
      driverEntries.find((d) => d.driver.id === selectedDriverId) || driverEntries[0];
    if (first) return { lat: first.live.lat, lng: first.live.lng };
    return { lat: baseLocation.lat, lng: baseLocation.lng };
  }, [driverEntries, selectedDriverId, baseLocation.lat, baseLocation.lng]);

  const avoidTolls = Boolean(data.routeModifiers?.avoidTolls);
  const avoidHighways = Boolean(data.routeModifiers?.avoidHighways);

  // Compute target key for Google Routes API (deduped primitive string)
  const routeSpec = useMemo(() => {
    const activeStops = stopEntries.filter(
      ({ stop }) => stop.status !== 'completada' && stop.status !== 'fallida'
    );
    const origin = activeDriverOrigin;
    const modKey = `m:${avoidTolls ? 1 : 0}${avoidHighways ? 1 : 0}`;

    if (data.returnToBaseMode) {
      const key = `base:${modKey}:${origin.lat.toFixed(3)},${origin.lng.toFixed(3)}->${baseLocation.lat.toFixed(4)},${baseLocation.lng.toFixed(4)}`;
      return {
        targetMode: 'return_to_base' as const,
        origin,
        destination: { lat: baseLocation.lat, lng: baseLocation.lng },
        intermediates: [] as Array<{ lat: number; lng: number }>,
        targetCategory: 'return_to_base' as const,
        avoidTolls,
        avoidHighways,
        key,
      };
    }

    if (activeStops.length === 0) return null;

    const chosen =
      (selectedStopId && activeStops.find((s) => s.stop.id === selectedStopId)) ||
      activeStops.find((s) => s.stop.status === 'en_camino' || s.stop.status === 'detenido_cliente') ||
      activeStops[0];

    const orderedStops = chosen
      ? [chosen, ...activeStops.filter((s) => s.stop.id !== chosen.stop.id)].slice(0, 15)
      : activeStops.slice(0, 15);
    const dest = orderedStops[orderedStops.length - 1].coords;
    const inter = orderedStops.slice(0, -1).map((s) => s.coords);
    const key = `stops:${modKey}:${origin.lat.toFixed(3)},${origin.lng.toFixed(3)}->${orderedStops
      .map((s) => `${s.stop.id}:${s.coords.lat.toFixed(4)},${s.coords.lng.toFixed(4)}`)
      .join('|')}`;

    return {
      targetMode: 'stops' as const,
      origin,
      destination: dest,
      intermediates: inter,
      stopsCount: orderedStops.length,
      targetCategory: chosen?.stop.stopCategory || 'entrega',
      avoidTolls,
      avoidHighways,
      key,
    };
  }, [
    stopEntries,
    activeDriverOrigin,
    data.returnToBaseMode,
    baseLocation.lat,
    baseLocation.lng,
    selectedStopId,
    avoidTolls,
    avoidHighways,
  ]);

  // Call backend /api/maps/routes cleanly with memoized key and no retries on 429
  useEffect(() => {
    if (!routeSpec) {
      if (lastRouteKeyRef.current !== '') {
        lastRouteKeyRef.current = '';
        setComputedRoute(null);
        setRouteError(null);
        data.onRouteComputed?.(null);
      }
      return;
    }
    if (quotaHaltedRef.current) return;
    if (lastRouteKeyRef.current === routeSpec.key) return;
    lastRouteKeyRef.current = routeSpec.key;

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/maps/routes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            origin: routeSpec.origin,
            destination: routeSpec.destination,
            intermediates: routeSpec.intermediates,
            avoidTolls: routeSpec.avoidTolls,
            avoidHighways: routeSpec.avoidHighways,
          }),
        });
        if (res.status === 429) {
          quotaHaltedRef.current = true;
          notifyQuotaExceeded();
          return;
        }
        const json = await res.json().catch(() => null);
        if (json?.quotaExceeded) {
          quotaHaltedRef.current = true;
          notifyQuotaExceeded();
          return;
        }
        if (cancelled) return;
        if (!res.ok || !json?.ok || !json.route) {
          setRouteError(json?.error || null);
          return;
        }
        setRouteError(null);
        const r = json.route;
        const encoded = r.polyline?.encodedPolyline || '';
        const path = decodePolyline(encoded);
        const steps: RouteStepInfo[] = [];
        if (Array.isArray(r.legs)) {
          for (const leg of r.legs) {
            if (Array.isArray(leg.steps)) {
              for (const st of leg.steps) {
                const instr = st.navigationInstruction?.instructions;
                if (instr) {
                  steps.push({
                    instruction: instr,
                    maneuver: st.navigationInstruction?.maneuver,
                    distanceMeters: Number(st.distanceMeters || 0),
                    durationSeconds: parseDurationSeconds(st.staticDuration),
                  });
                }
              }
            }
          }
        }
        const speedReadingIntervals: RouteSpeedInterval[] = Array.isArray(
          r.travelAdvisory?.speedReadingIntervals
        )
          ? r.travelAdvisory.speedReadingIntervals
              .map((it: { startPolylinePointIndex?: number; endPolylinePointIndex?: number; speed?: string }) => ({
                startPolylinePointIndex: Number(it?.startPolylinePointIndex || 0),
                endPolylinePointIndex: Number(it?.endPolylinePointIndex || 0),
                speed: String(it?.speed || 'NORMAL'),
              }))
              .filter((it: RouteSpeedInterval) => it.endPolylinePointIndex > it.startPolylinePointIndex)
          : [];
        const result: ComputedRouteResult = {
          targetKey: routeSpec.key,
          targetMode: routeSpec.targetMode,
          path,
          distanceMeters: Number(r.distanceMeters || 0),
          durationSeconds: parseDurationSeconds(r.duration || r.staticDuration),
          steps,
          speedReadingIntervals,
          stopsCount: 'stopsCount' in routeSpec ? routeSpec.stopsCount : undefined,
          computedAtMs: Date.now(),
        };
        setComputedRoute(result);
        data.onRouteComputed?.(result);
      } catch {
        // Keep previous route if transient failure
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [routeSpec]);

  // Draw Google Maps navigation-style polyline (dark casing + vivid blue core + amber/red traffic + white dots)
  useEffect(() => {
    if (!map || !mapsLib) return;

    const clearRoutePolylines = () => {
      for (const poly of routePolylinesRef.current) {
        poly.setMap(null);
      }
      routePolylinesRef.current = [];
    };

    clearRoutePolylines();

    const hasComputedPath = Boolean(computedRoute?.path && computedRoute.path.length >= 2);
    let path = hasComputedPath ? computedRoute!.path : [];
    if (path.length < 2 && routeSpec) {
      path = [routeSpec.origin, ...routeSpec.intermediates, routeSpec.destination];
    }

    if (path.length >= 2) {
      const created: google.maps.Polyline[] = [];

      // 1. Dark royal-blue outer casing border
      created.push(
        new mapsLib.Polyline({
          path,
          geodesic: true,
          strokeColor: '#10247C',
          strokeOpacity: hasComputedPath ? 1 : 0.72,
          strokeWeight: 11,
          map,
          zIndex: 1,
        })
      );

      // 2. Vibrant Google Maps navigation blue core
      created.push(
        new mapsLib.Polyline({
          path,
          geodesic: true,
          strokeColor: '#1E3AF2',
          strokeOpacity: hasComputedPath ? 1 : 0.78,
          strokeWeight: 6.5,
          map,
          zIndex: 2,
        })
      );

      // 3. Live traffic congestion segments along the computed route (SLOW = amber, TRAFFIC_JAM = red)
      const intervals = hasComputedPath ? computedRoute?.speedReadingIntervals || [] : [];
      for (const iv of intervals) {
        if (iv.speed !== 'SLOW' && iv.speed !== 'TRAFFIC_JAM') continue;
        const startIdx = Math.max(0, Math.min(path.length - 1, iv.startPolylinePointIndex));
        const endIdx = Math.max(startIdx, Math.min(path.length - 1, iv.endPolylinePointIndex));
        if (endIdx <= startIdx) continue;
        const segmentPath = path.slice(startIdx, endIdx + 1);
        if (segmentPath.length < 2) continue;

        created.push(
          new mapsLib.Polyline({
            path: segmentPath,
            geodesic: true,
            strokeColor: iv.speed === 'TRAFFIC_JAM' ? '#D93025' : '#F59E0B',
            strokeOpacity: 1,
            strokeWeight: 6.5,
            map,
            zIndex: 3,
          })
        );
      }

      // 4. Crisp white route guidance dots spaced cleanly along the line
      if (hasComputedPath) {
        const dotSymbol: google.maps.Symbol = {
          path: google.maps.SymbolPath?.CIRCLE ?? 0,
          scale: 2.2,
          fillColor: '#FFFFFF',
          fillOpacity: 0.98,
          strokeColor: '#10247C',
          strokeOpacity: 0.35,
          strokeWeight: 0.6,
        };
        created.push(
          new mapsLib.Polyline({
            path,
            geodesic: true,
            strokeOpacity: 0,
            icons: [
              {
                icon: dotSymbol,
                offset: '20px',
                repeat: '52px',
              },
            ],
            map,
            zIndex: 4,
          })
        );
      }

      routePolylinesRef.current = created;
    }

    return () => {
      clearRoutePolylines();
    };
  }, [map, mapsLib, computedRoute, routeSpec?.key]);

  // Fetch Weather + Alerts throttled by rounded coordinates (5 min memory TTL)
  const weatherKey = `${activeDriverOrigin.lat.toFixed(2)},${activeDriverOrigin.lng.toFixed(2)}`;
  useEffect(() => {
    if (quotaHaltedRef.current) return;
    const cached = weatherMemoryCache.get(weatherKey);
    if (cached && Date.now() - cached.fetchedAt < 5 * 60 * 1000) {
      setWeatherState({ current: cached.current, alerts: cached.alerts });
      return;
    }
    if (lastWeatherKeyRef.current === weatherKey) return;
    lastWeatherKeyRef.current = weatherKey;

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/maps/weather?lat=${encodeURIComponent(activeDriverOrigin.lat)}&lng=${encodeURIComponent(activeDriverOrigin.lng)}`
        );
        if (res.status === 429) {
          quotaHaltedRef.current = true;
          notifyQuotaExceeded();
          return;
        }
        const json = await res.json().catch(() => null);
        if (json?.quotaExceeded) {
          quotaHaltedRef.current = true;
          notifyQuotaExceeded();
          return;
        }
        if (!cancelled && json && (json.current || Array.isArray(json.alerts))) {
          const entry = {
            fetchedAt: Date.now(),
            current: json.current || null,
            alerts: Array.isArray(json.alerts) ? json.alerts : [],
          };
          weatherMemoryCache.set(weatherKey, entry);
          setWeatherState({ current: entry.current, alerts: entry.alerts });
        }
      } catch {}
    })();

    return () => {
      cancelled = true;
    };
  }, [weatherKey, activeDriverOrigin.lat, activeDriverOrigin.lng]);

  // Fit bounds on demand or initial load
  useEffect(() => {
    if (!map) return;
    if (hasAutoFittedRef.current && fitCounter === 0) return;

    const pts: Array<{ lat: number; lng: number }> = [
      { lat: baseLocation.lat, lng: baseLocation.lng },
      ...stopEntries.map((s) => s.coords),
      ...driverEntries.map((d) => ({ lat: d.live.lat, lng: d.live.lng })),
      ...incidents.map((inc) => ({ lat: inc.lat, lng: inc.lng })),
    ];
    if (pts.length === 0) return;

    if (pts.length === 1) {
      map.panTo(pts[0]);
      map.setZoom(14);
      hasAutoFittedRef.current = true;
      return;
    }

    const bounds = new google.maps.LatLngBounds();
    pts.forEach((p) => bounds.extend(p));
    map.fitBounds(bounds, 56);
    hasAutoFittedRef.current = true;
  }, [map, fitCounter, baseLocation.lat, baseLocation.lng, stopEntries.length, driverEntries.length, incidents.length]);

  // Focus coords requested imperatively
  useEffect(() => {
    if (!map || !focusTarget) return;
    map.panTo({ lat: focusTarget.lat, lng: focusTarget.lng });
    map.setZoom(focusTarget.zoom);
  }, [map, focusTarget]);

  // Handle interactive map click when pinning an incident
  useEffect(() => {
    if (!map || typeof map.addListener !== 'function') return;
    const listener = map.addListener('click', (ev: google.maps.MapMouseEvent) => {
      if (!ev.latLng) return;
      const lat = ev.latLng.lat();
      const lng = ev.latLng.lng();
      if (!activePinType) return;
      const meta = INCIDENT_META[activePinType] || INCIDENT_META.trafico_pesado;
      data.onAddIncident?.({
        type: activePinType,
        title: meta.label,
        description: `Reportado directamente sobre el mapa (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        lat,
        lng,
        timestamp: new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }),
        createdAtMs: Date.now(),
        resolved: false,
      });
    });
    return () => {
      if (listener && typeof listener.remove === 'function') {
        listener.remove();
      }
    };
  }, [map, activePinType, data]);

  // Evaluate route steps against unit restrictedVias
  const restrictedRoadHits = useMemo(() => {
    const vias = data.activeVehicleSummary?.restrictedVias || [];
    if (!vias.length || !computedRoute?.steps?.length) return [] as Array<{ via: string; instruction: string }>;
    const patterns: Record<string, { label: string; regex: RegExp }> = {
      carriles_centrales: { label: 'Carriles Centrales / Periférico', regex: /perif[eé]ric|carril(?:es)? central|anillo perif/i },
      segundo_piso: { label: 'Segundo Piso / Cuota', regex: /segundo piso|autopista urbana|viaducto elevado|cuota|peaje/i },
      viaducto_tuneles: { label: 'Viaducto / Túneles', regex: /viaducto|t[uú]nel|deprimido|desnivel/i },
      puentes_bajos: { label: 'Puentes / Altura Restringida', regex: /puente|distribuidor|libramiento/i },
      carga_pesada_restringida: { label: 'Vías Sin Carga Pesada', regex: /reforma|insurgentes|circuito interior|constituyentes|marina nacional/i },
      centro_historico: { label: 'Centro Histórico / Zócalo', regex: /centro hist|z[oó]calo|madero|eje central|izazaga|rep[uú]blica/i },
    };
    const hits: Array<{ via: string; instruction: string }> = [];
    for (const via of vias) {
      const rule = patterns[via];
      if (!rule) continue;
      const matchStep = computedRoute.steps.find((st) => rule.regex.test(st.instruction || ''));
      if (matchStep) {
        hits.push({ via: rule.label, instruction: matchStep.instruction });
      }
    }
    return hits;
  }, [data.activeVehicleSummary?.restrictedVias, computedRoute]);

  const weatherCurrent = weatherState?.current;
  const weatherTemp = weatherCurrent?.temperature?.degrees;
  const weatherDesc = weatherCurrent?.weatherCondition?.description?.text;
  const rainProb = weatherCurrent?.precipitation?.probability?.percent;
  const rainQpf = weatherCurrent?.precipitation?.qpf?.quantity;
  const stormProb = weatherCurrent?.thunderstormProbability;
  const firstAlert = weatherState?.alerts?.[0];

  return (
    <div className="relative w-full h-full min-h-[340px]">
      <GoogleMap
        mapId="DEMO_MAP_ID"
        internalUsageAttributionIds={[SOLUTION_ATTRIBUTION_ID]}
        defaultCenter={{ lat: baseLocation.lat, lng: baseLocation.lng }}
        defaultZoom={12}
        gestureHandling="greedy"
        disableDefaultUI={false}
        zoomControl={true}
        streetViewControl={false}
        mapTypeControl={false}
        fullscreenControl={true}
        style={{ width: '100%', height: '100%', minHeight: '340px' }}
      >
        {map && markerLib && (
          <>
            {/* Base / Punto Madre Marker */}
        <AdvancedMarker
          position={{ lat: baseLocation.lat, lng: baseLocation.lng }}
          title={baseLocation.name}
          zIndex={40}
          onClick={() =>
            setSelectedPin({
              kind: 'base',
              lat: baseLocation.lat,
              lng: baseLocation.lng,
              name: baseLocation.name,
              address: baseLocation.address,
            })
          }
        >
          <div className="flex flex-col items-center cursor-pointer">
            <div className="px-2 py-0.5 rounded-lg bg-slate-950 text-white border-2 border-sky-400 shadow-lg text-[10px] font-extrabold whitespace-nowrap flex items-center gap-1">
              <span>🏠</span>
              <span>Punto Madre · {baseLocation.name}</span>
            </div>
            <div className="w-0 h-0 border-l-[5px] border-r-[5px] border-t-[6px] border-l-transparent border-r-transparent border-t-sky-400" />
          </div>
        </AdvancedMarker>

        {/* Destination & Purchase Stop Markers */}
        {stopEntries.map(({ stop, coords, idx }) => {
          const isDone = stop.status === 'completada';
          const isWay = stop.status === 'en_camino' || stop.status === 'detenido_cliente';
          const isFail = stop.status === 'fallida';
          const isPurchase = stop.stopCategory === 'compra_material';
          const isSelected = selectedStopId === stop.id;
          const label = isDone ? '✓' : isFail ? '!' : isPurchase ? '🛒' : String(stop.order || idx + 1);
          const bg = isDone
            ? '#16a34a'
            : isPurchase
              ? '#9333ea'
              : isWay
                ? '#65a30d'
                : isFail
                  ? '#ef4444'
                  : '#ea580c';

          return (
            <AdvancedMarker
              key={`stop-${stop.id}`}
              position={coords}
              title={stop.clientName || 'Destino'}
              zIndex={isWay || isSelected ? 65 : 50}
              onClick={() => {
                setSelectedPin({ kind: 'stop', stop, coords });
                data.onSelectStop?.(stop.id);
              }}
            >
              <div className="flex flex-col items-center cursor-pointer">
                {(isWay || isPurchase || isSelected) && (
                  <div
                    className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md mb-1 whitespace-nowrap shadow border ${
                      isPurchase
                        ? 'bg-purple-950 text-purple-100 border-purple-400'
                        : 'bg-amber-300 text-slate-950 border-amber-500'
                    }`}
                  >
                    {isPurchase ? '🛒 Compra · ' : isWay ? 'En ruta · ' : ''}
                    {(stop.clientName || 'Destino').slice(0, 18)}
                  </div>
                )}
                <div
                  style={{
                    background: bg,
                    width: isWay || isSelected ? 34 : 28,
                    height: isWay || isSelected ? 34 : 28,
                    boxShadow: isSelected
                      ? '0 0 0 4px rgba(132,204,22,0.55), 0 6px 14px rgba(15,23,42,0.4)'
                      : '0 4px 10px rgba(15,23,42,0.35)',
                  }}
                  className="rounded-full text-white border-2 border-white flex items-center justify-center font-mono font-extrabold text-xs"
                >
                  {label}
                </div>
                <div className="w-0 h-0 border-l-[5px] border-r-[5px] border-t-[6px] border-l-transparent border-r-transparent border-t-white -mt-[1px]" />
              </div>
            </AdvancedMarker>
          );
        })}

        {/* Active Incident Markers (Traffic, Manifestation, Closed Street, Rain, Accident) */}
        {incidents.map((inc) => {
          const meta = INCIDENT_META[inc.type] || INCIDENT_META.trafico_pesado;
          return (
            <AdvancedMarker
              key={`inc-${inc.id}`}
              position={{ lat: Number(inc.lat), lng: Number(inc.lng) }}
              title={inc.title || meta.label}
              zIndex={70}
              onClick={() => setSelectedPin({ kind: 'incident', incident: inc })}
            >
              <div className="flex flex-col items-center cursor-pointer">
                <div
                  style={{ backgroundColor: meta.color }}
                  className="px-2 py-1 rounded-xl text-white border-2 border-white shadow-lg flex items-center gap-1 text-[11px] font-extrabold whitespace-nowrap"
                >
                  <span>{meta.emoji}</span>
                  <span>{(inc.title || meta.label).slice(0, 18)}</span>
                </div>
                <div
                  style={{ borderTopColor: meta.color }}
                  className="w-0 h-0 border-l-[5px] border-r-[5px] border-t-[6px] border-l-transparent border-r-transparent"
                />
              </div>
            </AdvancedMarker>
          );
        })}

        {/* Driver / Vehicle Markers */}
        {driverEntries.map((entry) => (
          <AdvancedMarker
            key={`drv-${entry.driver.id}`}
            position={{ lat: entry.live.lat, lng: entry.live.lng }}
            title={`${entry.driver.name} (${entry.plate})`}
            zIndex={80}
            onClick={() => {
              setSelectedPin({ kind: 'driver', ...entry });
              data.onSelectDriver?.(entry.driver.id);
            }}
          >
            <div className="flex flex-col items-center cursor-pointer">
              <div
                className={`px-2 py-0.5 rounded-lg border-2 text-[10px] font-extrabold shadow-lg flex items-center gap-1.5 whitespace-nowrap mb-0.5 ${
                  entry.isMoving
                    ? 'bg-slate-950 text-white border-lime-400'
                    : entry.isFresh
                      ? 'bg-slate-900 text-white border-amber-400'
                      : 'bg-slate-700 text-slate-100 border-slate-400'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    entry.isMoving ? 'bg-emerald-400 animate-pulse' : entry.isFresh ? 'bg-emerald-400' : 'bg-slate-400'
                  }`}
                />
                <span>
                  {String(entry.driver.name || 'Chofer').split(' ')[0]} · {entry.plate}
                </span>
                <span className="font-mono text-emerald-300">{entry.speed} km/h</span>
              </div>
              <div className="flex flex-col items-center">
                <div
                  className={`relative rounded-2xl border-2 flex items-center justify-center shadow-xl transition-transform hover:scale-105 ${
                    entry.isMoving
                      ? 'w-10 h-10 bg-slate-950 text-lime-300 border-lime-400 ring-4 ring-lime-400/25'
                      : entry.isFresh
                        ? 'w-10 h-10 bg-slate-950 text-amber-300 border-amber-400 ring-4 ring-amber-400/20'
                        : 'w-9 h-9 bg-slate-800 text-slate-200 border-slate-400'
                  }`}
                >
                  <ModernUnitSvg className={entry.isMoving || entry.isFresh ? 'w-5 h-5' : 'w-4 h-4'} />
                </div>
                <div
                  className={`w-0 h-0 border-l-[5px] border-r-[5px] border-t-[6px] border-l-transparent border-r-transparent -mt-[1px] ${
                    entry.isMoving
                      ? 'border-t-lime-400'
                      : entry.isFresh
                        ? 'border-t-amber-400'
                        : 'border-t-slate-400'
                  }`}
                />
              </div>
            </div>
          </AdvancedMarker>
        ))}

        {/* InfoWindow for clicked marker */}
        {selectedPin?.kind === 'base' && (
          <InfoWindow
            position={{ lat: selectedPin.lat, lng: selectedPin.lng }}
            onCloseClick={() => setSelectedPin(null)}
          >
            <div className="text-slate-900 max-w-[230px] p-1 space-y-1.5 font-sans">
              <div className="text-[11px] font-bold text-sky-700 uppercase">Punto Madre Operativo</div>
              <div className="text-sm font-extrabold">{selectedPin.name}</div>
              <div className="text-xs text-slate-600">{selectedPin.address}</div>
              {data.onToggleReturnToBase && (
                <button
                  type="button"
                  onClick={() => {
                    data.onToggleReturnToBase?.(!data.returnToBaseMode);
                    setSelectedPin(null);
                  }}
                  className="w-full py-1.5 px-2.5 rounded-lg bg-sky-600 text-white text-xs font-bold hover:bg-sky-700"
                >
                  {data.returnToBaseMode ? '✓ Regreso Activo' : `🏠 Trazar Regreso a ${selectedPin.name}`}
                </button>
              )}
            </div>
          </InfoWindow>
        )}

        {selectedPin?.kind === 'stop' && (
          <InfoWindow
            position={selectedPin.coords}
            onCloseClick={() => setSelectedPin(null)}
          >
            <div className="text-slate-900 max-w-[240px] p-1 space-y-1 font-sans">
              <div className="flex items-center gap-1.5 text-[11px] font-bold">
                <span className={selectedPin.stop.stopCategory === 'compra_material' ? 'text-purple-700' : 'text-emerald-700'}>
                  {selectedPin.stop.stopCategory === 'compra_material' ? '🛒 Compra de Material' : '📦 Entrega'} #{selectedPin.stop.order || 1}
                </span>
              </div>
              <div className="text-sm font-extrabold">{selectedPin.stop.clientName || 'Destino'}</div>
              <div className="text-xs text-slate-600 leading-snug">{selectedPin.stop.address}</div>
              {selectedPin.stop.materialNotes && (
                <div className="text-[11px] text-purple-800 bg-purple-50 px-2 py-1 rounded">
                  Material: {selectedPin.stop.materialNotes}
                </div>
              )}
              <div className="text-[11px] font-mono text-slate-700 pt-0.5">
                {selectedPin.stop.packagesCount || 1} bultos · {selectedPin.stop.cargoWeightKg || 0} kg
                {' · '}
                {(() => {
                  const km = calcDistanceKm(
                    activeDriverOrigin.lat,
                    activeDriverOrigin.lng,
                    selectedPin.coords.lat,
                    selectedPin.coords.lng
                  );
                  return `${km.toFixed(1)} km (~${estimateEtaMinutes(km)} min)`;
                })()}
              </div>
              <div className="pt-1 flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    data.onSelectStop?.(selectedPin.stop.id);
                    setSelectedPin(null);
                  }}
                  className="flex-1 py-1.5 px-2.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
                >
                  🧭 Navegar en App
                </button>
              </div>
            </div>
          </InfoWindow>
        )}

        {selectedPin?.kind === 'driver' && (
          <InfoWindow
            position={{ lat: selectedPin.live.lat, lng: selectedPin.live.lng }}
            onCloseClick={() => setSelectedPin(null)}
          >
            <div className="text-slate-900 max-w-[220px] p-1 space-y-1 font-sans">
              <div className="text-[11px] font-bold text-emerald-700 flex items-center gap-1.5">
                <ModernUnitSvg className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>
                  {selectedPin.isMoving ? 'Unidad en Movimiento' : selectedPin.isFresh ? 'GPS Real Activo' : 'Última posición'}
                </span>
              </div>
              <div className="text-sm font-extrabold">{selectedPin.driver.name}</div>
              <div className="text-xs text-slate-600">
                {selectedPin.plate} · {selectedPin.model}
              </div>
              <div className="text-[11px] font-mono text-slate-700">
                Vel: {selectedPin.speed} km/h · Precisión: ±{Math.round(selectedPin.live.accuracy || 15)} m
                <br />
                Act: {selectedPin.live.updatedAt || 'Reciente'}
              </div>
            </div>
          </InfoWindow>
        )}

        {selectedPin?.kind === 'incident' && (
          <InfoWindow
            position={{ lat: Number(selectedPin.incident.lat), lng: Number(selectedPin.incident.lng) }}
            onCloseClick={() => setSelectedPin(null)}
          >
            <div className="text-slate-900 max-w-[230px] p-1 space-y-1.5 font-sans">
              <div className="text-[11px] font-bold text-red-700">
                {INCIDENT_META[selectedPin.incident.type]?.emoji || '⚠️'}{' '}
                {INCIDENT_META[selectedPin.incident.type]?.label || 'Incidencia Vial'}
              </div>
              <div className="text-sm font-extrabold">{selectedPin.incident.title || 'Alerta en Ruta'}</div>
              {selectedPin.incident.description && (
                <div className="text-xs text-slate-600">{selectedPin.incident.description}</div>
              )}
              <div className="text-[10px] text-slate-500">
                {selectedPin.incident.reportedBy ? `Reportó: ${selectedPin.incident.reportedBy} · ` : ''}
                {selectedPin.incident.timestamp || ''}
              </div>
              {data.onResolveIncident && (
                <button
                  type="button"
                  onClick={() => {
                    data.onResolveIncident?.(selectedPin.incident.id);
                    setSelectedPin(null);
                  }}
                  className="w-full py-1.5 px-2.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
                >
                  ✓ Marcar Resuelta
                </button>
              )}
            </div>
          </InfoWindow>
        )}
          </>
        )}
      </GoogleMap>

      {/* Top-Left Map Controls: Traffic toggle */}
      <div className="absolute top-2.5 left-2.5 z-10 flex flex-wrap items-center gap-1.5 max-w-[78%]">
        <button
          type="button"
          onClick={() => setShowTraffic((v) => !v)}
          className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold shadow-lg border backdrop-blur-md transition-colors cursor-pointer ${
            showTraffic
              ? 'bg-emerald-950/90 border-emerald-400 text-emerald-200'
              : 'bg-slate-900/90 border-slate-700 text-slate-300'
          }`}
        >
          {showTraffic ? '🚦 Tráfico Vivo: ON' : '🚦 Tráfico: OFF'}
        </button>
      </div>

      {/* Top-Right Weather & Rain HUD */}
      {(weatherCurrent || firstAlert) && (
        <div className="absolute top-2.5 right-2.5 z-10 flex flex-col items-end gap-1.5 max-w-[230px]">
          {weatherCurrent && (
            <div className="bg-slate-950/90 border border-slate-700/90 rounded-xl px-2.5 py-1.5 text-white shadow-lg backdrop-blur-md">
              <div className="flex items-center gap-2 text-xs font-bold">
                <span>
                  {Number(rainProb || 0) >= 45 || Number(rainQpf || 0) > 0
                    ? '🌧️'
                    : Number(stormProb || 0) >= 35
                      ? '⛈️'
                      : '🌤️'}
                </span>
                <span>{weatherTemp !== undefined ? `${Math.round(Number(weatherTemp))}°C` : '--°C'}</span>
                <span className="text-[10px] text-slate-300 truncate max-w-[115px]">
                  {weatherDesc || 'Condición actual'}
                </span>
              </div>
              <div className="text-[10px] font-mono text-sky-300 mt-0.5">
                Lluvia: {Math.round(Number(rainProb || 0))}%
                {Number(rainQpf || 0) > 0 ? ` · ${Number(rainQpf).toFixed(1)} mm` : ''}
                {Number(stormProb || 0) >= 25 ? ` · Tormenta ${Math.round(Number(stormProb))}%` : ''}
              </div>
            </div>
          )}

          {firstAlert && (
            <div className="bg-amber-950/95 border border-amber-400 rounded-xl px-2.5 py-1.5 text-amber-100 shadow-lg text-[10px] leading-snug">
              <div className="font-extrabold text-amber-300">
                ⚠️ {firstAlert.alertTitle?.text || 'Alerta Meteorológica'}
              </div>
              {firstAlert.dataSource?.name && (
                <div className="mt-0.5 text-amber-200/90">
                  Fuente:{' '}
                  {firstAlert.dataSource.authorityUri ? (
                    <a
                      href={firstAlert.dataSource.authorityUri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline font-bold text-white"
                    >
                      {firstAlert.dataSource.name}
                    </a>
                  ) : (
                    <span>{firstAlert.dataSource.name}</span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Bottom-Left In-App Route & Turn-by-Turn Drawer */}
      {(computedRoute || routeError) && (
        <div className="absolute bottom-2.5 left-2.5 right-14 z-10 max-w-md">
          <div className="bg-slate-950/92 border border-slate-700 rounded-2xl shadow-2xl backdrop-blur-md text-white overflow-hidden">
            <div className="px-3 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[11px] font-extrabold">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] ${
                      computedRoute?.targetMode === 'return_to_base'
                        ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                        : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    }`}
                  >
                    {computedRoute?.targetMode === 'return_to_base'
                      ? '🏠 Regreso a Punto Madre'
                      : (computedRoute?.stopsCount || 0) > 1
                        ? `🧭 Ruta Multi-Parada (${computedRoute?.stopsCount} paradas)`
                        : '🧭 Ruta en App'}
                  </span>
                  {computedRoute && (
                    <span className="font-mono text-amber-300">
                      {formatDurationShort(computedRoute.durationSeconds)} ·{' '}
                      {formatDistanceShort(computedRoute.distanceMeters)}
                    </span>
                  )}
                </div>
                {restrictedRoadHits.length > 0 && (
                  <div className="mt-1 px-2 py-1 rounded-lg bg-red-950/90 border border-red-500/80 text-[10px] text-red-200 font-bold">
                    ⛔ Vía restringida para {data.activeVehicleSummary?.plate || 'esta unidad'}: {restrictedRoadHits.map((h) => h.via).join(', ')}
                  </div>
                )}
                {computedRoute?.steps?.[0] ? (
                  <div className="text-xs text-slate-200 truncate mt-0.5">
                    <span className="font-bold text-emerald-400 mr-1">
                      {getManeuverArrow(computedRoute.steps[0].maneuver)}
                    </span>
                    {computedRoute.steps[0].instruction}
                  </div>
                ) : routeError ? (
                  <div className="text-[11px] text-amber-300 truncate mt-0.5">{routeError}</div>
                ) : null}
              </div>

              {computedRoute && computedRoute.steps.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowStepsDrawer((v) => !v)}
                  className="shrink-0 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[10px] font-bold text-slate-100 cursor-pointer"
                >
                  {showStepsDrawer ? 'Ocultar pasos' : `Pasos (${computedRoute.steps.length})`}
                </button>
              )}
            </div>

            {showStepsDrawer && computedRoute && computedRoute.steps.length > 0 && (
              <div className="max-h-40 overflow-y-auto border-t border-slate-800 divide-y divide-slate-800/80 px-3 py-1.5 space-y-1">
                {computedRoute.steps.map((st, idx) => (
                  <div key={idx} className="pt-1 flex items-start justify-between gap-2 text-[11px]">
                    <div className="flex items-start gap-1.5 text-slate-200">
                      <span className="font-mono text-emerald-400 font-bold shrink-0">
                        {getManeuverArrow(st.maneuver)}
                      </span>
                      <span>{st.instruction}</span>
                    </div>
                    <span className="font-mono text-[10px] text-slate-400 shrink-0">
                      {formatDistanceShort(st.distanceMeters)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface MapAppState {
  data: TrackingMapData;
  fitCounter: number;
  focusTarget: { lat: number; lng: number; zoom: number; seq: number } | null;
}

class GoogleMapErrorBoundary extends React.Component<
  { onError: () => void; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { onError: () => void; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(): void {
    this.props.onError();
  }

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

type CachedMapsStatus = { valid: boolean; reason?: string };
let cachedClientMapsStatus: CachedMapsStatus | null = null;
let inFlightClientMapsStatus: Promise<CachedMapsStatus> | null = null;

function fetchMapsKeyStatus(): Promise<CachedMapsStatus> {
  if (!MAPS_API_KEY) {
    cachedClientMapsStatus = { valid: false, reason: 'missing' };
    return Promise.resolve(cachedClientMapsStatus);
  }
  if (cachedClientMapsStatus) return Promise.resolve(cachedClientMapsStatus);
  if (!inFlightClientMapsStatus) {
    inFlightClientMapsStatus = fetch('/api/maps/status')
      .then((r) => r.json())
      .then((json) => {
        cachedClientMapsStatus = {
          valid: Boolean(json?.valid),
          reason: typeof json?.reason === 'string' ? json.reason : undefined,
        };
        return cachedClientMapsStatus;
      })
      .catch(() => {
        cachedClientMapsStatus = { valid: true };
        return cachedClientMapsStatus;
      });
  }
  return inFlightClientMapsStatus;
}

function setGlobalMapProvider(provider: 'google' | 'osm') {
  if (typeof window !== 'undefined') {
    const win = window as Window & { __logistixMapProvider?: string };
    if (win.__logistixMapProvider !== provider) {
      win.__logistixMapProvider = provider;
      window.dispatchEvent(new CustomEvent('logistix-map-provider', { detail: provider }));
    }
  }
}

const BridgeRoot: React.FC<{ state: MapAppState }> = ({ state }) => {
  const [authFailed, setAuthFailed] = useState<boolean>(false);
  const [keyStatus, setKeyStatus] = useState<CachedMapsStatus | null>(() =>
    !MAPS_API_KEY ? { valid: false, reason: 'missing' } : cachedClientMapsStatus
  );

  useEffect(() => {
    const onAuthFailure = () => {
      cachedClientMapsStatus = { valid: false, reason: 'invalid_key' };
      setAuthFailed(true);
    };
    window.addEventListener('gmp-auth-failure', onAuthFailure);
    return () => window.removeEventListener('gmp-auth-failure', onAuthFailure);
  }, []);

  useEffect(() => {
    if (!MAPS_API_KEY || keyStatus) return;
    let active = true;
    fetchMapsKeyStatus().then((st) => {
      if (active) setKeyStatus(st);
    });
    return () => {
      active = false;
    };
  }, [keyStatus]);

  const isFallback = Boolean(!MAPS_API_KEY || authFailed || (keyStatus && !keyStatus.valid));

  useEffect(() => {
    if (!keyStatus && MAPS_API_KEY && !authFailed) return;
    setGlobalMapProvider(isFallback ? 'osm' : 'google');
  }, [isFallback, keyStatus, authFailed]);

  if (isFallback) {
    const isInvalid = authFailed || keyStatus?.reason === 'invalid_key';
    return (
      <LeafletFallbackMap
        data={state.data}
        fitCounter={state.fitCounter}
        focusTarget={state.focusTarget}
        fallbackNotice={
          isInvalid
            ? 'Mapa Moderno Activo · Alta Definición'
            : 'Mapa Moderno Activo · En Vivo'
        }
      />
    );
  }

  if (!keyStatus) {
    return <div className="w-full h-full min-h-[340px] bg-slate-900/40 animate-pulse" />;
  }

  return (
    <GoogleMapErrorBoundary
      onError={() => {
        cachedClientMapsStatus = { valid: false, reason: 'invalid_key' };
        setAuthFailed(true);
      }}
    >
      <APIProvider
        apiKey={MAPS_API_KEY}
        language="es"
        region="MX"
        libraries={['marker', 'maps']}
      >
        <MapContent
          data={state.data}
          fitCounter={state.fitCounter}
          focusTarget={state.focusTarget}
        />
      </APIProvider>
    </GoogleMapErrorBoundary>
  );
};

export function createGoogleMapController(container: HTMLElement): TrackingMapController {
  let root: Root | null = createRoot(container);
  let destroyed = false;
  let state: MapAppState = {
    data: {},
    fitCounter: 0,
    focusTarget: null,
  };
  let seq = 0;

  function renderNow() {
    if (!destroyed && root) {
      root.render(<BridgeRoot state={state} />);
    }
  }

  renderNow();

  return {
    update(data: TrackingMapData, shouldFit = false) {
      if (destroyed) return;
      state = {
        ...state,
        data,
        fitCounter: shouldFit ? state.fitCounter + 1 : state.fitCounter,
      };
      renderNow();
    },
    fitAll() {
      if (destroyed) return;
      state = { ...state, fitCounter: state.fitCounter + 1 };
      renderNow();
    },
    focusCoords(lat: number, lng: number, zoom = 15) {
      if (destroyed || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
      seq += 1;
      state = { ...state, focusTarget: { lat, lng, zoom, seq } };
      renderNow();
    },
    invalidateSize() {
      // Handled automatically by Google Maps container resize observer
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      const toUnmount = root;
      root = null;
      if (toUnmount) {
        queueMicrotask(() => {
          try {
            toUnmount.unmount();
          } catch {}
        });
      }
    },
  };
}

if (typeof window !== 'undefined') {
  window.__logistixGoogleMap = {
    createController: createGoogleMapController,
  };
}
