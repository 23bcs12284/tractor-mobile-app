import React, { useState } from 'react';
import { Modal, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Calendar } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { DateFilterValue, DatePreset } from '../../types/api';
import { DATE_PRESET_OPTIONS, getTodayISO } from '../../utils/date';
import { AppInput } from './AppInput';
import { AppButton } from './AppButton';

interface DateFilterBarProps {
  value: DateFilterValue;
  onChange: (next: DateFilterValue) => void;
}

export function DateFilterBar({ value, onChange }: DateFilterBarProps) {
  const { colors } = useTheme();
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [startDraft, setStartDraft] = useState(value.startDate ?? getTodayISO());
  const [endDraft, setEndDraft] = useState(value.endDate ?? getTodayISO());

  const activeKey: DatePreset | 'all' =
    value.startDate || value.endDate ? 'custom' : (value.preset ?? 'all');

  const handleSelect = (key: DatePreset | 'all') => {
    if (key === 'all') {
      onChange({});
    } else if (key === 'custom') {
      setStartDraft(value.startDate ?? getTodayISO());
      setEndDraft(value.endDate ?? getTodayISO());
      setCustomModalOpen(true);
    } else {
      onChange({ preset: key });
    }
  };

  return (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingVertical: 6 }}
      >
        {DATE_PRESET_OPTIONS.map((opt) => {
          const active = activeKey === opt.key;
          return (
            <TouchableOpacity
              key={opt.key}
              onPress={() => handleSelect(opt.key)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 5,
                paddingHorizontal: 12,
                paddingVertical: 7,
                borderRadius: 999,
                backgroundColor: active ? colors.primary : colors.card,
                borderWidth: 1,
                borderColor: active ? colors.primary : colors.border,
              }}
            >
              {opt.key === 'custom' ? (
                <Calendar size={13} color={active ? '#FFFFFF' : colors.textSecondary} />
              ) : null}
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '600',
                  color: active ? '#FFFFFF' : colors.textSecondary,
                }}
              >
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <Modal visible={customModalOpen} transparent animationType="fade">
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.5)',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <View
            style={{
              backgroundColor: colors.card,
              borderRadius: 18,
              padding: 18,
              borderWidth: 1,
              borderColor: colors.border,
            }}
          >
            <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text, marginBottom: 12 }}>
              Custom Date Range
            </Text>
            <AppInput
              label="Start Date (YYYY-MM-DD)"
              value={startDraft}
              onChangeText={setStartDraft}
              placeholder="2026-12-01"
            />
            <AppInput
              label="End Date (YYYY-MM-DD)"
              value={endDraft}
              onChangeText={setEndDraft}
              placeholder="2026-12-31"
            />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
              <AppButton
                title="Cancel"
                variant="secondary"
                onPress={() => setCustomModalOpen(false)}
                style={{ flex: 1 }}
              />
              <AppButton
                title="Apply"
                onPress={() => {
                  onChange({
                    preset: 'custom',
                    startDate: startDraft.trim(),
                    endDate: endDraft.trim(),
                  });
                  setCustomModalOpen(false);
                }}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
