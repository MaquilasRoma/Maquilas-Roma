import React, { useMemo, useState } from 'react';
import {
  formatOdometer,
  getLatestCheckinForVehicle,
  isCheckinValidForCycle,
  type VehicleLike,
} from '../fleetRules';

export interface ChecklistItemDetail {
  id?: string;
  label?: string;
  category?: string;
  status?: string;
  defectReason?: string;
  notes?: string;
}

export interface ChecklistRecord {
  id: string;
  vehicleId?: string;
  vehiclePlate?: string;
  vehicleModel?: string;
  driverId?: string;
  driverName?: string;
  date?: string;
  timestamp?: string;
  createdAtMs?: number;
  createdAtIso?: string;
  cycleKey?: string;
  initialOdometer?: number;
  fuelLevelPercent?: number;
  hasCriticalFailures?: boolean;
  notes?: string;
  items?: ChecklistItemDetail[];
  unitPhotos?: string[];
  vehiclePhotoUrl?: string;
  source?: string;
  sealNumber?: string;
  assignedRamp?: string;
  assignedRack?: string;
  movement?: string;
}

export interface ChecklistHistoryViewProps {
  checkins: ChecklistRecord[];
  vehicles: VehicleLike[];
  cycleKey: string;
  cycleStartMs: number;
  todayYmd: string;
}

