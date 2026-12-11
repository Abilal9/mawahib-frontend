/**
 * Interaction-level signup-confirmation handling on the real
 * AuthDeepLinkListener (shallow harness; see screen-harness.mjs).
 * Linking, Supabase, AuthContext, and navigation are mocked: this proves the
 * listener's decisions and the navigation it requests, not native deep-link
 * delivery or the device navigator.
 */
import assert from 'node:assert/strict';
import { alerts, createLoader, mount, settle } from './screen-harness.mjs';

const USER_A = { id: '11111111-1111-4111-8111-111111111111', email: 'a@example.test', emailVerified: true, phoneVerified: false };
const USER_B = { id: '22222222-2222-4222-8222-222222222222', email: 'b@example.test', emailVerified: true, phoneVerified: false };

/** Unsigned JWT-shaped token whose payload names `sub`. */
const tokenFor = (sub) =>
  `x.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.y`;

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setup({ initialUrl = null, signedInAs = null } = {}) {
  const state = {
    initialUrl,
    urlListener: null,
    recovery: null,
    pending: null,
    liveSession: signedInAs ? { access_token: tokenFor(signedInAs.id), user: { id: signedInAs.id } } : null,
    linkResults: [],
    links: [],
    bootstraps: [],
    refreshes: [],
  };
  const applied = [];
  const signedOut = [];
  const navigated = [];
  const gateInputs = [];
  let slot;
  const auth = {
    apiUser: signedInAs,
    session: state.liveSession,
    signUpBasics: null,
    accountSuspended: false,
    // Like AuthContext: the user is stored in React state, so the listener's
    // render-time ref only sees it after the next render.
    bootstrapSession: () => {
      const call = deferred();
      state.bootstraps.push(call);
      return call.promise;
    },
    refreshMe: (accessToken) => {
      const call = deferred();
      call.accessToken = accessToken;
      state.refreshes.push(call);
      return call.promise;
    },
  };
  const loader = createLoader({
    overrides: {
      'expo-linking': {
        getInitialURL: async () => state.initialUrl,
        addEventListener: (_event, fn) => {
          state.urlListener = fn;
          return { remove() {} };
        },
      },
      '@react-navigation/native': {
        useNavigation: () => ({ navigate: (...args) => navigated.push(args), reset: () => undefined }),
      },
      'src/lib/authDeepLink': {
        handleAuthDeepLink: async (url) => {
          state.links.push(url);
          const next = state.linkResults.shift() ?? { type: 'ignored' };
          if (next.type !== 'session') return next;
          // Writing the callback session commits a new credential session.
          const generation = slot.commitCredentialSession({ reason: 'none', setReasonNone: () => undefined, credential: next.accessToken });
          state.liveSession = { access_token: next.accessToken, user: { id: next.userId } };
          return { ...next, generation };
        },
      },
      'src/lib/supabase': {
        supabase: {
          auth: {
            getSession: async () =>
              state.sessionReadError
                ? { data: { session: null }, error: state.sessionReadError }
                : { data: { session: state.liveSession }, error: null },
          },
        },
      },
      'src/lib/authCallbackTransaction': { endCallbackSessionCommit: () => undefined },
      'src/lib/pendingSignup': { loadPendingSignup: () => state.pending },
      'src/lib/recoveryState': { loadRecoveryState: () => state.recovery },
      'src/context/AuthContext': { useAuth: () => auth },
      'src/lib/postAuthGate': {
        resolvePostAuthDestination: (input) => {
          gateInputs.push(input);
          return loader.load('src/lib/postAuthGate.ts').resolvePostAuthDestination(input);
        },
      },
      'src/lib/postAuthNavigation': { applyPostAuthDestination: (_nav, dest) => applied.push(dest) },
      'src/lib/productTree': { enterSignedOutAt: (route) => signedOut.push(route) },
      'src/lib/authFailure': { isAccountSuspendedFailure: () => false },
      'src/lib/apiClient': { isAccountSuspendedError: () => false },
    },
  });
  slot = loader.load('src/lib/authSignOutSlot.ts');
  const processStart = loader.load('src/lib/processStart.ts');
  const Listener = loader.load('src/components/auth/AuthDeepLinkListener.tsx').default;
  return { state, auth, applied, signedOut, navigated, gateInputs, slot, processStart, Listener, loader };
}

