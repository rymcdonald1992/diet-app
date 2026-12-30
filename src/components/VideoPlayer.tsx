// Watches how-to videos inside My Diet (so they work while a phone lock is on: My Diet always stays open).
// Loads YouTube's mobile page in a web view; "Open in YouTube" is there too.
import React, { useEffect, useState } from 'react';
import { Linking, Modal, Platform, Pressable, Text, View } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';
import type { IOSWebViewProps } from 'react-native-webview/lib/WebViewTypes';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C } from './ui';

const WebView = RNWebView as unknown as React.ComponentType<IOSWebViewProps>;

let show: ((v: { url: string; title: string } | null) => void) | null = null;

/** Plays a video (or opens a YouTube search) in the app. */
export function playVideo(url: string, title = 'How-to video') {
  if (Platform.OS === 'web' || !show) {
    Linking.openURL(url);
    return;
  }
  show({ url, title });
}

/** YouTube's mobile site plays in a web view without the embed restrictions. */
const mobile = (url: string) => url.replace('://www.youtube.com/', '://m.youtube.com/');

/** Mount once at the root of the app. */
export function VideoPlayerHost() {
  const [video, setVideo] = useState<{ url: string; title: string } | null>(null);
  const insets = useSafeAreaInsets();
  useEffect(() => {
    show = setVideo;
    return () => {
      show = null;
    };
  }, []);
  return (
    <Modal visible={!!video} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setVideo(null)}>
      <View style={{ flex: 1, backgroundColor: '#000', paddingBottom: insets.bottom }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12, backgroundColor: C.card }}>
          <Pressable onPress={() => setVideo(null)} hitSlop={10}>
            <Text style={{ color: C.primary, fontSize: 16, fontWeight: '700' }}>Done</Text>
          </Pressable>
          <Text style={{ flex: 1, textAlign: 'center', fontSize: 15, fontWeight: '700', color: C.text, marginHorizontal: 8 }} numberOfLines={1}>
            {video?.title}
          </Text>
          <Pressable onPress={() => video && Linking.openURL(video.url)} hitSlop={10}>
            <Text style={{ color: C.primary, fontSize: 14, fontWeight: '600' }}>YouTube ↗</Text>
          </Pressable>
        </View>
        {video ? (
          <WebView
            source={{ uri: mobile(video.url) }}
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            style={{ flex: 1, backgroundColor: '#000' }}
          />
        ) : null}
      </View>
    </Modal>
  );
}
