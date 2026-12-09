import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildSidebarMenu } from '../utils/sidebar-menu';
import { sidebarPages } from '../utils/sidebar-navigation';

test('stock transfers are discoverable only in ERP for head-office admin sessions', () => {
  const workflow = { includeInvoicing: true, includeAfterSales: true };
  for (const plan of ['free','lite','pro']) {
    const actor = { plan, role: 'admin', allStores: true, isUserTrackIncluded: true };
    const hasTransfer = (session: any, section: any = 'erp') => sidebarPages(buildSidebarMenu(section, session, workflow)).some(page => page.key === '/products/transfers');
    assert.equal(hasTransfer(actor), true, plan);
    assert.equal(hasTransfer({ ...actor, allStores: false }), false);
    assert.equal(hasTransfer({ ...actor, role: 'manager' }), false);
    for (const section of ['finance','payroll','crm','storefront','connect']) assert.equal(hasTransfer(actor, section), false, section);
  }
});
