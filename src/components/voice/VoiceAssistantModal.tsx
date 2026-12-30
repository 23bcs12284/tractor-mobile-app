import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Linking,
  Modal,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SpeechErrorEvent, SpeechResultsEvent } from '@react-native-voice/voice';
import { Mic, Square, WifiOff, X } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { useNetwork } from '../../context/NetworkContext';
import { extractApiError } from '../../api/client';
import {
  checkMicPermission,
  OFFLINE_VOICE_MESSAGE,
  requestMicPermission,
  Voice,
  voiceApi,
  VoiceInterpretationResult,
  VoiceMode,
} from '../../services/voiceService';
import { AppButton } from '../ui/AppButton';
import { AppCard } from '../ui/AppCard';

interface VoiceAssistantModalProps {
  visible: boolean;
  mode: VoiceMode;
  title?: string;
  placeholder?: string;
  exampleText?: string;
  onClose: () => void;
  onResult: (result: VoiceInterpretationResult) => void;
}

const LOCALE_OPTIONS = [
  { code: 'hi-IN', label: 'Hindi / Hinglish' },
  { code: 'en-IN', label: 'English (India)' },
] as const;

export function VoiceAssistantModal({
  visible,
  mode,
  title = 'Voice Assistant',
  placeholder = 'Speak into mic or type in Hindi, Hinglish, or English...',
  exampleText,
  onClose,
  onResult,
}: VoiceAssistantModalProps) {
  const { colors } = useTheme();
  const { isOffline } = useNetwork();

  const [locale, setLocale] = useState<'hi-IN' | 'en-IN'>('hi-IN');
  const [isRecording, setIsRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [spokenText, setSpokenText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [permBlocked, setPermBlocked] = useState(false);

  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!visible) {
      void stopListeningSafe();
      setErrorMsg(null);
      setSpokenText('');
      return;
    }

    Voice.onSpeechPartialResults = (e: SpeechResultsEvent) => {
      const partial = e.value?.[0];
      if (partial) setSpokenText(partial);
    };
    Voice.onSpeechResults = (e: SpeechResultsEvent) => {
      const finalTxt = e.value?.[0];
      if (finalTxt) setSpokenText(finalTxt);
      setIsRecording(false);
    };
    Voice.onSpeechError = (e: SpeechErrorEvent) => {
      setIsRecording(false);
      if (e.error?.message) {
        setErrorMsg(`Speech recognition: ${e.error.message}`);
      }
    };

    return () => {
      void Voice.destroy().then(() => Voice.removeAllListeners()).catch(() => {});
    };
  }, [visible]);

  useEffect(() => {
    if (isRecording) {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.24, duration: 600, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 600, useNativeDriver: true }),
        ])
      );
      loop.start();
      return () => {
        loop.stop();
        pulseAnim.setValue(1);
      };
    }
    return undefined;
  }, [isRecording, pulseAnim]);

  const stopListeningSafe = async () => {
    try {
      await Voice.stop();
    } catch {
      // ignore if not active
    }
    setIsRecording(false);
  };

  const handleStartListening = async () => {
    setErrorMsg(null);
    if (isOffline) {
      setErrorMsg(OFFLINE_VOICE_MESSAGE);
      return;
    }
    if (permBlocked) {
      Alert.alert(
        'Microphone Permission Disabled',
        'Please enable Microphone access in device Settings.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open Settings', onPress: () => void Linking.openSettings() },
        ]
      );
      return;
    }

    const current = await checkMicPermission();
    if (current !== 'granted') {
      const res = await requestMicPermission();
      if (res === 'never_ask_again') {
        setPermBlocked(true);
        Alert.alert(
          'Microphone Permission Required',
          'Enable Microphone in device Settings to use voice input.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Open Settings', onPress: () => void Linking.openSettings() },
          ]
        );
        return;
      }
      if (res === 'denied') {
        setErrorMsg('Microphone permission denied. You can still type details manually.');
        return;
      }
    }

    try {
      setSpokenText('');
      setIsRecording(true);
      await Voice.start(locale);
    } catch (err) {
      setIsRecording(false);
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start speech recognition.');
    }
  };

  const handleInterpretText = async () => {
    const clean = spokenText.trim();
    if (!clean) {
      setErrorMsg('Please speak or enter a sentence first.');
      return;
    }
    if (isOffline) {
      setErrorMsg(OFFLINE_VOICE_MESSAGE);
      return;
    }

    await stopListeningSafe();
    setProcessing(true);
    setErrorMsg(null);
    try {
      const res = await voiceApi.interpret(clean, mode);
      onResult(res);
      onClose();
    } catch (err) {
      setErrorMsg(extractApiError(err).message);
    } finally {
      setProcessing(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' }}>
        <SafeAreaView
          edges={['bottom']}
          style={{
            backgroundColor: colors.card,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            maxHeight: '88%',
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              paddingHorizontal: 18,
              paddingTop: 16,
              paddingBottom: 10,
              borderBottomWidth: 1,
              borderBottomColor: colors.border,
            }}
          >
            <View>
              <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>{title}</Text>
              <Text style={{ fontSize: 11, color: colors.textMuted }}>
                Native Speech Recognition: Hindi, Hinglish & English
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <X size={22} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={{ padding: 18 }} keyboardShouldPersistTaps="handled">
            {isOffline ? (
              <AppCard tone="danger" style={{ marginBottom: 14 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <WifiOff size={18} color={colors.danger} />
                  <Text style={{ color: colors.danger, fontSize: 13, fontWeight: '700', flex: 1 }}>
                    {OFFLINE_VOICE_MESSAGE}
                  </Text>
                </View>
              </AppCard>
            ) : null}

            {/* Speech Locale Selector */}
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
              {LOCALE_OPTIONS.map((opt) => {
                const active = locale === opt.code;
                return (
                  <TouchableOpacity
                    key={opt.code}
                    disabled={isRecording}
                    onPress={() => setLocale(opt.code)}
                    style={{
                      flex: 1,
                      paddingVertical: 8,
                      borderRadius: 10,
                      alignItems: 'center',
                      backgroundColor: active ? colors.primarySoft : colors.cardAlt,
                      borderWidth: 1,
                      borderColor: active ? colors.primary : colors.border,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: active ? colors.primary : colors.textSecondary,
                      }}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Pulsing Native Mic Button */}
            <View style={{ alignItems: 'center', paddingVertical: 12 }}>
              <Animated.View
                style={{
                  transform: [{ scale: pulseAnim }],
                  borderRadius: 48,
                  padding: isRecording ? 10 : 0,
                  backgroundColor: isRecording ? colors.dangerSoft : 'transparent',
                }}
              >
                <TouchableOpacity
                  disabled={processing || isOffline}
                  onPress={isRecording ? () => void stopListeningSafe() : () => void handleStartListening()}
                  style={{
                    width: 78,
                    height: 78,
                    borderRadius: 39,
                    backgroundColor: isOffline
                      ? colors.cardAlt
                      : isRecording
                        ? colors.danger
                        : colors.primary,
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: processing ? 0.6 : 1,
                  }}
                >
                  {processing ? (
                    <ActivityIndicator color="#FFFFFF" size="large" />
                  ) : isRecording ? (
                    <Square size={28} color="#FFFFFF" fill="#FFFFFF" />
                  ) : (
                    <Mic size={34} color={isOffline ? colors.textMuted : '#FFFFFF'} />
                  )}
                </TouchableOpacity>
              </Animated.View>

              <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text, marginTop: 10 }}>
                {processing
                  ? 'Translating & extracting details...'
                  : isRecording
                    ? 'Listening live... (Tap square to stop)'
                    : 'Tap microphone to speak'}
              </Text>
            </View>

            {exampleText ? (
              <Text
                style={{
                  fontSize: 12,
                  color: colors.textMuted,
                  textAlign: 'center',
                  fontStyle: 'italic',
                  marginBottom: 12,
                }}
              >
                Example: "{exampleText}"
              </Text>
            ) : null}

            {errorMsg ? (
              <AppCard tone="danger" style={{ marginBottom: 12 }}>
                <Text style={{ fontSize: 12, color: colors.danger, fontWeight: '600' }}>
                  {errorMsg}
                </Text>
              </AppCard>
            ) : null}

            <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textSecondary, marginBottom: 6 }}>
              Recognized / Editable Text
            </Text>
            <TextInput
              value={spokenText}
              onChangeText={setSpokenText}
              placeholder={placeholder}
              placeholderTextColor={colors.textMuted}
              multiline
              style={{
                minHeight: 74,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.inputBg,
                padding: 12,
                color: colors.text,
                fontSize: 14,
                marginBottom: 12,
                textAlignVertical: 'top',
              }}
            />

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <AppButton title="Cancel" variant="secondary" onPress={onClose} style={{ flex: 0.9 }} />
              <AppButton
                title="Interpret & Fill"
                loading={processing}
                disabled={isOffline}
                onPress={() => void handleInterpretText()}
                style={{ flex: 1.5 }}
              />
            </View>

            <Text
              style={{
                fontSize: 11,
                color: colors.textMuted,
                textAlign: 'center',
                marginTop: 12,
              }}
            >
              Nothing is saved automatically. You will review and confirm every field first.
            </Text>
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}
