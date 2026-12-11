/**
 * Interaction-level create protection on the real DirectRequestScreen and
 * RequestServiceScreen (shallow harness; see screen-harness.mjs). Child
 * components are stubs and the API is mocked, so this proves the screens'
 * decisions and the calls they make, not native rendering or the server.
 */
import assert from 'node:assert/strict';
import { alerts, createLoader, find, mount, settle, typeName } from './screen-harness.mjs';

class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.code = details?.code;
  }
}

const PICKED = { uri: 'file:///brief.pdf', fileName: 'brief.pdf', mimeType: 'application/pdf', byteSize: 10 };

/** `outcomes` is consumed per create call: an Error to throw, or a status to return. */
function setup(outcomes = []) {
  const state = { registerFails: false };
  const calls = [];
  const successes = [];
  const uploads = [];
  const registers = [];
  const create = (name) => async (payload) => {
    calls.push([name, payload]);
    await new Promise((resolve) => setImmediate(resolve));
    const next = outcomes.shift() ?? 'pending';
    if (next instanceof Error) throw next;
    return { id: 'wr-1', status: next };
  };
  const jobs = {
    createDirectRequest: create('createDirectRequest'),
    createServiceRequest: create('createServiceRequest'),
    refresh: async () => undefined,
  };
  const loader = createLoader({
    stubPrefixes: ['src/components/', 'src/hooks/'],
    overrides: {
      'src/context/UserJobsContext': {
        useUserJobs: () => jobs,
        PACKAGE_TIER_BY_NAME: { Basic: 'basic', Standard: 'standard', Premium: 'premium' },
      },
      'src/hooks/useVisitorUser': {
        useVisitorUser: () => ({ user: { id: 'r-1', name: 'Rana', defaultCurrency: 'SAR' }, loading: false }),
      },
      'src/hooks/useVisitorProfessionalProfile': {
        useVisitorProfessionalProfile: () => ({
          loading: false,
          portfolio: [],
          services: [
            {
              id: 'svc-1',
              title: 'Logo',
              description: 'Logo design',
              currency: 'SAR',
              packages: [{ name: 'Basic', price: 100, deliveryDays: 3, features: [] }],
              addons: [],
            },
          ],
        }),
      },
      'src/hooks/useMarketplaceSuccess': {
        useMarketplaceSuccess: () => ({
          successVisible: false,
          successTitle: '',
          successMessage: '',
          showSuccess: (...args) => successes.push(args),
          completeSuccess: () => undefined,
        }),
      },
      'src/lib/apiClient': { ApiError, apiRequest: async () => undefined },
      'react-native-safe-area-context': {
        useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
      },
      'src/lib/uploadMedia': {
        uploadLocalFile: async (file) => {
          uploads.push(file.fileName);
          return { mediaAssetId: `asset-${uploads.length}` };
        },
      },
      'src/services/marketplaceApi': {
        marketplaceApi: {
          addWorkRequestAttachment: async (id, body) => {
            registers.push([id, body.mediaAssetId]);
            if (state.registerFails) throw new ApiError(500, 'Server error');
            return { id: `att-${registers.length}`, ...body };
          },
        },
      },
      'src/lib/workRequestAttachmentUpload': {
        promptPickWorkRequestFile: async () => ({ file: PICKED }),
      },
    },
  });
  const listeners = {};
  const dispatched = [];
  const options = [];
  const navigation = {
    setOptions: (next) => options.push(next),
    navigate: () => undefined,
    goBack: () => undefined,
    dispatch: (action) => dispatched.push(action),
    addListener: (event, fn) => {
      listeners[event] = fn;
      return () => undefined;
    },
  };
  return { state, calls, successes, uploads, registers, loader, navigation, listeners, dispatched, options };
}


const titleField = (view) =>
  find(view.tree, (el) => typeName(el) === 'TextInput' && typeof el.props.onChangeText === 'function', 'title field');
const confirmOf = (view) => find(view.tree, (el) => typeName(el) === 'ConfirmActionModal', 'confirm');
const sendButton = (view) =>
  find(view.tree, (el) => typeName(el) === 'Button' && typeof el.props.onPress === 'function' && el.props.fullWidth, 'send');
