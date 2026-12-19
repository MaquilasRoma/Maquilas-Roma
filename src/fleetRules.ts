export type OdometerUnit = 'km' | 'mi';
export type VehicleAvailabilityStatus = 'disponible' | 'en_uso';
export type HologramaCode = '00' | '0' | '1' | '2' | 'exento';

export interface VehicleLike {
  id: string;
  plate?: string;
  model?: string;
  odometerUnit?: string | null;
  currentOdometerKm?: number;
  holograma?: string | number | null;
  availabilityStatus?: string | null;
  currentDriverId?: string | null;
  currentDriverName?: string | null;
  releasedAt?: string | null;
}

export interface CheckinLike {
  id?: string;
  vehicleId?: string;
  driverId?: string;
  driverName?: string;
  date?: string;
  timestamp?: string;
  createdAtMs?: number;
  cycleKey?: string;
  hasCriticalFailures?: boolean;
}

export interface StopLike {
  id?: string;
  vehicleId?: string;
  driverId?: string;
  status?: string;
}

export interface LiveLocationLike {
  driverId?: string;
  driverName?: string;
  vehicleId?: string;
  gpsStatus?: string;
  shiftStatus?: string;
  updatedAtMs?: number;
}

export function normalizeOdometerUnit(unit: unknown): OdometerUnit {
  const s = String(unit ?? '').trim().toLowerCase();
  if (s === 'mi' || s === 'milla' || s === 'millas' || s === 'mile' || s === 'miles') {
    return 'mi';
  }
  return 'km';
}

export function getOdometerUnit(vehicle?: VehicleLike | null): OdometerUnit {
  return normalizeOdometerUnit(vehicle?.odometerUnit);
}

export function getOdometerUnitLabel(vehicle?: VehicleLike | null): string {
  return getOdometerUnit(vehicle) === 'mi' ? 'mi' : 'km';
}

export function getOdometerUnitFullLabel(vehicle?: VehicleLike | null): string {
  return getOdometerUnit(vehicle) === 'mi' ? 'millas' : 'kilómetros';
}

export function formatOdometer(value: unknown, vehicle?: VehicleLike | null): string {
  const num = Number(value);
  const safe = Number.isFinite(num) && num >= 0 ? num : 0;
  return `${safe.toLocaleString('es-MX')} ${getOdometerUnitLabel(vehicle)}`;
}

/**
 * Safely preserves holograma codes including "0" and numeric 0 without
 * accidentally coercing falsy 0 into "1".
 */
export function normalizeHolograma(value: unknown): HologramaCode {
  if (value === 0) return '0';
  if (value === 1) return '1';
  if (value === 2) return '2';
  const s = String(value ?? '').trim().toLowerCase();
  if (s === '00') return '00';
  if (s === '0') return '0';
  if (s === '1') return '1';
  if (s === '2') return '2';
  if (s === 'exento' || s === 'exempt') return 'exento';
  return '1';
}

export function getHologramaShortLabel(value: unknown): string {
  const code = normalizeHolograma(value);
  if (code === 'exento') return 'EXENTO';
  return code.toUpperCase();
}

export function getLatestCheckinForVehicle<T extends CheckinLike>(
  checkins: T[] | null | undefined,
  vehicleId: string | null | undefined,
  resolveTimeMs: (chk: T) => number = (chk) => Number(chk?.createdAtMs) || 0
): T | null {
  if (!vehicleId || !Array.isArray(checkins) || checkins.length === 0) return null;
  const matches = checkins.filter((chk) => chk && chk.vehicleId === vehicleId);
  if (matches.length === 0) return null;
  return matches.reduce((best, cur) => (resolveTimeMs(cur) >= resolveTimeMs(best) ? cur : best), matches[0]);
}

/**
 * Daily checklists are performed once per day PER VEHICLE globally.
 * If any driver completes it during the current daily cycle, it counts as done for all drivers.
 */
export function isCheckinValidForCycle(
  checkin: CheckinLike | null | undefined,
  cycleKey: string,
  cycleStartMs: number,
  resolveTimeMs: (chk: CheckinLike) => number = (chk) => Number(chk?.createdAtMs) || 0
): boolean {
  if (!checkin) return false;
  const isCurrentCycle =
    (Boolean(checkin.cycleKey) && checkin.cycleKey === cycleKey) || resolveTimeMs(checkin) >= cycleStartMs;
  return isCurrentCycle && !checkin.hasCriticalFailures;
}