function resolveTimeMs(chk: { createdAtMs?: number; createdAtIso?: string }): number {
  const raw = Number(chk?.createdAtMs);
  if (Number.isFinite(raw) && raw > 0) return raw;
  if (chk?.createdAtIso) {
    const parsed = Date.parse(chk.createdAtIso);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

export const ChecklistHistoryView: React.FC<ChecklistHistoryViewProps> = ({
  checkins = [],
  vehicles = [],
  cycleKey,
  cycleStartMs,
  todayYmd,
}) => {
  const [unitFilter, setUnitFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ok' | 'fail'>('all');
  const [dateScope, setDateScope] = useState<'all' | 'today'>('all');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedChecklist, setSelectedChecklist] = useState<ChecklistRecord | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<string | null>(null);

  const vehicleMap = useMemo(() => {
    const map = new Map<string, VehicleLike>();
    for (const v of vehicles) {
      if (v && v.id) map.set(v.id, v);
    }
    return map;
  }, [vehicles]);

  const dailySummary = useMemo(() => {
    const perUnit = vehicles.map((v) => {
      const latest = getLatestCheckinForVehicle(checkins, v.id, resolveTimeMs);
      const isCurrentCycle = Boolean(
        latest && ((latest.cycleKey && latest.cycleKey === cycleKey) || resolveTimeMs(latest) >= cycleStartMs)
      );
      const valid = isCheckinValidForCycle(latest, cycleKey, cycleStartMs, resolveTimeMs);
      const hasFail = Boolean(isCurrentCycle && latest?.hasCriticalFailures);
      return { vehicle: v, latest, isCurrentCycle, valid, hasFail };
    });
    const doneCount = perUnit.filter((u) => u.valid).length;
    const failCount = perUnit.filter((u) => u.hasFail).length;
    const pendingCount = Math.max(0, perUnit.length - doneCount - failCount);
    return { perUnit, doneCount, failCount, pendingCount, totalCount: perUnit.length };
  }, [vehicles, checkins, cycleKey, cycleStartMs]);

  const filteredCheckins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...checkins]
      .sort((a, b) => resolveTimeMs(b) - resolveTimeMs(a))
      .filter((chk) => {
        if (unitFilter !== 'all' && chk.vehicleId !== unitFilter) return false;
        if (statusFilter === 'ok' && chk.hasCriticalFailures) return false;
        if (statusFilter === 'fail' && !chk.hasCriticalFailures) return false;
        if (dateScope === 'today') {
          const isToday =
            (chk.cycleKey && chk.cycleKey === cycleKey) ||
            chk.date === todayYmd ||
            resolveTimeMs(chk) >= cycleStartMs;
          if (!isToday) return false;
        }
        if (selectedDate && chk.date !== selectedDate) return false;
        if (q) {
          const hay = [
            chk.vehiclePlate,
            chk.vehicleModel,
            chk.driverName,
            chk.notes,
            chk.source,
            chk.date,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [checkins, unitFilter, statusFilter, dateScope, selectedDate, searchQuery, cycleKey, cycleStartMs, todayYmd]);

  const getPhotos = (chk: ChecklistRecord): string[] => {
    const list: string[] = [];
    if (Array.isArray(chk.unitPhotos)) {
      for (const p of chk.unitPhotos) {
        if (typeof p === 'string' && p.trim() && !list.includes(p)) list.push(p);
      }
    }
    if (chk.vehiclePhotoUrl && typeof chk.vehiclePhotoUrl === 'string' && !list.includes(chk.vehiclePhotoUrl)) {
      list.push(chk.vehiclePhotoUrl);
    }
    return list;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            Historial de Check-lists Vehiculares
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            Cada unidad se inspecciona 1 vez por día (corte 07:00 AM). Si un chofer la realiza, queda lista para todos.
          </p>
        </div>
        <div className="text-xs font-mono text-slate-600 dark:text-slate-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-1.5 shadow-sm">
          Total registrados: <strong className="text-slate-900 dark:text-white">{checkins.length}</strong>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
            Unidades en Flota
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1 font-telemetry">
            {dailySummary.totalCount}
          </div>
        </div>
        <div className="bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-700/50 rounded-2xl p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
            Hechos Hoy
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 dark:text-emerald-400 mt-1 font-telemetry">
            {dailySummary.doneCount}
          </div>
        </div>
        <div className="bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-700/50 rounded-2xl p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">
            Pendientes Hoy
          </div>
          <div className="text-2xl font-extrabold text-amber-700 dark:text-amber-400 mt-1 font-telemetry">
            {dailySummary.pendingCount}
          </div>
        </div>
        <div className="bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-700/50 rounded-2xl p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-red-800 dark:text-red-300">
            Con Falla Hoy
          </div>
          <div className="text-2xl font-extrabold text-red-700 dark:text-red-400 mt-1 font-telemetry">
            {dailySummary.failCount}
          </div>
        </div>
      </div>

      {/* Today per-unit status strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
            Estado Diario por Unidad (Ciclo Actual 07:00 AM)
          </h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {dailySummary.perUnit.map(({ vehicle, latest, valid, hasFail }) => (
            <div
              key={vehicle.id}
              onClick={() => {
                if (latest && (valid || hasFail)) {
                  setSelectedChecklist(latest);
                } else {
                  setUnitFilter(vehicle.id);
                }
              }}
              className={
                'p-3.5 rounded-2xl border transition-all cursor-pointer ' +
                (valid
                  ? 'bg-emerald-50 border-emerald-200 hover:border-emerald-400 dark:bg-emerald-950/30 dark:border-emerald-700/60 dark:hover:border-emerald-500'
                  : hasFail
                    ? 'bg-red-50 border-red-200 hover:border-red-400 dark:bg-red-950/35 dark:border-red-700/60 dark:hover:border-red-500'
                    : 'bg-slate-50 border-amber-200 hover:border-amber-400 dark:bg-slate-950/60 dark:border-amber-700/40 dark:hover:border-amber-500')
              }
            >
              <div className="flex items-center justify-between gap-2">
                <div className="font-mono font-extrabold text-sm text-slate-900 dark:text-white">
                  {vehicle.plate || 'S/P'}
                </div>
                <span
                  className={
                    'text-[10px] font-bold px-2 py-0.5 rounded-lg border ' +
                    (valid
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-900/60 dark:text-emerald-300 dark:border-emerald-600/60'
                      : hasFail
                        ? 'bg-red-100 text-red-800 border-red-300 dark:bg-red-900/60 dark:text-red-300 dark:border-red-600/60'
                        : 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-900/50 dark:text-amber-300 dark:border-amber-600/60')
                  }
                >
                  {valid ? 'Hecho hoy' : hasFail ? 'Con fallas' : 'Pendiente'}
                </span>
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-400 truncate mt-0.5">{vehicle.model}</div>
              <div className="text-[11px] text-slate-700 dark:text-slate-300 mt-2">
                {valid || hasFail ? (
                  <>
                    Por <strong className="text-slate-900 dark:text-white">{latest?.driverName || 'Operador'}</strong> ·{' '}
                    {latest?.timestamp || latest?.date || ''}
                  </>
                ) : (
                  <span className="font-medium text-amber-800 dark:text-amber-300/90">Aún sin inspección en este ciclo</span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs shadow-sm">
        <div className="lg:col-span-2">
          <label className="block text-[11px] text-slate-600 dark:text-slate-400 font-semibold mb-1" htmlFor="chk-search">
            Buscar
          </label>
          <input
            id="chk-search"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Placa, chofer, modelo o nota..."
            className="w-full h-10 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-blue-500"
          />
        </div>
        <div>
          <label className="block text-[11px] text-slate-600 dark:text-slate-400 font-semibold mb-1" htmlFor="chk-unit">
            Unidad
          </label>
          <select
            id="chk-unit"
            value={unitFilter}
            onChange={(e) => setUnitFilter(e.target.value)}
            className="w-full h-10 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 cursor-pointer"
          >
            <option value="all">Todas las unidades</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.plate} — {v.model}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-slate-600 dark:text-slate-400 font-semibold mb-1" htmlFor="chk-status">
            Resultado
          </label>
          <select
            id="chk-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'ok' | 'fail')}
            className="w-full h-10 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 cursor-pointer"
          >
            <option value="all">Todos</option>
            <option value="ok">Conforme</option>
            <option value="fail">Con fallas críticas</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-slate-600 dark:text-slate-400 font-semibold mb-1" htmlFor="chk-date">
            Fecha
          </label>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSelectedDate('');
                setDateScope(dateScope === 'today' ? 'all' : 'today');
              }}
              className={
                'h-10 px-2.5 rounded-xl font-bold border cursor-pointer shrink-0 ' +
                (dateScope === 'today'
                  ? 'bg-blue-600 text-white border-blue-500'
                  : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100 dark:bg-slate-950 dark:text-slate-300 dark:border-slate-700 dark:hover:bg-slate-800')
              }
            >
              Hoy
            </button>
            <input
              id="chk-date"
              type="date"
              value={selectedDate}
              onChange={(e) => {
                setSelectedDate(e.target.value);
                setDateScope('all');
              }}
              className="flex-1 min-w-0 h-10 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-2 text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>
      </div>

      {/* Checklist records list */}
      {filteredCheckins.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center space-y-2 shadow-sm">
          <div className="text-3xl">📋</div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">No hay check-lists para mostrar</h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            Cuando cualquier chofer u operador complete una inspección diaria de unidad, aparecerá aquí con sus puntos revisados, odómetro, combustible y fotografías.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredCheckins.map((chk) => {
            const veh = chk.vehicleId ? vehicleMap.get(chk.vehicleId) : undefined;
            const items = Array.isArray(chk.items) ? chk.items : [];
            const failItems = items.filter((it) => it.status === 'fallo');
            const okItems = items.filter((it) => it.status !== 'fallo');
            const photos = getPhotos(chk);
            return (
              <div
                key={chk.id}
                onClick={() => setSelectedChecklist(chk)}
                className={
                  'bg-white dark:bg-slate-900 border rounded-2xl p-4 hover:border-blue-500/70 transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm ' +
                  (chk.hasCriticalFailures ? 'border-red-300 dark:border-red-700/70' : 'border-slate-200 dark:border-slate-800')
                }
              >
                <div className="flex items-start gap-3 min-w-0">
                  {photos[0] ? (
                    <img
                      src={photos[0]}
                      alt={`Foto ${chk.vehiclePlate || 'unidad'}`}
                      className="w-14 h-14 rounded-xl object-cover border border-slate-300 dark:border-slate-700 shrink-0"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-xl shrink-0">
                      {chk.hasCriticalFailures ? '⚠️' : '✅'}
                    </div>
                  )}
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-extrabold text-sm text-slate-900 dark:text-white">
                        {chk.vehiclePlate || veh?.plate || 'S/P'}
                      </span>
                      <span className="text-xs text-slate-600 dark:text-slate-400 truncate max-w-[220px]">
                        {chk.vehicleModel || veh?.model || ''}
                      </span>
                      <span
                        className={
                          'text-[10px] font-bold px-2 py-0.5 rounded-lg border ' +
                          (chk.hasCriticalFailures
                            ? 'bg-red-100 border-red-300 text-red-800 dark:bg-red-950/80 dark:border-red-600 dark:text-red-300'
                            : 'bg-emerald-100 border-emerald-300 text-emerald-800 dark:bg-emerald-950/80 dark:border-emerald-600 dark:text-emerald-300')
                        }
                      >
                        {chk.hasCriticalFailures
                          ? `${failItems.length} falla(s)`
                          : 'Conforme'}
                      </span>
                    </div>
                    <div className="text-xs text-slate-700 dark:text-slate-300">
                      Realizado por <strong className="text-slate-900 dark:text-white">{chk.driverName || 'Operador'}</strong>
                      {chk.source ? ` (${chk.source})` : ''} · {chk.date || ''} {chk.timestamp || ''}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400 font-mono">
                      <span>Odóm.: {formatOdometer(chk.initialOdometer, veh)}</span>
                      <span>Gas: {Number(chk.fuelLevelPercent) || 0}%</span>
                      <span>
                        Puntos: {okItems.length} OK{failItems.length > 0 ? ` / ${failItems.length} Fallo` : ''}
                      </span>
                      {photos.length > 0 && <span>{photos.length} foto(s)</span>}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedChecklist(chk);
                  }}
                  className="self-end sm:self-center shrink-0 px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 dark:bg-blue-600/20 dark:hover:bg-blue-600/35 dark:border-blue-500/40 dark:text-blue-300 font-bold text-xs cursor-pointer"
                >
                  Ver detalle
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Detail modal */}
      {selectedChecklist && (() => {
        const veh = selectedChecklist.vehicleId ? vehicleMap.get(selectedChecklist.vehicleId) : undefined;
        const items = Array.isArray(selectedChecklist.items) ? selectedChecklist.items : [];
        const photos = getPhotos(selectedChecklist);
        return (
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 dark:bg-black/85 backdrop-blur-sm overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-label={`Detalle de checklist ${selectedChecklist.vehiclePlate || ''}`}
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedChecklist(null);
            }}
          >
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-5 shadow-2xl">
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-extrabold text-lg text-slate-900 dark:text-white">
                      {selectedChecklist.vehiclePlate || veh?.plate || 'S/P'}
                    </span>
                    <span
                      className={
                        'text-[11px] font-bold px-2.5 py-0.5 rounded-lg border ' +
                        (selectedChecklist.hasCriticalFailures
                          ? 'bg-red-100 border-red-300 text-red-800 dark:bg-red-950 dark:border-red-600 dark:text-red-300'
                          : 'bg-emerald-100 border-emerald-300 text-emerald-800 dark:bg-emerald-950 dark:border-emerald-600 dark:text-emerald-300')
                      }
                    >
                      {selectedChecklist.hasCriticalFailures ? 'Con Fallas Críticas' : 'Inspección Conforme'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    {selectedChecklist.vehicleModel || veh?.model} · {selectedChecklist.date} {selectedChecklist.timestamp}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedChecklist(null)}
                  aria-label="Cerrar detalle de checklist"
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 dark:hover:text-white flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="p-3 bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl">
                  <div className="text-[10px] text-slate-500 uppercase font-semibold">Realizó</div>
                  <div className="font-bold text-slate-900 dark:text-white mt-0.5 truncate">
                    {selectedChecklist.driverName || 'Operador'}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl">
                  <div className="text-[10px] text-slate-500 uppercase font-semibold">Odómetro</div>
                  <div className="font-mono font-bold text-blue-700 dark:text-blue-300 mt-0.5">
                    {formatOdometer(selectedChecklist.initialOdometer, veh)}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl">
                  <div className="text-[10px] text-slate-500 uppercase font-semibold">Combustible</div>
                  <div className="font-mono font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {Number(selectedChecklist.fuelLevelPercent) || 0}%
                  </div>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl">
                  <div className="text-[10px] text-slate-500 uppercase font-semibold">Origen</div>
                  <div className="font-bold text-slate-800 dark:text-slate-200 mt-0.5 capitalize">
                    {selectedChecklist.source || 'chofer'}
                  </div>
                </div>
              </div>

              {selectedChecklist.notes && (
                <div className="p-3.5 bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-2xl text-xs text-slate-800 dark:text-slate-200">
                  <div className="text-[10px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400 mb-1">
                    Observaciones / Notas
                  </div>
                  {selectedChecklist.notes}
                </div>
              )}

              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Puntos Revisados ({items.length})
                </h4>
                {items.length === 0 ? (
                  <p className="text-xs text-slate-500">Sin detalle de puntos registrado.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {items.map((it, idx) => {
                      const failed = it.status === 'fallo';
                      return (
                        <div
                          key={it.id || idx}
                          className={
                            'p-2.5 rounded-xl border text-xs ' +
                            (failed
                              ? 'bg-red-50 border-red-200 text-red-900 dark:bg-red-950/50 dark:border-red-700/70 dark:text-red-100'
                              : 'bg-slate-50 border-slate-200 text-slate-800 dark:bg-slate-950/60 dark:border-slate-800 dark:text-slate-200')
                          }
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold">{it.label || `Punto ${idx + 1}`}</span>
                            <span
                              className={
                                'text-[10px] font-bold px-1.5 py-0.5 rounded ' +
                                (failed ? 'bg-red-600 text-white' : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/70 dark:text-emerald-300')
                              }
                            >
                              {failed ? 'FALLO' : 'OK'}
                            </span>
                          </div>
                          {(it.defectReason || it.notes) && (
                            <div className="text-[11px] text-red-700 dark:text-red-200/90 mt-1">
                              {it.defectReason || it.notes}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {photos.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    Evidencia Fotográfica ({photos.length})
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {photos.map((url, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setLightboxPhoto(url)}
                        className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 hover:border-blue-400 cursor-pointer aspect-video bg-slate-100 dark:bg-slate-950"
                      >
                        <img
                          src={url}
                          alt={`Evidencia ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setSelectedChecklist(null)}
                  className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-white font-bold text-xs cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-[10000] bg-black/95 flex items-center justify-center p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <img
            src={lightboxPhoto}
            alt="Foto ampliada"
            className="max-w-full max-h-[90vh] rounded-2xl border border-slate-700 object-contain"
          />
        </div>
      )}
    </div>
  );
};

export default ChecklistHistoryView;
