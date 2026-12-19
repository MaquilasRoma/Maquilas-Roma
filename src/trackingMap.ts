export interface TrackedDriverLocation {
  id: string;
  driverId: string;
  driverName: string;
  vehicleId?: string;
  vehiclePlate?: string;
  vehicleModel?: string;
  lat: number;
  lng: number;
  speedKmh?: number;
  accuracy?: number;
  status?: string;
  currentStopId?: string;
  currentStopName?: string;
  gpsPermission?: string;
  updatedAtMs?: number;
  updatedAt?: string;
}

export interface MapStopItem {
  id: string;
  order?: number;
  clientName?: string;
  address?: string;
  lat?: number | null;
  lng?: number | null;
  hasExactCoords?: boolean;
  driverId?: string;
  status?: string;
  stopCategory?: 'entrega' | 'compra_material';
  materialNotes?: string;
  supplierName?: string;
  timeWindow?: string;
  packagesCount?: number;
  cargoWeightKg?: number;
  cargoDescription?: string;
}

export interface MapIncidentItem {
  id: string;
  type: 'manifestacion' | 'trafico_pesado' | 'calle_cerrada' | 'lluvia_fuerte' | 'accidente' | 'desvio_ruta';
  title?: string;
  description?: string;
  lat: number;
  lng: number;
  reportedBy?: string;
  timestamp?: string;
  createdAtMs?: number;
  resolved?: boolean;
}

export interface RouteStepInfo {
  instruction: string;
  maneuver?: string;
  distanceMeters: number;
  durationSeconds: number;
}

export interface RouteSpeedInterval {
  startPolylinePointIndex: number;
  endPolylinePointIndex: number;
  speed: 'NORMAL' | 'SLOW' | 'TRAFFIC_JAM' | string;
}

export interface ComputedRouteResult {
  targetKey: string;
  targetMode: 'stops' | 'return_to_base';
  path: Array<{ lat: number; lng: number }>;
  distanceMeters: number;
  durationSeconds: number;
  steps: RouteStepInfo[];
  speedReadingIntervals?: RouteSpeedInterval[];
  stopsCount?: number;
  computedAtMs?: number;
}

export interface TrackingMapData {
  drivers?: Array<{
    id: string;
    name: string;
    assignedVehicleId?: string;
    avatarUrl?: string;
    licenseNumber?: string;
  }>;
  vehicles?: Array<{
    id: string;
    plate: string;
    model: string;
    engomado?: string;
    holograma?: string;
    restrictedVias?: string[];
    maxHeightM?: number;
    avoidHighways?: boolean;
    avoidTolls?: boolean;
  }>;
  stops?: MapStopItem[];
  liveLocations?: TrackedDriverLocation[];
  mapIncidents?: MapIncidentItem[];
  baseLocation?: {
    lat: number;
    lng: number;
    name?: string;
    address?: string;
  };
  returnToBaseMode?: boolean;
  selectedDriverId?: string;
  selectedStopId?: string | null;
  telemetry?: {
    lat?: number;
    lng?: number;
    speedKmh?: number;
    status?: string;
    lastUpdated?: string;
  };
  pinningIncidentType?: MapIncidentItem['type'] | null;
  showTrafficLayer?: boolean;
  routeModifiers?: {
    avoidTolls?: boolean;
    avoidHighways?: boolean;
  };
  activeVehicleSummary?: {
    id?: string;
    plate?: string;
    engomado?: string;
    holograma?: string;
    restrictedToday?: boolean;
    maxHeightM?: number;
    restrictedVias?: string[];
  };
  onSelectDriver?: (driverId: string) => void;
  onSelectStop?: (stopId: string) => void;
  onAddIncident?: (incident: Omit<MapIncidentItem, 'id'>) => void;
  onResolveIncident?: (incidentId: string) => void;
  onRouteComputed?: (route: ComputedRouteResult | null) => void;
  onToggleReturnToBase?: (next: boolean) => void;
}

export interface TrackingMapController {
  update: (data: TrackingMapData, shouldFit?: boolean) => void;
  fitAll: () => void;
  focusCoords: (lat: number, lng: number, zoom?: number) => void;
  invalidateSize: () => void;
  destroy: () => void;
}

