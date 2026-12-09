import { CARMEL_REMARK, CARMEL_SUPPLIER_ACCOUNT_TYPE, CARMEL_SUPPLIER_CARD } from '../fuel/fuelConfig.js';
import { buildTollJournal, invoiceRef2 } from '../tolls/buildTollJournal.js';

/**
 * Carmel Tunnels journals follow the Ituran process exactly: same VAT/truck/vehicle
 * split as the Road 6 tolls, reference 2 = the printed invoice number (filled automatically;
 * trucks: its last digits as in Road 6; reference 1 is left empty).
 */
export function buildCarmelJournal(invoice, cardFor) {
  return buildTollJournal(invoice, cardFor, {
    kind: 'carmel',
    supplierName: 'מנהרות הכרמל — ספק',
    supplierCard: CARMEL_SUPPLIER_CARD,
    supplierType: CARMEL_SUPPLIER_ACCOUNT_TYPE,
    remark: () => CARMEL_REMARK,
    refs: ({ invoiceNumber }, truckCfg) => ({ ref1: '', ref2: invoiceRef2(invoiceNumber, truckCfg), ref3: '' }),
    extraChecks: () => [
      { ok: CARMEL_SUPPLIER_CARD !== '', label: CARMEL_SUPPLIER_CARD ? `כרטיס ספק ${CARMEL_SUPPLIER_CARD}` : 'לא הוגדר כרטיס ספק למנהרות הכרמל' },
    ],
  });
}
