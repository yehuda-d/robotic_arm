import { useEffect, useRef } from 'react';

import { colors } from '@/theme/tokens';

import type { MjpegViewProps } from './MjpegView';

/** Web MJPEG player: browsers stream multipart/x-mixed-replace natively in an <img>. */
export function MjpegView({ uri, fit }: MjpegViewProps) {
  const ref = useRef<HTMLImageElement>(null);
  // Clearing src on unmount makes the browser drop the MJPEG connection at once.
  useEffect(() => {
    const img = ref.current;
    return () => {
      if (img) img.src = '';
    };
  }, []);
  return (
    <img
      ref={ref}
      src={uri}
      alt=""
      style={{ width: '100%', height: '100%', objectFit: fit, display: 'block', backgroundColor: colors.cameraTo, pointerEvents: 'none' }}
    />
  );
}
