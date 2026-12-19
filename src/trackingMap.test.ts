import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calcDistanceKm,
  decodePolyline,
  distanceToPolylineMeters,
  estimateEtaMinutes,
} from './trackingMap';

test('calcDistanceKm computes approximate great-circle distance', () => {
  // Romabox Tultitlán to Zócalo CDMX (~24 km)
  const km = calcDistanceKm(19.6356, -99.1642, 19.4326, -99.1332);
  assert.ok(km > 20 && km < 26, `expected ~22.8 km, got ${km}`);
  assert.equal(calcDistanceKm(19.5, -99.1, 19.5, -99.1), 0);
});

test('estimateEtaMinutes enforces minimum 2 minutes and scales with speed', () => {
  assert.equal(estimateEtaMinutes(0.2, 40), 2);
  assert.equal(estimateEtaMinutes(34, 34), 60);
  // Caps effective speed at 85 km/h
  assert.equal(estimateEtaMinutes(85, 140), 60);
});

test('decodePolyline decodes standard encoded polyline coordinates', () => {
  // Official Google Polyline sample: "_p~iF~ps|U_ulLnnqC_mqNvxq`@"
  const pts = decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
  assert.equal(pts.length, 3);
  assert.ok(Math.abs(pts[0].lat - 38.5) < 0.001);
  assert.ok(Math.abs(pts[0].lng - -120.2) < 0.001);
  assert.ok(Math.abs(pts[2].lat - 43.252) < 0.001);
  assert.ok(Math.abs(pts[2].lng - -126.453) < 0.001);
  assert.deepEqual(decodePolyline(''), []);
});

test('distanceToPolylineMeters measures perpendicular deviation from route', () => {
  const path = [
    { lat: 19.5, lng: -99.1 },
    { lat: 19.51, lng: -99.1 },
  ];
  const onLine = distanceToPolylineMeters({ lat: 19.505, lng: -99.1 }, path);
  assert.ok(onLine < 1, `expected <1m on line, got ${onLine}`);

  const offLine = distanceToPolylineMeters({ lat: 19.505, lng: -99.095 }, path);
  assert.ok(offLine > 400 && offLine < 650, `expected ~520m off line, got ${offLine}`);
});
