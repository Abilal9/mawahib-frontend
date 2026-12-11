/**
 * Interaction-level revision protection on the real WorkRequestDetailScreen
 * and NotificationsScreen handlers (shallow harness; see screen-harness.mjs).
 * Child components are stubs, so this proves the screens' decisions and the
 * calls they make, not native rendering or modal animation.
 */
import assert from 'node:assert/strict';
import { alerts, createLoader, find, findAll, mount, settle, textOf, typeName } from './screen-harness.mjs';

const RECIPIENT = { id: 'recipient-1', displayName: 'Rana', username: 'rana', accountType: 'talent', isVerified: false, avatarUrl: null, title: null };
const SENDER = { id: 'sender-1', displayName: 'Sami', username: 'sami', accountType: 'client', isVerified: false, avatarUrl: null, title: null };

function termsFor(amount) {
  return { title: 'Logo design', scope: 'Logo', money: { amount, currency: 'SAR' }, deadline: null, notes: '' };
}

function requestAt(revision, amount) {
  return {
    id: 'wr-1',
    source: 'direct_request',
    status: 'pending',
    title: 'Logo design',
    senderUserId: SENDER.id,
    recipientUserId: RECIPIENT.id,
    clientUserId: SENDER.id,
    providerUserId: RECIPIENT.id,
    jobListingId: null,
    jobApplicationId: null,
    jobApplicationStatus: null,
    serviceOfferingId: null,
    serviceTitle: null,
    workEngagementId: null,
    workEngagementStatus: null,
    terms: termsFor(amount),
    proposedTerms: null,
    agreedTerms: null,
    proposedByUserId: null,
    proposalComment: '',
    rejectionComment: '',
    sender: SENDER,
    recipient: RECIPIENT,
    direction: 'received',
    counterparty: SENDER,
    unread: false,
    revision,
    events: [],
    attachments: [],
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  };
}

class ConflictError extends Error {}

function setup() {
  const server = { request: requestAt(4, 500), gets: 0 };
  const calls = [];
  const successes = [];
  const listeners = {};
  let loader;
  const realFences = () => loader.load('src/lib/identityFences.ts');
  const conflict = (code = 'WORK_REQUEST_CHANGED') => {
    const { ApiError } = realFences();
    return new ApiError(409, 'This request changed.', { code });
  };
  // Like the backend, a mutation naming any revision but the current one is refused.
  const guarded = (name) => async (id, revision, ...rest) => {
    calls.push([name, id, revision, ...rest]);
    if (revision !== server.request.revision) throw conflict();
    return jobs.next(name);
  };
  const jobs = {
    acceptRequest: guarded('acceptRequest'),
    requestChanges: guarded('requestChanges'),
    next: async () => undefined,
    refresh: async () => undefined,
    refreshUnread: async () => undefined,
    getJobById: () => undefined,
  };
  const jobsProxy = new Proxy(jobs, {
    get: (target, key) => (key in target ? target[key] : async (...args) => calls.push([String(key), ...args])),
  });
  loader = createLoader({
    stubPrefixes: ['src/components/', 'src/hooks/'],
    overrides: {
      'src/context/AuthContext': { useAuth: () => ({ apiUser: { id: RECIPIENT.id } }) },
      'src/context/ProfileContext': { useMyProfile: () => ({ user: { id: RECIPIENT.id } }) },
      'src/context/UserJobsContext': { useUserJobs: () => jobsProxy },
      'src/hooks/useMarketplaceSuccess': {
        useMarketplaceSuccess: () => ({
          successVisible: false,
          successTitle: '',
          successMessage: '',
          showSuccess: (...args) => successes.push(args),
          completeSuccess: () => undefined,
        }),
      },
      'src/lib/apiClient': {
        get ApiError() {
          return realFences().ApiError;
        },
        apiRequest: async (path) => {
          throw new Error(`unexpected network call ${path}`);
        },
      },
      'src/services/marketplaceApi': { marketplaceApi: { getEngagement: async () => null } },
      'src/services/invoicesApi': { invoicesApi: { listForEngagement: async () => [] } },
      'src/services/messageService': {
        messageService: { listConversations: async () => [], findWorkConversation: () => null },
      },
    },
  });
  const api = loader.load('src/services/workRequestApi.ts');
  api.workRequestApi.get = async () => {
    server.gets += 1;
    return structuredClone(server.request);
  };
  api.workRequestApi.markViewed = async () => structuredClone(server.request);
  const navigation = {
    addListener: (event, fn) => {
      listeners[event] = fn;
      return () => undefined;
    },
    navigate: (...args) => calls.push(['navigate', ...args]),
    goBack: () => undefined,
    setOptions: () => undefined,
  };
  return { server, calls, successes, listeners, loader, jobs, navigation, conflict, ConflictError };
}

