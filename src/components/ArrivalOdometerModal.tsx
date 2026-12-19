import React, { useEffect, useMemo, useState } from 'react';
import {
  formatOdometer,
  getOdometerUnit,
  getOdometerUnitLabel,
  validateOdometerReading,
  type VehicleLike,
} from '../fleetRules';

export interface ArrivalOdometerModalProps {
  isOpen: boolean;
  onClose: () => void;
  vehicle: VehicleLike | null | undefined;
  destinationLabel: string;
  destinationType?: 'cliente' | 'proveedor' | 'base';
  onConfirm: (newOdometer: number) => void;
}

export const ArrivalOdometerModal: React.FC<ArrivalOdometerModalProps> = ({
  isOpen,
  onClose,
  vehicle,
  destinationLabel,
  destinationType = 'cliente',
  onConfirm,
}) => {
  const unit = getOdometerUnit(vehicle);
  const unitLabel = getOdometerUnitLabel(vehicle);
  const prevValue = Number(vehicle?.currentOdometerKm) || 0;

  const [valueStr, setValueStr] = useState(String(prevValue));
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (isOpen) {
      setValueStr(String(Number(vehicle?.currentOdometerKm) || 0));
      setErrorMsg('');
    }
  }, [isOpen, vehicle?.id, vehicle?.currentOdometerKm]);

  const check = useMemo(
    () => validateOdometerReading(valueStr, prevValue, unit),
    [valueStr, prevValue, unit]
  );

  if (!isOpen || !vehicle) return null;

  const isBase = destinationType === 'base';
  const isSupplier = destinationType === 'proveedor';
  const badgeText = isBase
    ? 'Regreso a Punto Madre'
    : isSupplier
      ? 'Arribo a Proveedor'
      : 'Arribo a Cliente';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!check.ok) {
      setErrorMsg(check.error || `Ingresa un valor válido en ${unitLabel}.`);
      return;
    }
    setErrorMsg('');
    onConfirm(check.value);
  };

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/60 dark:bg-slate-950/85 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="arrival-odo-title"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl w-full max-w-md p-5 sm:p-6 shadow-2xl space-y-4 text-slate-900 dark:text-slate-100">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="space-y-1">
            <span
              className={
                'inline-block text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-lg border ' +
                (isBase
                  ? 'bg-emerald-100 border-emerald-300 text-emerald-800 dark:bg-emerald-950/80 dark:border-emerald-600/70 dark:text-emerald-300'
                  : 'bg-amber-100 border-amber-300 text-amber-800 dark:bg-amber-950/80 dark:border-amber-600/70 dark:text-amber-300')
              }
            >
              {badgeText}
            </span>
            <h3 id="arrival-odo-title" className="text-lg font-extrabold text-slate-900 dark:text-white">
              Actualizar Odómetro de Llegada
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {destinationLabel || (isBase ? 'Base Central / Punto Madre' : 'Destino')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar actualización de odómetro"
            className="min-w-[36px] min-h-[36px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 dark:hover:text-white flex items-center justify-center cursor-pointer"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="p-3 bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 rounded-2xl flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                Unidad
              </div>
              <div className="font-bold text-slate-900 dark:text-white truncate">
                {vehicle.plate || 'S/P'} · {vehicle.model || 'Unidad'}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                Lectura Anterior
              </div>
              <div className="font-mono font-bold text-blue-700 dark:text-blue-300">
                {formatOdometer(prevValue, vehicle)}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="arrival-odo-input"
              className="block text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wide"
            >
              Odómetro Actual en Tablero ({unitLabel}):
            </label>
            <div className="relative flex items-center">
              <input
                id="arrival-odo-input"
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                autoFocus
                required
                value={valueStr}
                onChange={(e) => {
                  setValueStr(e.target.value);
                  setErrorMsg('');
                }}
                placeholder={`Ej. ${prevValue + 12}`}
                className="w-full h-12 bg-white dark:bg-slate-950 border-2 border-blue-500/70 focus:border-blue-500 rounded-2xl pl-4 pr-14 text-xl font-mono font-extrabold text-slate-900 dark:text-white focus:outline-none"
              />
              <span className="absolute right-4 text-sm font-bold text-slate-500 dark:text-slate-400 uppercase pointer-events-none">
                {unitLabel}
              </span>
            </div>
            {check.ok && check.delta > 0 && (
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                +{check.delta.toLocaleString('es-MX')} {unitLabel} recorridos desde la última lectura.
              </p>
            )}
            {check.warning && (
              <p className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-300 dark:text-amber-300 dark:bg-amber-950/50 dark:border-amber-700/60 rounded-xl px-3 py-2">
                {check.warning}
              </p>
            )}
            {errorMsg && (
              <p className="text-xs font-medium text-red-800 bg-red-50 border border-red-300 dark:text-red-300 dark:bg-red-950/60 dark:border-red-700/70 rounded-xl px-3 py-2">
                {errorMsg}
              </p>
            )}
          </div>

          {isBase && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-700/50 rounded-2xl text-[11px] dark:text-emerald-200 leading-relaxed">
              Al confirmar tu llegada a Punto Madre, la unidad{' '}
              <strong className="text-emerald-950 dark:text-white">{vehicle.plate}</strong> quedará marcada como{' '}
              <strong className="text-emerald-800 dark:text-emerald-300">Disponible</strong> para que otro chofer pueda
              seleccionarla en un nuevo viaje.
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className={
                'flex-[1.6] min-h-[44px] rounded-xl font-black text-xs shadow-lg cursor-pointer transition-colors ' +
                (isBase
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : 'bg-amber-500 hover:bg-amber-400 text-slate-950')
              }
            >
              {isBase
                ? 'Guardar y Liberar Unidad'
                : 'Guardar Odómetro y Marcar Arribo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ArrivalOdometerModal;
