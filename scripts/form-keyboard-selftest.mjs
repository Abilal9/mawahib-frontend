/**
 * Static keyboard-handling evidence for Batch G.
 * Does not claim visual success on device.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

const helper = read('src/components/ui/FormKeyboardAvoiding.tsx');
assert.match(helper, /Platform\.OS === 'ios' \? 'padding' : undefined/);
assert.match(helper, /keyboardVerticalOffset = 0/);
assert.doesNotMatch(helper, /behavior=\{['"]height['"]\}/);

const app = JSON.parse(read('app.json'));
assert.equal(
  app.expo?.android?.softwareKeyboardLayoutMode,
  undefined,
  'Android keyboard mode stays unset (Expo default resize)',
);

const required = [
  'src/screens/profile-setup/ProfileSetupScreen.tsx',
  'src/screens/jobs/PostJobScreen.tsx',
  'src/screens/create/PostCreateScreen.tsx',
  'src/screens/home/PostDetailScreen.tsx',
  'src/screens/jobs/WorkRequestDetailScreen.tsx',
  'src/screens/profile/DeleteAccountScreen.tsx',
  'src/screens/auth/ConfirmCodeScreen.tsx',
  'src/components/ui/ConfirmActionModal.tsx',
  'src/components/report/ContentReportSheet.tsx',
  'src/components/ui/SearchableSelectModal.tsx',
];

for (const rel of required) {
  const src = read(rel);
  assert.match(src, /FormKeyboardAvoiding/, `${rel} should use FormKeyboardAvoiding`);
}

const chat = read('src/screens/messages/ChatScreen.tsx');
assert.match(chat, /KeyboardAvoidingView/);
assert.doesNotMatch(
  chat,
  /FormKeyboardAvoiding/,
  'Chat remains a deliberate exception',
);

const search = read('src/screens/search/SearchScreen.tsx');
assert.match(search, /keyboardDismissMode="on-drag"/);
assert.doesNotMatch(
  search,
  /FormKeyboardAvoiding/,
  'Search must not fight the floating tab bar with a full-screen avoiding view',
);

console.log('form-keyboard-selftest: ok');
