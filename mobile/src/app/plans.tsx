import * as WebBrowser from 'expo-web-browser';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { TactileCard } from '@/components/tactile-card';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useMineriotMobile } from '@/context/mineriot-mobile-context';
import { useTheme } from '@/hooks/use-theme';
import { type StripePlanItem } from '@/services/mineriot-api';

const FALLBACK_PLANS: StripePlanItem[] = [
  {
    id: 'starter',
    name: 'Telemetry Core',
    tagline: 'Essential LAN miner polling & live public markets',
    priceLabel: 'Free',
    interval: 'forever',
    priceId: null,
    configured: true,
    isFree: true,
    features: ['Up to 2 local ASIC devices', 'Real-time markets & telemetry'],
  },
  {
    id: 'pro',
    name: 'Operator Pro',
    tagline: 'Full fleet NOC automation, anomaly alerts & tariff ledger',
    priceLabel: '$29',
    interval: 'month',
    priceId: null,
    configured: false,
    popular: true,
    features: ['Unlimited LAN miners', 'Thermal incident triage alerts', 'Stripe Embedded Billing sync'],
  },
  {
    id: 'fleet',
    name: 'Facility Enterprise',
    tagline: 'Multi-site RBAC IAM, priority webhooks & SLA exports',
    priceLabel: '$99',
    interval: 'month',
    priceId: null,
    configured: false,
    features: ['Multi-operator IAM roles', 'Priority webhook ingestion'],
  },
];

export default function PlansScreen() {
  const theme = useTheme();
  const { stripeConfig, subscription, feedLoading, refreshAll, startCheckout } = useMineriotMobile();
  const [busyPlanId, setBusyPlanId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const plans = stripeConfig?.plans ?? FALLBACK_PLANS;
  const topWebInset = process.env.EXPO_OS === 'web' ? 72 : 12;

  const handleSubscribe = async (plan: StripePlanItem) => {
    if (plan.isFree || busyPlanId) return;
    setStatusMsg(null);
    setBusyPlanId(plan.id);
    try {
      const session = await startCheckout(plan.id);
      if (session.url) {
        await WebBrowser.openBrowserAsync(session.url);
      } else {
        setStatusMsg({
          ok: true,
          text: `Checkout session ready (${session.sessionId}) via ${stripeConfig?.integrationIdentifier || 'custom_embedded_web_0002'}. Complete payment in the embedded web form.`,
        });
      }
      await refreshAll();
    } catch (err) {
      setStatusMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to initialize Stripe Checkout',
      });
    } finally {
      setBusyPlanId(null);
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.background }}
      contentInsetAdjustmentBehavior="automatic"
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
        <TactileCard highlighted>
          <Text style={[styles.kicker, { color: theme.accentText }]}>
            STRIPE EMBEDDED FORM 2 ({stripeConfig?.stripeVersion || '2026-11-18.endive'})
          </Text>
          <Text style={[styles.title, { color: theme.text }]}>
            {subscription?.planName
              ? `${subscription.planName} · ${subscription.status.toUpperCase()}`
              : 'Telemetry Core (Free)'}
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 12.5 }}>
            Integration: {stripeConfig?.integrationIdentifier || 'custom_embedded_web_0002'}
          </Text>
        </TactileCard>

        {statusMsg && (
          <TactileCard
            style={{
              borderColor: statusMsg.ok ? theme.success : theme.danger,
            }}
          >
            <Text style={{ color: statusMsg.ok ? theme.success : theme.danger, fontSize: 13 }}>
              {statusMsg.text}
            </Text>
          </TactileCard>
        )}

        {plans.map((plan) => {
          const isBusy = busyPlanId === plan.id;
          return (
            <TactileCard key={plan.id} highlighted={Boolean(plan.popular)}>
              <View style={styles.rowBetween}>
                <Text style={{ color: theme.text, fontSize: 17, fontWeight: '800' }}>{plan.name}</Text>
                {plan.popular && (
                  <View style={[styles.popularPill, { backgroundColor: theme.backgroundSelected, borderColor: theme.accent }]}>
                    <Text style={{ color: theme.accentText, fontSize: 10.5, fontWeight: '800' }}>
                      POPULAR
                    </Text>
                  </View>
                )}
              </View>
              <Text style={{ color: theme.textSecondary, fontSize: 12.5 }}>{plan.tagline}</Text>
              <View style={styles.priceRow}>
                <Text style={{ color: theme.text, fontSize: 28, fontWeight: '800' }}>
                  {plan.priceLabel}
                </Text>
                <Text style={{ color: theme.textSecondary, fontSize: 12.5 }}>/{plan.interval}</Text>
              </View>

              <View style={{ gap: 5, marginVertical: 4 }}>
                {plan.features.map((feat) => (
                  <Text key={feat} style={{ color: theme.text, fontSize: 12.5 }}>
                    ✓ {feat}
                  </Text>
                ))}
              </View>

              {plan.isFree ? (
                <View style={[styles.ctaBtn, { backgroundColor: theme.backgroundSelected }]}>
                  <Text style={{ color: theme.textSecondary, fontWeight: '700' }}>Included</Text>
                </View>
              ) : (
                <Pressable
                  onPress={() => void handleSubscribe(plan)}
                  disabled={Boolean(busyPlanId)}
                  style={[styles.ctaBtn, { backgroundColor: theme.accent, opacity: isBusy ? 0.7 : 1 }]}
                >
                  {isBusy ? (
                    <ActivityIndicator size="small" color="#020617" />
                  ) : (
                    <Text style={{ color: '#020617', fontWeight: '800', fontSize: 13.5 }}>
                      Subscribe ({plan.priceLabel})
                    </Text>
                  )}
                </Pressable>
              )}
            </TactileCard>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    maxWidth: MaxContentWidth,
    gap: 12,
  },
  kicker: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  popularPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  ctaBtn: {
    minHeight: 44,
    borderRadius: 12,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
});
