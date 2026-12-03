import assert from 'node:assert/strict';
import fs from 'node:fs';
import { sidebarClosedOffset } from '../src/i18n/sidebarPlacement.ts';

const width = 320;
assert.equal(sidebarClosedOffset(false, width), -width);
assert.equal(sidebarClosedOffset(true, width), width);

const sidebar = fs.readFileSync('src/components/layout/AppSidebar.tsx', 'utf8');
assert.match(sidebar, /sidebarClosedOffset\(rtl, SIDEBAR_WIDTH\)/);
assert.match(sidebar, /start: 0/);
assert.match(sidebar, /onRequestClose=\{close\}/);
assert.match(sidebar, /onPress=\{close\}/);
assert.doesNotMatch(sidebar, /sidebarRtl|marginLeft: 'auto'/);
assert.match(sidebar, /handleNavigate/);

const header = fs.readFileSync('src/components/ui/AppHeader.tsx', 'utf8');
assert.match(header, /startSlot/);
assert.match(header, /endSlot/);
assert.match(header, /onAvatarPress/);
assert.doesNotMatch(header, /leftSlot|rightSlot/);

console.log('sidebar-placement-selftest: ok');
