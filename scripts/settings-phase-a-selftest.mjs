/**
 * Settings Phase A: honest shell, read-only account rows, local logout.
 * Source scan only. No network and no simulator.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { assertCopy } from './i18n-selftest-helpers.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

function read(relative) {
  return fs.readFileSync(path.join(root, relative), 'utf8');
}

const settings = read('src/screens/profile/SettingsScreen.tsx');
const sidebar = read('src/components/layout/AppSidebar.tsx');
const auth = read('src/context/AuthContext.tsx');
const prompt = read('src/components/auth/LocalSignOutConfirm.tsx');
const navigator = read('src/navigation/AuthenticatedNavigator.tsx');
const types = read('src/navigation/types.ts');
const confirm = read('src/components/ui/ConfirmActionModal.tsx');

assert.match(settings, /navigate\('EditProfile'\)/);
assert.match(settings, /navigate\('Calendar'\)/);
assert.match(settings, /Constants\.expoConfig\?\.version/);
assert.match(settings, /useLocalSignOutPrompt/);
assert.match(settings, /refreshMe\(\)/);
assert.match(settings, /emailVerified/);
assert.match(settings, /phoneVerified/);
assert.match(settings, /COUNTRY_CATALOG/);
assert.match(settings, /currencyForCountry/);
assert.match(settings, /settings\.currencyNote/);
assert.match(settings, /settings\.currencyMissing/);
assert.match(settings, /t\('settings\.currency'\)/);
const shell = read('src/i18n/catalogs/shell.ts');
assert.match(shell, /Used for new jobs and services based on your profile country/);
assert.match(shell, /Existing work keeps its original currency/);
assert.match(shell, /Until then, new jobs and services use SAR/);
assert.match(shell, /'settings\.currency': 'Currency'/);
assert.match(settings, /checkmark-circle-outline/);
assert.match(settings, /alert-circle-outline/);
assert.match(settings, /colors\.success/);
assert.match(settings, /colors\.warning/);
assert.match(settings, /status: phone \? verificationState/);
assert.doesNotMatch(settings, /Email status|Phone status|Job & service currency|Direct requests/);
assert.doesNotMatch(settings, /New work/);
const hydrateApply = auth.indexOf('applyApiUser(user)');
const hydrateGuard = auth.slice(Math.max(0, hydrateApply - 700), hydrateApply);
assert.match(hydrateGuard, /isStale\(/);
// The hydrate failure handler must re-read the live session and drop a stale
// result before any branch can suspend, sign out, or clear the signed-in state.
function blockAt(source, openAt) {
  const start = source.indexOf('{', openAt);
  let depth = 0;
  for (let i = start; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error('unbalanced block');
}
const unauthorizedAt = auth.indexOf('err.status === 401');
const hydrateCatch = blockAt(auth, auth.lastIndexOf('} catch (err) {', unauthorizedAt) + 2);
assert.ok(hydrateCatch.includes('err.status === 401'), 'the 401 branch lives in the hydrate catch');
const isStaleAt = auth.lastIndexOf('const isStale = (liveToken', unauthorizedAt);
const isStaleDefinition = auth.slice(isStaleAt, auth.indexOf('});', isStaleAt));
assert.match(isStaleDefinition, /=>\s*shouldIgnoreStaleAuthResult\(\{/);
assert.match(isStaleDefinition, /requestToken: accessToken/);
assert.match(isStaleDefinition, /liveToken,/);
const liveRead = hydrateCatch.indexOf('await supabase.auth.getSession()');
const staleGuard = hydrateCatch.indexOf('if (isStale(liveToken)) {');
assert.ok(liveRead !== -1 && staleGuard > liveRead, 'stale check uses a freshly read live token');
assert.match(blockAt(hydrateCatch, staleGuard), /return null;\s*\}$/, 'a stale failure returns without acting');
for (const effect of [
  'markAccountSuspended()',
  'markDeletionProcessing()',
  "signOut('hydrate401'",
  'setIsSignedIn(false)',
  'clearAuthenticatedState()',
]) {
  const at = hydrateCatch.indexOf(effect);
  assert.ok(at > staleGuard, `${effect} only runs after the stale guard`);
}
assert.match(auth, /TOKEN_REFRESHED/);
assert.match(auth, /hydrateSessionRef\.current = next/);
const guard = await import('../src/context/authSessionGuard.ts');
const sameSession = {
  epochAtStart: 1,
  epochNow: 1,
  requestToken: 'old',
  trackedToken: 'old',
  liveToken: 'old',
};
assert.equal(guard.shouldIgnoreStaleAuthResult(sameSession), false);
assert.equal(
  guard.shouldIgnoreStaleAuthResult({ ...sameSession, epochNow: 2 }),
  true,
);
assert.equal(
  guard.shouldIgnoreStaleAuthResult({ ...sameSession, trackedToken: 'new' }),
  true,
);
assert.equal(
  guard.shouldIgnoreStaleAuthResult({ ...sameSession, liveToken: 'refreshed' }),
  true,
  'a refreshed token must not be signed out by the old request',
);
assert.doesNotMatch(settings, /normalizeCurrencyCode/);
assert.doesNotMatch(settings, /Mawahib v1\.0\.0/);
assert.doesNotMatch(settings, /Coming soon/i);
assert.doesNotMatch(settings, /ChangeLanguage|Privacy & Security|Help Center|Send Feedback/);
assert.doesNotMatch(settings, /Language/);
assert.doesNotMatch(settings, /Premium|Switch|notificationsEnabled|updateMe|method:\s*'PATCH'/);
assert.doesNotMatch(settings, /Delete Account|Deactivate|Dark Mode|Payment Methods|Forgot Password/i);
assert.doesNotMatch(
  settings,
  /navigation\.reset\(\{\s*index:\s*0,\s*routes:\s*\[\{\s*name:\s*'SignIn'\s*\}\]\s*\}\)/,
);
assert.doesNotMatch(settings, /console\.(log|debug|info)/);

assert.match(sidebar, /useLocalSignOutPrompt/);
assert.match(sidebar, /SidebarCalendarPreview/);
assert.match(sidebar, /route: 'Settings'/);
assert.match(sidebar, /action: 'logout'/);
assert.match(sidebar, /label: 'nav.language'/);
assert.match(sidebar, /action: 'language'/);
assert.match(sidebar, /LanguagePopup/);
assert.doesNotMatch(sidebar, /ChangeLanguage/);
assert.match(sidebar, /language.arabic/);
assert.match(sidebar, /nav.premium/);
assert.match(sidebar, /nav.upgrade/);
assert.match(sidebar, /handleNavigate\('Premium'\)/);
assert.doesNotMatch(sidebar, /signOut\(\)/);
assert.doesNotMatch(
  sidebar,
  /navigation\.reset\(\{\s*index:\s*0,\s*routes:\s*\[\{\s*name:\s*'SignIn'\s*\}\]\s*\}\)/,
);

const signOutBody = auth.slice(
  auth.indexOf('const signOut = useCallback'),
  auth.indexOf('const value = useMemo'),
);
assert.match(signOutBody, /supabase\.auth\.signOut\(\{\s*scope:\s*'local'\s*\}\)/);
assert.match(signOutBody, /if \(error\)/);
assert.match(auth, /authEpoch\.current \+= 1/);
const refreshBody = auth.slice(
  auth.indexOf('const refreshMe = useCallback'),
  auth.indexOf('const signInWithEmail = useCallback'),
);
assert.match(refreshBody, /const epoch = authEpoch\.current/);
assert.match(refreshBody, /if \(epoch !== authEpoch\.current\) return user/);
const epochAt = refreshBody.indexOf('const epoch = authEpoch.current');
const getMeAt = refreshBody.indexOf('authApi.getMe(accessToken)');
const applyAt = refreshBody.indexOf('applyApiUser(user)');
assert.equal(epochAt > 0 && getMeAt > epochAt && applyAt > getMeAt, true);
const mutation = read('src/lib/authSessionMutation.ts');
const errorBranch = mutation.slice(
  mutation.indexOf('const signOutError = await input.signOutLocal()'),
  mutation.indexOf('flags.localSignOutDone = true;\n    input.applyOutcome(txnId);'),
);
const failureThrow = errorBranch.lastIndexOf('throw new Error(LOGOUT_FAILURE_MESSAGE)');
const applyBeforeThrow = errorBranch.lastIndexOf('input.applyOutcome', failureThrow);
assert.equal(
  failureThrow > applyBeforeThrow && applyBeforeThrow > 0,
  true,
  'failed local sign-out throws before a later apply',
);
assert.equal(
  errorBranch.slice(failureThrow).includes('input.applyOutcome'),
  false,
  'failed local sign-out does not clear auth',
);
assert.equal(/supabase\.auth\.signOut\(\s*\)/.test(auth), false);
assert.doesNotMatch(auth, /console\.(log|debug|info)/);

assert.match(prompt, /ConfirmActionModal/);
assertCopy(prompt, 'auth.logoutBody', 'Are you sure you want to log out of this device?');
assertCopy(prompt, 'auth.logoutTitle', 'Log out?');
assert.match(prompt, /running\.current/);
assert.match(prompt, /await signOut\('logout'\)/);
const successAt = prompt.indexOf("await signOut('logout')");
const signedOutAt = prompt.indexOf('onSignedOutRef.current?.()');
const catchAt = prompt.indexOf('} catch {');
assert.equal(successAt > 0 && signedOutAt > successAt && catchAt > signedOutAt, true);
assert.doesNotMatch(prompt, /scope:\s*'global'/);

assert.match(confirm, /if \(busy\) return/);
assert.match(confirm, /loading=\{busy\}/);

assert.doesNotMatch(navigator, /ChangeLanguageScreen/);
assert.match(read('src/components/i18n/LanguagePopup.tsx'), /reloadAppAsync|retryRestart/);
assert.match(navigator, /PremiumScreen/);
assert.doesNotMatch(types, /ChangeLanguage:\s*undefined/);
assert.match(types, /Premium:\s*undefined/);
assert.match(types, /Settings:\s*undefined/);
assert.match(types, /Calendar:\s*undefined/);
assert.match(types, /EditProfile:/);

assert.equal(
  fs.existsSync(path.join(root, 'src/screens/profile/ChangeLanguageScreen.tsx')),
  false,
);
assert.equal(fs.existsSync(path.join(root, 'src/data/mock/languages.ts')), true);
assert.equal(
  fs.existsSync(path.join(root, 'src/screens/profile/PremiumScreen.tsx')),
  true,
  'Premium screen stays available from the sidebar',
);
assert.doesNotMatch(
  read('src/screens/profile/PremiumScreen.tsx'),
  /Verified badge/,
);

assert.match(read('src/utils/gregorianCivilDate.ts'), /October/);
assert.doesNotMatch(read('src/screens/profile/CalendarScreen.tsx'), /signOut|SettingsScreen/);

console.log('settings-phase-a-selftest: ok');
