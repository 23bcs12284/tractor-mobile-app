import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { IndianRupee } from 'lucide-react-native';
import { settingsApi } from '../../api/endpoints';
import { extractApiError } from '../../api/client';
import { useTheme } from '../../context/ThemeContext';
import { ThemeMode } from '../../utils/storage';
import { AppCard } from '../../components/ui/AppCard';
import { AppInput } from '../../components/ui/AppInput';
import { AppButton } from '../../components/ui/AppButton';

function sanitizeRateInput(val: string): string | null {
  const trimmed = val.trim();
  if (!trimmed) return null;
  return trimmed;
}

function validateRateValue(label: string, val: string): string | null {
  const trimmed = val.trim();
  if (!trimmed) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed) || Number(trimmed) <= 0) {
    return `${label} must be a valid positive amount (e.g. 1200 or 1200.50).`;
  }
  return null;
}

export function SettingsScreen() {
  const { colors, mode, setMode } = useTheme();
  const queryClient = useQueryClient();

  const q = useQuery({ queryKey: ['settings'], queryFn: settingsApi.get });

  // The 4 authoritative hourly work rates (managed exclusively in Settings)
  const [rotavatorSukhaRate, setRotavatorSukhaRate] = useState('');
  const [rotavatorKadoRate, setRotavatorKadoRate] = useState('');
  const [cultivatorSukhaRate, setCultivatorSukhaRate] = useState('');
  const [cultivatorKadoRate, setCultivatorKadoRate] = useState('');

  const [businessName, setBusinessName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [village, setVillage] = useState('');
  const [district, setDistrict] = useState('');
  const [stateName, setStateName] = useState('');
  const [upiId, setUpiId] = useState('');
  const [invoiceFooterNote, setInvoiceFooterNote] = useState('');

  useEffect(() => {
    const s = q.data;
    if (!s) return;
    setRotavatorSukhaRate(s.rotavatorSukhaRate ?? '');
    setRotavatorKadoRate(s.rotavatorKadoRate ?? '');
    setCultivatorSukhaRate(s.cultivatorSukhaRate ?? '');
    setCultivatorKadoRate(s.cultivatorKadoRate ?? '');
    setBusinessName(s.businessName);
    setOwnerName(s.ownerName);
    setPhone(s.phone ?? '');
    setVillage(s.village ?? '');
    setDistrict(s.district ?? '');
    setStateName(s.state ?? '');
    setUpiId(s.upiId ?? '');
    setInvoiceFooterNote(s.invoiceFooterNote ?? '');
  }, [q.data]);

  const mutation = useMutation({
    mutationFn: () =>
      settingsApi.update({
        rotavatorSukhaRate: sanitizeRateInput(rotavatorSukhaRate),
        rotavatorKadoRate: sanitizeRateInput(rotavatorKadoRate),
        cultivatorSukhaRate: sanitizeRateInput(cultivatorSukhaRate),
        cultivatorKadoRate: sanitizeRateInput(cultivatorKadoRate),
        businessName: businessName.trim(),
        ownerName: ownerName.trim(),
        phone: phone.trim() || null,
        village: village.trim() || null,
        district: district.trim() || null,
        state: stateName.trim() || null,
        upiId: upiId.trim() || null,
        invoiceFooterNote: invoiceFooterNote.trim() || null,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['settings'] });
      Alert.alert('Saved', 'Rates and business settings updated successfully.');
    },
    onError: (err) => Alert.alert('Save Failed', extractApiError(err).message),
  });

  const handleSave = () => {
    const checks = [
      validateRateValue('Rotavator – Sukha rate', rotavatorSukhaRate),
      validateRateValue('Rotavator – Kado rate', rotavatorKadoRate),
      validateRateValue('Cultivator – Sukha rate', cultivatorSukhaRate),
      validateRateValue('Cultivator – Kado rate', cultivatorKadoRate),
    ].filter(Boolean);

    if (checks.length > 0) {
      Alert.alert('Invalid Rate', checks[0]!);
      return;
    }
    mutation.mutate();
  };

  const themes: Array<{ key: ThemeMode; label: string }> = [
    { key: 'system', label: 'System' },
    { key: 'light', label: 'Light' },
    { key: 'dark', label: 'Dark' },
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['bottom']}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
        {/* Exclusive Work Rates Section */}
        <AppCard style={{ marginBottom: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
            <IndianRupee size={18} color={colors.primary} />
            <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>
              Work Rates (₹ per Hour)
            </Text>
          </View>
          <Text style={{ fontSize: 12, color: colors.textMuted, marginBottom: 14 }}>
            Used automatically by Add Work: (Rate ÷ 60) × Minutes. All rates can only be changed
            here.
          </Text>

          <AppInput
            label="Rotavator – Sukha (₹/hr)"
            hindiHint="रोटावेटर सूखा"
            value={rotavatorSukhaRate}
            onChangeText={setRotavatorSukhaRate}
            keyboardType="decimal-pad"
            placeholder="e.g. 1200"
          />
          <AppInput
            label="Rotavator – Kado (₹/hr)"
            hindiHint="रोटावेटर कादो"
            value={rotavatorKadoRate}
            onChangeText={setRotavatorKadoRate}
            keyboardType="decimal-pad"
            placeholder="e.g. 1400"
          />
          <AppInput
            label="Cultivator – Sukha (₹/hr)"
            hindiHint="कल्टीवेटर सूखा"
            value={cultivatorSukhaRate}
            onChangeText={setCultivatorSukhaRate}
            keyboardType="decimal-pad"
            placeholder="e.g. 900"
          />
          <AppInput
            label="Cultivator – Kado (₹/hr)"
            hindiHint="कल्टीवेटर कादो"
            value={cultivatorKadoRate}
            onChangeText={setCultivatorKadoRate}
            keyboardType="decimal-pad"
            placeholder="e.g. 1100"
          />
          <AppButton
            title="Save Rates"
            loading={mutation.isPending}
            onPress={handleSave}
          />
        </AppCard>

        <AppCard style={{ marginBottom: 14 }}>
          <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 10 }}>
            App Theme
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {themes.map((t) => {
              const active = mode === t.key;
              return (
                <TouchableOpacity
                  key={t.key}
                  onPress={() => void setMode(t.key)}
                  style={{
                    flex: 1,
                    paddingVertical: 10,
                    borderRadius: 10,
                    alignItems: 'center',
                    backgroundColor: active ? colors.primary : colors.cardAlt,
                  }}
                >
                  <Text
                    style={{
                      fontWeight: '700',
                      fontSize: 13,
                      color: active ? '#FFFFFF' : colors.text,
                    }}
                  >
                    {t.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </AppCard>

        <AppCard>
          <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 12 }}>
            Business & Invoice Details
          </Text>
          <AppInput label="Business Name" value={businessName} onChangeText={setBusinessName} />
          <AppInput label="Owner Name" value={ownerName} onChangeText={setOwnerName} />
          <AppInput
            label="Business Phone"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
          />
          <AppInput label="Village / Town" value={village} onChangeText={setVillage} />
          <AppInput label="District" value={district} onChangeText={setDistrict} />
          <AppInput label="State" value={stateName} onChangeText={setStateName} />
          <AppInput
            label="UPI ID (for bills)"
            value={upiId}
            onChangeText={setUpiId}
            placeholder="name@upi"
          />
          <AppInput
            label="Invoice Footer Note"
            value={invoiceFooterNote}
            onChangeText={setInvoiceFooterNote}
            multiline
          />
          <AppButton
            title="Save Business Settings"
            loading={mutation.isPending}
            onPress={handleSave}
          />
        </AppCard>
      </ScrollView>
    </SafeAreaView>
  );
}
