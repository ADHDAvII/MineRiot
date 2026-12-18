import { Image } from 'expo-image';
import { Link } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { TactileCard } from '@/components/tactile-card';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useMineriotMobile } from '@/context/mineriot-mobile-context';
import { useTheme } from '@/hooks/use-theme';
import { formatFiatValue } from '@/services/mineriot-api';

export default function FeedScreen() {
  const theme = useTheme();
  const {
    feed,
    feedLoading,
    feedError,
    currency,
    setCurrency,
    refreshAll,
    authStatus,
    subscription,
  } = useMineriotMobile();
  const [query, setQuery] = useState('');
  const [expandedSymbol, setExpandedSymbol] = useState<string | null>(null);

  const filteredCoins = useMemo(() => {
    const coins = feed?.markets ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return coins;
    return coins.filter(
      (c) => c.symbol.toLowerCase().includes(q) || c.name.toLowerCase().includes(q),
    );
  }, [feed?.markets, query]);

  const topWebInset = process.env.EXPO_OS === 'web' ? 72 : 12;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.background }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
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
        alignItems: 'center',
      }}
    >
      <View style={styles.container}>
        {/* Header Bar */}
        <View style={styles.headerRow}>
          <View style={styles.brandGroup}>
            <Image
              source={require('@/assets/images/mineriot-logo-transparent.png')}
              style={[styles.logo, { borderColor: theme.accent }]}
              contentFit="contain"
            />
            <Text style={[styles.title, { color: theme.text }]}>MINERIOT</Text>
          </View>

          <View style={styles.pillRow}>
            {(['USD', 'INR'] as const).map((unit) => {
              const active = currency === unit;
              return (
                <Pressable
                  key={unit}
                  onPress={() => setCurrency(unit)}
                  style={[
                    styles.currencyPill,
                    {
                      backgroundColor: active ? theme.accent : theme.backgroundElement,
                      borderColor: active ? theme.accent : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '700',
                      color: active ? '#020617' : theme.textSecondary,
                    }}
                  >
                    {unit === 'USD' ? 'USD $' : 'INR ₹'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* HD AMOLED Hero Banner */}
        <View style={[styles.bannerFrame, { borderColor: theme.border }]}>
          <Image
            source={require('@/assets/images/mineriot-banner-hd.jpg')}
            style={styles.bannerImage}
            contentFit="cover"
          />
        </View>

        {/* Quick Status + Navigation */}
        <TactileCard>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.kicker, { color: theme.accentText }]}>
                {authStatus?.currentUser
                  ? `${authStatus.currentUser.displayName.toUpperCase()} · ${authStatus.currentUser.role.toUpperCase()}`
                  : 'PUBLIC TELEMETRY STREAM'}
              </Text>
              <Text style={[styles.cardHeadline, { color: theme.text }]}>
                {subscription?.planName ? `${subscription.planName} (${subscription.status})` : 'Telemetry Core'}
              </Text>
            </View>
            <Link href="/plans" asChild>
              <Pressable style={[styles.ctaSmall, { backgroundColor: theme.accent }]}>
                <Text style={styles.ctaSmallText}>Plans</Text>
              </Pressable>
            </Link>
          </View>
        </TactileCard>

        {/* Live Search Filter */}
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Filter coins (ZEC, BTC, ETH, XMR...)"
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

        {/* Error State */}
        {feedError && (
          <TactileCard highlighted>
            <Text style={{ color: theme.danger, fontWeight: '700', fontSize: 13 }}>
              Telemetry Connection Notice
            </Text>
            <Text style={{ color: theme.textSecondary, fontSize: 12.5 }}>{feedError}</Text>
            <View style={styles.rowBetween}>
              <Pressable
                onPress={() => void refreshAll()}
                style={[styles.ctaSmall, { backgroundColor: theme.accent }]}
              >
                <Text style={styles.ctaSmallText}>Retry Sync</Text>
              </Pressable>
              <Link href="/account" asChild>
                <Pressable style={[styles.ctaSmall, { backgroundColor: theme.backgroundSelected }]}>
                  <Text style={{ color: theme.text, fontSize: 12, fontWeight: '700' }}>
                    Server URL Settings
                  </Text>
                </Pressable>
              </Link>
            </View>
          </TactileCard>
        )}

        {/* Loading State */}
        {feedLoading && !feed && (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={theme.accent} />
            <Text style={{ color: theme.textSecondary, marginTop: 8 }}>
              Connecting to MINERIOT telemetry...
            </Text>
          </View>
        )}

        {/* Empty Filter State */}
        {!feedLoading && !feedError && filteredCoins.length === 0 && (
          <TactileCard>
            <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>
              No matching coins
            </Text>
            <Text style={{ color: theme.textSecondary, fontSize: 12.5 }}>
              {query ? `No markets matched "${query}".` : 'Pull down to refresh live CoinGecko quotes.'}
            </Text>
            {query ? (
              <Pressable
                onPress={() => setQuery('')}
                style={[styles.ctaSmall, { backgroundColor: theme.accent, alignSelf: 'flex-start' }]}
              >
                <Text style={styles.ctaSmallText}>Clear Filter</Text>
              </Pressable>
            ) : null}
          </TactileCard>
        )}

        {/* Live Market Quotes Grid */}
        {filteredCoins.length > 0 && (
          <View style={{ gap: 10 }}>
            <View style={styles.rowBetween}>
              <Text style={[styles.sectionHeading, { color: theme.textSecondary }]}>
                LIVE MARKETS ({filteredCoins.length})
              </Text>
              <Link href="/hardware" asChild>
                <Pressable>
                  <Text style={{ color: theme.accentText, fontSize: 12.5, fontWeight: '700' }}>
                    ASICs &amp; GPUs →
                  </Text>
                </Pressable>
              </Link>
            </View>

            <View style={styles.marketGrid}>
              {filteredCoins.map((coin) => {
                const isUp = !String(coin.change).startsWith('-');
                const isOpen = expandedSymbol === coin.symbol;
                const inrRate = feed?.usdInrRate ?? 86.5;
                return (
                  <TactileCard
                    key={coin.symbol}
                    style={styles.marketCard}
                    highlighted={isOpen}
                    onPress={() => setExpandedSymbol(isOpen ? null : coin.symbol)}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={[styles.coinSymbol, { color: theme.textSecondary }]}>
                        {coin.symbol}
                      </Text>
                      <Text
                        style={{
                          fontSize: 11.5,
                          fontWeight: '700',
                          color: isUp ? theme.success : theme.danger,
                        }}
                      >
                        {isUp ? '▲' : '▼'} {coin.change}
                      </Text>
                    </View>
                    <Text selectable style={[styles.coinPrice, { color: theme.text }]}>
                      {formatFiatValue(coin.price, currency, inrRate)}
                    </Text>
                    {isOpen && (
                      <View style={[styles.coinDrawer, { borderTopColor: theme.border }]}>
                        <Text style={{ color: theme.textSecondary, fontSize: 11.5 }}>
                          {coin.name} {coin.tag ? `· ${coin.tag}` : ''}
                        </Text>
                        {coin.low_24h && coin.high_24h ? (
                          <Text style={{ color: theme.textSecondary, fontSize: 11 }}>
                            24h: {formatFiatValue(coin.low_24h, currency, inrRate)} –{' '}
                            {formatFiatValue(coin.high_24h, currency, inrRate)}
                          </Text>
                        ) : null}
                      </View>
                    )}
                  </TactileCard>
                );
              })}
            </View>
          </View>
        )}

        {/* Connected LAN Miners Summary */}
        {(feed?.liveMiners?.length ?? 0) > 0 && (
          <View style={{ gap: 10, marginTop: 4 }}>
            <Text style={[styles.sectionHeading, { color: theme.textSecondary }]}>
              LAN HARDWARE ({feed?.liveMiners.length})
            </Text>
            {feed?.liveMiners.map((miner) => (
              <TactileCard key={miner.id}>
                <View style={styles.rowBetween}>
                  <View>
                    <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>
                      {miner.name}
                    </Text>
                    <Text style={{ color: theme.textSecondary, fontSize: 11.5 }}>
                      {miner.model} · {miner.ip}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text
                      style={{
                        fontWeight: '700',
                        fontSize: 12,
                        color: miner.online ? theme.success : theme.danger,
                      }}
                    >
                      {miner.status}
                    </Text>
                    <Text style={{ color: theme.text, fontSize: 12.5, fontWeight: '700' }}>
                      {miner.hashrate_display}
                    </Text>
                  </View>
                </View>
              </TactileCard>
            ))}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    maxWidth: MaxContentWidth,
    gap: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    flexWrap: 'wrap',
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logo: {
    width: 40,
    height: 40,
    borderRadius: 11,
    borderWidth: 1,
  },
  title: {
    fontSize: 23,
    fontWeight: '900',
    letterSpacing: 1.0,
  },
  subtitle: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  pillRow: {
    flexDirection: 'row',
    gap: 6,
  },
  currencyPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  bannerFrame: {
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  bannerImage: {
    width: '100%',
    height: 118,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  kicker: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  cardHeadline: {
    fontSize: 16,
    fontWeight: '700',
  },
  ctaSmall: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  ctaSmallText: {
    color: '#020617',
    fontSize: 12.5,
    fontWeight: '800',
  },
  searchInput: {
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderCurve: 'continuous',
    borderWidth: 1,
    fontSize: 14,
  },
  centerBox: {
    paddingVertical: 36,
    alignItems: 'center',
  },
  sectionHeading: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  marketGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  marketCard: {
    minWidth: 165,
    flexGrow: 1,
    flexBasis: '46%',
  },
  coinSymbol: {
    fontSize: 12,
    fontWeight: '700',
  },
  coinPrice: {
    fontSize: 19,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  coinDrawer: {
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: 1,
    gap: 3,
  },
});
