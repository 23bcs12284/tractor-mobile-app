import React from 'react';
import { Alert, TouchableOpacity } from 'react-native';
import { Mic, MicOff } from 'lucide-react-native';
import { useNetwork } from '../../context/NetworkContext';
import { useTheme } from '../../context/ThemeContext';
import { OFFLINE_VOICE_MESSAGE } from '../../services/voiceService';

interface VoiceMicButtonProps {
  onPress: () => void;
  size?: number;
  compact?: boolean;
}

export function VoiceMicButton({ onPress, size = 18, compact = false }: VoiceMicButtonProps) {
  const { isOffline } = useNetwork();
  const { colors } = useTheme();

  const handlePress = () => {
    if (isOffline) {
      Alert.alert('Voice Unavailable Offline', OFFLINE_VOICE_MESSAGE);
      return;
    }
    onPress();
  };

  return (
    <TouchableOpacity
      onPress={handlePress}
      activeOpacity={0.75}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      accessibilityLabel="Voice input"
      style={{
        width: compact ? 32 : 38,
        height: compact ? 32 : 38,
        borderRadius: compact ? 16 : 19,
        backgroundColor: isOffline ? colors.cardAlt : colors.primarySoft,
        borderWidth: 1,
        borderColor: isOffline ? colors.border : colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {isOffline ? (
        <MicOff size={size - 2} color={colors.textMuted} />
      ) : (
        <Mic size={size} color={colors.primary} />
      )}
    </TouchableOpacity>
  );
}