const keysOf = (ctx) => ctx.calls.map(([, payload]) => payload.idempotencyKey);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function pressAlert(title, label) {
  const alert = alerts.find(([t]) => t === title);
  assert.ok(alert, `alert "${title}" shown`);
  const button = alert[2]?.find((b) => b.text === label);
  assert.ok(button, `alert "${title}" has "${label}"`);
  button.onPress?.();
}

async function openDirect(ctx) {
  const Screen = ctx.loader.load('src/screens/jobs/DirectRequestScreen.tsx').default;
  const view = mount(Screen, { route: { params: { userId: 'r-1' } }, navigation: ctx.navigation });
  await settle();
  titleField(view).props.onChangeText('Edit video');
  await settle();
  return view;
}

async function sendDirect(view) {
  sendButton(view).props.onPress();
  await settle();
  confirmOf(view).props.onConfirm();
  await settle(20);
}

// A double tap on the confirm button in one frame sends one request.
{
  alerts.length = 0;
  const ctx = setup();
  const view = await openDirect(ctx);
  sendButton(view).props.onPress();
  await settle();
  const onConfirm = confirmOf(view).props.onConfirm;
  onConfirm();
  onConfirm();
  await settle(20);
  assert.equal(ctx.calls.length, 1, 'one tap burst sends one request');
  assert.match(keysOf(ctx)[0], UUID, 'the request carries a v4 idempotency key');
  assert.equal(ctx.successes.length, 1);
}

// A lost response keeps the draft; Try again reuses the key and never re-sends on its own.
{
  alerts.length = 0;
  const ctx = setup([new TypeError('Network request failed')]);
  const view = await openDirect(ctx);
  await sendDirect(view);
  assert.equal(ctx.calls.length, 1, 'no automatic retry after an uncertain outcome');
  assert.equal(ctx.successes.length, 0);
  assert.equal(titleField(view).props.value, 'Edit video', 'draft kept');
  assert.deepEqual(ctx.options, [{ gestureEnabled: false }], 'swipe-back off while unconfirmed');
  pressAlert('We couldn’t confirm your request', 'Try again');
  await settle(20);
  assert.deepEqual(ctx.options.at(-1), { gestureEnabled: true }, 'swipe-back restored once confirmed');
  assert.equal(ctx.calls.length, 2);
  assert.equal(keysOf(ctx)[1], keysOf(ctx)[0], 'retry of the same submission uses the same key');
  assert.equal(ctx.successes.length, 1);
}

// A 5xx is uncertain too; changing details afterwards asks before sending a new request.
{
  alerts.length = 0;
  const ctx = setup([new ApiError(503, 'Unavailable')]);
  const view = await openDirect(ctx);
  await sendDirect(view);
  titleField(view).props.onChangeText('Edit video v2');
  await settle();
  await sendDirect(view);
  assert.equal(ctx.calls.length, 1, 'changed details after an uncertain attempt do not send silently');
  pressAlert('Send changed details?', 'Send as new request');
  await settle(20);
  assert.equal(ctx.calls.length, 2);
  assert.notEqual(keysOf(ctx)[1], keysOf(ctx)[0], 'a deliberately new request gets a new key');
  assert.equal(ctx.calls[1][1].title, 'Edit video v2');
}

// A definitive refusal keeps the key; resending the same details reuses it.
{
  alerts.length = 0;
  const ctx = setup([new ApiError(400, 'Title is too long')]);
  const view = await openDirect(ctx);
  await sendDirect(view);
  assert.ok(alerts.some(([t, m]) => t === 'Could not send request' && m === 'Title is too long'));
  await sendDirect(view);
  assert.equal(keysOf(ctx)[1], keysOf(ctx)[0]);
}

// Key reused with different details: explain, rotate, and send fresh next time.
{
  alerts.length = 0;
  const ctx = setup([new ApiError(409, 'changed', { code: 'IDEMPOTENCY_KEY_REUSED' })]);
  const view = await openDirect(ctx);
  await sendDirect(view);
  assert.ok(alerts.some(([t, m]) => t === 'Could not send request' && /changed since the last attempt/.test(m)));
  await sendDirect(view);
  assert.notEqual(keysOf(ctx)[1], keysOf(ctx)[0]);
}