export function calcDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function estimateEtaMinutes(distKm: number, speedKmh?: number): number {
  const effectiveSpeed = speedKmh && speedKmh >= 12 ? Math.min(85, speedKmh) : 34;
  return Math.max(2, Math.round((distKm / effectiveSpeed) * 60));
}

export function decodePolyline(encoded: string): Array<{ lat: number; lng: number }> {
  if (!encoded || typeof encoded !== 'string') return [];
  const points: Array<{ lat: number; lng: number }> = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const dLat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const dLng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += dLng;

    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return points;
}

function pointToSegmentMeters(
  pLat: number,
  pLng: number,
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number
): number {
  const metersPerLat = 111320;
  const metersPerLng = 111320 * Math.cos((pLat * Math.PI) / 180);

  const px = pLng * metersPerLng;
  const py = pLat * metersPerLat;
  const ax = aLng * metersPerLng;
  const ay = aLat * metersPerLat;
  const bx = bLng * metersPerLng;
  const by = bLat * metersPerLat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-6) {
    return Math.hypot(px - ax, py - ay);
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  return Math.hypot(px - projX, py - projY);
}

export function distanceToPolylineMeters(
  latOrPoint: number | { lat: number; lng: number },
  lngOrPath: number | Array<{ lat: number; lng: number }>,
  maybePath?: Array<{ lat: number; lng: number }>
): number {
  let lat: number;
  let lng: number;
  let path: Array<{ lat: number; lng: number }> | undefined;

  if (typeof latOrPoint === 'object' && latOrPoint !== null) {
    lat = Number(latOrPoint.lat);
    lng = Number(latOrPoint.lng);
    path = Array.isArray(lngOrPath) ? lngOrPath : maybePath;
  } else {
    lat = Number(latOrPoint);
    lng = Number(lngOrPath);
    path = maybePath;
  }

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Array.isArray(path) || path.length === 0) {
    return Infinity;
  }
  if (path.length === 1) {
    return calcDistanceKm(lat, lng, path[0].lat, path[0].lng) * 1000;
  }
  let minMeters = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const d = pointToSegmentMeters(lat, lng, a.lat, a.lng, b.lat, b.lng);
    if (d < minMeters) minMeters = d;
  }
  return minMeters;
}

export function createTrackingMapController(container: HTMLElement): TrackingMapController {
  const bridge = window.__logistixGoogleMap;
  if (bridge && typeof bridge.createController === 'function') {
    return bridge.createController(container);
  }
  let delegated: TrackingMapController | null = null;
  let queuedData: TrackingMapData | null = null;
  let queuedFit = false;
  return {
    update(data: TrackingMapData, shouldFit = false) {
      if (!delegated && window.__logistixGoogleMap?.createController) {
        delegated = window.__logistixGoogleMap.createController(container);
      }
      if (delegated) {
        delegated.update(data, shouldFit);
      } else {
        queuedData = data;
        queuedFit = shouldFit;
      }
    },
    fitAll() {
      delegated?.fitAll();
    },
    focusCoords(lat: number, lng: number, zoom = 15) {
      delegated?.focusCoords(lat, lng, zoom);
    },
    invalidateSize() {
      if (!delegated && window.__logistixGoogleMap?.createController && queuedData) {
        delegated = window.__logistixGoogleMap.createController(container);
        delegated.update(queuedData, queuedFit);
      }
      delegated?.invalidateSize();
    },
    destroy() {
      delegated?.destroy();
    },
  };
}

declare global {
  interface Window {
    __logistixGoogleMap?: {
      createController: (container: HTMLElement) => TrackingMapController;
    };
    __logistixMap?: {
      createController: typeof createTrackingMapController;
      calcDistanceKm: typeof calcDistanceKm;
      estimateEtaMinutes: typeof estimateEtaMinutes;
      decodePolyline: typeof decodePolyline;
      distanceToPolylineMeters: typeof distanceToPolylineMeters;
    };
  }
}

if (typeof window !== 'undefined') {
  window.__logistixMap = {
    createController: createTrackingMapController,
    calcDistanceKm,
    estimateEtaMinutes,
    decodePolyline,
    distanceToPolylineMeters,
  };
}
