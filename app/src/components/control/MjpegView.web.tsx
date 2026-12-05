import { colors } from '@/theme/tokens';

import type { MjpegViewProps } from './MjpegView';

/** Web MJPEG player: browsers stream multipart/x-mixed-replace natively in an <img>. */
export function MjpegView({ uri, fit }: MjpegViewProps) {
  return (
    <img
      src={uri}
      alt=""
      style={{ width: '100%', height: '100%', objectFit: fit, display: 'block', backgroundColor: colors.cameraTo, pointerEvents: 'none' }}
    />
  );
}