const sessionLink = (user) => ({ type: 'session', accessToken: tokenFor(user.id), userId: user.id });
const signOut = (ctx) => {
  ctx.slot.bumpSessionGeneration();
  ctx.state.liveSession = null;
};

// 1. Cold start: a signed-out user opens a confirmation link; bootstrap
// resolves before any re-render, and the user still enters the signup handoff.
{
  alerts.length = 0;
  const ctx = setup({ initialUrl: 'mawahib://auth/callback#signup' });
  ctx.state.linkResults.push(sessionLink(USER_A));
  mount(ctx.Listener, {});
  await settle();
  assert.equal(ctx.state.bootstraps.length, 1, 'a signed-out session is bootstrapped');
  ctx.state.bootstraps[0].resolve(USER_A);
  await settle();
  assert.deepEqual(ctx.applied, [{ name: 'TurnOnNotifications' }], 'the verified signup continues to its handoff');
  assert.equal(ctx.processStart.hasConsumedProcessStart(), true);
}

const idle = (ctx) => {
  assert.deepEqual(ctx.applied, [], 'no post-auth navigation');
  assert.deepEqual(ctx.navigated, [], 'no direct navigation');
  assert.equal(alerts.length, 0, 'no alert');
};

// 2. Warm start: a live url event takes the same path, and the gate sees the live session.
{
  alerts.length = 0;
  const ctx = setup();
  ctx.state.linkResults.push(sessionLink(USER_A));
  mount(ctx.Listener, {});
  await settle();
  ctx.state.urlListener({ url: 'mawahib://auth/callback#signup' });
  await settle();
  ctx.state.bootstraps[0].resolve(USER_A);
  await settle();
  assert.deepEqual(ctx.applied, [{ name: 'TurnOnNotifications' }]);
  assert.equal(ctx.gateInputs[0].session.user.id, USER_A.id, 'gate receives the live session');
}

// 3. Sign-out while bootstrap is still running: the late result is dropped silently.
{
  alerts.length = 0;
  const ctx = setup({ initialUrl: 'mawahib://auth/callback#signup' });
  ctx.state.linkResults.push(sessionLink(USER_A));
  mount(ctx.Listener, {});
  await settle();
  signOut(ctx);
  ctx.state.bootstraps[0].resolve(USER_A);
  await settle();
  idle(ctx);
  assert.equal(ctx.processStart.hasConsumedProcessStart(), false, 'process start stays with the signed-out flow');
}

// 4. Sign-out, then the stale bootstrap fails: no failure alert or Sign In push for an old link.
{
  alerts.length = 0;
  const ctx = setup({ initialUrl: 'mawahib://auth/callback#signup' });
  ctx.state.linkResults.push(sessionLink(USER_A));
  mount(ctx.Listener, {});
  await settle();
  signOut(ctx);
  ctx.state.bootstraps[0].reject(new Error('No active session — sign in again'));
  await settle();
  idle(ctx);
}

// 5. Account switch during bootstrap: another sign-in committed B; A's link does not navigate.
{
  alerts.length = 0;
  const ctx = setup({ initialUrl: 'mawahib://auth/callback#signup' });
  ctx.state.linkResults.push(sessionLink(USER_A));
  mount(ctx.Listener, {});
  await settle();
  ctx.slot.commitCredentialSession({ reason: 'none', setReasonNone: () => undefined });
  ctx.state.liveSession = { access_token: tokenFor(USER_B.id), user: { id: USER_B.id } };
  ctx.state.bootstraps[0].resolve(USER_A);
  await settle();
  idle(ctx);
}

