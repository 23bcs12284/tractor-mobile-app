import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  Text,
  TouchableOpacity,
  Vibration,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { AlertTriangle, Clock, Mic, Search, Settings, User, X } from 'lucide-react-native';
import { farmersApi, settingsApi, workApi } from '../../api/endpoints';
import { extractApiError } from '../../api/client';
import { useTheme } from '../../context/ThemeContext';
import { useSync } from '../../context/SyncContext';
import { useNetwork } from '../../context/NetworkContext';
import {
  MatchedFarmerCandidate,
  OFFLINE_VOICE_MESSAGE,
  VoiceInterpretationResult,
} from '../../services/voiceService';
import { VoiceAssistantModal } from '../../components/voice/VoiceAssistantModal';
import { getTodayISO } from '../../utils/date';
import {
  calculateWorkAmount,
  formatINR,
  formatMinutesFriendly,
  generateIdempotencyKey,
  resolveConfiguredRate,
  SimplifiedLandCondition,
  SimplifiedWorkType,
  toDec,
} from '../../utils/money';
import {
  CachedFrequentFarmer,
  getFrequentFarmers,
  getSmartWorkDefaults,
  saveSmartWorkDefaults,
} from '../../utils/storage';
import { AppCard } from '../../components/ui/AppCard';
import { AppInput } from '../../components/ui/AppInput';
import { AppButton } from '../../components/ui/AppButton';
import { OfflineBanner } from '../../components/ui/OfflineBanner';
import { RootStackParamList } from '../../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const WORK_TYPE_OPTIONS: Array<{ value: SimplifiedWorkType; label: string; hindi: string }> = [
  { value: 'Rotavator', label: 'Rotavator', hindi: 'रोटावेटर' },
  { value: 'Cultivator', label: 'Cultivator', hindi: 'कल्टीवेटर' },
];

const FIELD_CONDITION_OPTIONS: Array<{
  value: SimplifiedLandCondition;
  label: string;
  sublabel: string;
}> = [
  { value: 'SUKHA', label: 'Sukha', sublabel: 'Dry land (सूखा)' },
  { value: 'KADHO', label: 'Kado', sublabel: 'Wet/Muddy (कादो)' },
];

