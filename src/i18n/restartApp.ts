import Constants from 'expo-constants';
import { reloadAppAsync } from 'expo';
import { I18nManager } from 'react-native';
import type { AppLocale } from './locale';
import { directionRestartSupported } from './languageSwitch';
import { writeSavedLocale } from './preference';

let restarting = false;

export function canRestartForDirection(): boolean {
  return directionRestartSupported(Constants.executionEnvironment);
}

/**
 * Persists the choice, then reloads the native React host so I18nManager
 * is read again. A JavaScript-only state update does not change layout direction.
 * Does not reload when a restart is already in progress.
 */
export async function saveAndRestart(next: AppLocale): Promise<'restarted' | 'failed'> {
  if (restarting) return 'failed';
  if (!canRestartForDirection()) return 'failed';
  restarting = true;
  try {
    await writeSavedLocale(next);
    I18nManager.allowRTL(true);
    I18nManager.forceRTL(next === 'ar');
    await reloadAppAsync('language change');
    restarting = false;
    return 'restarted';
  } catch {
    restarting = false;
    return 'failed';
  }
}

/** Retries the reload after the choice is already stored. Does not write again. */
export async function retryRestart(next: AppLocale): Promise<'restarted' | 'failed'> {
  if (restarting) return 'failed';
  if (!canRestartForDirection()) return 'failed';
  restarting = true;
  try {
    I18nManager.allowRTL(true);
    I18nManager.forceRTL(next === 'ar');
    await reloadAppAsync('language change');
    restarting = false;
    return 'restarted';
  } catch {
    restarting = false;
    return 'failed';
  }
}
