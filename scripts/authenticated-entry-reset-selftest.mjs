/**
 * Sign-in must not reset MainTabs + ServiceDetail against the guest stack.
 * Guest route names include ServiceDetail and omit MainTabs, so that reset
 * is unhandled. The signed-in stack uses its own router type and the gate
 * reads that stack's route names before resetting.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StackRouter } from '@react-navigation/routers';
import { authenticatedEntryDecision } from '../src/lib/authenticatedEntry.ts';
import {
  authenticatedStackAcceptsState,
  authenticatedStackType,
  createAuthenticatedStackRouter,
} from '../src/navigation/authenticatedStackRouter.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

const routerOptions = {
  routeParamList: {},
  routeGetIdList: {},
};
const serviceId = '4ee7ce97-a3a2-4928-8df5-fbcd1a3dd6b1';
const returnRoutes = [
  { name: 'MainTabs' },
  { name: 'ServiceDetail', params: { serviceId } },
];
const resetAction = {
  type: 'RESET',
  payload: { index: 1, routes: returnRoutes },
};

const guestNames = ['GuestTabs', 'SignIn', 'ServiceDetail', 'Profile'];
const guestRouter = StackRouter({ initialRouteName: 'SignIn' });
const guestState = guestRouter.getStateForAction(
  guestRouter.getInitialState({ ...routerOptions, routeNames: guestNames }),
  {
    type: 'NAVIGATE',
    payload: { name: 'ServiceDetail', params: { serviceId } },
  },
  { ...routerOptions, routeNames: guestNames },
);
assert.equal(guestState.routes.at(-1).name, 'ServiceDetail');
assert.equal(guestState.routeNames.includes('ServiceDetail'), true);
assert.equal(guestState.routeNames.includes('MainTabs'), false);
assert.equal(
  guestRouter.getStateForAction(guestState, resetAction, {
    ...routerOptions,
    routeNames: guestNames,
  }),
  null,
);
assert.equal(
  authenticatedEntryDecision({
    pending: returnRoutes,
    routeNames: guestNames,
    consumed: false,
  }).type,
  'wait',
);

const userId = 'user-b';
const authNames = [
  'MainTabs',
  'Profile',
  'ServiceDetail',
  'ChangePassword',
  'ProfileSetup',
];
const authRouter = StackRouter({ initialRouteName: 'MainTabs' });
const signedIn = {
  ...authRouter,
  ...createAuthenticatedStackRouter(userId)(authRouter),
};
const initial = signedIn.getInitialState({
  ...routerOptions,
  routeNames: authNames,
});
assert.equal(initial.type, authenticatedStackType(userId));
assert.equal(initial.routes[0].name, 'MainTabs');
assert.equal(initial.index, 0);
assert.equal(authenticatedStackAcceptsState(guestState.type, userId), false);
assert.equal(authenticatedStackAcceptsState(initial.type, userId), true);
assert.equal(
  authenticatedStackAcceptsState(
    authenticatedStackType('user-a'),
    userId,
  ),
  false,
);

const opened = signedIn.getStateForAction(initial, resetAction, {
  ...routerOptions,
  routeNames: authNames,
});
assert.equal(opened.type, authenticatedStackType(userId));
assert.deepEqual(
  opened.routes.map((route) => route.name),
  ['MainTabs', 'ServiceDetail'],
);
const restored = signedIn.getRehydratedState(opened, {
  ...routerOptions,
  routeNames: authNames,
});
assert.equal(restored.stale, false);
assert.equal(restored.type, authenticatedStackType(userId));
assert.equal(restored.index, 1);
assert.equal(restored.routes[1].params.serviceId, serviceId);
assert.equal(restored.routeNames.includes('MainTabs'), true);
assert.equal(restored.routeNames.includes('ProfileSetup'), true);

const profileEntry = [{ name: 'MainTabs' }, { name: 'Profile' }];
assert.deepEqual(
  authenticatedEntryDecision({
    pending: profileEntry,
    routeNames: restored.routeNames,
    consumed: false,
  }),
  { type: 'reset', index: 1, routes: profileEntry },
);
const profileState = signedIn.getStateForAction(
  restored,
  { type: 'RESET', payload: { index: 1, routes: profileEntry } },
  { ...routerOptions, routeNames: authNames },
);
assert.equal(
  signedIn.getRehydratedState(profileState, {
    ...routerOptions,
    routeNames: authNames,
  }).routes[1].name,
  'Profile',
);
assert.equal(
  authenticatedEntryDecision({
    pending: [{ name: 'MainTabs' }],
    routeNames: authNames,
    consumed: false,
  }).type,
  'done',
);

const navigator = read('src/navigation/AuthenticatedNavigator.tsx');
const applyEntry = navigator.slice(
  navigator.indexOf('const applyEntry'),
  navigator.indexOf('applyEntry();'),
);
assert.ok(applyEntry.indexOf('navigation.getState()') < applyEntry.indexOf('authenticatedEntryDecision'));
assert.ok(applyEntry.indexOf("decision.type === 'wait'") < applyEntry.indexOf('takeAuthenticatedEntry()'));
assert.match(navigator, /createAuthenticatedStackRouter\(userId\)/);
assert.match(navigator, /UNSTABLE_router=\{stackRouter\}/);
assert.equal(read('src/navigation/SignedOutNavigator.tsx').includes('authenticatedStackRouter'), false);

console.log('authenticated-entry-reset-selftest ok');
