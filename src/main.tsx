import './index.css';
import './syncClient';
import './trackingMap';
import './googleMapBridge';
import * as fleetRules from './fleetRules';
import * as uiBridge from './uiBridge';

if (typeof window !== 'undefined') {
  const w = window as unknown as Record<string, unknown>;
  w.__logistixRules = fleetRules;
  w.__logistixUiBridge = uiBridge;
}

import './app-core.js';

if (typeof window !== 'undefined') {
  (window as Window & { gm_authFailure?: () => void }).gm_authFailure = () => {
    window.dispatchEvent(new CustomEvent('gmp-auth-failure', { detail: { reason: 'gm_authFailure' } }));
  };
  const origError = console.error;
  console.error = (...args: unknown[]) => {
    const msg = args.map((a) => String(a ?? '')).join(' ');
    if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    } else if (
      msg.includes('InvalidKeyMapError') ||
      msg.includes('ApiProjectMapError') ||
      msg.includes('RefererNotAllowedMapError') ||
      msg.includes('BillingNotEnabledMapError') ||
      msg.includes('ApiNotActivatedMapError')
    ) {
      window.dispatchEvent(new CustomEvent('gmp-auth-failure', { detail: { reason: msg } }));
    }
    origError.apply(console, args);
  };
}
