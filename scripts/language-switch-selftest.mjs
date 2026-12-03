import assert from 'node:assert/strict';
import fs from 'node:fs';

const { languageTap, confirmTap, directionRestartSupported } = await import(
  '../src/i18n/languageSwitch.ts'
);

assert.equal(languageTap({ selected: 'en', applied: 'en', phase: 'choices' }), 'ignore');
assert.equal(languageTap({ selected: 'ar', applied: 'en', phase: 'choices' }), 'confirm');
assert.equal(languageTap({ selected: 'en', applied: 'ar', phase: 'choices' }), 'confirm');
assert.equal(languageTap({ selected: 'ar', applied: 'en', phase: 'confirm' }), 'ignore');
assert.equal(languageTap({ selected: 'ar', applied: 'en', phase: 'restarting' }), 'ignore');

assert.equal(confirmTap({ action: 'cancel', applying: false, supported: true }), 'back');
assert.equal(confirmTap({ action: 'confirm', applying: true, supported: true }), 'ignore');
assert.equal(confirmTap({ action: 'confirm', applying: false, supported: false }), 'unsupported');
assert.equal(confirmTap({ action: 'confirm', applying: false, supported: true }), 'save-and-restart');

assert.equal(directionRestartSupported('storeClient'), false);
assert.equal(directionRestartSupported('bare'), true);
assert.equal(directionRestartSupported('standalone'), true);

const provider = fs.readFileSync('src/i18n/LocaleProvider.tsx', 'utf8');
const startup = provider.slice(0, provider.indexOf('const value = useMemo'));
assert.doesNotMatch(startup, /reloadAppAsync|retryRestart|saveAndRestart/);
assert.match(fs.readFileSync('src/i18n/restartApp.ts', 'utf8'), /reloadAppAsync\('language change'\)/);
assert.match(fs.readFileSync('src/i18n/restartApp.ts', 'utf8'), /forceRTL\(next === 'ar'\)/);
assert.doesNotMatch(fs.readFileSync('src/i18n/restartApp.ts', 'utf8'), /expo-updates/);
assert.equal(fs.existsSync('src/screens/profile/ChangeLanguageScreen.tsx'), false);
assert.doesNotMatch(fs.readFileSync('src/navigation/types.ts', 'utf8'), /ChangeLanguage:/);
assert.match(fs.readFileSync('src/components/layout/AppSidebar.tsx', 'utf8'), /LanguagePopup/);
assert.match(fs.readFileSync('src/screens/profile/DeleteAccountScreen.tsx', 'utf8'), /Delete this account/);
assert.match(fs.readFileSync('src/screens/profile/DeleteAccountScreen.tsx', 'utf8'), /writingDirection: 'ltr'/);

console.log('language-switch-selftest: ok');
