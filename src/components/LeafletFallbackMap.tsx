import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  calcDistanceKm,
  decodePolyline,
  estimateEtaMinutes,
  type ComputedRouteResult,
  type MapIncidentItem,
  type MapStopItem,
  type RouteStepInfo,
  type TrackedDriverLocation,
  type TrackingMapData,
} from '../trackingMap';

const OSM_GEOCODE_CACHE_KEY = 'logistix_osm_geocode_v1';
const MAP_STYLE_STORAGE_KEY = 'logistix_map_style_v1';

type MapStyleId = 'moderno' | 'satelite' | 'oscuro' | 'osm';

const MAP_STYLE_OPTIONS: Array<{ id: MapStyleId; label: string; icon: string }> = [
  { id: 'moderno', label: 'Moderno', icon: '🗺️' },
  { id: 'satelite', label: 'Satélite', icon: '🛰️' },
  { id: 'oscuro', label: 'Oscuro', icon: '🌙' },
  { id: 'osm', label: 'Calles', icon: '📍' },
];

function loadSavedMapStyle(): MapStyleId {
  try {
    const val = localStorage.getItem(MAP_STYLE_STORAGE_KEY);
    if (val === 'moderno' || val === 'satelite' || val === 'oscuro' || val === 'osm') {
      return val;
    }
  } catch {}
  return 'moderno';
}

interface OpenMeteoCurrent {
  temperature: number;
  rainProb: number;
  precipitationMm: number;
  windKmh: number;
  weatherCode: number;
}

const openMeteoCache = new Map<string, { fetchedAt: number; data: OpenMeteoCurrent }>();

function describeWmoCode(code: number): { label: string; emoji: string } {
  if (code >= 95) return { label: 'Tormenta', emoji: '⛈️' };
  if (code >= 80 || (code >= 51 && code <= 67)) return { label: 'Lluvia', emoji: '🌧️' };
  if (code === 45 || code === 48) return { label: 'Niebla', emoji: '🌫️' };
  if (code === 3) return { label: 'Nublado', emoji: '☁️' };
  if (code === 1 || code === 2) return { label: 'Parcialmente nublado', emoji: '⛅' };
  return { label: 'Despejado', emoji: '☀️' };
}

const INCIDENT_META: Record<
  MapIncidentItem['type'],
  { label: string; emoji: string; color: string }
> = {
  manifestacion: { label: 'Manifestación / Bloqueo', emoji: '✊', color: '#dc2626' },
  trafico_pesado: { label: 'Tráfico Pesado', emoji: '🚦', color: '#ea580c' },
  calle_cerrada: { label: 'Calle Cerrada', emoji: '🚧', color: '#b91c1c' },
  lluvia_fuerte: { label: 'Lluvia / Encharcamiento', emoji: '🌧️', color: '#0284c7' },
  accidente: { label: 'Accidente Vial', emoji: '💥', color: '#991b1b' },
  desvio_ruta: { label: 'Desvío de Ruta', emoji: '⚠️', color: '#d97706' },
};

const osmGeocodeInFlight = new Set<string>();

