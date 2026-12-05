import { WebView } from 'react-native-webview';

import { colors } from '@/theme/tokens';

export interface MjpegViewProps {
  uri: string;
  fit: 'cover' | 'contain';
}

const page = (uri: string, fit: string): string =>
  `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">` +
  `<style>html,body{margin:0;padding:0;height:100%;background:${colors.cameraTo};overflow:hidden}` +
  `img{width:100%;height:100%;object-fit:${fit};display:block}</style></head>` +
  `<body><img src="${uri}"></body></html>`;

/** Native MJPEG player: a WebView with one full-size <img>, which streams multipart/x-mixed-replace. */
export function MjpegView({ uri, fit }: MjpegViewProps) {
  return (
    <WebView
      originWhitelist={['*']}
      scrollEnabled={false}
      pointerEvents="none"
      style={{ flex: 1, backgroundColor: colors.cameraTo }}
      source={{ html: page(uri, fit) }}
    />
  );
}
