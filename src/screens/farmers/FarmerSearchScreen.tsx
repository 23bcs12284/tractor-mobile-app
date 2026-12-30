import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ArrowLeft, Clock, MapPin, Phone, Plus, Search, X } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { farmersApi } from '../../api/endpoints';
import { Farmer } from '../../types/api';
import { useTheme } from '../../context/ThemeContext';
import {
  addRecentSearch,
  clearRecentSearches,
  getRecentSearches,
  recordFrequentFarmer,
} from '../../utils/storage';
import { formatINR } from '../../utils/money';
import { HighlightedText } from '../../components/ui/OfflineBanner';
import { EmptyState } from '../../components/ui/EmptyState';
import { VoiceMicButton } from '../../components/voice/VoiceMicButton';
import { VoiceAssistantModal } from '../../components/voice/VoiceAssistantModal';

type Props = NativeStackScreenProps<RootStackParamList, 'FarmerSearch'>;

export function FarmerSearchScreen({ navigation, route }: Props) {
  const { colors } = useTheme();
  const selectMode = route.params?.selectMode ?? false;
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [results, setResults] = useState<Farmer[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);

  // Autofocus on open & load recent searches
  useEffect(() => {
    void getRecentSearches().then(setRecentSearches);
    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 120);
    return () => clearTimeout(timer);
  }, []);

  // 300ms debounce
  useEffect(() => {
    const handle = setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 300);
    return () => clearTimeout(handle);
  }, [query]);

  // Execute server-side fuzzy search with request cancellation
  useEffect(() => {
    let active = true;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    async function runSearch() {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await farmersApi.search(
          { q: debouncedQuery, page: 1, limit: 20 },
          controller.signal
        );
        if (!active) return;
        setResults(res.data);
        setPage(1);
        setHasNextPage(Boolean(res.meta?.hasNextPage));
        if (debouncedQuery.length >= 2) {
          const updated = await addRecentSearch(debouncedQuery);
          if (active) setRecentSearches(updated);
        }
      } catch (err) {
        if (controller.signal.aborted || !active) return;
        setErrorMsg(err instanceof Error ? err.message : 'Search failed');
      } finally {
        if (active) setLoading(false);
      }
    }

    void runSearch();
    return () => {
      active = false;
      controller.abort();
    };
  }, [debouncedQuery]);

  const loadMore = async () => {
    if (loadingMore || !hasNextPage || loading) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const res = await farmersApi.search({ q: debouncedQuery, page: nextPage, limit: 20 });
      setResults((prev) => [...prev, ...res.data]);
      setPage(nextPage);
      setHasNextPage(Boolean(res.meta?.hasNextPage));
    } finally {
      setLoadingMore(false);
    }
  };

  const handleSelectFarmer = async (farmer: Farmer) => {
    await recordFrequentFarmer({
      id: farmer.id,
      farmerCode: farmer.farmerCode,
      name: farmer.name,
      phone: farmer.phone,
      village: farmer.village,
      outstandingBalance: farmer.outstandingBalance,
    });
    if (selectMode) {
      if (route.params?.onSelectReturnTo === 'AddWork') {
        navigation.navigate('AddEditWork', { farmerId: farmer.id, farmerName: farmer.name });
      } else if (route.params?.onSelectReturnTo === 'RecordPayment') {
        navigation.navigate('RecordPayment', { farmerId: farmer.id, farmerName: farmer.name });
      } else {
        navigation.goBack();
      }
      return;
    }
    navigation.navigate('FarmerProfile', { farmerId: farmer.id });
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* Zomato-style Dedicated Full-Screen Search Bar */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 12,
          paddingVertical: 10,
          gap: 8,
          backgroundColor: colors.card,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        }}
      >
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <ArrowLeft size={22} color={colors.text} />
        </TouchableOpacity>

        <View
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: colors.cardAlt,
            borderRadius: 12,
            paddingHorizontal: 10,
            height: 44,
          }}
        >
          <Search size={18} color={colors.primary} />
          <TextInput
            ref={inputRef}
            value={query}
            onChangeText={setQuery}
            placeholder="Name, phone number, or village..."
            placeholderTextColor={colors.textMuted}
            returnKeyType="search"
            autoCorrect={false}
            style={{
              flex: 1,
              color: colors.text,
              fontSize: 15,
              marginLeft: 8,
            }}
          />
          {loading ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : query.length > 0 ? (
            <TouchableOpacity onPress={() => setQuery('')} style={{ marginRight: 6 }}>
              <X size={18} color={colors.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>
        <VoiceMicButton compact onPress={() => setVoiceModalOpen(true)} />
      </View>

      {/* Recent Searches when input empty */}
      {query.trim().length === 0 && recentSearches.length > 0 ? (
        <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 6 }}>
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 8,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textMuted }}>
              RECENT SEARCHES
            </Text>
            <TouchableOpacity
              onPress={async () => {
                await clearRecentSearches();
                setRecentSearches([]);
              }}
            >
              <Text style={{ fontSize: 12, color: colors.primary, fontWeight: '600' }}>Clear</Text>
            </TouchableOpacity>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {recentSearches.map((item) => (
              <TouchableOpacity
                key={item}
                onPress={() => setQuery(item)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 5,
                  paddingHorizontal: 11,
                  paddingVertical: 6,
                  borderRadius: 999,
                  backgroundColor: colors.card,
                  borderWidth: 1,
                  borderColor: colors.border,
                }}
              >
                <Clock size={12} color={colors.textMuted} />
                <Text style={{ fontSize: 12, color: colors.textSecondary }}>{item}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      ) : null}

      {errorMsg ? (
        <View style={{ padding: 20 }}>
          <Text style={{ color: colors.danger, textAlign: 'center' }}>{errorMsg}</Text>
        </View>
      ) : (
        <FlatList
          data={results}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          contentContainerStyle={{ paddingBottom: 30, flexGrow: 1 }}
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator style={{ marginVertical: 14 }} color={colors.primary} />
            ) : undefined
          }
          ListEmptyComponent={
            !loading ? (
              <EmptyState
                title={debouncedQuery ? `No farmer found for "${debouncedQuery}"` : 'No farmers yet'}
                message="Check the spelling or add this farmer as a new record."
                actionLabel={debouncedQuery ? `Add "${debouncedQuery}"` : 'Add New Farmer'}
                icon={<Plus size={26} color={colors.primary} />}
                onAction={() =>
                  navigation.navigate('AddEditFarmer', { prefillName: debouncedQuery })
                }
              />
            ) : undefined
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              onPress={() => handleSelectFarmer(item)}
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                paddingHorizontal: 16,
                paddingVertical: 14,
                backgroundColor: colors.card,
                borderBottomWidth: 1,
                borderBottomColor: colors.border,
              }}
            >
              <View style={{ flex: 1, marginRight: 10 }}>
                <HighlightedText
                  text={item.name}
                  query={debouncedQuery}
                  baseStyle={{ fontSize: 16, fontWeight: '700', color: colors.text }}
                />
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 }}>
                  <Text style={{ fontSize: 11, color: colors.textMuted }}>{item.farmerCode}</Text>
                  {item.phone ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                      <Phone size={11} color={colors.textMuted} />
                      <HighlightedText
                        text={item.phone}
                        query={debouncedQuery}
                        baseStyle={{ fontSize: 12, color: colors.textSecondary }}
                      />
                    </View>
                  ) : null}
                  {item.village ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                      <MapPin size={11} color={colors.textMuted} />
                      <HighlightedText
                        text={item.village}
                        query={debouncedQuery}
                        baseStyle={{ fontSize: 12, color: colors.textSecondary }}
                      />
                    </View>
                  ) : null}
                </View>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text
                  style={{
                    fontSize: 14,
                    fontWeight: '800',
                    color:
                      Number(item.outstandingBalance) > 0 ? colors.amber : colors.primary,
                  }}
                >
                  {formatINR(item.outstandingBalance)}
                </Text>
                <Text style={{ fontSize: 10, color: colors.textMuted }}>
                  {Number(item.outstandingBalance) > 0 ? 'Due' : 'Clear'}
                </Text>
              </View>
            </TouchableOpacity>
          )}
        />
      )}
      <VoiceAssistantModal
        visible={voiceModalOpen}
        mode="search"
        title="Voice Search Farmer"
        exampleText="Ramesh Rampur"
        onClose={() => setVoiceModalOpen(false)}
        onResult={(res) => {
          const nextQ = res.extracted.searchQuery || res.englishText;
          if (nextQ) setQuery(nextQ);
        }}
      />
    </SafeAreaView>
  );
}
