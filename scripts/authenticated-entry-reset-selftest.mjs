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
assert.ok(applyEntry.indexOf("decision.type === 'done'") < applyEntry.indexOf('navigation.reset'));

const productTree = read('src/lib/productTree.ts');
const enterAuth = productTree.slice(
  productTree.indexOf('export function enterAuthenticatedProduct'),
  productTree.indexOf('export function leaveAuthenticatedProduct'),
);
assert.match(enterAuth, /const restored = consumeReturnIntentRoutes\(\)/);
assert.match(
  enterAuth,
  /restored \?\? \(routes\.length > 0 \? routes : \[\{ name: 'MainTabs' \}\]\)/,
);

// In-process handoff only. This does not render a navigator, reload the
// native host, or prove that a language restart keeps navigation history.
// A signed-in restore is Home. That is the accepted result.
function entryChosen(restored, routes) {
  return restored ?? (routes.length > 0 ? routes : [{ name: 'MainTabs' }]);
}

function stackInitialized(state, routerType) {
  return (
    state != null &&
    state.stale === false &&
    (state.type === undefined || state.type === routerType)
  );
}

const mem = new Map();
globalThis.localStorage = {
  getItem: (key) => (mem.has(key) ? mem.get(key) : null),
  setItem: (key, value) => {
    mem.set(key, String(value));
  },
  removeItem: (key) => {
    mem.delete(key);
  },
};

const {
  stageReturnIntent,
  persistStagedReturnIntent,
  consumeReturnIntentRoutes,
  resetReturnIntentForTests,
} = await import('../src/lib/returnIntent.ts');
const { resolvePostAuthDestination } = await import('../src/lib/postAuthGate.ts');

const apiUser = {
  id: userId,
  email: 'person@example.com',
  emailVerified: true,
};

resetReturnIntentForTests();
mem.clear();
const stagedService = stageReturnIntent({
  route: 'ServiceDetail',
  params: { serviceId },
  action: 'request',
});
assert.equal(persistStagedReturnIntent(stagedService), true);
const guestReturn = consumeReturnIntentRoutes();
assert.deepEqual(guestReturn, returnRoutes);
assert.deepEqual(entryChosen(guestReturn, [{ name: 'MainTabs' }]), returnRoutes);
assert.equal(consumeReturnIntentRoutes(), null);

const normalSignIn = resolvePostAuthDestination({
  flow: 'signin',
  apiUser,
  session: null,
});
assert.deepEqual(normalSignIn, { name: 'MainTabs' });
const normalEntry = entryChosen(null, [{ name: normalSignIn.name }]);
assert.deepEqual(normalEntry, [{ name: 'MainTabs' }]);
assert.equal(
  authenticatedEntryDecision({
    pending: normalEntry,
    routeNames: authNames,
    consumed: false,
  }).type,
  'done',
);

const profileRoutes = [{ name: 'MainTabs' }, { name: 'Profile' }];
assert.match(
  read('src/screens/auth/SignupSuccessScreen.tsx'),
  /enterAuthenticatedProduct\(\[\s*\{ name: 'MainTabs' \},\s*\{ name: 'Profile' \},/,
);
assert.deepEqual(entryChosen(null, profileRoutes), profileRoutes);
const profileFromHome = signedIn.getStateForAction(
  initial,
  { type: 'RESET', payload: { index: 1, routes: profileRoutes } },
  { ...routerOptions, routeNames: authNames },
);
assert.equal(
  signedIn.getRehydratedState(profileFromHome, {
    ...routerOptions,
    routeNames: authNames,
  }).routes[1].name,
  'Profile',
);

const userA = {
  ...authRouter,
  ...createAuthenticatedStackRouter('user-a')(authRouter),
};
const userAOpened = userA.getRehydratedState(
  userA.getStateForAction(userA.getInitialState({
    ...routerOptions,
    routeNames: authNames,
  }), resetAction, { ...routerOptions, routeNames: authNames }),
  { ...routerOptions, routeNames: authNames },
);
assert.equal(userAOpened.stale, false);
assert.equal(guestState.stale, false);
assert.equal(stackInitialized(userAOpened, authenticatedStackType(userId)), false);
assert.equal(stackInitialized(guestState, authenticatedStackType(userId)), false);
const userBHome = signedIn.getInitialState({
  ...routerOptions,
  routeNames: authNames,
});
assert.deepEqual(
  userBHome.routes.map((route) => route.name),
  ['MainTabs'],
);
assert.equal(JSON.stringify(userBHome).includes(serviceId), false);

const sessionRestore = resolvePostAuthDestination({
  flow: 'restore',
  apiUser,
  session: null,
});
assert.deepEqual(sessionRestore, { name: 'MainTabs' });
const restoredEntry = entryChosen(consumeReturnIntentRoutes(), [
  { name: sessionRestore.name },
]);
assert.deepEqual(restoredEntry, [{ name: 'MainTabs' }]);
assert.equal(
  authenticatedEntryDecision({
    pending: restoredEntry,
    routeNames: userBHome.routeNames,
    consumed: false,
  }).type,
  'done',
);
assert.equal(userBHome.routes[0].name, 'MainTabs');
assert.equal(userBHome.routeNames.includes('ProfileSetup'), true);
assert.notEqual(userBHome.routes[0].name, 'ProfileSetup');
assert.equal(
  resolvePostAuthDestination({
    flow: 'verify',
    apiUser,
    session: null,
  }).name,
  'TurnOnNotifications',
);

const restart = read('src/i18n/restartApp.ts');
assert.match(restart, /reloadAppAsync\('language change'\)/);
assert.doesNotMatch(
  restart,
  /navigation\.reset|enterAuthenticatedProduct|leaveAuthenticatedProduct|invalidateReturnIntents/,
);
const splash = read('src/screens/onboarding/SplashScreen2.tsx');
assert.match(splash, /flow: 'restore'/);
assert.match(splash, /applyPostAuthDestination\(navigation, restored\)/);
const postAuth = read('src/lib/postAuthNavigation.ts');
assert.match(postAuth, /enterAuthenticatedProduct\(\[\{ name: 'MainTabs' \}\]\)/);
assert.equal(read('App.tsx').includes('initialState'), false);

console.log('authenticated-entry-reset-selftest ok');