// 6. Stored session changed owner without a generation change, or hydration returned
// another account: both are treated as stale.
{
  alerts.length = 0;
  const ctx = setup({ initialUrl: 'mawahib://auth/callback#signup' });
  ctx.state.linkResults.push(sessionLink(USER_A));
  mount(ctx.Listener, {});
  await settle();
  ctx.state.liveSession = { access_token: tokenFor(USER_B.id), user: { id: USER_B.id } };
  ctx.state.bootstraps[0].resolve(USER_A);
  await settle();
  idle(ctx);

  const other = setup({ initialUrl: 'mawahib://auth/callback#signup' });
  other.state.linkResults.push(sessionLink(USER_A));
  mount(other.Listener, {});
  await settle();
  other.state.bootstraps[0].resolve(USER_B);
  await settle();
  idle(other);
}

// 7. Password recovery started mid-bootstrap: signup navigation stays out of it.
{
  alerts.length = 0;
  const ctx = setup({ initialUrl: 'mawahib://auth/callback#signup' });
  ctx.state.linkResults.push(sessionLink(USER_A));
  mount(ctx.Listener, {});
  await settle();
  ctx.state.recovery = { phase: 'recovery-session', userId: USER_A.id };
  ctx.state.bootstraps[0].resolve(USER_A);
  await settle();
  idle(ctx);
}

// 8. Duplicate delivery while the first link is in flight is ignored; one navigation.
{
  alerts.length = 0;
  const ctx = setup({ initialUrl: 'mawahib://auth/callback#signup' });
  ctx.state.linkResults.push(sessionLink(USER_A), sessionLink(USER_A));
  mount(ctx.Listener, {});
  await settle();
  ctx.state.urlListener({ url: 'mawahib://auth/callback#signup' });
  await settle();
  assert.equal(ctx.state.links.length, 1, 'the duplicate is not processed while the first runs');
  ctx.state.bootstraps[0].resolve(USER_A);
  await settle();
  assert.equal(ctx.applied.length, 1, 'one navigation');
}

// 9. Already signed in: refresh uses the link's token, and navigation proceeds.
{
  alerts.length = 0;
  const ctx = setup({ initialUrl: 'mawahib://auth/callback#signup', signedInAs: USER_A });
  ctx.state.linkResults.push(sessionLink(USER_A));
  mount(ctx.Listener, {});
  await settle();
  assert.equal(ctx.state.bootstraps.length, 0);
  assert.equal(ctx.state.refreshes[0].accessToken, tokenFor(USER_A.id), 'refresh is bound to the link session');
  ctx.state.refreshes[0].resolve(USER_A);
  await settle();
  assert.equal(ctx.applied.length, 1);
}

// 10. Optional phone verification and a pending signup still decide the destination.
{
  alerts.length = 0;
  const ctx = setup({ initialUrl: 'mawahib://auth/callback#signup' });
  ctx.state.pending = { email: USER_A.email, phoneE164: '+966500000000', userId: USER_A.id };
  ctx.state.linkResults.push(sessionLink(USER_A));
  mount(ctx.Listener, {});
  await settle();
  ctx.state.bootstraps[0].resolve(USER_A);
  await settle();
  const expected = ctx.loader.load('src/lib/postAuthGate.ts').resolvePostAuthDestination(ctx.gateInputs[0]);
  assert.deepEqual(ctx.applied, [expected], 'destination comes from the unchanged post-auth gate');
  assert.equal(ctx.gateInputs[0].pendingPhoneE164, '+966500000000');
}

