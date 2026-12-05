import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { CAMERA_PATHS, type CameraStatus } from '@shared/protocol';

import { Button } from '@/components/ui/Button';
import { absoluteUrl } from '@/lib/api';
import { colors, jointCard, radius, space, type } from '@/theme/tokens';

import { MjpegView } from './MjpegView';

const STALL_MS = 3000;

export interface CameraViewProps {
  status: CameraStatus;
  serverConnected: boolean;
  /** False when the screen is not focused: the stream is closed to save bandwidth. */
  active: boolean;
}

/** Camera area of the control screen: placeholder when off, live MJPEG when on, tap for fullscreen. */
export function CameraView({ status, serverConnected, active }: CameraViewProps) {
  const uri = absoluteUrl(CAMERA_PATHS.stream);
  const live = status.online && serverConnected && active && uri != null;
  const flowing = status.fps > 0;
  const [stalled, setStalled] = useState(false);
  const [full, setFull] = useState(false);

  useEffect(() => {
    setStalled(false);
    if (!live || flowing) return;
    const t = setTimeout(() => setStalled(true), STALL_MS);
    return () => clearTimeout(t);
  }, [live, flowing]);

  useEffect(() => {
    if (!live) setFull(false);
  }, [live]);

  const tag = !live ? 'CAM · OFF' : stalled ? 'CAM · STALLED' : 'CAM · LIVE';

  return (
    <View style={styles.cam}>
      {live ? (
        <>
          <Pressable
            style={StyleSheet.absoluteFill}
            accessibilityRole="button"
            accessibilityLabel="וידאו מהמצלמה, לחצו להגדלה"
            onPress={() => setFull(true)}
          >
            <MjpegView uri={uri} fit="cover" />
          </Pressable>
          {stalled ? (
            <View style={styles.stalled} pointerEvents="none">
              <Text style={styles.stalledText}>התמונה לא מתעדכנת</Text>
            </View>
          ) : null}
        </>
      ) : (
        <>
          <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id="cam" x1="0.3" y1="0" x2="0.7" y2="1">
                <Stop offset="0" stopColor={colors.cameraFrom} />
                <Stop offset="1" stopColor={colors.cameraTo} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill="url(#cam)" />
          </Svg>
          <View style={[styles.corner, styles.cornerTopEnd]} />
          <View style={[styles.corner, styles.cornerBottomEnd]} />
          <View style={[styles.corner, styles.cornerBottomStart]} />
          <Svg width={26} height={26} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
            <Path d="M4 8h3l2-3h6l2 3h3v11H4z" stroke={colors.cameraIcon} strokeWidth={1.6} fill="none" strokeLinejoin="round" />
            <Circle cx="12" cy="13" r="3.5" stroke={colors.cameraIcon} strokeWidth={1.6} fill="none" />
          </Svg>
          <Text style={styles.camText}>המצלמה לא מחוברת</Text>
        </>
      )}
      <Text style={styles.camTag} pointerEvents="none">
        {tag}
      </Text>

      <Modal visible={full} transparent animationType="fade" onRequestClose={() => setFull(false)}>
        <View style={styles.scrim}>
          {uri != null ? (
            <View style={styles.full}>
              <MjpegView uri={uri} fit="contain" />
            </View>
          ) : null}
          <Button label="סגור" variant="secondary" onPress={() => setFull(false)} />
        </View>
      </Modal>
    </View>
  );
}

const CORNER = 16;

const styles = StyleSheet.create({
  cam: {
    height: 180,
    borderRadius: radius.control,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.s,
  },
  corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: colors.muted },
  cornerTopEnd: { top: space.m, end: space.m, borderTopWidth: 2, borderEndWidth: 2, borderTopEndRadius: space.xs },
  cornerBottomEnd: { bottom: space.m, end: space.m, borderBottomWidth: 2, borderEndWidth: 2, borderBottomEndRadius: space.xs },
  cornerBottomStart: { bottom: space.m, start: space.m, borderBottomWidth: 2, borderStartWidth: 2, borderBottomStartRadius: space.xs },
  camTag: {
    position: 'absolute',
    top: space.s,
    start: space.m,
    fontFamily: type.family.bold,
    fontSize: type.size.xs,
    color: colors.cameraIcon,
    backgroundColor: jointCard.fill,
    paddingHorizontal: space.s,
    borderRadius: radius.pill,
    overflow: 'hidden',
    letterSpacing: 1,
    writingDirection: 'ltr',
  },
  camText: { fontFamily: type.family.regular, fontSize: type.size.xs, color: colors.cameraIcon },
  stalled: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.scrim,
  },
  stalledText: { fontFamily: type.family.bold, fontSize: type.size.s, color: colors.card },
  scrim: {
    flex: 1,
    backgroundColor: colors.scrim,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.l,
    padding: space.l,
  },
  full: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.control, overflow: 'hidden' },
});
