/**
 * Report and notification honesty: reports go to the real POST /reports API
 * and success copy only appears once the server confirms the report.
 * Does not replace scripts/truthfulness-selftest.mjs.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { assertCopy } from './i18n-selftest-helpers.mjs';
import { readBackend } from './backend-checkout.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

register(new URL('./selftest-stub-loader.mjs', import.meta.url), {
  parentURL: import.meta.url,
  data: {
    stubs: {
      [pathToFileURL(join(root, 'src/lib/apiClient.ts')).href]: new URL(
        './stubs/apiClient.mjs',
        import.meta.url,
      ).href,
    },
  },
});

const api = await import('./stubs/apiClient.mjs');
const reports = await import('../src/lib/contentReports.ts');
const { setAppliedLocale } = await import('../src/i18n/runtime.ts');
const { ApiError } = await import('../src/lib/identityFences.ts');

const workRequest = read('src/screens/jobs/WorkRequestDetailScreen.tsx');
const postDetail = read('src/screens/home/PostDetailScreen.tsx');
const reportSheet = read('src/components/report/ContentReportSheet.tsx');
const notifications = read('src/screens/onboarding/TurnOnNotificationsScreen.tsx');
const catalog = read('src/i18n/catalogs/authFlow.ts');
const successModal = read('src/components/ui/SuccessConfirmationModal.tsx');
const schema = readBackend('prisma/schema.prisma');
const reportsController = readBackend('src/modules/reports/reports.controller.ts');

const NOTIFICATIONS_COPY =
  'notifications are not turned on from this screen yet. Updates still appear in the app’s Notifications inbox.';
const TARGET = '7b0c1c1e-4d3c-4c39-9a51-0d6f3f0a1b2c';

function between(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.ok(start !== -1 && end !== -1, `missing slice ${startMarker}`);
  return source.slice(start, end);
}

function enumValues(name) {
  const body = between(schema, `enum ${name} {`, '}');
  return body.split('\n').slice(1).map((line) => line.trim()).filter(Boolean);
}

// Client reasons and targets are values the backend DTO accepts.
const backendReasons = enumValues('ReportReason');
assert.deepEqual(reports.REPORT_REASONS.map((r) => r.id).sort(), [...backendReasons].sort());
for (const target of ['post_comment', 'work_request', 'post']) {
  assert.ok(enumValues('ReportTargetType').includes(target), target);
}
assert.match(reportsController, /@Controller\('reports'\)/);
assert.match(reportsController, /@Post\(\)\s*@HttpCode\(201\)/);

// Send guard: a reason is required; "other" needs a 10-character explanation.
assert.equal(reports.reportCanSend(null, 'long enough details'), false);
assert.equal(reports.reportCanSend('spam', ''), true);
assert.equal(reports.reportCanSend('other', ' short    '), false);
assert.equal(reports.reportCanSend('other', 'ten chars!'), true);
assert.equal(reports.reportCanSend('spam', 'x'.repeat(1001)), false);

// A confirmed report sends the trimmed payload to POST /reports.
api.setApiHandler(async () => ({}));
const sent = await reports.submitContentReport({
  targetType: 'work_request',
  targetId: TARGET,
  reason: 'scam_or_fraud',
  details: '  asked to pay off-platform  ',
});
assert.deepEqual(sent, { outcome: 'sent' });
const call = api.apiCalls.at(-1);
assert.equal(call.path, '/reports');
assert.equal(call.init.method, 'POST');
assert.deepEqual(call.init.acceptedStatuses, [200, 201]);
assert.deepEqual(JSON.parse(call.init.body), {
  targetType: 'work_request',
  targetId: TARGET,
  reason: 'scam_or_fraud',
  details: 'asked to pay off-platform',
});

await reports.submitContentReport({ targetType: 'post', targetId: TARGET, reason: 'spam', details: '   ' });
assert.equal('details' in JSON.parse(api.apiCalls.at(-1).init.body), false, 'blank details are omitted');

api.setApiHandler(async () => ({ alreadyReported: true }));
assert.deepEqual(
  await reports.submitContentReport({ targetType: 'post', targetId: TARGET, reason: 'spam', details: '' }),
  { outcome: 'already' },
);

const failures = [
  [new ApiError(404, 'gone'), 'unavailable'],
  [new ApiError(400, 'own', { code: 'REPORT_OWN_CONTENT' }), 'own'],
  [new ApiError(400, 'bad request'), 'unconfirmed'],
  [new ApiError(429, 'slow down'), 'limited'],
  [new ApiError(500, 'server'), 'unconfirmed'],
  [new TypeError('Network request failed'), 'unconfirmed'],
];
for (const [error, outcome] of failures) {
  api.setApiHandler(async () => {
    throw error;
  });
  const result = await reports.submitContentReport({
    targetType: 'post_comment',
    targetId: TARGET,
    reason: 'harassment',
    details: '',
  });
  assert.deepEqual(result, { outcome }, error.message);
  assert.equal(reports.reportResultMessage(result).confirmed, false, `${outcome} never claims success`);
}

// Only sent/already confirm; their copy resolves in both languages.
for (const locale of ['en', 'ar']) {
  setAppliedLocale(locale);
  const ok = reports.reportResultMessage({ outcome: 'sent' });
  assert.equal(ok.confirmed, true);
  assert.equal(reports.reportResultMessage({ outcome: 'already' }).confirmed, true);
  const unconfirmed = reports.reportResultMessage({ outcome: 'unconfirmed' });
  assert.notEqual(unconfirmed.title, ok.title);
  if (locale === 'ar') assert.match(ok.title + unconfirmed.message, /[\u0600-\u06FF]/);
}
setAppliedLocale('en');
assert.equal(reports.reportResultMessage({ outcome: 'sent' }).title, 'Report sent');
assert.equal(
  reports.reportResultMessage({ outcome: 'unconfirmed' }).message,
  "We couldn't confirm your report was sent. Try again.",
);
assert.equal(
  reports.reportResultMessage({ outcome: 'own' }, 'user').message,
  'You cannot report your own account.',
);

// Screens submit through the real client and keep the sheet open unless confirmed.
function assertReportSubmit(block, targetType) {
  assert.match(block, /await submitContentReport\(\{/);
  assert.ok(block.includes(`targetType${targetType ? `: '${targetType}'` : ''},`), targetType ?? 'targetType');
  assert.match(block, /if \(message\.confirmed \|\| result\.outcome === 'unavailable'/);
  const success = block.indexOf('if (message.confirmed');
  const elseBranch = block.indexOf('} else {', success);
  assert.ok(elseBranch > success, 'unconfirmed results take the notice branch');
  assert.match(block.slice(elseBranch), /setReportNotice\(message\.message\)|setNotice\(message\.message\)/);
  assert.equal(block.slice(elseBranch).includes('SuccessOpen(true)'), false);
  assert.match(block, /finally \{/);
  assert.doesNotMatch(block, /fetch\(|apiRequest/);
  for (const overclaim of ['Report Submitted', 'Our team has received', 'Successfully reported', 'Report captured']) {
    assert.equal(block.includes(overclaim), false, overclaim);
  }
}

const submitReport = between(workRequest, 'const submitReport = async () => {', 'const submitDeliveryNote');
assertReportSubmit(submitReport, 'work_request');
assert.match(submitReport, /reportCanSend\(reportReason, description\)/);
assert.match(submitReport, /reportSubmittingRef\.current\) return;|reportSubmittingRef\.current \|\| !request\) return;/);
assert.equal(submitReport.includes('setBusy'), false);
assert.equal(submitReport.includes('setReportSubmitting(true)'), true);
assert.equal(workRequest.includes("case 'report':"), true);
assertCopy(workRequest, 'shell.sendReport', 'Send Report');
assert.match(workRequest, /disabled=\{reportSubmitting \|\| !reportCanSend\(reportReason, reportText\)\}/);
assert.equal(workRequest.includes('title={successTitle}'), true);
assert.equal(
  workRequest.includes("message={uploadingAttachment ? 'Uploading file…' : 'Updating request…'}"),
  true,
);

const submitComment = between(
  postDetail,
  'const submitCommentReport = useCallback(async () => {',
  'if (loading && !post)',
);
assertReportSubmit(submitComment, 'post_comment');
assert.equal(submitComment.includes('reportBusyRef'), true);
assert.equal(submitComment.includes('postsApi'), false);
assert.match(postDetail, /<ContentReportSheet[\s\S]*?targetType="post"[\s\S]*?targetId=\{post\.id\}/);

const sheetSend = between(reportSheet, 'const send = async () => {', 'return (');
assertReportSubmit(sheetSend);
assert.match(sheetSend, /reportResultMessage\(result, targetType\)/);
assertCopy(reportSheet, 'shell.sendReport', 'Send Report');

assert.equal(notifications.includes("t('auth.stayInLoop')"), true);
assert.equal(notifications.includes("t('auth.enableNotifications')"), true);
assert.equal(notifications.includes("t('auth.maybeLater')"), true);
assert.equal(catalog.includes(NOTIFICATIONS_COPY), true);
assert.equal(notifications.includes("t('auth.beta')"), true);
assert.equal(notifications.includes('>3<'), true);
assert.equal(
  notifications.split("navigation.navigate('SignupSuccess')").length - 1,
  2,
);
assert.ok(
  notifications.indexOf("t('auth.betaBody')") <
    notifications.indexOf("t('auth.enableNotifications')"),
);
assert.equal(notifications.includes('expo-notifications'), false);
assert.equal(notifications.includes('requestPermissions'), false);
assert.equal(notifications.includes('getExpoPushTokenAsync'), false);
assert.equal(notifications.includes('__DEV__'), false);

assert.equal(successModal.includes('Report not sent'), false);
assert.equal(successModal.includes('checkmark'), true);

assert.equal(workRequest.includes('__DEV__'), false);
assert.equal(postDetail.includes('__DEV__'), false);
assert.equal(workRequest.includes('UNIMPLEMENTED YET'), false);
assert.equal(postDetail.includes('UNIMPLEMENTED YET'), false);
assert.equal(notifications.includes('UNIMPLEMENTED YET'), false);

console.log('truthfulness-placeholders-selftest: ok');
