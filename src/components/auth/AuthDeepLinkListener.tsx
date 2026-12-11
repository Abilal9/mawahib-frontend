import React, { useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import * as Linking from 'expo-linking';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { isAccountSuspendedFailure } from '../../lib/authFailure';
import { isAccountSuspendedError } from '../../lib/apiClient';
import { handleAuthDeepLink } from '../../lib/authDeepLink';
import { endCallbackSessionCommit } from '../../lib/authCallbackTransaction';
import { currentLinkSession, linkSessionHolds } from '../../lib/deepLinkSessionFence';
import { loadPendingSignup } from '../../lib/pendingSignup';
import { loadRecoveryState } from '../../lib/recoveryState';
import { useAuth } from '../../context/AuthContext';
import { resolvePostAuthDestination } from '../../lib/postAuthGate';
import { applyPostAuthDestination } from '../../lib/postAuthNavigation';
import { consumeProcessStart, hasConsumedProcessStart } from '../../lib/processStart';
import { t } from '../../i18n/runtime';
import { enterSignedOutAt } from '../../lib/productTree';
import type { RootStackParamList } from '../../navigation/types';

/**
 * Listens for Supabase auth redirects (legacy confirmation links / recovery / OAuth).
 * Primary signup UX is email OTP on ConfirmCode — deep links must still pass the
 * same post-auth gate and cannot bypass email verification or Nest hydrate.
 *
 * Initial URL is processed once; live `url` events still work. Auth/session
 * dependency updates must not re-run getInitialURL side effects.
 */
export default function AuthDeepLinkListener() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const {
    refreshMe,
    bootstrapSession,
    apiUser,
    signUpBasics,
    accountSuspended,
  } = useAuth();
  const handling = useRef(false);
  const initialUrlHandled = useRef(false);
  const apiUserRef = useRef(apiUser);
  const signUpBasicsRef = useRef(signUpBasics);
  const refreshMeRef = useRef(refreshMe);
  const bootstrapSessionRef = useRef(bootstrapSession);
  const navigationRef = useRef(navigation);
  const accountSuspendedRef = useRef(accountSuspended);

  apiUserRef.current = apiUser;
  signUpBasicsRef.current = signUpBasics;
  refreshMeRef.current = refreshMe;
  bootstrapSessionRef.current = bootstrapSession;
  navigationRef.current = navigation;
  accountSuspendedRef.current = accountSuspended;

  useEffect(() => {
    const run = async (url: string | null) => {
      if (!url || handling.current) return;
      if (loadRecoveryState()) return;
      if (accountSuspendedRef.current) return;
      handling.current = true;
      try {
        const result = await handleAuthDeepLink(url);
        if (result.type === 'recovery-rejected') {
          Alert.alert(t('auth.useResetCode'), t('auth.resetLinkBody'), [
              {
                text: t('auth.ok'),
                onPress: () => {
                  if (apiUserRef.current) return;
                  if (!hasConsumedProcessStart()) {
                    enterSignedOutAt({ name: 'ForgotPassword' });
                    return;
                  }
                  navigationRef.current.navigate('ForgotPassword');
                },
              },
            ],
          );
          return;
        }
        if (result.type === 'link-rejected') {
          Alert.alert(t('auth.linkNotUsed'), t('auth.linkNotUsedBody'));
          return;
        }
        if (result.type === 'stale-callback-session') {
          // The queued callback already removed only the session it wrote.
          // A session that is still stored belongs to a later operation.
          endCallbackSessionCommit();
          Alert.alert(t('auth.linkNotUsed'), t('auth.linkNotUsedBody'));
          return;
        }
        if (result.type === 'error') {
          Alert.alert(t('auth.verificationFailed'), result.message, [
            {
              text: t('auth.ok'),
              onPress: () => {
                if (!hasConsumedProcessStart()) {
                  enterSignedOutAt({ name: 'SignIn' });
                  return;
                }
                navigationRef.current.navigate('SignIn');
              },
            },
          ]);
          return;
        }
        if (result.type === 'session') {
          // Hydration finishes before React re-renders, so auth refs can lag.
          // The link's committed generation and the live session decide ownership.
          try {
            if (!(await currentLinkSession(result))) return;
            const user = apiUserRef.current
              ? await refreshMeRef.current(result.accessToken)
              : await bootstrapSessionRef.current();
            if (!user) return;
            const live = await currentLinkSession(result, user.id);
            if (!live) return;
            const pending = loadPendingSignup();
            const dest = resolvePostAuthDestination({
              flow: 'deeplink',
              apiUser: user,
              session: live,
              signUpBasics: signUpBasicsRef.current,
              pendingEmail: pending?.email,
              pendingPhoneE164: pending?.phoneE164,
              pendingUserId: pending?.userId,
            });
            consumeProcessStart();
            applyPostAuthDestination(navigationRef.current, dest);
          } catch (e) {
            if (isAccountSuspendedError(e) || isAccountSuspendedFailure(e)) {
              return;
            }
            if (!linkSessionHolds(result)) return;
            Alert.alert(
              t('auth.signedInProfileFailed'),
              e instanceof Error ? e.message : t('auth.profileKept'),
            );
            navigationRef.current.navigate('SignIn');
          }
        }
      } finally {
        handling.current = false;
      }
    };

    if (!initialUrlHandled.current) {
      initialUrlHandled.current = true;
      void Linking.getInitialURL().then((url) => run(url));
    }

    const sub = Linking.addEventListener('url', ({ url }) => {
      void run(url);
    });
    return () => sub.remove();
  }, []);

  return null;
}
