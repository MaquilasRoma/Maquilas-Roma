import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeOdometerUnit,
  getOdometerUnitLabel,
  formatOdometer,
  normalizeHolograma,
  getHologramaShortLabel,
  getLatestCheckinForVehicle,
  isCheckinValidForCycle,
  validateOdometerReading,
  getVehicleAvailability,
  isServerStoreEmptyOrUnseeded,
  hasSubstantialLocalData,
} from './fleetRules';

test('odometer unit supports km and mi per vehicle', () => {
  assert.equal(normalizeOdometerUnit('mi'), 'mi');
  assert.equal(normalizeOdometerUnit('Millas'), 'mi');
  assert.equal(normalizeOdometerUnit('km'), 'km');
  assert.equal(normalizeOdometerUnit(undefined), 'km');
  assert.equal(getOdometerUnitLabel({ id: 'v1', odometerUnit: 'mi' }), 'mi');
  assert.equal(getOdometerUnitLabel({ id: 'v2' }), 'km');
  assert.equal(formatOdometer(85420, { id: 'v1', odometerUnit: 'mi' }), '85,420 mi');
  assert.equal(formatOdometer(142418, { id: 'v2', odometerUnit: 'km' }), '142,418 km');
});

test('normalizeHolograma preserves 0 and 00 without reverting to 1', () => {
  assert.equal(normalizeHolograma('0'), '0');
  assert.equal(normalizeHolograma(0), '0');
  assert.equal(normalizeHolograma('00'), '00');
  assert.equal(normalizeHolograma('1'), '1');
  assert.equal(normalizeHolograma('2'), '2');
  assert.equal(normalizeHolograma('exento'), 'exento');
  assert.equal(getHologramaShortLabel('0'), '0');
  assert.equal(getHologramaShortLabel(0), '0');
  assert.equal(getHologramaShortLabel('exento'), 'EXENTO');
});

test('daily checklist is valid globally per vehicle once any driver completes it', () => {
  const cycleKey = '2026-12-18@07:00';
  const cycleStartMs = Date.parse('2026-12-18T07:00:00Z');
  const checkins = [
    {
      id: 'chk-1',
      vehicleId: 'veh-01',
      driverId: 'drv-andres',
      driverName: 'Andres',
      cycleKey,
      createdAtMs: cycleStartMs + 60_000,
      hasCriticalFailures: false,
    },
    {
      id: 'chk-old',
      vehicleId: 'veh-02',
      driverId: 'drv-santos',
      driverName: 'Santos',
      cycleKey: '2026-12-17@07:00',
      createdAtMs: cycleStartMs - 3600_000,
      hasCriticalFailures: false,
    },
  ];
  const latestV1 = getLatestCheckinForVehicle(checkins, 'veh-01');
  assert.equal(latestV1?.driverName, 'Andres');
  assert.equal(isCheckinValidForCycle(latestV1, cycleKey, cycleStartMs), true);

  const latestV2 = getLatestCheckinForVehicle(checkins, 'veh-02');
  assert.equal(isCheckinValidForCycle(latestV2, cycleKey, cycleStartMs), false);

  const latestV3 = getLatestCheckinForVehicle(checkins, 'veh-03');
  assert.equal(isCheckinValidForCycle(latestV3, cycleKey, cycleStartMs), false);

  // Critical failure blocks vehicle even in current cycle
  assert.equal(
    isCheckinValidForCycle({ ...latestV1, hasCriticalFailures: true }, cycleKey, cycleStartMs),
    false
  );
});

test('validateOdometerReading checks numeric validity and computes delta', () => {
  assert.equal(validateOdometerReading('', 1000, 'km').ok, false);
  assert.equal(validateOdometerReading(-5, 1000, 'km').ok, false);
  const ok = validateOdometerReading('1042', 1000, 'mi');
  assert.equal(ok.ok, true);
  assert.equal(ok.value, 1042);
  assert.equal(ok.delta, 42);
  assert.equal(ok.warning, undefined);

  const lower = validateOdometerReading('990', 1000, 'mi');
  assert.equal(lower.ok, true);
  assert.equal(lower.delta, -10);
  assert.ok(lower.warning?.includes('mi'));
});

test('vehicle availability releases to disponible after returning to Punto Madre', () => {
  const freeVeh = {
    id: 'veh-01',
    availabilityStatus: 'disponible',
    currentDriverId: null,
    currentDriverName: null,
  };
  assert.equal(getVehicleAvailability(freeVeh, [], []).status, 'disponible');
  assert.equal(getVehicleAvailability(freeVeh, [], []).label, 'Disponible');

  const usedVeh = {
    id: 'veh-01',
    availabilityStatus: 'en_uso',
    currentDriverId: 'drv-1',
    currentDriverName: 'Andres',
  };
  const usedRes = getVehicleAvailability(usedVeh, [], []);
  assert.equal(usedRes.status, 'en_uso');
  assert.equal(usedRes.driverName, 'Andres');
  assert.equal(usedRes.label, 'En uso · Andres');

  // If no explicit status yet but has active in-route stop, counts as en_uso
  const inferred = getVehicleAvailability(
    { id: 'veh-02' },
    [{ id: 'st-1', vehicleId: 'veh-02', driverId: 'drv-2', status: 'en_camino' }],
    [{ driverId: 'drv-2', driverName: 'Santos' }]
  );
  assert.equal(inferred.status, 'en_uso');
  assert.equal(inferred.driverName, 'Santos');
});

test('persistence recovery guards prevent empty server from wiping local data', () => {
  assert.equal(isServerStoreEmptyOrUnseeded(0, {}), true);
  assert.equal(isServerStoreEmptyOrUnseeded(1, {}), true);
  assert.equal(isServerStoreEmptyOrUnseeded(2, { logistix_vehicles: [] }), false);

  assert.equal(hasSubstantialLocalData({ logistix_users_v2: [{ id: '1' }], logistix_drivers: [] }), false);
  assert.equal(hasSubstantialLocalData({ logistix_users_v2: [{ id: '1' }, { id: '2' }] }), true);
  assert.equal(hasSubstantialLocalData({ logistix_checkins: [{ id: 'chk-1' }] }), true);
  assert.equal(hasSubstantialLocalData({ logistix_vehicles: [{ id: 'v1', odometerUnit: 'mi' }] }), true);
});
