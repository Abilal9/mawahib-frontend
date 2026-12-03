import type { MessageKey } from './messages';
import { t } from './runtime';

const KNOWN: Record<string, MessageKey> = {
  'Payment not found': 'pay.notFound',
  'Could not load this payment': 'pay.couldNotLoad',
  'Payment is still processing. Wait a moment, then try again.': 'pay.stillProcessing',
  'The payment was declined. Please try another method.': 'pay.declined',
  'Network problem. Check your connection and try again.': 'pay.network',
  'Only the client can pay for this job.': 'pay.clientOnly',
  'This job has already been paid.': 'pay.alreadyPaid',
  'This job has no payable amount yet.': 'pay.noAmount',
  'Enter the cardholder name': 'pay.enterName',
  'Enter the full cardholder name': 'pay.fullName',
  'Cardholder name is too long': 'pay.nameTooLong',
  'Enter the card number': 'pay.enterNumber',
  'Card number is too short': 'pay.numberShort',
  'Card number is not valid': 'pay.numberInvalid',
  'Only Visa and Mastercard are supported': 'pay.onlyVisa',
  'Use MM/YY': 'pay.useExpiry',
  'Month must be 01–12': 'pay.monthRange',
  'This card has expired': 'pay.expired',
  'Expiry year is too far ahead': 'pay.expiryFar',
  'Enter the CVV': 'pay.enterCvv',
  'CVV must be 3 or 4 digits': 'pay.cvvLength',
};

/** Translates built-in payment copy. Unknown server text stays as received. */
export function paymentCopy(message: string | null | undefined): string {
  if (!message) return '';
  const key = KNOWN[message];
  return key ? t(key) : message;
}