// 11. A current link whose bootstrap fails still explains it and offers Sign In.
{
  alerts.length = 0;
  const ctx = setup({ initialUrl: 'mawahib://auth/callback#signup' });
  ctx.state.linkResults.push(sessionLink(USER_A));
  mount(ctx.Listener, {});
  await settle();
  ctx.state.bootstraps[0].reject(new Error('Failed to bootstrap session'));
  await settle();
  assert.equal(alerts.length, 1);
  assert.deepEqual(ctx.navigated, [['SignIn']]);
}

// 12. Signed out and back in as the same account mid-bootstrap: the newer sign-in owns navigation.
{
  alerts.length = 0;
  const ctx = setup({ initialUrl: 'mawahib://auth/callback#signup' });
  ctx.state.linkResults.push(sessionLink(USER_A));
  mount(ctx.Listener, {});
  await settle();
  ctx.slot.commitCredentialSession({ reason: 'none', setReasonNone: () => undefined });
  ctx.state.bootstraps[0].resolve(USER_A);
  await settle();
  idle(ctx);
}

// 13. A duplicate SIGNED_IN for the link's own session during bootstrap is not a newer sign-in.
{
  alerts.length = 0;
  const ctx = setup({ initialUrl: 'mawahib://auth/callback#signup' });
  ctx.state.linkResults.push(sessionLink(USER_A));
  mount(ctx.Listener, {});
  await settle();
  const before = ctx.slot.getSessionGeneration();
  ctx.slot.commitCredentialSession({ reason: 'none', setReasonNone: () => undefined, credential: tokenFor(USER_A.id) });
  assert.equal(ctx.slot.getSessionGeneration(), before, 'same credential keeps the generation');
  ctx.state.bootstraps[0].resolve(USER_A);
  await settle();
  assert.deepEqual(ctx.applied, [{ name: 'TurnOnNotifications' }]);

  // After a sign-out, the same token committing again is a new session era.
  ctx.slot.bumpSessionGeneration();
  const afterSignOut = ctx.slot.getSessionGeneration();
  ctx.slot.commitCredentialSession({ reason: 'none', setReasonNone: () => undefined, credential: tokenFor(USER_A.id) });
  assert.equal(ctx.slot.getSessionGeneration(), afterSignOut + 1);
}

// 14. A session-read failure while the link still owns the session is reported, not swallowed;
// the same failure after a sign-out stays silent.
{
  alerts.length = 0;
  const ctx = setup({ initialUrl: 'mawahib://auth/callback#signup' });
  ctx.state.linkResults.push(sessionLink(USER_A));
  mount(ctx.Listener, {});
  await settle();
  ctx.state.sessionReadError = new Error('Storage unavailable');
  ctx.state.bootstraps[0].resolve(USER_A);
  await settle();
  assert.deepEqual(ctx.applied, []);
  assert.equal(alerts.length, 1, 'the user is told');
  assert.deepEqual(ctx.navigated, [['SignIn']]);

  alerts.length = 0;
  const stale = setup({ initialUrl: 'mawahib://auth/callback#signup' });
  stale.state.linkResults.push(sessionLink(USER_A));
  mount(stale.Listener, {});
  await settle();
  signOut(stale);
  stale.state.sessionReadError = new Error('Storage unavailable');
  stale.state.bootstraps[0].resolve(USER_A);
  await settle();
  idle(stale);
}

// 15. A sign-out that keeps the generation still ends same-token dedup: recommitting the
// link's token afterwards is a new session, so the old link's follow-up is dropped.
{
  alerts.length = 0;
  const ctx = setup({ initialUrl: 'mawahib://auth/callback#signup' });
  ctx.state.linkResults.push(sessionLink(USER_A));
  mount(ctx.Listener, {});
  await settle();
  ctx.slot.forgetCommittedCredential();
  ctx.slot.commitCredentialSession({ reason: 'none', setReasonNone: () => undefined, credential: tokenFor(USER_A.id) });
  ctx.state.bootstraps[0].resolve(USER_A);
  await settle();
  idle(ctx);
}

console.log('auth-deeplink-listener-selftest ok');
