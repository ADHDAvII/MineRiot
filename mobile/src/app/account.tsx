import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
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

export default function AccountScreen() {
  const theme = useTheme();
  const {
    apiBaseUrl,
    setApiBaseUrl,
    authStatus,
    signIn,
    signUp,
    acceptInvite,
    signOut,
    addMiner,
    refreshAll,
  } = useMineriotMobile();

  const [serverDraft, setServerDraft] = useState(apiBaseUrl);
  const [authMode, setAuthMode] = useState<'login' | 'signup' | 'invite'>('login');
  const [inviteToken, setInviteToken] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [minerTarget, setMinerTarget] = useState('');
  const [minerLabel, setMinerLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const user = authStatus?.currentUser ?? null;
  const canControl = Boolean(user && (user.role === 'founder_cto' || user.role === 'admin' || user.role === 'operator'));
  const topWebInset = process.env.EXPO_OS === 'web' ? 72 : 12;

  const handleSaveServer = () => {
    setApiBaseUrl(serverDraft);
    setNotice({ ok: true, text: `Telemetry host updated to ${serverDraft.trim()}` });
  };

  const handleSubmitAuth = async () => {
    if (busy) return;
    setNotice(null);
    setBusy(true);
    try {
      if (authMode === 'login') {
        await signIn(identifier.trim(), password);
        setPassword('');
        setNotice({ ok: true, text: 'Signed in to MINERIOT workspace.' });
      } else if (authMode === 'invite') {
        await acceptInvite(inviteToken.trim(), displayName.trim(), identifier.trim(), password);
        setInviteToken('');
        setPassword('');
        setNotice({ ok: true, text: 'Invite redeemed and account active.' });
      } else {
        await signUp(displayName.trim(), identifier.trim(), password);
        setPassword('');
        setNotice({ ok: true, text: 'Account created and signed in.' });
      }
    } catch (err) {
      setNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Authentication failed',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAddMiner = async () => {
    if (busy || !minerTarget.trim()) return;
    setNotice(null);
    setBusy(true);
    try {
      await addMiner(minerTarget.trim(), minerLabel.trim());
      setMinerTarget('');
      setMinerLabel('');
      setNotice({ ok: true, text: 'LAN miner connected and queued for polling.' });
    } catch (err) {
      setNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to connect miner',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.background }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        paddingTop: topWebInset,
        paddingBottom: BottomTabInset + Spacing.four,
        paddingHorizontal: Spacing.three,
        alignItems: 'center',
      }}
    >
      <View style={styles.container}>
        {notice && (
          <TactileCard style={{ borderColor: notice.ok ? theme.success : theme.danger }}>
            <Text style={{ color: notice.ok ? theme.success : theme.danger, fontSize: 13 }}>
              {notice.text}
            </Text>
          </TactileCard>
        )}

        {/* User / Admin Account Portal */}
        {user ? (
          <TactileCard highlighted>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: theme.accentText, fontSize: 11, fontWeight: '700' }}>
                  {(user.roleLabel || user.role).toUpperCase()} ACCOUNT
                </Text>
                <Text style={{ color: theme.text, fontSize: 18, fontWeight: '800', marginTop: 2 }}>
                  {user.displayName}
                </Text>
                <Text style={{ color: theme.textSecondary, fontSize: 12.5 }}>
                  {user.email || user.username || user.phone || user.id}
                </Text>
              </View>
              <Pressable
                onPress={() => void signOut()}
                style={[styles.pillAction, { backgroundColor: theme.backgroundSelected }]}
              >
                <Text style={{ color: theme.danger, fontWeight: '700', fontSize: 12.5 }}>Sign Out</Text>
              </Pressable>
            </View>
          </TactileCard>
        ) : (
          <TactileCard highlighted>
            <Text style={{ color: theme.accentText, fontSize: 11, fontWeight: '700' }}>
              MINERIOT ACCOUNT
            </Text>
            <View style={styles.modeTabs}>
              {(['login', 'signup', 'invite'] as const).map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setAuthMode(m)}
                  style={[
                    styles.modeBtn,
                    {
                      backgroundColor: authMode === m ? theme.accent : theme.backgroundSelected,
                      borderColor: authMode === m ? theme.accent : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: authMode === m ? '#020617' : theme.textSecondary,
                      fontWeight: '700',
                      fontSize: 12.5,
                    }}
                  >
                    {m === 'login' ? 'Login' : m === 'invite' ? 'Invite' : 'Sign Up'}
                  </Text>
                </Pressable>
              ))}
            </View>

            {authMode === 'invite' && (
              <TextInput
                value={inviteToken}
                onChangeText={setInviteToken}
                autoCapitalize="none"
                placeholder="Paste Invite Token from Founder / Admin"
                placeholderTextColor={theme.textSecondary}
                style={[styles.input, { backgroundColor: theme.background, borderColor: theme.border, color: theme.text }]}
              />
            )}
            {(authMode === 'signup' || authMode === 'invite') && (
              <TextInput
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="Display Name"
                placeholderTextColor={theme.textSecondary}
                style={[styles.input, { backgroundColor: theme.background, borderColor: theme.border, color: theme.text }]}
              />
            )}
            <TextInput
              value={identifier}
              onChangeText={setIdentifier}
              autoCapitalize="none"
              placeholder={authMode === 'login' ? 'Email, @username, or phone' : 'Email address'}
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { backgroundColor: theme.background, borderColor: theme.border, color: theme.text }]}
            />
            <TextInput
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder="Password (min 8 characters)"
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { backgroundColor: theme.background, borderColor: theme.border, color: theme.text }]}
            />

            <Pressable
              onPress={() => void handleSubmitAuth()}
              disabled={busy}
              style={[styles.primaryBtn, { backgroundColor: theme.accent, opacity: busy ? 0.7 : 1 }]}
            >
              {busy ? (
                <ActivityIndicator size="small" color="#020617" />
              ) : (
                <Text style={{ color: '#020617', fontWeight: '800', fontSize: 13.5 }}>
                  {authMode === 'login' ? 'Login to Account' : authMode === 'invite' ? 'Accept Invite & Sign In' : 'Sign Up · Create Account'}
                </Text>
              )}
            </Pressable>

            <Text style={{ color: theme.textSecondary, fontSize: 11.5 }}>
              Google SSO: {authStatus?.sso?.googleEnabled ? 'Configured on server' : 'Set GOOGLE_OAUTH_CLIENT_ID on dashboard_server.py'}
            </Text>
          </TactileCard>
        )}

        {/* Quick Connect LAN Miner (Operator/Admin) */}
        {canControl && (
          <TactileCard>
            <Text style={{ color: theme.text, fontSize: 14.5, fontWeight: '700' }}>
              Connect LAN ASIC Miner
            </Text>
            <TextInput
              value={minerTarget}
              onChangeText={setMinerTarget}
              autoCapitalize="none"
              placeholder="LAN IP or host:port (e.g. 192.168.1.42:4028)"
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { backgroundColor: theme.background, borderColor: theme.border, color: theme.text }]}
            />
            <TextInput
              value={minerLabel}
              onChangeText={setMinerLabel}
              placeholder="Friendly Name (e.g. Rack Z15 Pro)"
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { backgroundColor: theme.background, borderColor: theme.border, color: theme.text }]}
            />
            <Pressable
              onPress={() => void handleAddMiner()}
              disabled={busy}
              style={[styles.primaryBtn, { backgroundColor: theme.accent }]}
            >
              <Text style={{ color: '#020617', fontWeight: '800', fontSize: 13 }}>
                + Connect LAN Miner
              </Text>
            </Pressable>
          </TactileCard>
        )}

        {/* Backend Host Configurator for Expo Go / LAN Devices */}
        <TactileCard>
          <Text style={{ color: theme.text, fontSize: 14.5, fontWeight: '700' }}>
            Telemetry Server Endpoint
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
            Use your PC&apos;s LAN IP (e.g. http://192.168.x.x:8787) when running on physical iOS or Android Expo Go.
          </Text>
          <TextInput
            value={serverDraft}
            onChangeText={setServerDraft}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="http://127.0.0.1:8787"
            placeholderTextColor={theme.textSecondary}
            style={[styles.input, { backgroundColor: theme.background, borderColor: theme.border, color: theme.text }]}
          />
          <View style={styles.modeTabs}>
            <Pressable
              onPress={handleSaveServer}
              style={[styles.modeBtn, { backgroundColor: theme.accent, borderColor: theme.accent }]}
            >
              <Text style={{ color: '#020617', fontWeight: '800', fontSize: 12.5 }}>Save Host</Text>
            </Pressable>
            <Pressable
              onPress={() => void refreshAll()}
              style={[styles.modeBtn, { backgroundColor: theme.backgroundSelected, borderColor: theme.border }]}
            >
              <Text style={{ color: theme.text, fontWeight: '700', fontSize: 12.5 }}>Test Sync</Text>
            </Pressable>
          </View>
        </TactileCard>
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
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  pillAction: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
  },
  modeTabs: {
    flexDirection: 'row',
    gap: 8,
  },
  modeBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderCurve: 'continuous',
    borderWidth: 1,
    fontSize: 13.5,
  },
  primaryBtn: {
    minHeight: 44,
    borderRadius: 12,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
});
