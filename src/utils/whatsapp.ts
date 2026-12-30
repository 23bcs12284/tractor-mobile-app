import { Alert, Linking, Share } from 'react-native';
import { Farmer, PaymentRecord } from '../types/api';
import { formatINR } from './money';
import { formatDisplayDate, getPaymentMethodLabel } from './date';

function cleanWhatsAppPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length >= 11) return digits;
  return null;
}

export function buildBalanceSummaryMessage(farmer: Farmer, businessName?: string): string {
  return [
    `Namaste ${farmer.name} ji,`,
    '',
    `Your tractor work account summary${businessName ? ` (${businessName})` : ''}:`,
    '',
    `Total work: ${formatINR(farmer.totalBilled)}`,
    `Total paid: ${formatINR(farmer.totalReceived)}`,
    `Remaining balance: ${formatINR(farmer.outstandingBalance)}`,
    '',
    'Dhanyawad / Thank you.',
  ].join('\n');
}

export function buildPaymentReceiptMessage(
  payment: PaymentRecord,
  remainingBalance?: string | null
): string {
  return [
    `Namaste ${payment.farmer.name} ji,`,
    '',
    `Payment receipt confirmation:`,
    `Receipt No: ${payment.receiptNumber}`,
    `Date: ${formatDisplayDate(payment.paymentDate)}`,
    `Amount received: ${formatINR(payment.amountReceived)}`,
    `Method: ${getPaymentMethodLabel(payment.paymentMethod)}`,
    ...(remainingBalance ? [`Remaining balance: ${formatINR(remainingBalance)}`] : []),
    '',
    'Dhanyawad / Thank you.',
  ].join('\n');
}

/**
 * Prompts the user to review the message and opens WhatsApp (or native Share Sheet).
 * Never sends messages automatically without explicit user confirmation.
 */
export function confirmAndShareMessage(options: {
  title: string;
  message: string;
  phone?: string | null;
}): void {
  const waPhone = cleanWhatsAppPhone(options.phone);

  Alert.alert(options.title, options.message, [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Share',
      onPress: () => {
        void Share.share({ message: options.message });
      },
    },
    {
      text: 'Open WhatsApp',
      onPress: async () => {
        const encoded = encodeURIComponent(options.message);
        const url = waPhone
          ? `https://wa.me/${waPhone}?text=${encoded}`
          : `whatsapp://send?text=${encoded}`;
        const supported = await Linking.canOpenURL(url);
        if (supported) {
          await Linking.openURL(url);
        } else {
          await Share.share({ message: options.message });
        }
      },
    },
  ]);
}