function loadOsmGeocodeCache(): Record<string, { lat: number; lng: number }> {
  try {
    const raw = localStorage.getItem(OSM_GEOCODE_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {}
  return {};
}

function saveOsmGeocodeCache(cache: Record<string, { lat: number; lng: number }>) {
  try {
    localStorage.setItem(OSM_GEOCODE_CACHE_KEY, JSON.stringify(cache));
  } catch {}
}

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

function escapeHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

interface LeafletFallbackMapProps {
  data: TrackingMapData;
  fitCounter: number;
  focusTarget: { lat: number; lng: number; zoom: number; seq: number } | null;
  fallbackNotice?: string;
}

export const LeafletFallbackMap: React.FC<LeafletFallbackMapProps> = ({
  data,
  fitCounter,
  focusTarget,
  fallbackNotice,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const hasAutoFittedRef = useRef<boolean>(false);
  const lastRouteKeyRef = useRef<string>('');
  const lastWeatherKeyRef = useRef<string>('');

  const [mapStyle, setMapStyle] = useState<MapStyleId>(() => loadSavedMapStyle());
  const [weatherInfo, setWeatherInfo] = useState<OpenMeteoCurrent | null>(null);
  const [geocodeCache, setGeocodeCache] = useState<Record<string, { lat: number; lng: number }>>(() =>
    loadOsmGeocodeCache()
  );
  const [computedRoute, setComputedRoute] = useState<ComputedRouteResult | null>(null);
  const [showStepsDrawer, setShowStepsDrawer] = useState<boolean>(false);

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
  const activePinType = data.pinningIncidentType ?? null;

  const dataRef = useRef(data);
  dataRef.current = data;

  // Geocode stops missing coordinates via /api/maps/geocode (Nominatim fallback on server)
  useEffect(() => {
    const missing = stops.filter((st) => {
      if (resolveStopCoords(st, geocodeCache)) return false;
      const addr = (st.address || '').trim();
      return addr.length >= 5 && !osmGeocodeInFlight.has(addr);
    });
    if (missing.length === 0) return;

    let cancelled = false;
    (async () => {
      for (const st of missing.slice(0, 6)) {
        if (cancelled) break;
        const addr = (st.address || '').trim();
        if (!addr || osmGeocodeInFlight.has(addr)) continue;
        osmGeocodeInFlight.add(addr);
        try {
          const res = await fetch(`/api/maps/geocode?address=${encodeURIComponent(addr)}`);
          const json = await res.json().catch(() => null);
          if (json?.ok && Number.isFinite(Number(json.lat)) && Number.isFinite(Number(json.lng))) {
            setGeocodeCache((prev) => {
              const next = { ...prev, [addr]: { lat: Number(json.lat), lng: Number(json.lng) } };
              saveOsmGeocodeCache(next);
              return next;
            });
          }
        } catch {}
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
      const isMoving = speed > 2 || live.status === 'en_movimiento';

      out.push({
        driver: drv,
        live: { ...live, lat, lng },
        plate,
        model,
        speed,
        isFresh,
        isMoving,
      });
    });

    if (
      out.length === 0 &&
      data.telemetry &&
      Number.isFinite(Number(data.telemetry.lat)) &&
      Number.isFinite(Number(data.telemetry.lng)) &&
      (data.telemetry.status === 'en_movimiento' || Number(data.telemetry.speedKmh || 0) > 2)
    ) {
      const mainVeh = vehicles[0];
      out.push({
        driver: { id: 'telemetry-unit', name: 'Unidad Activa' },
        live: {
          id: 'telemetry-unit',
          driverId: 'telemetry-unit',
          driverName: 'Unidad Activa',
          lat: Number(data.telemetry.lat),
          lng: Number(data.telemetry.lng),
          speedKmh: Number(data.telemetry.speedKmh || 0),
          status: data.telemetry.status || 'en_movimiento',
          updatedAt: data.telemetry.lastUpdated || 'Activo',
        },
        plate: mainVeh?.plate || 'UNIDAD',
        model: mainVeh?.model || 'Unidad de reparto',
        speed: Math.round(Number(data.telemetry.speedKmh || 0)),
        isFresh: true,
        isMoving: true,
      });
    }

    return out;
  }, [drivers, vehicles, liveLocations, selectedDriverId, data.telemetry]);

  const activeDriverOrigin = useMemo(() => {
    const first = driverEntries.find((d) => d.driver.id === selectedDriverId) || driverEntries[0];
    if (first) return { lat: first.live.lat, lng: first.live.lng };
    return { lat: baseLocation.lat, lng: baseLocation.lng };
  }, [driverEntries, selectedDriverId, baseLocation.lat, baseLocation.lng]);

  const routeSpec = useMemo(() => {
    const activeStops = stopEntries.filter(
      ({ stop }) => stop.status !== 'completada' && stop.status !== 'fallida'
    );
    const origin = activeDriverOrigin;
    const avoidTolls = Boolean(data.routeModifiers?.avoidTolls);
    const avoidHighways = Boolean(data.routeModifiers?.avoidHighways);
    const modKey = `m:${avoidTolls ? 1 : 0}${avoidHighways ? 1 : 0}`;

    if (data.returnToBaseMode) {
      const key = `base:${modKey}:${origin.lat.toFixed(3)},${origin.lng.toFixed(3)}->${baseLocation.lat.toFixed(4)},${baseLocation.lng.toFixed(4)}`;
      return {
        targetMode: 'return_to_base' as const,
        origin,
        destination: { lat: baseLocation.lat, lng: baseLocation.lng },
        intermediates: [] as Array<{ lat: number; lng: number }>,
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
    data.routeModifiers?.avoidTolls,
    data.routeModifiers?.avoidHighways,
  ]);

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [baseLocation.lat, baseLocation.lng],
      zoom: 12,
      zoomControl: false,
      zoomAnimation: false,
      fadeAnimation: false,
      markerZoomAnimation: false,
    });

    const baseLayerGroup = L.layerGroup().addTo(map);
    const routeLayer = L.layerGroup().addTo(map);
    const markersLayer = L.layerGroup().addTo(map);

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.control.scale({ imperial: false, metric: true, position: 'bottomright' }).addTo(map);

    mapRef.current = map;
    baseLayerGroupRef.current = baseLayerGroup;
    routeLayerRef.current = routeLayer;
    markersLayerRef.current = markersLayer;

    const observer = new ResizeObserver(() => {
      if (mapRef.current) {
        try {
          mapRef.current.invalidateSize({ animate: false });
        } catch {}
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      baseLayerGroupRef.current = null;
      routeLayerRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // Switch modern cartography layers (Esri World Street Map, Esri Satellite Hybrid, Esri Dark Gray, OSM)
  useEffect(() => {
    const group = baseLayerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    try {
      localStorage.setItem(MAP_STYLE_STORAGE_KEY, mapStyle);
    } catch {}

    if (mapStyle === 'satelite') {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: '&copy; Esri, Maxar, Earthstar Geographics',
          maxZoom: 19,
        }
      ).addTo(group);
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: '&copy; Esri',
          maxZoom: 19,
          pane: 'overlayPane',
        }
      ).addTo(group);
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: '&copy; Esri',
          maxZoom: 19,
          pane: 'overlayPane',
        }
      ).addTo(group);
    } else if (mapStyle === 'oscuro') {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: '&copy; Esri, HERE, Garmin',
          maxZoom: 16,
        }
      ).addTo(group);
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: '&copy; Esri',
          maxZoom: 16,
          pane: 'overlayPane',
        }
      ).addTo(group);
    } else if (mapStyle === 'osm') {
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(group);
    } else {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: '&copy; Esri, HERE, Garmin, OpenStreetMap',
          maxZoom: 19,
        }
      ).addTo(group);
    }
  }, [mapStyle]);

  // Fetch real-time local weather via Open-Meteo (5-min memory cache)
  const weatherKey = `${activeDriverOrigin.lat.toFixed(2)},${activeDriverOrigin.lng.toFixed(2)}`;
  useEffect(() => {
    const cached = openMeteoCache.get(weatherKey);
    if (cached && Date.now() - cached.fetchedAt < 5 * 60 * 1000) {
      setWeatherInfo(cached.data);
      return;
    }
    if (lastWeatherKeyRef.current === weatherKey) return;
    lastWeatherKeyRef.current = weatherKey;

    let cancelled = false;
    (async () => {
      try {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
          activeDriverOrigin.lat
        )}&longitude=${encodeURIComponent(
          activeDriverOrigin.lng
        )}&current=temperature_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m&timezone=auto`;
        const res = await fetch(url);
        const json = await res.json().catch(() => null);
        const cur = json?.current;
        if (!cancelled && cur && Number.isFinite(Number(cur.temperature_2m))) {
          const parsed: OpenMeteoCurrent = {
            temperature: Number(cur.temperature_2m),
            rainProb: Number(cur.precipitation_probability || 0),
            precipitationMm: Number(cur.precipitation || 0),
            windKmh: Number(cur.wind_speed_10m || 0),
            weatherCode: Number(cur.weather_code || 0),
          };
          openMeteoCache.set(weatherKey, { fetchedAt: Date.now(), data: parsed });
          setWeatherInfo(parsed);
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [weatherKey, activeDriverOrigin.lat, activeDriverOrigin.lng]);

  // Handle click-to-pin incident
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const onClick = (ev: L.LeafletMouseEvent) => {
      if (!activePinType) return;
      const { lat, lng } = ev.latlng;
      const meta = INCIDENT_META[activePinType] || INCIDENT_META.trafico_pesado;
      dataRef.current.onAddIncident?.({
        type: activePinType,
        title: meta.label,
        description: `Reportado directamente sobre el mapa (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        lat,
        lng,
        timestamp: new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }),
        createdAtMs: Date.now(),
        resolved: false,
      });
    };

    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
    };
  }, [activePinType]);

  // Compute route via /api/maps/routes (OSRM fallback on server)
  useEffect(() => {
    if (!routeSpec) {
      if (lastRouteKeyRef.current !== '') {
        lastRouteKeyRef.current = '';
        setComputedRoute(null);
        dataRef.current.onRouteComputed?.(null);
      }
      return;
    }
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
        const json = await res.json().catch(() => null);
        if (cancelled) return;
        if (res.ok && json?.ok && json.route) {
          const r = json.route;
          const encoded = r.polyline?.encodedPolyline || '';
          const path = encoded
            ? decodePolyline(encoded)
            : [routeSpec.origin, ...routeSpec.intermediates, routeSpec.destination];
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
          const result: ComputedRouteResult = {
            targetKey: routeSpec.key,
            targetMode: routeSpec.targetMode,
            path,
            distanceMeters: Number(r.distanceMeters || 0),
            durationSeconds: parseDurationSeconds(r.duration || r.staticDuration),
            steps,
            stopsCount: 'stopsCount' in routeSpec ? routeSpec.stopsCount : undefined,
            computedAtMs: Date.now(),
          };
          setComputedRoute(result);
          dataRef.current.onRouteComputed?.(result);
          return;
        }
      } catch {}

      if (cancelled) return;
      // Direct geometry fallback
      const fallbackPath = [routeSpec.origin, ...routeSpec.intermediates, routeSpec.destination];
      let totalKm = 0;
      for (let i = 0; i < fallbackPath.length - 1; i++) {
        totalKm += calcDistanceKm(
          fallbackPath[i].lat,
          fallbackPath[i].lng,
          fallbackPath[i + 1].lat,
          fallbackPath[i + 1].lng
        );
      }
      const result: ComputedRouteResult = {
        targetKey: routeSpec.key,
        targetMode: routeSpec.targetMode,
        path: fallbackPath,
        distanceMeters: Math.round(totalKm * 1000),
        durationSeconds: estimateEtaMinutes(totalKm) * 60,
        steps: [],
        stopsCount: 'stopsCount' in routeSpec ? routeSpec.stopsCount : undefined,
        computedAtMs: Date.now(),
      };
      setComputedRoute(result);
      dataRef.current.onRouteComputed?.(result);
    })();

    return () => {
      cancelled = true;
    };
  }, [routeSpec]);

  // Draw route polyline on Leaflet layer
  useEffect(() => {
    const layer = routeLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    let path = computedRoute?.path && computedRoute.path.length >= 2 ? computedRoute.path : [];
    if (path.length < 2 && routeSpec) {
      path = [routeSpec.origin, ...routeSpec.intermediates, routeSpec.destination];
    }
    if (path.length < 2) return;

    const latLngs: L.LatLngExpression[] = path.map((p) => [p.lat, p.lng]);
    L.polyline(latLngs, { color: '#10247C', weight: 10, opacity: 0.9 }).addTo(layer);
    L.polyline(latLngs, { color: '#2563EB', weight: 6, opacity: 0.98 }).addTo(layer);
    L.polyline(latLngs, {
      color: '#FFFFFF',
      weight: 2.5,
      opacity: 0.92,
      dashArray: '1, 16',
      lineCap: 'round',
    }).addTo(layer);
  }, [computedRoute, routeSpec?.key]);

  // Render markers (base, stops, incidents, drivers)
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    // Base marker
    const baseIcon = L.divIcon({
      className: 'logistix-custom-pin',
      html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
        <div style="padding:3px 8px;border-radius:8px;background:#0f172a;color:#fff;border:2px solid #38bdf8;font-size:10px;font-weight:800;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.35);">🏠 ${escapeHtml(baseLocation.name)}</div>
        <div style="width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:6px solid #38bdf8;"></div>
      </div>`,
      iconSize: [0, 0],
      iconAnchor: [0, 0],
    });
    const baseMarker = L.marker([baseLocation.lat, baseLocation.lng], { icon: baseIcon, zIndexOffset: 200 });
    baseMarker.bindPopup(
      `<div style="font-family:sans-serif;min-width:170px;">
        <div style="font-size:10px;font-weight:700;color:#0369a1;text-transform:uppercase;">Punto Madre Operativo</div>
        <div style="font-size:13px;font-weight:800;margin-top:2px;">${escapeHtml(baseLocation.name)}</div>
        <div style="font-size:11px;color:#475569;margin-top:2px;">${escapeHtml(baseLocation.address)}</div>
      </div>`
    );
    baseMarker.addTo(layer);

    // Stop markers
    stopEntries.forEach(({ stop, coords, idx }) => {
      const isDone = stop.status === 'completada';
      const isWay = stop.status === 'en_camino' || stop.status === 'detenido_cliente';
      const isFail = stop.status === 'fallida';
      const isPurchase = stop.stopCategory === 'compra_material';
      const isSelected = selectedStopId === stop.id;
      const label = isDone ? '✓' : isFail ? '!' : isPurchase ? '🛒' : String(stop.order || idx + 1);
      const bg = isDone ? '#16a34a' : isPurchase ? '#9333ea' : isWay ? '#65a30d' : isFail ? '#ef4444' : '#ea580c';
      const size = isWay || isSelected ? 32 : 26;

      const icon = L.divIcon({
        className: 'logistix-custom-pin',
        html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
          ${
            isWay || isSelected
              ? `<div style="font-size:10px;font-weight:800;padding:2px 7px;border-radius:6px;margin-bottom:3px;white-space:nowrap;background:#fde047;color:#0f172a;border:1px solid #eab308;box-shadow:0 2px 8px rgba(0,0,0,0.2);">${escapeHtml((stop.clientName || 'Destino').slice(0, 18))}</div>`
              : ''
          }
          <div style="width:${size}px;height:${size}px;border-radius:9999px;background:${bg};color:#fff;border:2px solid #fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:11px;box-shadow:0 4px 10px rgba(0,0,0,0.3);">${label}</div>
        </div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const marker = L.marker([coords.lat, coords.lng], {
        icon,
        zIndexOffset: isWay || isSelected ? 400 : 250,
      });
      marker.on('click', () => {
        dataRef.current.onSelectStop?.(stop.id);
      });
      const distKm = calcDistanceKm(activeDriverOrigin.lat, activeDriverOrigin.lng, coords.lat, coords.lng);
      marker.bindPopup(
        `<div style="font-family:sans-serif;min-width:180px;">
          <div style="font-size:11px;font-weight:700;color:${isPurchase ? '#7e22ce' : '#047857'};">${
            isPurchase ? '🛒 Compra de Material' : '📦 Entrega'
          } #${stop.order || idx + 1}</div>
          <div style="font-size:13px;font-weight:800;margin-top:2px;">${escapeHtml(stop.clientName || 'Destino')}</div>
          <div style="font-size:11px;color:#475569;margin-top:2px;">${escapeHtml(stop.address || '')}</div>
          <div style="font-size:11px;color:#334155;margin-top:4px;font-family:monospace;">${distKm.toFixed(1)} km (~${estimateEtaMinutes(distKm)} min)</div>
        </div>`
      );
      marker.addTo(layer);
    });

    // Incident markers
    incidents.forEach((inc) => {
      const meta = INCIDENT_META[inc.type] || INCIDENT_META.trafico_pesado;
      const icon = L.divIcon({
        className: 'logistix-custom-pin',
        html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
          <div style="padding:3px 8px;border-radius:10px;background:${meta.color};color:#fff;border:2px solid #fff;font-size:10px;font-weight:800;white-space:nowrap;box-shadow:0 4px 10px rgba(0,0,0,0.3);">${meta.emoji} ${escapeHtml((inc.title || meta.label).slice(0, 18))}</div>
        </div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });
      const marker = L.marker([Number(inc.lat), Number(inc.lng)], { icon, zIndexOffset: 450 });
      marker.bindPopup(
        `<div style="font-family:sans-serif;min-width:160px;">
          <div style="font-size:11px;font-weight:700;color:#b91c1c;">${meta.emoji} ${escapeHtml(meta.label)}</div>
          <div style="font-size:13px;font-weight:800;margin-top:2px;">${escapeHtml(inc.title || 'Incidencia')}</div>
          <div style="font-size:11px;color:#475569;margin-top:2px;">${escapeHtml(inc.description || '')}</div>
        </div>`
      );
      marker.addTo(layer);
    });

    // Driver markers
    driverEntries.forEach((entry) => {
      const borderColor = entry.isMoving ? '#a3e635' : entry.isFresh ? '#fbbf24' : '#94a3b8';
      const icon = L.divIcon({
        className: 'logistix-driver-pin',
        html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
          <div style="padding:2px 7px;border-radius:8px;background:#0f172a;color:#fff;border:2px solid ${borderColor};font-size:10px;font-weight:800;white-space:nowrap;margin-bottom:2px;box-shadow:0 4px 12px rgba(0,0,0,0.35);">
            🚚 ${escapeHtml(String(entry.driver.name || 'Chofer').split(' ')[0])} · ${escapeHtml(entry.plate)} · <span style="color:#6ee7b7;">${entry.speed} km/h</span>
          </div>
          <div style="width:28px;height:28px;border-radius:10px;background:#0f172a;color:${borderColor};border:2px solid ${borderColor};display:flex;align-items:center;justify-content:center;font-size:14px;box-shadow:0 4px 12px rgba(0,0,0,0.35);">🚛</div>
        </div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });
      const marker = L.marker([entry.live.lat, entry.live.lng], { icon, zIndexOffset: 600 });
      marker.on('click', () => {
        dataRef.current.onSelectDriver?.(entry.driver.id);
      });
      marker.bindPopup(
        `<div style="font-family:sans-serif;min-width:170px;">
          <div style="font-size:11px;font-weight:700;color:#047857;">${entry.isMoving ? 'Unidad en Movimiento' : 'GPS Activo'}</div>
          <div style="font-size:13px;font-weight:800;margin-top:2px;">${escapeHtml(entry.driver.name)}</div>
          <div style="font-size:11px;color:#475569;">${escapeHtml(entry.plate)} · ${escapeHtml(entry.model)}</div>
          <div style="font-size:11px;color:#334155;font-family:monospace;margin-top:3px;">Vel: ${entry.speed} km/h</div>
        </div>`
      );
      marker.addTo(layer);
    });
  }, [baseLocation, stopEntries, incidents, driverEntries, selectedStopId, activeDriverOrigin]);

  // Fit bounds on demand or first load
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (hasAutoFittedRef.current && fitCounter === 0) return;

    const pts: Array<[number, number]> = [
      [baseLocation.lat, baseLocation.lng],
      ...stopEntries.map((s): [number, number] => [s.coords.lat, s.coords.lng]),
      ...driverEntries.map((d): [number, number] => [d.live.lat, d.live.lng]),
      ...incidents.map((inc): [number, number] => [Number(inc.lat), Number(inc.lng)]),
    ];
    if (pts.length === 0) return;

    if (pts.length === 1) {
      map.setView(pts[0], 13, { animate: false });
      hasAutoFittedRef.current = true;
      return;
    }

    const bounds = L.latLngBounds(pts);
    map.fitBounds(bounds, { padding: [48, 48], maxZoom: 15, animate: false });
    hasAutoFittedRef.current = true;
  }, [fitCounter, baseLocation.lat, baseLocation.lng, stopEntries.length, driverEntries.length, incidents.length]);

  // Imperative focus
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusTarget) return;
    map.setView([focusTarget.lat, focusTarget.lng], focusTarget.zoom, { animate: false });
  }, [focusTarget]);

  const weatherMeta = weatherInfo ? describeWmoCode(weatherInfo.weatherCode) : null;

  return (
    <div className="relative w-full h-full min-h-[340px]" data-testid="leaflet-fallback-map">
      <div ref={containerRef} className="w-full h-full min-h-[340px]" />

      {/* Top Overlay Bar: Flex-wraps cleanly on narrow mobile screens without collision */}
      <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 z-[400] flex flex-wrap items-start justify-between gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1 bg-white/95 dark:bg-slate-950/90 backdrop-blur-md border border-slate-200 dark:border-slate-700/90 p-1 rounded-xl shadow-lg">
          {MAP_STYLE_OPTIONS.map((opt) => {
            const active = mapStyle === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMapStyle(opt.id)}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer flex items-center gap-1 ${
                  active
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80'
                }`}
              >
                <span>{opt.icon}</span>
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col items-end gap-1.5 ml-auto max-w-full">
          <div className="px-2.5 py-1 rounded-lg bg-white/95 dark:bg-slate-950/90 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700/90 text-[10px] font-bold shadow backdrop-blur-md whitespace-nowrap">
            {fallbackNotice || 'Mapa Moderno Activo · Alta Definición'}
          </div>
          {weatherInfo && weatherMeta && (
            <div className="bg-white/95 dark:bg-slate-950/90 border border-slate-200 dark:border-slate-700/90 rounded-xl px-2.5 py-1.5 text-slate-900 dark:text-white shadow-lg backdrop-blur-md">
              <div className="flex items-center gap-1.5 text-xs font-bold">
                <span>{weatherMeta.emoji}</span>
                <span>{Math.round(weatherInfo.temperature)}°C</span>
                <span className="text-[10px] text-slate-600 dark:text-slate-300 truncate max-w-[110px]">
                  {weatherMeta.label}
                </span>
              </div>
              <div className="text-[10px] font-mono text-sky-700 dark:text-sky-300 mt-0.5 whitespace-nowrap">
                Lluvia: {Math.round(weatherInfo.rainProb)}% · Viento {Math.round(weatherInfo.windKmh)} km/h
              </div>
            </div>
          )}
        </div>
      </div>

      {computedRoute && (
        <div className="absolute bottom-2.5 left-2.5 right-14 z-[400] max-w-md">
          <div className="bg-slate-950/92 border border-slate-700 rounded-2xl shadow-2xl text-white overflow-hidden">
            <div className="px-3 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[11px] font-extrabold">
                  <span className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                    {computedRoute.targetMode === 'return_to_base'
                      ? '🏠 Regreso a Punto Madre'
                      : (computedRoute.stopsCount || 0) > 1
                        ? `🧭 Ruta Multi-Parada (${computedRoute.stopsCount} paradas)`
                        : '🧭 Ruta en App'}
                  </span>
                  <span className="font-mono text-amber-300">
                    {formatDurationShort(computedRoute.durationSeconds)} ·{' '}
                    {formatDistanceShort(computedRoute.distanceMeters)}
                  </span>
                </div>
                {computedRoute.steps?.[0] && (
                  <div className="text-xs text-slate-200 truncate mt-0.5">
                    {computedRoute.steps[0].instruction}
                  </div>
                )}
              </div>

              {computedRoute.steps.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowStepsDrawer((v) => !v)}
                  className="shrink-0 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[10px] font-bold text-slate-100 cursor-pointer"
                >
                  {showStepsDrawer ? 'Ocultar pasos' : `Pasos (${computedRoute.steps.length})`}
                </button>
              )}
            </div>

            {showStepsDrawer && computedRoute.steps.length > 0 && (
              <div className="max-h-36 overflow-y-auto border-t border-slate-800 divide-y divide-slate-800/80 px-3 py-1.5 space-y-1">
                {computedRoute.steps.map((st, idx) => (
                  <div key={idx} className="pt-1 flex items-start justify-between gap-2 text-[11px]">
                    <span className="text-slate-200">{st.instruction}</span>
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
