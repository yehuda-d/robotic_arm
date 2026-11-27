import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import type { ArmLimits } from '@shared/protocol';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConnectionPill, type ConnectionState } from '@/components/ui/ConnectionPill';
import { HeroHeader } from '@/components/ui/HeroHeader';
import { api } from '@/lib/api';
import { useConnection } from '@/lib/connection';
import { getServerUrl, setServerUrl } from '@/lib/settings';
import { colors, radius, space, type } from '@/theme/tokens';

const JOINTS: { key: 'base' | 'right' | 'left' | 'gripper'; label: string }[] = [
  { key: 'base', label: 'בסיס' },
  { key: 'right', label: 'ימני' },
  { key: 'left', label: 'שמאלי' },
  { key: 'gripper', label: 'תפסנית' },
];

const SIM_FAILED = 'המיון המדומה נכשל';

export default function Settings() {
  const { server, armOnline, latencyMs, limits, connect } = useConnection();
  const [url, setUrl] = useState('');
  const [simError, setSimError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getServerUrl().then((saved) => {
      if (alive && saved) setUrl(saved);
    });
    return () => {
      alive = false;
    };
  }, []);

  const pill: ConnectionState = server === 'connected' ? (armOnline ? 'connected' : 'arm-offline') : server;

  const save = async () => {
    const value = url.trim();
    await setServerUrl(value);
    connect(value);
  };

  const simulate = async () => {
    setSimError(null);
    try {
      await api.simulateSort();
    } catch (e) {
      setSimError(e instanceof Error && e.message ? e.message : SIM_FAILED);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <HeroHeader title="הגדרות" right={<ConnectionPill state={pill} latencyMs={latencyMs ?? undefined} />} />
      <View style={styles.body}>
        <Text style={styles.sectionTitle} accessibilityRole="header">
          כתובת השרת
        </Text>
        <Card style={styles.group}>
          <TextInput
            value={url}
            onChangeText={setUrl}
            placeholder="192.168.1.20:3000"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            accessibilityLabel="כתובת השרת"
            style={styles.input}
          />
          <Button label="שמירה וחיבור" onPress={save} />
        </Card>

        <Text style={styles.sectionTitle} accessibilityRole="header">
          גבולות הזרוע
        </Text>
        <Card style={styles.table}>
          {limits ? (
            JOINTS.map((j, i) => (
              <View key={j.key} style={[styles.row, i > 0 && styles.rowBorder]}>
                <Text style={styles.joint}>{j.label}</Text>
                <Text style={styles.range}>{rangeText(limits, j.key)}</Text>
              </View>
            ))
          ) : (
            <Text style={styles.hint}>הגבולות יופיעו לאחר החיבור לשרת.</Text>
          )}
        </Card>

        <Text style={styles.sectionTitle} accessibilityRole="header">
          בדיקות
        </Text>
        <Card style={styles.group}>
          <Button label="מיון מדומה" variant="secondary" disabled={server !== 'connected'} onPress={simulate} />
          {simError != null && (
            <Text style={styles.error} accessibilityLiveRegion="polite">
              {simError}
            </Text>
          )}
        </Card>

        <Text style={styles.version}>{`גרסה ${Constants.expoConfig?.version ?? '1.0.0'}`}</Text>
      </View>
    </ScrollView>
  );
}

function rangeText(limits: ArmLimits, key: keyof Pick<ArmLimits, 'base' | 'right' | 'left' | 'gripper'>): string {
  const l = limits[key];
  return `${l.min}–${l.max}°`;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: space.xl },
  body: { paddingHorizontal: space.l, paddingTop: space.l, gap: space.s },
  sectionTitle: { fontFamily: type.family.bold, fontSize: type.size.m, color: colors.text, marginTop: space.s },
  group: { gap: space.m },
  input: {
    minHeight: 44,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bg,
    paddingHorizontal: space.m,
    fontFamily: type.mono,
    fontSize: type.size.m,
    color: colors.text,
    textAlign: 'left',
    writingDirection: 'ltr',
  },
  table: { paddingVertical: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.line },
  joint: { fontFamily: type.family.regular, fontSize: type.size.m, color: colors.text },
  range: {
    fontFamily: type.mono,
    fontWeight: type.weight.label,
    fontSize: type.size.m,
    color: colors.text,
    writingDirection: 'ltr',
    fontVariant: ['tabular-nums'],
  },
  hint: { fontFamily: type.family.regular, fontSize: type.size.s, color: colors.muted, paddingVertical: space.m },
  error: { fontFamily: type.family.regular, fontSize: type.size.s, color: colors.text },
  version: {
    fontFamily: type.family.regular,
    fontSize: type.size.xs,
    color: colors.muted,
    textAlign: 'center',
    marginTop: space.l,
  },
});