export function validateOdometerReading(
  rawValue: unknown,
  previousValue: number,
  unit: OdometerUnit = 'km'
): { ok: boolean; value: number; delta: number; warning?: string; error?: string } {
  const unitLabel = unit === 'mi' ? 'mi' : 'km';
  if (rawValue === '' || rawValue === null || rawValue === undefined) {
    return {
      ok: false,
      value: 0,
      delta: 0,
      error: `Ingresa la lectura actual del odómetro en ${unitLabel}.`,
    };
  }
  const num = Number(rawValue);
  if (!Number.isFinite(num) || num < 0) {
    return {
      ok: false,
      value: 0,
      delta: 0,
      error: `La lectura del odómetro debe ser un número válido mayor o igual a 0 (${unitLabel}).`,
    };
  }
  const prev = Number.isFinite(Number(previousValue)) ? Math.max(0, Number(previousValue)) : 0;
  const delta = Number((num - prev).toFixed(1));
  if (num < prev) {
    return {
      ok: true,
      value: num,
      delta,
      warning: `La lectura (${num.toLocaleString('es-MX')} ${unitLabel}) es menor al odómetro anterior (${prev.toLocaleString('es-MX')} ${unitLabel}). Confirma si fue una corrección.`,
    };
  }
  return { ok: true, value: num, delta };
}

/**
 * Determines whether a vehicle is currently free ("disponible") or actively taken by a driver ("en_uso").
 * Once a driver returns to Punto Madre and finishes the trip, availabilityStatus is set back to 'disponible'
 * and currentDriverId/currentDriverName are cleared until another driver selects it for a trip.
 */
export function getVehicleAvailability(
  vehicle: VehicleLike | null | undefined,
  activeStops: StopLike[] = [],
  liveLocations: LiveLocationLike[] = []
): {
  status: VehicleAvailabilityStatus;
  driverId: string | null;
  driverName: string | null;
  label: string;
} {
  if (!vehicle || !vehicle.id) {
    return { status: 'disponible', driverId: null, driverName: null, label: 'Disponible' };
  }

  // Explicitly released at Punto Madre takes precedence unless there's an active in-progress stop on it
  const activeStopOnVeh = Array.isArray(activeStops)
    ? activeStops.find(
        (st) =>
          st &&
          st.vehicleId === vehicle.id &&
          (st.status === 'en_camino' || st.status === 'detenido_cliente')
      )
    : undefined;

  if (vehicle.availabilityStatus === 'disponible' && !activeStopOnVeh) {
    return { status: 'disponible', driverId: null, driverName: null, label: 'Disponible' };
  }

  if (vehicle.availabilityStatus === 'en_uso' && (vehicle.currentDriverId || vehicle.currentDriverName)) {
    const label = vehicle.currentDriverName ? `En uso · ${vehicle.currentDriverName}` : 'En uso';
    return {
      status: 'en_uso',
      driverId: vehicle.currentDriverId || null,
      driverName: vehicle.currentDriverName || null,
      label,
    };
  }

  if (activeStopOnVeh) {
    const loc = Array.isArray(liveLocations)
      ? liveLocations.find((l) => l && l.driverId && l.driverId === activeStopOnVeh.driverId)
      : undefined;
    const dName = loc?.driverName || vehicle.currentDriverName || null;
    return {
      status: 'en_uso',
      driverId: activeStopOnVeh.driverId || null,
      driverName: dName,
      label: dName ? `En uso · ${dName}` : 'En uso',
    };
  }

  return { status: 'disponible', driverId: null, driverName: null, label: 'Disponible' };
}

/**
 * Decides if the server's store is genuinely empty (e.g. after a fresh container restart)
 * so the client can restore its saved localStorage state instead of overwriting it with factory defaults.
 */
export function isServerStoreEmptyOrUnseeded(
  serverVersion: number,
  serverStore: Record<string, unknown> | null | undefined
): boolean {
  if (!serverStore || typeof serverStore !== 'object') return true;
  if (Number(serverVersion) <= 0) return true;
  const keys = Object.keys(serverStore);
  if (keys.length === 0) return true;
  return false;
}

export function hasSubstantialLocalData(localStore: Record<string, unknown> | null | undefined): boolean {
  if (!localStore || typeof localStore !== 'object') return false;
  const users = localStore.logistix_users_v2;
  const drivers = localStore.logistix_drivers;
  const checkins = localStore.logistix_checkins;
  const stops = localStore.logistix_stops;
  const completed = localStore.logistix_completed_stops;
  const fuel = localStore.logistix_fuel_logs;
  const trips = localStore.logistix_trip_records;
  const vehicles = localStore.logistix_vehicles;

  if (Array.isArray(users) && users.length > 1) return true;
  if (Array.isArray(drivers) && drivers.length > 0) return true;
  if (Array.isArray(checkins) && checkins.length > 0) return true;
  if (Array.isArray(stops) && stops.length > 0) return true;
  if (Array.isArray(completed) && completed.length > 0) return true;
  if (Array.isArray(fuel) && fuel.length > 0) return true;
  if (Array.isArray(trips) && trips.length > 0) return true;
  // Detect customized vehicles (e.g. odometerUnit set, holograma changed, custom plates)
  if (Array.isArray(vehicles) && vehicles.some((v) => v && typeof v === 'object' && ('odometerUnit' in v || 'holograma' in v || 'availabilityStatus' in v))) {
    return true;
  }
  return false;
}