async function openScreen(ctx) {
  const Screen = ctx.loader.load('src/screens/jobs/WorkRequestDetailScreen.tsx').default;
  const view = mount(Screen, { route: { params: { requestId: 'wr-1' } }, navigation: ctx.navigation });
  await settle();
  return view;
}

const isConfirm = (el) => typeName(el) === 'ConfirmActionModal';
const confirmOf = (view) => find(view.tree, isConfirm, 'ConfirmActionModal');
const button = (view, title) => {
  return find(view.tree, (el) => typeName(el) === 'Button' && el.props.title === title, `button "${title}"`);
};
const press = async (view, title) => {
  const target = button(view, title);
  assert.equal(target.props.disabled ?? false, false, `${title} is enabled`);
  target.props.onPress();
  await settle();
};
/** Amounts handed to the terms blocks the screen renders (TermsBlock / PriceBreakdown). */
const shownAmounts = (view) =>
  findAll(view.tree, (el) => el.props?.terms?.money).map((el) => el.props.terms.money.amount);

/** Server-side change, then the screen learns about it the way it does in the app: on refocus. */
async function counterpartyChangesTerms(ctx, view, amount) {
  ctx.server.request = requestAt(ctx.server.request.revision + 1, amount);
  ctx.listeners.blur();
  ctx.listeners.focus();
  await settle();
}

const termsUpdatedAlerts = () => alerts.filter(([title]) => title === 'Terms updated').length;
const changedAlerts = () => alerts.filter(([title]) => title === 'This request changed').length;

// 1. Terms change while the acceptance confirmation is open.
{
  alerts.length = 0;
  const ctx = setup();
  const view = await openScreen(ctx);
  assert.equal(confirmOf(view).props.visible, false);
  await press(view, 'Accept');
  assert.equal(confirmOf(view).props.visible, true, 'Accept asks for confirmation first');
  const staleConfirm = confirmOf(view).props.onConfirm;
  await counterpartyChangesTerms(ctx, view, 900);
  assert.equal(confirmOf(view).props.visible, false, 'the stale confirmation closes');
  assert.equal(termsUpdatedAlerts(), 1, 'the user is told the terms changed');
  assert.equal(ctx.calls.filter(([name]) => name === 'acceptRequest').length, 0, 'closing submits nothing');
  assert.deepEqual([...new Set(shownAmounts(view))], [900], 'the screen now shows the new terms');
  // A tap already in flight on the closed dialog still names the terms it showed,
  // so the server refuses it and the user must review; the new terms are never accepted.
  staleConfirm();
  await settle();
  assert.deepEqual(
    ctx.calls.filter(([name]) => name === 'acceptRequest'),
    [['acceptRequest', 'wr-1', 4]],
  );
  assert.equal(ctx.successes.length, 0);
  assert.equal(changedAlerts(), 1);
}

// 1b. Confirming in the frame that already shows new terms, before the dialog closes.
{
  alerts.length = 0;
  const ctx = setup();
  const view = await openScreen(ctx);
  await press(view, 'Accept');
  const before = view.history.length;
  await counterpartyChangesTerms(ctx, view, 900);
  const frame = view.history
    .slice(before)
    .find((tree) => {
      const modal = find(tree, isConfirm, 'ConfirmActionModal');
      return modal.props.visible && shownAmounts({ tree }).includes(900);
    });
  assert.ok(frame, 'a frame shows the new terms with the dialog still open');
  find(frame, isConfirm, 'ConfirmActionModal').props.onConfirm();
  await settle();
  assert.equal(ctx.calls.filter(([name]) => name === 'acceptRequest').length, 0, 'terms shown for one frame are not accepted');
  assert.ok(termsUpdatedAlerts() >= 1);
  assert.equal(ctx.successes.length, 0);
}

