import type { AppLocale } from './locale';

export type LanguagePhase = 'choices' | 'confirm' | 'restarting' | 'save-failed' | 'restart-failed';

/** Expo Go cannot keep a runtime RTL override. Development and release builds can. */
export function directionRestartSupported(executionEnvironment: string | null | undefined): boolean {
  return executionEnvironment !== 'storeClient';
}

export function languageTap(input: {
  selected: AppLocale;
  applied: AppLocale;
  phase: LanguagePhase;
}): 'ignore' | 'confirm' {
  if (input.phase !== 'choices') return 'ignore';
  if (input.selected === input.applied) return 'ignore';
  return 'confirm';
}

export function confirmTap(input: {
  action: 'cancel' | 'confirm';
  applying: boolean;
  supported: boolean;
}): 'ignore' | 'back' | 'save-and-restart' | 'unsupported' {
  if (input.applying) return 'ignore';
  if (input.action === 'cancel') return 'back';
  if (!input.supported) return 'unsupported';
  return 'save-and-restart';
}
