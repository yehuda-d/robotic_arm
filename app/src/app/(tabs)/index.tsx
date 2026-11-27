import { useRouter } from 'expo-router';
import { Hand, ServerOff } from 'lucide-react-native';
import { Image, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import type { ArmState, SortEventView } from '@shared/protocol';

import { ArmDiagram } from '@/components/arm/ArmDiagram';
import { Logo } from '@/components/brand/Logo';
import { BinCard } from '@/components/ui/BinCard';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConnectionPill, type ConnectionState } from '@/components/ui/ConnectionPill';
import { EmptyState } from '@/components/ui/EmptyState';
import { HeroHeader } from '@/components/ui/HeroHeader';
import { JointChip } from '@/components/ui/JointChip';
import { absoluteUrl } from '@/lib/api';
import { useConnection } from '@/lib/connection';
import { colors, radius, space, type } from '@/theme/tokens';

const RECENT = 5;
const TILE_COLUMNS = 3;
const UNKNOWN_ARM: ArmState = { mode: 'ready', base: null, right: null, left: null, gripper: null };

/** Relative age such as "לפני 5 דק׳" from an ISO timestamp. */
function timeAgo(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const min = Math.max(0, Math.round((now - t) / 60000));
  if (min < 1) return 'עכשיו';
  if (min < 60) return `לפני ${min} דק׳`;
  const h = Math.round(min / 60);
  if (h < 24) return `לפני ${h} ש׳`;
  return `לפני ${Math.round(h / 24)} ימים`;
}

function RecentItem({ ev }: { ev: SortEventView }) {
  const uri = absoluteUrl(ev.photoUrl);
  return (
    <Card style={styles.recentCard}>
      {uri ? (
        <Image source={{ uri }} style={styles.thumb} accessibilityIgnoresInvertColors />
      ) : (
        <View style={[styles.thumb, styles.thumbEmpty]} />
      )}
      <View style={styles.recentBody}>
        <Text style={styles.recentName} numberOfLines={1}>
          {ev.wasteTypeName}
        </Text>
        <View style={styles.binTag}>
          <View style={[styles.binDot, { backgroundColor: ev.binColor }]} />
          <Text style={styles.binName} numberOfLines={1}>
            {ev.binName}
          </Text>
        </View>
      </View>
      <Text style={styles.age}>{timeAgo(ev.createdAt)}</Text>
    </Card>
  );
}

export default function Home() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { server, armOnline, latencyMs, arm, limits, bins, history } = useConnection();

  const pill: ConnectionState = server === 'connected' ? (armOnline ? 'connected' : 'arm-offline') : server;
  const unavailable = server === 'no-server' || server === 'unreachable';
  const usable = server === 'connected' && armOnline;
  const state = arm ?? UNKNOWN_ARM;
  const tileWidth = (width - space.l * 2 - space.s * (TILE_COLUMNS - 1)) / TILE_COLUMNS;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <HeroHeader
        title={<Logo variant="horizontal-dark" />}
        right={<ConnectionPill state={pill} latencyMs={latencyMs ?? undefined} />}
      >
        {limits && <ArmDiagram state={state} limits={limits} />}
        <View style={styles.chips}>
          <JointChip label="בסיס" angle={state.base} />
          <JointChip label="ימני" angle={state.right} />
          <JointChip label="שמאלי" angle={state.left} />
          <JointChip
            label="תפסנית"
            kind="gripper"
            angle={state.gripper}
            gripperOpen={limits ? state.gripper != null && state.gripper >= limits.gripper.open : undefined}
          />
        </View>
      </HeroHeader>

      {unavailable ? (
        <EmptyState
          icon={<ServerOff size={40} color={colors.muted} />}
          title={server === 'unreachable' ? 'השרת לא זמין' : 'הגדירו כתובת שרת'}
          body={
            server === 'unreachable'
              ? 'לא הצלחנו להתחבר לשרת. בדקו את הכתובת ואת רשת ה-Wi-Fi.'
              : 'כדי לראות את הזרוע והפחים, הזינו את כתובת השרת בהגדרות.'
          }
          action={<Button label="להגדרות" onPress={() => router.push('/settings')} />}
        />
      ) : (
        <View style={styles.body}>
          {bins.length === 0 ? (
            <Text style={styles.hint}>עוד לא הוגדרו פחים. אפשר להוסיף בלשונית פסולת.</Text>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.binRow}>
              {bins.map((b) => (
                <View key={b.id} style={{ width: tileWidth }}>
                  <BinCard bin={b} layout="tile" onPress={() => router.push(`/editor?kind=bin&id=${b.id}`)} />
                </View>
              ))}
            </ScrollView>
          )}

          <View style={styles.actions}>
            <View style={styles.action}>
              <Button
                label="שליטה ידנית"
                icon={(c) => <Hand size={20} color={c} />}
                disabled={!usable}
                onPress={() => router.push('/control')}
              />
            </View>
            <View style={styles.action}>
              <Button label="מיון אוטומטי" variant="secondary" disabled />
              <View style={styles.soon} pointerEvents="none">
                <Text style={styles.soonText}>בקרוב</Text>
              </View>
            </View>
          </View>

          <Text style={styles.sectionTitle} accessibilityRole="header">
            פעילות אחרונה
          </Text>
          {history.length === 0 ? (
            <Text style={styles.hint}>עוד לא בוצע מיון.</Text>
          ) : (
            history.slice(0, RECENT).map((ev) => <RecentItem key={ev.id} ev={ev} />)
          )}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: space.xl },
  chips: { flexDirection: 'row', gap: space.s, marginTop: space.s },
  body: { paddingHorizontal: space.l, paddingTop: space.l, gap: space.m },
  binRow: { gap: space.s },
  actions: { flexDirection: 'row', gap: space.s },
  action: { flex: 1 },
  soon: {
    position: 'absolute',
    top: -space.s,
    start: space.s,
    backgroundColor: colors.tealTint,
    borderColor: colors.tealTintBorder,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: space.s,
    paddingVertical: space.xs,
  },
  soonText: { fontFamily: type.family.semibold, fontSize: type.size.xs, color: colors.tealText },
  sectionTitle: { fontFamily: type.family.bold, fontSize: type.size.m, color: colors.text, marginTop: space.s },
  hint: { fontFamily: type.family.regular, fontSize: type.size.s, color: colors.muted },
  recentCard: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  thumb: { width: 44, height: 44, borderRadius: radius.card },
  thumbEmpty: { backgroundColor: colors.segmentedTrack },
  recentBody: { flex: 1, minWidth: 0, gap: space.xs },
  recentName: { fontFamily: type.family.semibold, fontSize: type.size.m, color: colors.text, textAlign: 'left' },
  binTag: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  binDot: { width: 8, height: 8, borderRadius: radius.pill },
  binName: { fontFamily: type.family.regular, fontSize: type.size.xs, color: colors.muted },
  age: { fontFamily: type.family.regular, fontSize: type.size.xs, color: colors.muted },
});
