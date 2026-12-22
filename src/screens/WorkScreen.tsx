import React, { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';
import type { IOSWebViewProps } from 'react-native-webview/lib/WebViewTypes';
import { Button, C, Card, Field, H, Row, Sub } from '../components/ui';
import { useStore } from '../store';
import { allowedUrl, normalizeSite, siteDomain } from '../work';
import { pendingSummary } from '../lockGuard';

// The package's combined iOS + Android + Windows props type resolves to never; this app is iPhone-only.
type WebHandle = { goBack(): void; goForward(): void; reload(): void; injectJavaScript(js: string): void };
const WebView = RNWebView as unknown as React.ComponentType<IOSWebViewProps & { ref?: React.Ref<WebHandle> }>;

function NavBtn({ label, onPress, on = true }: { label: string; onPress: () => void; on?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={!on} style={{ paddingHorizontal: 12, paddingVertical: 6 }}>
      <Text style={{ fontSize: 20, color: on ? C.primary : C.line }}>{label}</Text>
    </Pressable>
  );
}

/** Your one work website, inside My Diet so it still opens while the phone is locked. */
export function WorkScreen() {
  const { data, update } = useStore();
  const site = data.workSite;
  const [editing, setEditing] = useState(false);
  if (!site || editing) return <SiteSetup onDone={() => setEditing(false)} />;
  return <WorkBrowser key={site} site={site} onSettings={() => setEditing(true)} clear={() => update((d) => ({ ...d, workSite: '' }))} />;
}

function SiteSetup({ onDone }: { onDone: () => void }) {
  const { data, update } = useStore();
  const [text, setText] = useState(data.workSite.replace(/^https:\/\//, ''));
  const waiting = data.lockPending?.workSite;
  const save = () => {
    const url = normalizeSite(text);
    if (!url) {
      Alert.alert('That doesn’t look like a web address', 'Type it the way it appears in Safari, e.g. app.yourfirm.com');
      return;
    }
    update((d) => ({ ...d, workSite: url }));
    onDone();
  };
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <Text style={{ fontSize: 28, fontWeight: '800', color: C.text, marginBottom: 12 }}>💼 Work</Text>
      <Card>
        <H>Your work website</H>
        <Sub style={{ marginBottom: 10 }}>
          Opens your practice management system right here in My Diet, so it works even while your phone is locked. Only this one site
          loads: links to anywhere else are blocked (Google or Microsoft sign-in pages are allowed so you can log in).
        </Sub>
        <Field label="Web address" value={text} onChangeText={setText} placeholder="app.yourfirm.com" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
        <Sub style={{ marginTop: 6, marginBottom: 10 }}>
          With Phone locks on, the first site applies now. After that a new address waits until tomorrow, so it can’t be swapped for
          something else on impulse.
        </Sub>
        {waiting ? <Sub style={{ color: C.primary, marginBottom: 10 }}>⏳ Starting tomorrow: {waiting.replace(/^https:\/\//, '')}</Sub> : null}
        <Row style={{ gap: 8 }}>
          <Button title="Save" onPress={save} style={{ flex: 1 }} />
          {data.workSite ? <Button kind="ghost" title="Cancel" onPress={onDone} style={{ flex: 1 }} /> : null}
        </Row>
      </Card>
    </ScrollView>
  );
}

function WorkBrowser({ site, onSettings, clear }: { site: string; onSettings: () => void; clear: () => void }) {
  const { data } = useStore();
  const web = useRef<WebHandle>(null);
  const [nav, setNav] = useState({ back: false, forward: false, loading: true });
  const [uri, setUri] = useState(site);
  const lastBlock = useRef(0);
  const blocked = (url: string) => {
    if (Date.now() - lastBlock.current < 1500) return;
    lastBlock.current = Date.now();
    Alert.alert('Only your work site opens here', `${url.replace(/^https?:\/\//, '').slice(0, 80)} isn’t part of ${siteDomain(site)}.`);
  };
  const pending = pendingSummary(data).filter((x) => x.startsWith('work site'));
  return (
    <View style={{ flex: 1 }}>
      <Row style={{ alignItems: 'center', borderBottomWidth: 1, borderBottomColor: C.line, backgroundColor: C.card }}>
        <NavBtn label="‹" onPress={() => web.current?.goBack()} on={nav.back} />
        <NavBtn label="›" onPress={() => web.current?.goForward()} on={nav.forward} />
        <NavBtn label="⟳" onPress={() => web.current?.reload()} />
        <NavBtn
          label="⌂"
          onPress={() => (uri === site ? web.current?.injectJavaScript(`location.href=${JSON.stringify(site)};true;`) : setUri(site))}
        />
        <Text numberOfLines={1} style={{ flex: 1, textAlign: 'center', color: C.sub, fontSize: 13 }}>
          {nav.loading ? 'Loading…' : siteDomain(site)}
        </Text>
        <NavBtn
          label="⚙️"
          onPress={() =>
            Alert.alert('Work site', site.replace(/^https:\/\//, ''), [
              { text: 'Change site', onPress: onSettings },
              { text: 'Remove', style: 'destructive', onPress: clear },
              { text: 'Close', style: 'cancel' },
            ])
          }
        />
      </Row>
      {pending.length ? <Sub style={{ padding: 6, textAlign: 'center' }}>⏳ Starting tomorrow: {pending.join(', ')}</Sub> : null}
      <WebView
        ref={web}
        source={{ uri }}
        style={{ flex: 1 }}
        sharedCookiesEnabled
        allowsBackForwardNavigationGestures
        pullToRefreshEnabled
        allowsInlineMediaPlayback
        onNavigationStateChange={(s) => setNav({ back: s.canGoBack, forward: s.canGoForward, loading: s.loading })}
        // Only the top-level page is checked: pieces a page loads inside itself (fonts, frames) can't be browsed to.
        onShouldStartLoadWithRequest={(r) => {
          if (r.isTopFrame === false || allowedUrl(r.url, site)) return true;
          blocked(r.url);
          return false;
        }}
        // Links that open a new window: load them here if they're part of the site.
        onOpenWindow={(e) => {
          const url = e.nativeEvent.targetUrl;
          if (allowedUrl(url, site)) setUri(url);
          else blocked(url);
        }}
      />
    </View>
  );
}
