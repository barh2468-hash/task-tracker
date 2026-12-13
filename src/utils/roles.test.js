import test from 'node:test';
import assert from 'node:assert/strict';
import { isAdminRole, isFinanceCollectionsRole, isManagerRole, isViewerRole, canViewAllRole } from './roles.js';

test('viewers have global visibility without manager or administrator privileges', () => {
  assert.equal(isViewerRole('viewer'), true);
  assert.equal(canViewAllRole('viewer'), true);
  assert.equal(isManagerRole('viewer'), false);
  assert.equal(isAdminRole('viewer'), false);
  assert.equal(canViewAllRole('demo'), false);
  assert.equal(canViewAllRole('field_worker'), false);
  assert.equal(canViewAllRole(undefined), false);
});

test('administrators inherit manager capabilities', () => {
  assert.equal(isManagerRole('admin'), true);
  assert.equal(isManagerRole('manager'), true);
  assert.equal(isManagerRole('field_worker'), false);
});

test('administrator-only capabilities stay exclusive to administrators', () => {
  assert.equal(isAdminRole('admin'), true);
  assert.equal(isAdminRole('manager'), false);
});

test('finance and collections is separate from operational and administration roles', () => {
  assert.equal(isFinanceCollectionsRole('finance_collections'), true);
  for (const role of ['accounting', 'accounting_main', 'admin', 'manager', 'viewer', 'demo', undefined]) {
    assert.equal(isFinanceCollectionsRole(role), false);
  }
  assert.equal(isManagerRole('finance_collections'), false);
  assert.equal(isAdminRole('finance_collections'), false);
  assert.equal(canViewAllRole('finance_collections'), false);
});
