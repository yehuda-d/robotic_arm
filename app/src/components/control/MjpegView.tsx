import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { colors } from '@/theme/tokens';

export interface MjpegViewProps {
  uri: string;
  fit: 'cover' | 'contain';
}

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const page = (uri: string, fit: string): string =>
  `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">` +
  `<style>html,body{margin:0;padding:0;height:100%;background:${colors.cameraTo};overflow:hidden}` +
  `img{width:100%;height:100%;object-fit:${fit};display:block}</style></head>` +
  `<body><img src="${esc(uri)}"></body></html>`;

/** Native MJPEG player: a WebView with one full-size <img>, which streams multipart/x-mixed-replace. */
export function MjpegView({ uri, fit }: MjpegViewProps) {
  // Stable source: Android reloads html sources whenever the prop identity changes.
  const source = useMemo(() => ({ html: page(uri, fit) }), [uri, fit]);
  // Android's WebView wrapper ignores its own pointerEvents, so block touches on a plain View around it.
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <WebView
        originWhitelist={['*']}
        scrollEnabled={false}
        style={{ flex: 1, backgroundColor: colors.cameraTo }}
        source={source}
      />
    </View>
  );
}