// Files upload once after the create; a replay of a request that already moved on adds none.
{
  alerts.length = 0;
  const ctx = setup(['pending']);
  const view = await openDirect(ctx);
  find(view.tree, (el) => el.props?.accessibilityLabel === 'Attach file', 'attach').props.onPress();
  await settle();
  await sendDirect(view);
  assert.deepEqual(ctx.uploads, ['brief.pdf']);
  assert.deepEqual(ctx.registers, [['wr-1', 'asset-1']]);

  alerts.length = 0;
  const replay = setup([new TypeError('Network request failed'), 'accepted']);
  const view2 = await openDirect(replay);
  find(view2.tree, (el) => el.props?.accessibilityLabel === 'Attach file', 'attach').props.onPress();
  await settle();
  await sendDirect(view2);
  pressAlert('We couldn’t confirm your request', 'Try again');
  await settle(20);
  assert.deepEqual(replay.uploads, [], 'no upload onto a request that is no longer pending');
  assert.ok(
    alerts.some(([t, m]) => t === 'Some files were not attached' && m === 'Your request was sent, but it is no longer pending, so these files were not added: brief.pdf.'),
    'closed-request reason reaches the user, with no promise to add later',
  );

  alerts.length = 0;
  const failing = setup(['pending']);
  failing.state.registerFails = true;
  const view3 = await openDirect(failing);
  find(view3.tree, (el) => el.props?.accessibilityLabel === 'Attach file', 'attach').props.onPress();
  await settle();
  await sendDirect(view3);
  assert.ok(alerts.some(([t, m]) => t === 'Some files were not attached' && /could not be attached: brief\.pdf\. You can add them from the request while it is still pending\./.test(m)));
}

// Leaving with an unconfirmed attempt warns first; a confirmed or untouched form leaves freely.
{
  alerts.length = 0;
  const ctx = setup([new TypeError('Network request failed')]);
  const view = await openDirect(ctx);
  let prevented = 0;
  const leave = () => ctx.listeners.beforeRemove({ preventDefault: () => (prevented += 1), data: { action: { type: 'GO_BACK' } } });
  leave();
  assert.equal(prevented, 0, 'nothing uncertain: no warning');
  await sendDirect(view);
  assert.ok(!alerts.some(([, , buttons]) => buttons?.some((b) => /Check sent/.test(b.text))), 'no draft-discarding navigation offered');
  leave();
  assert.equal(prevented, 1);
  pressAlert('Leave without confirming?', 'Leave');
  assert.deepEqual(ctx.dispatched, [{ type: 'GO_BACK' }]);
}

// Service request: one request per tap burst, and an uncertain retry reuses the key.
{
  alerts.length = 0;
  const ctx = setup([new TypeError('Network request failed')]);
  const Screen = ctx.loader.load('src/screens/profile/RequestServiceScreen.tsx').default;
  const view = mount(Screen, {
    route: { params: { userId: 'r-1', serviceId: 'svc-1', packageName: 'Basic' } },
    navigation: ctx.navigation,
  });
  await settle();
  const onConfirm = confirmOf(view).props.onConfirm;
  onConfirm();
  onConfirm();
  await settle(20);
  assert.equal(ctx.calls.length, 1, 'service: one tap burst sends one request');
  assert.equal(ctx.calls[0][0], 'createServiceRequest');
  assert.match(keysOf(ctx)[0], UUID);
  pressAlert('We couldn’t confirm your request', 'Try again');
  await settle(20);
  assert.equal(ctx.calls.length, 2);
  assert.equal(keysOf(ctx)[1], keysOf(ctx)[0], 'service: retry uses the same key');
  assert.equal(ctx.successes.length, 1);
}

// Without crypto.randomUUID (Hermes), keys are still v4 UUIDs the server accepts.
{
  const { createUuid } = setup().loader.load('src/lib/clientId.ts');
  const real = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  try {
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
    const keys = new Set(Array.from({ length: 50 }, () => createUuid()));
    assert.equal(keys.size, 50);
    for (const key of keys) assert.match(key, UUID);
  } finally {
    Object.defineProperty(globalThis, 'crypto', real);
  }
}

console.log('work-request-create-screen-selftest ok');
