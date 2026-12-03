import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Button from '../ui/Button';
import MoneyAmount from '../ui/MoneyAmount';
import { colors, spacing, typography } from '../../theme';
import type { ApiPayment } from '../../services/paymentsApi';
import { t } from '../../i18n/runtime';

/** Inline success state shown on the payment screens after a succeeded payment. */
export default function PaymentResult({
  payment,
  onDone,
}: {
  payment: ApiPayment;
  onDone: () => void;
}) {
  return (
    <View style={styles.wrap}>
      <View style={styles.badge}>
        <Ionicons name="checkmark" size={40} color={colors.white} />
      </View>
      <Text style={styles.title}>{t('pay.success')}</Text>
      <MoneyAmount
        amount={Number(payment.amount)}
        currency={payment.currency}
        size={22}
        textStyle={styles.amount}
      />
      <Text style={styles.body}>
        {t('pay.inProgress')}{' '}
        {payment.invoice ? (
          <>
            {t('pay.invoiceLead')}{' '}
            <Text style={styles.invoiceNumber}>{payment.invoice.invoiceNumber}</Text>
            {' '}
            {t('pay.invoiceTail')}
          </>
        ) : (
          t('pay.invoiceSoon')
        )}
      </Text>
      <Button title={t('pay.viewRequest')} fullWidth onPress={onDone} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.screen,
    gap: spacing.md,
  },
  badge: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  title: { ...typography.h2, color: colors.text },
  amount: { ...typography.h2, color: colors.text, fontWeight: '700' },
  invoiceNumber: { writingDirection: 'ltr' },
  body: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.lg,
  },
});
