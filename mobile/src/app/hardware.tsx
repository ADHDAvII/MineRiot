import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { TactileCard } from '@/components/tactile-card';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useMineriotMobile } from '@/context/mineriot-mobile-context';
import { useTheme } from '@/hooks/use-theme';
import {
  formatFiatValue,
  type HardwareBenchmark,
  type MinerDiagReport,
  type MinerProtocol,
} from '@/services/mineriot-api';

const NICEHASH_PRESETS = [
  { label: 'ZEC Equihash', url: 'stratum+tcp://equihash.auto.nicehash.com:9200' },
  { label: 'LTC Scrypt', url: 'stratum+tcp://scrypt.auto.nicehash.com:9200' },
  { label: 'BTC SHA-256', url: 'stratum+tcp://sha256.auto.nicehash.com:9200' },
];

export default function HardwareScreen() {
  const theme = useTheme();
  const { feed, feedLoading, feedError, currency, refreshAll, addMiner, diagnoseMiner } = useMineriotMobile();
  const [segment, setSegment] = useState<'asic' | 'gpu'>('asic');
  const [query, setQuery] = useState('');
  const [expandedModel, setExpandedModel] = useState<string | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [protocol, setProtocol] = useState<MinerProtocol>('cgminer');
  const [targetInput, setTargetInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [workerInput, setWorkerInput] = useState('');
  const [asicMsg, setAsicMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [diagReport, setDiagReport] = useState<MinerDiagReport | null>(null);
  const [busy, setBusy] = useState(false);

  const handleConnectAsic = async () => {
    if (busy || !targetInput.trim()) return;
    setBusy(true);
    setAsicMsg(null);
    try {
      await addMiner(targetInput.trim(), labelInput.trim(), {
        protocol,
        worker: workerInput.trim() || undefined,
      });
      setAsicMsg({ ok: true, text: `ASIC registered via ${protocol.toUpperCase()} (${targetInput.trim()}).` });
      setTargetInput('');
      setLabelInput('');
      setWorkerInput('');
    } catch (err) {
      setAsicMsg({ ok: false, text: err instanceof Error ? err.message : 'Unable to add ASIC' });
    } finally {
      setBusy(false);
    }
  };

  const handleDiagnoseAsic = async () => {
    if (busy || !targetInput.trim()) return;
    setBusy(true);
    setAsicMsg(null);
    try {
      const rep = await diagnoseMiner(targetInput.trim(), {
        protocol,
        worker: workerInput.trim() || undefined,
        name: labelInput.trim() || undefined,
      });
      setDiagReport(rep);
    } catch (err) {
      setAsicMsg({ ok: false, text: err instanceof Error ? err.message : 'Diagnostics failed' });
    } finally {
      setBusy(false);
    }
  };

  const items = useMemo(() => {
    const base = segment === 'asic' ? (feed?.asics ?? []) : (feed?.gpus ?? []);
    const q = query.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (item) =>
        item.model.toLowerCase().includes(q)
        || (item.top_coin || '').toLowerCase().includes(q),
    );
  }, [feed?.asics, feed?.gpus, query, segment]);

  const inrRate = feed?.usdInrRate ?? 86.5;
  const topWebInset = process.env.EXPO_OS === 'web' ? 72 : 12;

  return (
    <FlatList<HardwareBenchmark>
      style={{ flex: 1, backgroundColor: theme.background }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      data={items}
      keyExtractor={(item, idx) => `${segment}-${item.model}-${idx}`}
      refreshControl={
        <RefreshControl
          refreshing={feedLoading}
          onRefresh={() => void refreshAll()}
          tintColor={theme.accent}
        />
      }
      contentContainerStyle={{
        paddingTop: topWebInset,
        paddingBottom: BottomTabInset + Spacing.four,
        paddingHorizontal: Spacing.three,
        gap: 10,
        maxWidth: MaxContentWidth,
        width: '100%',
        alignSelf: 'center',
      }}
      ListHeaderComponent={
        <View style={{ gap: 12, marginBottom: 4 }}>
          <View style={styles.segmentRow}>
            {(['asic', 'gpu'] as const).map((kind) => {
              const active = segment === kind;
              return (
                <Pressable
                  key={kind}
                  onPress={() => setSegment(kind)}
                  style={[
                    styles.segmentBtn,
                    {
                      backgroundColor: active ? theme.accent : theme.backgroundElement,
                      borderColor: active ? theme.accent : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: '700',
                      color: active ? '#020617' : theme.textSecondary,
                    }}
                  >
                    {kind === 'asic'
                      ? `ASIC Miners (${feed?.asics.length ?? 0})`
                      : `Top GPUs (${feed?.gpus.length ?? 0})`}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={`Search ${segment === 'asic' ? 'Z15 Pro, Antminer L9, ZEC...' : 'RTX 5090, RX 7900...'}`}
            placeholderTextColor={theme.textSecondary}
            style={[
              styles.searchInput,
              {
                backgroundColor: theme.backgroundElement,
                borderColor: theme.border,
                color: theme.text,
              },
            ]}
          />

          {segment === 'asic' && (
            <TactileCard highlighted={showOnboarding}>
              <Pressable
                onPress={() => setShowOnboarding((v) => !v)}
                style={styles.rowBetween}
              >
                <View>
                  <Text style={{ color: theme.accentText, fontSize: 11, fontWeight: '700' }}>
                    ASIC ONBOARDING &amp; DIAGNOSTICS
                  </Text>
                  <Text style={{ color: theme.text, fontSize: 14, fontWeight: '800', marginTop: 2 }}>
                    Add ASIC (IP · Stratum / NiceHash · CGMiner)
                  </Text>
                </View>
                <Text style={{ color: theme.accent, fontWeight: '800', fontSize: 12 }}>
                  {showOnboarding ? 'Hide ▴' : 'Open ▾'}
                </Text>
              </Pressable>

              {showOnboarding && (
                <View style={{ gap: 8, marginTop: 6 }}>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {(['cgminer', 'nicehash', 'stratum', 'http'] as const).map((p) => (
                      <Pressable
                        key={p}
                        onPress={() => setProtocol(p)}
                        style={[
                          styles.protoPill,
                          {
                            backgroundColor: protocol === p ? theme.accent : theme.backgroundSelected,
                            borderColor: protocol === p ? theme.accent : theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: '700',
                            color: protocol === p ? '#020617' : theme.textSecondary,
                          }}
                        >
                          {p === 'cgminer' ? 'CGMiner (:4028)' : p === 'nicehash' ? 'NiceHash' : p === 'stratum' ? 'Stratum' : 'HTTP'}
                        </Text>
                      </Pressable>
                    ))}
                  </View>

                  {protocol === 'nicehash' && (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {NICEHASH_PRESETS.map((pr) => (
                        <Pressable
                          key={pr.url}
                          onPress={() => setTargetInput(pr.url)}
                          style={[styles.protoPill, { borderColor: theme.border, backgroundColor: theme.background }]}
                        >
                          <Text style={{ color: theme.accentText, fontSize: 11, fontWeight: '700' }}>{pr.label}</Text>
                        </Pressable>
                      ))}
                    </View>
                  )}

                  <TextInput
                    value={targetInput}
                    onChangeText={setTargetInput}
                    autoCapitalize="none"
                    placeholder={
                      protocol === 'nicehash'
                        ? 'stratum+tcp://equihash.auto.nicehash.com:9200'
                        : protocol === 'stratum'
                          ? 'stratum+tcp://pool.host:3333'
                          : protocol === 'http'
                            ? 'http://192.168.1.50/summary'
                            : '192.168.1.50:4028'
                    }
                    placeholderTextColor={theme.textSecondary}
                    style={[styles.searchInput, { backgroundColor: theme.background, borderColor: theme.border, color: theme.text }]}
                  />
                  <TextInput
                    value={labelInput}
                    onChangeText={setLabelInput}
                    placeholder="Rig Label (e.g. Rack Z15 Pro)"
                    placeholderTextColor={theme.textSecondary}
                    style={[styles.searchInput, { backgroundColor: theme.background, borderColor: theme.border, color: theme.text }]}
                  />
                  {(protocol === 'nicehash' || protocol === 'stratum') && (
                    <TextInput
                      value={workerInput}
                      onChangeText={setWorkerInput}
                      autoCapitalize="none"
                      placeholder="Worker / NiceHash BTC Address (optional)"
                      placeholderTextColor={theme.textSecondary}
                      style={[styles.searchInput, { backgroundColor: theme.background, borderColor: theme.border, color: theme.text }]}
                    />
                  )}
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Pressable
                      onPress={() => void handleConnectAsic()}
                      disabled={busy}
                      style={[styles.segmentBtn, { backgroundColor: theme.accent, borderColor: theme.accent }]}
                    >
                      <Text style={{ color: '#020617', fontWeight: '800', fontSize: 12.5 }}>+ Add ASIC</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => void handleDiagnoseAsic()}
                      disabled={busy}
                      style={[styles.segmentBtn, { backgroundColor: theme.backgroundSelected, borderColor: theme.border }]}
                    >
                      <Text style={{ color: theme.text, fontWeight: '700', fontSize: 12.5 }}>Diagnose</Text>
                    </Pressable>
                  </View>
                  {asicMsg && (
                    <Text style={{ color: asicMsg.ok ? theme.success : theme.danger, fontSize: 12 }}>
                      {asicMsg.text}
                    </Text>
                  )}
                  {diagReport && (
                    <View style={[styles.detailBlock, { borderTopColor: theme.border }]}>
                      <Text style={{ color: diagReport.healthy ? theme.success : theme.danger, fontWeight: '700', fontSize: 12 }}>
                        {diagReport.diagnosis}
                      </Text>
                      {diagReport.checks.map((c) => (
                        <Text key={c.step} style={{ color: theme.textSecondary, fontSize: 11.5 }}>
                          {c.ok ? '✓' : '✕'} {c.label}: {c.detail}
                        </Text>
                      ))}
                    </View>
                  )}
                </View>
              )}
            </TactileCard>
          )}
        </View>
      }
      ListEmptyComponent={
        feedLoading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={theme.accent} />
            <Text style={{ color: theme.textSecondary, marginTop: 8 }}>
              Loading hardware profitability benchmarks...
            </Text>
          </View>
        ) : feedError ? (
          <TactileCard highlighted>
            <Text style={{ color: theme.danger, fontWeight: '700' }}>Feed Error</Text>
            <Text style={{ color: theme.textSecondary, fontSize: 12.5 }}>{feedError}</Text>
          </TactileCard>
        ) : (
          <TactileCard>
            <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>
              No hardware benchmarks available
            </Text>
            <Text style={{ color: theme.textSecondary, fontSize: 12.5 }}>
              {query
                ? `No models matched "${query}".`
                : 'Sign in on Account tab or trigger a telemetry sync on the dashboard server.'}
            </Text>
            {query ? (
              <Pressable
                onPress={() => setQuery('')}
                style={[styles.clearBtn, { backgroundColor: theme.accent }]}
              >
                <Text style={{ color: '#020617', fontWeight: '800', fontSize: 12 }}>Clear Filter</Text>
              </Pressable>
            ) : null}
          </TactileCard>
        )
      }
      renderItem={({ item }) => {
        const isNegative = String(item.profit).startsWith('-');
        const isOpen = expandedModel === item.model;
        return (
          <TactileCard
            highlighted={isOpen}
            onPress={() => setExpandedModel(isOpen ? null : item.model)}
          >
            <View style={styles.rowBetween}>
              <Text style={{ color: theme.text, fontWeight: '700', fontSize: 15, flex: 1 }}>
                {item.model}
              </Text>
              <Text
                selectable
                style={{
                  fontWeight: '800',
                  fontSize: 15.5,
                  color: isNegative ? theme.danger : theme.success,
                  fontVariant: ['tabular-nums'],
                }}
              >
                {formatFiatValue(item.profit, currency, inrRate)}/d
              </Text>
            </View>
            <View style={styles.rowBetween}>
              <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                {item.hashrate} {item.top_coin ? `· ${item.top_coin}` : ''}
              </Text>
              <Text style={{ color: theme.textSecondary, fontSize: 11 }}>{isOpen ? '▴' : '▾'}</Text>
            </View>
            {isOpen && (
              <View style={[styles.detailBlock, { borderTopColor: theme.border }]}>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                  Efficiency: <Text style={{ color: theme.text }}>{item.efficiency || '—'}</Text>
                </Text>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                  24h Revenue:{' '}
                  <Text style={{ color: theme.text }}>
                    {formatFiatValue(item.revenue, currency, inrRate)}
                  </Text>
                </Text>
                {item.top_coins_profit ? (
                  <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                    Top Yield: <Text style={{ color: theme.text }}>{item.top_coins_profit}</Text>
                  </Text>
                ) : null}
              </View>
            )}
          </TactileCard>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  segmentRow: {
    flexDirection: 'row',
    gap: 8,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    borderCurve: 'continuous',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchInput: {
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderCurve: 'continuous',
    borderWidth: 1,
    fontSize: 14,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  detailBlock: {
    marginTop: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    gap: 4,
  },
  centerBox: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  clearBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  protoPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
});
