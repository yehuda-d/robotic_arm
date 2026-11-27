import { StyleSheet, Text, View } from 'react-native';

import type { Bin } from '@shared/protocol';

import { BinIcon } from '@/components/brand/BinIcon';
import { colors, radius, space, type } from '@/theme/tokens';

import { Card } from './Card';

export interface BinCardProps {
  bin: Bin;
  onPress?: () => void;
  /**
   * `row` (default): full-width card from logo-v2.html, illustration beside name, percent and bar.
   * `tile`: compact card for the 3-across Home grid (dashboard-directions.html option C).
   */
  layout?: 'row' | 'tile';
}

/** Bin card: bin illustration, name, fill percent and a bar in the bin color. */
export function BinCard({ bin, onPress, layout = 'row' }: BinCardProps) {
  const pct = Math.round(Math.min(100, Math.max(0, bin.fillPercent)));
  const tile = layout === 'tile';
  return (
    <Card
      onPress={onPress}
      accessibilityLabel={`${bin.name}, מלא ${pct} אחוז`}
      style={tile ? styles.tileCard : styles.rowCard}
    >
      <BinIcon size={tile ? 40 : 56} color={bin.color} />
      <View style={tile ? styles.tileBody : styles.rowBody}>
        {tile ? (
          <>
            <Text style={[styles.pct, styles.center]}>{`${pct}%`}</Text>
            <Text style={[styles.tileName, styles.center]} numberOfLines={1}>
              {bin.name}
            </Text>
          </>
        ) : (
          <>
            <Text style={styles.name} numberOfLines={1}>
              {bin.name}
            </Text>
            <Text style={styles.pct}>{`${pct}%`}</Text>
          </>
        )}
        <View style={styles.track}>
          <View testID="bin-bar-fill" style={[styles.fill, { width: `${pct}%`, backgroundColor: bin.color }]} />
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingHorizontal: space.l },
  rowBody: { flex: 1, minWidth: 0 },
  tileCard: { flex: 1, minWidth: 0, alignItems: 'center', gap: space.s, paddingHorizontal: space.s },
  tileBody: { alignSelf: 'stretch' },
  name: { fontFamily: type.family.bold, fontSize: type.size.m, color: colors.text, textAlign: 'left' },
  tileName: { fontFamily: type.family.semibold, fontSize: type.size.xs, color: colors.muted },
  pct: {
    fontFamily: type.mono,
    fontWeight: type.weight.title,
    fontSize: type.size.l,
    color: colors.text,
    textAlign: 'left',
    fontVariant: ['tabular-nums'],
  },
  center: { textAlign: 'center' },
  track: {
    height: space.s,
    marginTop: space.xs,
    borderRadius: radius.pill,
    backgroundColor: colors.segmentedTrack,
    overflow: 'hidden',
  },
  fill: { height: '100%', borderRadius: radius.pill },
});