// 2. The submitted revision is the one whose terms were displayed.
{
  alerts.length = 0;
  const ctx = setup();
  const view = await openScreen(ctx);
  assert.deepEqual([...new Set(shownAmounts(view))], [500]);
  await press(view, 'Accept');
  confirmOf(view).props.onConfirm();
  await settle();
  assert.deepEqual(
    ctx.calls.filter(([name]) => name === 'acceptRequest'),
    [['acceptRequest', 'wr-1', 4]],
  );
  assert.equal(ctx.successes.length, 1);

  const next = setup();
  const reopened = await openScreen(next);
  await counterpartyChangesTerms(next, reopened, 900);
  assert.deepEqual([...new Set(shownAmounts(reopened))], [900]);
  await press(reopened, 'Accept');
  confirmOf(reopened).props.onConfirm();
  await settle();
  assert.deepEqual(
    next.calls.filter(([name]) => name === 'acceptRequest'),
    [['acceptRequest', 'wr-1', 5]],
    'after review, acceptance carries the revision now on screen',
  );
}

// 3. A server conflict requires fresh review; nothing is resubmitted.
{
  alerts.length = 0;
  const ctx = setup();
  const view = await openScreen(ctx);
  await press(view, 'Accept');
  // The counterparty changes the terms after the dialog opened, before the server sees the tap.
  ctx.server.request = requestAt(5, 900);
  const getsBefore = ctx.server.gets;
  const onConfirm = confirmOf(view).props.onConfirm;
  onConfirm();
  onConfirm();
  await settle();
  assert.equal(ctx.calls.filter(([name]) => name === 'acceptRequest').length, 1, 'one submission per confirmation');
  assert.equal(changedAlerts(), 1, 'the conflict is explained');
  assert.equal(ctx.successes.length, 0, 'no success is shown');
  assert.ok(ctx.server.gets > getsBefore, 'the request is reloaded for review');
  assert.equal(confirmOf(view).props.visible, false, 'no confirmation reopens by itself');
  assert.deepEqual([...new Set(shownAmounts(view))], [900]);
  await settle(20);
  assert.equal(ctx.calls.filter(([name]) => name === 'acceptRequest').length, 1, 'no automatic retry');

  ctx.jobs.next = async () => {
    throw Object.assign(new (ctx.loader.load('src/lib/identityFences.ts').ApiError)(426, 'Update', { code: 'APP_UPDATE_REQUIRED' }));
  };
  await press(view, 'Accept');
  confirmOf(view).props.onConfirm();
  await settle();
  assert.equal(alerts.filter(([title]) => title === 'Update required').length, 1, 'an outdated app is told to update');
  assert.deepEqual(ctx.calls.filter(([name]) => name === 'acceptRequest').at(-1), ['acceptRequest', 'wr-1', 5]);
}

// 4. The Request Changes draft survives cancel, conflicts, and a terms change.
{
  alerts.length = 0;
  const ctx = setup();
  const view = await openScreen(ctx);
  const amountField = () => find(view.tree, (el) => typeName(el) === 'MoneyAmountField', 'amount field');
  const openChangesSheet = async () => press(view, 'Request Changes');
  await openChangesSheet();
  amountField().props.onChangeText('750');
  await settle();
  assert.equal(amountField().props.value, '750');
  await press(view, 'Send Changes');
  assert.equal(confirmOf(view).props.visible, true);
  confirmOf(view).props.onCancel();
  await settle();
  await openChangesSheet();
  assert.equal(amountField().props.value, '750', 'cancel keeps the draft');

  ctx.server.request = { ...ctx.server.request, revision: ctx.server.request.revision + 1 };
  await press(view, 'Send Changes');
  confirmOf(view).props.onConfirm();
  await settle();
  const sent = ctx.calls.filter(([name]) => name === 'requestChanges');
  assert.equal(sent.length, 1);
  assert.equal(sent[0][2], 4, 'the proposal names the revision it was drafted against');
  assert.deepEqual(sent[0][3], { money: { amount: 750, currency: 'SAR' } });
  assert.equal(changedAlerts(), 1);
  await openChangesSheet();
  assert.equal(amountField().props.value, '750', 'a conflict keeps the draft');

  await counterpartyChangesTerms(ctx, view, 900);
  assert.equal(termsUpdatedAlerts(), 1, 'an open draft sheet closes when terms change');
  await openChangesSheet();
  assert.equal(amountField().props.value, '750', 'a terms change keeps the draft');
  ctx.jobs.next = async () => undefined;
  await press(view, 'Send Changes');
  confirmOf(view).props.onConfirm();
  await settle();
  assert.equal(ctx.server.request.revision, 6);
  assert.equal(ctx.calls.filter(([name]) => name === 'requestChanges').at(-1)[2], 6, 'the resent draft targets the reviewed revision');
  assert.equal(ctx.successes.length, 1);
  assert.equal(ctx.calls.filter(([name]) => name === 'requestChanges').length, 2, 'never resent without the user');
}