export function AddEditWorkScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteProp<RootStackParamList, 'AddEditWork'>>();
  const { colors } = useTheme();
  const { refreshCounts } = useSync();
  const { isOffline } = useNetwork();
  const queryClient = useQueryClient();

  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [voicePreview, setVoicePreview] = useState<VoiceInterpretationResult | null>(null);
  const [uncertainFields, setUncertainFields] = useState<string[]>([]);
  const [farmerCandidates, setFarmerCandidates] = useState<MatchedFarmerCandidate[]>([]);

  const editingWorkId = route.params?.workId;
  const isEditing = Boolean(editingWorkId);

  const [selectedFarmerId, setSelectedFarmerId] = useState(route.params?.farmerId ?? '');
  const [selectedFarmerName, setSelectedFarmerName] = useState(route.params?.farmerName ?? '');
  const [workType, setWorkType] = useState<SimplifiedWorkType>('Rotavator');
  const [fieldCondition, setFieldCondition] = useState<SimplifiedLandCondition>('SUKHA');
  const [workingMinutesText, setWorkingMinutesText] = useState('');
  const [workDate, setWorkDate] = useState(getTodayISO());
  const [mutationId, setMutationId] = useState(() => generateIdempotencyKey('work'));

  // Farmer selector modal
  const [farmerPickerOpen, setFarmerPickerOpen] = useState(false);
  const [farmerQuery, setFarmerQuery] = useState('');
  const [frequentFarmers, setFrequentFarmers] = useState<CachedFrequentFarmer[]>([]);

  // Fetch the 4 configured rates exclusively from Settings
  const settingsQ = useQuery({
    queryKey: ['settings'],
    queryFn: settingsApi.get,
  });

  const existingWorkQ = useQuery({
    queryKey: ['work-detail', editingWorkId],
    queryFn: () => workApi.getById(editingWorkId!),
    enabled: isEditing,
  });

  const pickerSearchQ = useQuery({
    queryKey: ['inline-farmer-search', farmerQuery],
    queryFn: () => farmersApi.search({ q: farmerQuery.trim(), limit: 25 }),
    enabled: farmerPickerOpen,
  });

  // Sync params if navigated from FarmerProfile / FarmerSearch
  useEffect(() => {
    if (route.params?.farmerId) {
      setSelectedFarmerId(route.params.farmerId);
      setSelectedFarmerName(route.params.farmerName ?? '');
    }
  }, [route.params?.farmerId, route.params?.farmerName]);

  // Load smart defaults & frequent farmers
  useEffect(() => {
    if (isEditing) return;
    void getFrequentFarmers().then(setFrequentFarmers);
    void getSmartWorkDefaults().then((defs) => {
      if (defs.lastWorkTypeName === 'Rotavator' || defs.lastWorkTypeName === 'Cultivator') {
        setWorkType(defs.lastWorkTypeName);
      }
      if (defs.lastLandCondition === 'SUKHA' || defs.lastLandCondition === 'KADHO') {
        setFieldCondition(defs.lastLandCondition);
      }
    });
  }, [isEditing]);

  // Populate fields when editing existing work entry
  useEffect(() => {
    const w = existingWorkQ.data;
    if (!w) return;
    setSelectedFarmerId(w.farmerId);
    setSelectedFarmerName(w.farmerName);
    setWorkDate(w.workDate);
    if (w.workTypeName.toLowerCase() === 'cultivator') {
      setWorkType('Cultivator');
    } else {
      setWorkType('Rotavator');
    }
    if (w.landCondition === 'KADHO') {
      setFieldCondition('KADHO');
    } else {
      setFieldCondition('SUKHA');
    }
    setWorkingMinutesText(String(w.durationMinutes));
  }, [existingWorkQ.data]);

  // Resolve configured rate & calculate total automatically using decimal.js:
  // Total Amount = (Selected Work Rate ÷ 60) × Total Working Minutes
  const { rate: configuredRate, label: rateComboLabel } = useMemo(
    () => resolveConfiguredRate(settingsQ.data, workType, fieldCondition),
    [settingsQ.data, workType, fieldCondition]
  );

  const parsedMinutes = useMemo(() => {
    const clean = workingMinutesText.trim();
    if (!/^\d+$/.test(clean)) return 0;
    return Number(clean);
  }, [workingMinutesText]);

  const calculatedAmount = useMemo(() => {
    if (!configuredRate || parsedMinutes <= 0) return '0.00';
    return calculateWorkAmount(configuredRate, parsedMinutes);
  }, [configuredRate, parsedMinutes]);

  const isRateMissing = !settingsQ.isLoading && !settingsQ.isError && !configuredRate;

  const saveWorkMutation = useMutation({
    mutationFn: async () => {
      // Rate & amountCharged are intentionally NOT sent as manual overrides.
      // Backend fetches the authoritative rate from Settings and recalculates total.
      const payload = {
        farmerId: selectedFarmerId,
        workDate,
        workTypeName: workType,
        landCondition: fieldCondition,
        durationMinutes: parsedMinutes,
        ...(!isEditing ? { clientMutationId: mutationId } : {}),
      };

      return isEditing
        ? workApi.update(editingWorkId!, payload)
        : workApi.create(payload);
    },
    onSuccess: async (saved) => {
      Vibration.vibrate(40);
      await saveSmartWorkDefaults({
        lastWorkTypeId: saved.workTypeId,
        lastWorkTypeName: saved.workTypeName,
        lastLandCondition: saved.landCondition,
      });

      void refreshCounts();
      void queryClient.invalidateQueries({ queryKey: ['work'] });
      void queryClient.invalidateQueries({ queryKey: ['work-history'] });
      void queryClient.invalidateQueries({ queryKey: ['work-detail', saved.id] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-recent-work'] });
      void queryClient.invalidateQueries({ queryKey: ['farmers'] });
      void queryClient.invalidateQueries({ queryKey: ['farmer', saved.farmerId] });
      void queryClient.invalidateQueries({ queryKey: ['farmer-work', saved.farmerId] });

      setVoicePreview(null);
      setUncertainFields([]);
      setFarmerCandidates([]);

      Alert.alert(
        isEditing ? 'Work Updated' : 'Work Saved',
        `${saved.farmerName}\n${saved.workTypeName} (${saved.landCondition === 'SUKHA' ? 'Sukha' : 'Kado'}) • ${saved.durationMinutes} min\nTotal: ${formatINR(saved.amountCharged)}`,
        [
          {
            text: 'View Details',
            onPress: () => navigation.navigate('WorkDetail', { workId: saved.id }),
          },
          ...(!isEditing
            ? [
                {
                  text: 'Add Another',
                  onPress: () => {
                    setWorkingMinutesText('');
                    setMutationId(generateIdempotencyKey('work'));
                  },
                },
              ]
            : []),
        ]
      );
    },
    onError: (err) => {
      Alert.alert('Could Not Save Work', extractApiError(err).message);
    },
  });

  const handleVoiceResult = (res: VoiceInterpretationResult) => {
    setVoicePreview(res);
    setUncertainFields(res.uncertainFields ?? []);

    const matches = res.extracted.matchedFarmers ?? [];
    if (matches.length === 1) {
      setSelectedFarmerId(matches[0].id);
      setSelectedFarmerName(matches[0].name);
      setFarmerCandidates([]);
    } else if (matches.length > 1) {
      setSelectedFarmerId('');
      setSelectedFarmerName('');
      setFarmerCandidates(matches);
    } else {
      setFarmerCandidates([]);
    }

    if (res.extracted.workTypeName === 'Rotavator' || res.extracted.workTypeName === 'Cultivator') {
      setWorkType(res.extracted.workTypeName);
    }
    if (res.extracted.landCondition === 'SUKHA' || res.extracted.landCondition === 'KADHO') {
      setFieldCondition(res.extracted.landCondition);
    }
    if (res.extracted.durationMinutes && res.extracted.durationMinutes > 0) {
      setWorkingMinutesText(String(res.extracted.durationMinutes));
    }
    if (res.extracted.workDate && /^\d{4}-\d{2}-\d{2}$/.test(res.extracted.workDate)) {
      setWorkDate(res.extracted.workDate);
    }
  };

  const handleDiscardVoice = () => {
    setVoicePreview(null);
    setUncertainFields([]);
    setFarmerCandidates([]);
    setWorkingMinutesText('');
  };

  const handleSubmit = () => {
    if (!selectedFarmerId) {
      Alert.alert('Farmer Required', 'Please select a farmer from the registered farmer list.');
      return;
    }
    if (settingsQ.isLoading) {
      Alert.alert('Please Wait', 'Loading configured rates from Settings...');
      return;
    }
    if (settingsQ.isError) {
      Alert.alert(
        'Could Not Load Rates',
        `Unable to fetch rates from Settings: ${extractApiError(settingsQ.error).message}`
      );
      return;
    }
    if (!configuredRate) {
      Alert.alert(
        'Rate Not Configured',
        `The hourly rate for ${rateComboLabel} is not set in Settings.\n\nPlease configure all four rates in Settings first.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open Settings', onPress: () => navigation.navigate('Settings') },
        ]
      );
      return;
    }
    if (!/^\d+$/.test(workingMinutesText.trim()) || parsedMinutes <= 0) {
      Alert.alert('Duration Required', 'Please enter working duration in minutes (greater than 0).');
      return;
    }
    if (toDec(calculatedAmount).lessThanOrEqualTo(0)) {
      Alert.alert('Invalid Calculation', 'Calculated total amount must be greater than zero.');
      return;
    }

    saveWorkMutation.mutate();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <OfflineBanner />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text, marginBottom: 4 }}>
            {isEditing ? 'Edit Work Entry' : 'Add Work (काम दर्ज करें)'}
          </Text>
          <Text style={{ fontSize: 13, color: colors.textMuted, marginBottom: 12 }}>
            Price is calculated automatically using rates configured in Settings.
          </Text>

          {/* Voice Assistant Trigger */}
          <TouchableOpacity
            onPress={() => {
              if (isOffline) {
                Alert.alert('Voice Unavailable Offline', OFFLINE_VOICE_MESSAGE);
                return;
              }
              setVoiceModalOpen(true);
            }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              paddingVertical: 12,
              paddingHorizontal: 14,
              borderRadius: 12,
              marginBottom: 12,
              backgroundColor: isOffline ? colors.cardAlt : colors.primarySoft,
              borderWidth: 1,
              borderColor: isOffline ? colors.border : colors.primary,
            }}
          >
            <Mic size={18} color={isOffline ? colors.textMuted : colors.primary} />
            <Text
              style={{
                fontSize: 13,
                fontWeight: '700',
                color: isOffline ? colors.textMuted : colors.primary,
              }}
            >
              {isOffline
                ? 'Offline — Voice unavailable (Enter manually)'
                : 'Speak Work Entry (Hindi / Hinglish / English)'}
            </Text>
          </TouchableOpacity>

          {/* Voice Interpretation Review Card (User MUST Confirm Before Saving) */}
          {voicePreview ? (
            <AppCard tone="amber" style={{ marginBottom: 12 }}>
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 6,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: '800', color: colors.amber }}>
                  VOICE REVIEW ({voicePreview.detectedLanguage.toUpperCase()})
                </Text>
                <TouchableOpacity
                  onPress={handleDiscardVoice}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                >
                  <X size={14} color={colors.danger} />
                  <Text style={{ fontSize: 12, fontWeight: '700', color: colors.danger }}>
                    Discard
                  </Text>
                </TouchableOpacity>
              </View>
              <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>
                {voicePreview.englishText}
              </Text>
              <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 3 }}>
                Heard: "{voicePreview.originalText}"
              </Text>
              {voicePreview.warnings.map((w, i) => (
                <Text key={i} style={{ fontSize: 11, color: colors.danger, marginTop: 4, fontWeight: '600' }}>
                  • {w}
                </Text>
              ))}
              {farmerCandidates.length > 1 ? (
                <View style={{ marginTop: 10 }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: colors.text, marginBottom: 6 }}>
                    Multiple farmers matched — select the correct one:
                  </Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {farmerCandidates.map((fc) => (
                      <TouchableOpacity
                        key={fc.id}
                        onPress={() => {
                          setSelectedFarmerId(fc.id);
                          setSelectedFarmerName(fc.name);
                          setFarmerCandidates([]);
                          setUncertainFields((prev) => prev.filter((f) => f !== 'farmer'));
                        }}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 7,
                          borderRadius: 8,
                          backgroundColor: colors.card,
                          borderWidth: 1,
                          borderColor: colors.primary,
                        }}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '700', color: colors.primary }}>
                          {fc.name}
                          {fc.village ? ` (${fc.village})` : ''}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              ) : null}
            </AppCard>
          ) : null}

          <AppCard style={{ marginBottom: 14 }}>
            {/* 1. Farmer Name */}
            <Text
              style={{
                fontSize: 13,
                fontWeight: '700',
                color: colors.textSecondary,
                marginBottom: 6,
              }}
            >
              1. Farmer Name (किसान) *
            </Text>
            <TouchableOpacity
              onPress={() => setFarmerPickerOpen(true)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: colors.inputBg,
                borderColor: uncertainFields.includes('farmer') ? colors.amber : colors.border,
                borderWidth: uncertainFields.includes('farmer') ? 2 : 1,
                borderRadius: 12,
                paddingHorizontal: 12,
                paddingVertical: 14,
                marginBottom: 10,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                <User size={18} color={selectedFarmerId ? colors.primary : colors.textMuted} />
                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: 15,
                    fontWeight: selectedFarmerId ? '700' : '400',
                    color: selectedFarmerId ? colors.text : colors.textMuted,
                  }}
                >
                  {selectedFarmerName || 'Select registered farmer'}
                </Text>
              </View>
              <Search size={17} color={colors.primary} />
            </TouchableOpacity>

            {/* Quick Frequent Farmers */}
            {!selectedFarmerId && frequentFarmers.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6, marginBottom: 14 }}
              >
                {frequentFarmers.map((ff) => (
                  <TouchableOpacity
                    key={ff.id}
                    onPress={() => {
                      setSelectedFarmerId(ff.id);
                      setSelectedFarmerName(ff.name);
                    }}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: 999,
                      backgroundColor: colors.cardAlt,
                      borderWidth: 1,
                      borderColor: colors.border,
                    }}
                  >
                    <Text style={{ fontSize: 12, color: colors.textSecondary, fontWeight: '600' }}>
                      {ff.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            ) : null}

            {/* 2. Work Type (Rotavator / Cultivator) */}
            <Text
              style={{
                fontSize: 13,
                fontWeight: '700',
                color: colors.textSecondary,
                marginTop: 6,
                marginBottom: 8,
              }}
            >
              2. Work Type (कार्य प्रकार) *
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 16 }}>
              {WORK_TYPE_OPTIONS.map((opt) => {
                const active = workType === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    onPress={() => setWorkType(opt.value)}
                    style={{
                      flex: 1,
                      paddingVertical: 14,
                      borderRadius: 12,
                      alignItems: 'center',
                      backgroundColor: active ? colors.primary : colors.cardAlt,
                      borderWidth: 1.5,
                      borderColor: active ? colors.primary : colors.border,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 15,
                        fontWeight: '800',
                        color: active ? '#FFFFFF' : colors.text,
                      }}
                    >
                      {opt.label}
                    </Text>
                    <Text
                      style={{
                        fontSize: 11,
                        marginTop: 2,
                        color: active ? '#DCFCE7' : colors.textMuted,
                      }}
                    >
                      {opt.hindi}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* 3. Field Condition (Sukha / Kado) */}
            <Text
              style={{
                fontSize: 13,
                fontWeight: '700',
                color: colors.textSecondary,
                marginBottom: 8,
              }}
            >
              3. Field Condition (ज़मीन की स्थिति) *
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 16 }}>
              {FIELD_CONDITION_OPTIONS.map((opt) => {
                const active = fieldCondition === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    onPress={() => setFieldCondition(opt.value)}
                    style={{
                      flex: 1,
                      paddingVertical: 14,
                      borderRadius: 12,
                      alignItems: 'center',
                      backgroundColor: active ? colors.amber : colors.cardAlt,
                      borderWidth: 1.5,
                      borderColor: active ? colors.amber : colors.border,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 15,
                        fontWeight: '800',
                        color: active ? '#FFFFFF' : colors.text,
                      }}
                    >
                      {opt.label}
                    </Text>
                    <Text
                      style={{
                        fontSize: 11,
                        marginTop: 2,
                        color: active ? '#FEF3C7' : colors.textMuted,
                      }}
                    >
                      {opt.sublabel}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* 4. Working Duration (Minutes) */}
            <AppInput
              label="4. Working Duration (Minutes) *"
              hindiHint="कुल मिनट"
              value={workingMinutesText}
              onChangeText={(txt) => setWorkingMinutesText(txt.replace(/[^\d]/g, ''))}
              keyboardType="number-pad"
              placeholder="e.g. 90"
              leftIcon={<Clock size={18} color={colors.textMuted} />}
              style={{ fontSize: 18, fontWeight: '700' }}
              containerStyle={{ marginBottom: 6 }}
            />
            {parsedMinutes > 0 ? (
              <Text style={{ fontSize: 12, color: colors.textMuted, marginBottom: 8 }}>
                Duration: {parsedMinutes} min ({formatMinutesFriendly(parsedMinutes)})
              </Text>
            ) : null}
          </AppCard>

          {/* Automatic Read-Only Price Calculation Card */}
          {settingsQ.isLoading ? (
            <AppCard style={{ marginBottom: 14, alignItems: 'center', paddingVertical: 20 }}>
              <ActivityIndicator color={colors.primary} />
              <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 6 }}>
                Loading rate from Settings...
              </Text>
            </AppCard>
          ) : settingsQ.isError ? (
            <AppCard tone="danger" style={{ marginBottom: 14 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <AlertTriangle size={18} color={colors.danger} />
                <Text style={{ fontSize: 14, fontWeight: '700', color: colors.danger, flex: 1 }}>
                  Could not load rates from Settings
                </Text>
              </View>
              <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 4 }}>
                {extractApiError(settingsQ.error).message}
              </Text>
              <AppButton
                title="Retry"
                variant="outline"
                size="sm"
                onPress={() => void settingsQ.refetch()}
                style={{ marginTop: 10 }}
              />
            </AppCard>
          ) : isRateMissing ? (
            <AppCard tone="danger" style={{ marginBottom: 14 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <AlertTriangle size={18} color={colors.danger} />
                <Text style={{ fontSize: 14, fontWeight: '800', color: colors.danger, flex: 1 }}>
                  Rate Not Set in Settings
                </Text>
              </View>
              <Text style={{ fontSize: 13, color: colors.textSecondary, marginTop: 6 }}>
                Please configure the hourly rate for{' '}
                <Text style={{ fontWeight: '700' }}>{rateComboLabel}</Text> in Settings before
                saving this work entry.
              </Text>
              <AppButton
                title="Go to Settings"
                variant="outline"
                size="sm"
                icon={<Settings size={14} color={colors.primary} />}
                onPress={() => navigation.navigate('Settings')}
                style={{ marginTop: 12 }}
              />
            </AppCard>
          ) : (
            <AppCard tone="primary" style={{ marginBottom: 14 }}>
              <Text style={{ fontSize: 11, fontWeight: '800', color: colors.primary, marginBottom: 8 }}>
                AUTOMATIC PRICE CALCULATION (READ-ONLY)
              </Text>

              <SummaryRow label="Work & Condition" value={rateComboLabel} colors={colors} />
              <SummaryRow
                label="Configured Rate (from Settings)"
                value={`${formatINR(configuredRate)} / hr`}
                colors={colors}
              />
              <SummaryRow
                label="Working Duration"
                value={parsedMinutes > 0 ? `${parsedMinutes} min` : '—'}
                colors={colors}
              />

              <View
                style={{
                  marginTop: 10,
                  paddingTop: 10,
                  borderTopWidth: 1,
                  borderTopColor: colors.border,
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <View>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>
                    Total Amount
                  </Text>
                  <Text style={{ fontSize: 10, color: colors.textMuted }}>
                    (Rate ÷ 60) × Minutes
                  </Text>
                </View>
                <Text style={{ fontSize: 28, fontWeight: '800', color: colors.primary }}>
                  {formatINR(calculatedAmount)}
                </Text>
              </View>
            </AppCard>
          )}

          <AppButton
            title={
              voicePreview
                ? 'Confirm & Save'
                : isEditing
                  ? 'Update Work Entry'
                  : 'Save Work Entry'
            }
            size="lg"
            loading={saveWorkMutation.isPending}
            disabled={isRateMissing || settingsQ.isLoading || settingsQ.isError}
            onPress={handleSubmit}
          />
          {voicePreview ? (
            <AppButton
              title="Discard Voice Entry"
              variant="secondary"
              size="sm"
              onPress={handleDiscardVoice}
              style={{ marginTop: 10 }}
            />
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>

      <VoiceAssistantModal
        visible={voiceModalOpen}
        mode="work"
        title="Speak Work Entry"
        exampleText="Ramesh ke khet mein rotavator se sukha jutai 30 minute kiya."
        onClose={() => setVoiceModalOpen(false)}
        onResult={handleVoiceResult}
      />

      {/* Registered Farmer Picker Modal */}
      <Modal visible={farmerPickerOpen} animationType="slide">
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: 16,
              borderBottomWidth: 1,
              borderBottomColor: colors.border,
              backgroundColor: colors.card,
            }}
          >
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>
              Select Registered Farmer
            </Text>
            <TouchableOpacity onPress={() => setFarmerPickerOpen(false)}>
              <Text style={{ color: colors.primary, fontWeight: '700' }}>Close</Text>
            </TouchableOpacity>
          </View>

          <View style={{ padding: 16, paddingBottom: 8 }}>
            <AppInput
              value={farmerQuery}
              onChangeText={setFarmerQuery}
              placeholder="Search name, phone, or village..."
              leftIcon={<Search size={18} color={colors.primary} />}
              containerStyle={{ marginBottom: 4 }}
            />
          </View>

          <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}>
            {pickerSearchQ.isLoading ? (
              <ActivityIndicator style={{ marginTop: 20 }} color={colors.primary} />
            ) : (pickerSearchQ.data?.data ?? []).length === 0 ? (
              <Text style={{ textAlign: 'center', color: colors.textMuted, marginTop: 24 }}>
                No matching farmers found.
              </Text>
            ) : (
              (pickerSearchQ.data?.data ?? []).map((f) => (
                <TouchableOpacity
                  key={f.id}
                  onPress={() => {
                    setSelectedFarmerId(f.id);
                    setSelectedFarmerName(f.name);
                    setFarmerPickerOpen(false);
                  }}
                  style={{
                    paddingVertical: 14,
                    borderBottomWidth: 1,
                    borderBottomColor: colors.border,
                  }}
                >
                  <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>
                    {f.name}
                  </Text>
                  <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
                    {f.farmerCode} {f.phone ? `• ${f.phone}` : ''} {f.village ? `• ${f.village}` : ''}
                  </Text>
                </TouchableOpacity>
              ))
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

function SummaryRow({
  label,
  value,
  colors,
}: {
  label: string;
  value: string;
  colors: { textSecondary: string; text: string };
}) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}>
      <Text style={{ fontSize: 13, color: colors.textSecondary }}>{label}</Text>
      <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>{value}</Text>
    </View>
  );
}
