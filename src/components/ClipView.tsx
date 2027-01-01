// Plays a short clip stored in the app (base64 mp4) inline, looping and muted, with no network needed.
import React from 'react';
import { Platform, View } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';
import type { IOSWebViewProps } from 'react-native-webview/lib/WebViewTypes';

const WebView = RNWebView as unknown as React.ComponentType<IOSWebViewProps>;

const page = (src: string) => `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>html,body{margin:0;padding:0;background:#000;height:100%;overflow:hidden}video{width:100%;height:100%;object-fit:contain;display:block}</style></head>
<body><video src="${src}" autoplay loop muted playsinline controls></video></body></html>`;

export function ClipView({ data, aspect }: { data: string; aspect?: number }) {
  const src = `data:video/mp4;base64,${data}`;
  return (
    <View style={{ width: '100%', aspectRatio: aspect ?? 960 / 538, backgroundColor: '#000', borderRadius: 10, overflow: 'hidden', marginTop: 8 }}>
      {Platform.OS === 'web'
        ? React.createElement('video', { src, autoPlay: true, loop: true, muted: true, playsInline: true, controls: true, style: { width: '100%', height: '100%' } })
        : (
          <WebView
            source={{ html: page(src) }}
            originWhitelist={['*']}
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            scrollEnabled={false}
            style={{ flex: 1, backgroundColor: '#000' }}
          />
        )}
    </View>
  );
}