// 5. Notification Accept opens the request instead of accepting it.
{
  const calls = [];
  const navigation = {
    addListener: () => () => undefined,
    navigate: (...args) => calls.push(['navigate', ...args]),
    goBack: () => undefined,
    setOptions: () => undefined,
  };
  const marked = [];
  const notifications = [
    {
      id: 'n-1',
      type: 'job_request',
      title: 'Sami sent you a work request',
      message: 'Logo design',
      time: 'now',
      read: false,
      actions: ['accept', 'reject'],
      apiType: 'work_request_event',
      deepLink: { screen: 'work_request', params: { workRequestId: 'wr-1' } },
      userJobId: 'wr-1',
    },
  ];
  const loader = createLoader({
    stubPrefixes: ['src/components/'],
    overrides: {
      'src/context/NotificationsContext': {
        useNotifications: () => ({
          notifications,
          unreadCount: 1,
          loading: false,
          failed: false,
          loadingMore: false,
          moreFailed: false,
          hasMore: false,
          refresh: async () => undefined,
          loadMore: () => undefined,
          setCategory: () => undefined,
          markRead: (id) => marked.push(id),
          markAllRead: async () => undefined,
          clearRatingPrompt: () => undefined,
          remove: () => undefined,
        }),
      },
      'src/context/UserJobsContext': {
        useUserJobs: () =>
          new Proxy(
            { jobs: [], getJobById: () => undefined, refresh: async () => undefined },
            {
              get: (target, key) =>
                key in target ? target[key] : async (...args) => calls.push([String(key), ...args]),
            },
          ),
      },
      'src/context/ProfileContext': { useMyProfile: () => ({ user: { id: RECIPIENT.id } }) },
      'src/context/ConnectionsContext': { useConnections: () => ({ refresh: async () => undefined }) },
      'src/context/AuthContext': { useAuth: () => ({ apiUser: { id: RECIPIENT.id } }) },
      'src/hooks/useMarketplaceSuccess': {
        useMarketplaceSuccess: () => ({
          successVisible: false,
          successTitle: '',
          successMessage: '',
          showSuccess: () => undefined,
          completeSuccess: () => undefined,
        }),
      },
      'src/lib/apiClient': { ApiError: class extends Error {}, apiRequest: async () => undefined },
      'src/services/messageService': {
        messageService: { listConversations: async () => [], findWorkConversation: () => null },
      },
    },
  });
  const Screen = loader.load('src/screens/home/NotificationsScreen.tsx').default;
  const view = mount(Screen, { navigation, route: { params: {} } });
  await settle();
  const list = find(view.tree, (el) => typeName(el) === 'FlatList', 'notification list');
  const rowElement = list.props.renderItem({ item: notifications[0], index: 0 });
  assert.equal(typeName(rowElement), 'NotificationItem');
  // NotificationItem is the screen's own row component; render it to reach its Accept button.
  const row = rowElement.type(rowElement.props);
  const acceptButtons = findAll(
    row,
    (el) => typeName(el) === 'TouchableOpacity' && el.props.onPress === rowElement.props.onAccept,
  );
  assert.equal(acceptButtons.length, 1, 'the row shows one Accept button');
  acceptButtons[0].props.onPress();
  await settle();
  assert.deepEqual(marked, ['n-1']);
  assert.equal(calls.some(([name]) => name === 'acceptRequest'), false, 'Accept never accepts from the inbox');
  assert.deepEqual(
    calls.filter(([name]) => name === 'navigate'),
    [['navigate', 'WorkRequestDetail', { requestId: 'wr-1' }]],
    'Accept opens the request so its terms are reviewed first',
  );
}

console.log('work-request-revision-screen-selftest ok');
