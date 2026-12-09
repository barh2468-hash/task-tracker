import { CROSS_NORTH_REMARK, CROSS_NORTH_SUPPLIER_ACCOUNT_TYPE, CROSS_NORTH_SUPPLIER_CARD } from '../fuel/fuelConfig.js';
import { buildTollJournal, invoiceRef2 } from '../tolls/buildTollJournal.js';

/**
 * Cross-North (חוצה צפון) journals follow the Ituran / Carmel process exactly: same VAT/truck/vehicle
 * split as the Road 6 tolls, reference 2 = the printed invoice number (trucks: its last digits as in Road 6; reference 1 and 3 stay empty).
 */
export function buildCrossNorthJournal(invoice, cardFor) {
  return buildTollJournal(invoice, cardFor, {
    kind: 'crossnorth',
    supplierName: 'חוצה צפון — ספק',
    supplierCard: CROSS_NORTH_SUPPLIER_CARD,
    supplierType: CROSS_NORTH_SUPPLIER_ACCOUNT_TYPE,
    remark: () => CROSS_NORTH_REMARK,
    refs: ({ invoiceNumber }, truckCfg) => ({ ref1: '', ref2: invoiceRef2(invoiceNumber, truckCfg), ref3: '' }),
    extraChecks: () => [],
  });
}
