import type {
  NavigationAction,
  NavigationState,
  Router,
} from '@react-navigation/routers';

/**
 * Guest and signed-in products are separate stack navigators in one container.
 * Both would otherwise be `type: 'stack'` with `stale: false`, so the signed-in
 * stack adopts the guest history. That history can contain `ServiceDetail` and
 * never contains `MainTabs`, which makes a later reset to MainTabs + ServiceDetail
 * unhandled. A per-account type makes the container discard that foreign state.
 */
export function authenticatedStackType(userId: string): string {
  return `authenticated-stack:${userId}`;
}

export function authenticatedStackAcceptsState(
  stateType: string | undefined,
  userId: string,
): boolean {
  return stateType === undefined || stateType === authenticatedStackType(userId);
}

function withStackType<T>(state: T, type: string): T {
  if (state == null || typeof state !== 'object') return state;
  if ('type' in state && state.type === type) return state;
  return { ...state, type } as T;
}

export function createAuthenticatedStackRouter(userId: string) {
  const type = authenticatedStackType(userId);
  return function authenticatedStackRouter<
    State extends NavigationState,
    Action extends NavigationAction,
  >(original: Router<State, Action>): Partial<Router<State, Action>> {
    return {
      type,
      getInitialState(options) {
        return withStackType(original.getInitialState(options), type);
      },
      getRehydratedState(partialState, options) {
        return withStackType(
          original.getRehydratedState(partialState, options),
          type,
        );
      },
      getStateForRouteNamesChange(state, options) {
        return withStackType(
          original.getStateForRouteNamesChange(state, options),
          type,
        );
      },
      getStateForRouteFocus(state, key) {
        return withStackType(original.getStateForRouteFocus(state, key), type);
      },
      getStateForAction(state, action, options) {
        return withStackType(
          original.getStateForAction(state, action, options),
          type,
        );
      },
    };
  };
}
