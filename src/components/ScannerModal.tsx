import { CameraView, useCameraPermissions } from 'expo-camera';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, C, s } from './ui';

/** Full-screen barcode scanner. Calls onCode once per scan; `busy` shows a lookup spinner. */
export function ScannerModal(props: ScannerProps) {
  return props.visible ? <Scanner {...props} /> : null;
}

type ScannerProps = { visible: boolean; busy: boolean; onCode: (code: string) => void; onClose: () => void };

function Scanner({
  visible,
  busy,
  onCode,
  onClose,
}: ScannerProps) {
  const [perm, requestPerm] = useCameraPermissions();
  const [typed, setTyped] = useState('');
  const [typing, setTyping] = useState(false);
  const locked = useRef(false);

  // Ask for the camera the first time the scanner opens.
  useEffect(() => {
    if (perm && !perm.granted && perm.canAskAgain) requestPerm();
  }, [perm, requestPerm]);

  // Allow another scan after a lookup finishes (e.g. "not found, try again").
  useEffect(() => {
    if (!busy) locked.current = false;
  }, [busy]);

  const submit = (code: string) => {
    const c = code.replace(/\D/g, '');
    if (locked.current || c.length < 6) return;
    locked.current = true;
    onCode(c);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        {perm?.granted && !typing ? (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
            onBarcodeScanned={busy ? undefined : ({ data }) => submit(data)}
          />
        ) : null}

        <SafeAreaView style={{ flex: 1, justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', padding: 16 }}>
            <Pressable onPress={onClose} hitSlop={12}>
              <Text style={{ color: '#fff', fontSize: 17, fontWeight: '600' }}>Cancel</Text>
            </Pressable>
            <Pressable onPress={() => setTyping(!typing)} hitSlop={12}>
              <Text style={{ color: '#fff', fontSize: 17 }}>{typing ? 'Use camera' : 'Type number'}</Text>
            </Pressable>
          </View>

          {typing || (perm && !perm.granted) ? (
            <View style={{ padding: 24, backgroundColor: C.card, margin: 16, borderRadius: 16 }}>
              {perm && !perm.granted && !typing && (
                <>
                  <Text style={{ fontSize: 16, fontWeight: '700', color: C.text, marginBottom: 6 }}>Camera access needed</Text>
                  <Text style={{ color: C.sub, marginBottom: 12 }}>Allow the camera to scan barcodes, or type the number under the barcode instead.</Text>
                  <Button
                    small
                    title={perm.canAskAgain ? 'Allow camera' : 'Open Settings'}
                    onPress={() => (perm.canAskAgain ? requestPerm() : Linking.openSettings())}
                    style={{ marginBottom: 16 }}
                  />
                </>
              )}
              <Text style={{ color: C.sub, marginBottom: 6 }}>Barcode number</Text>
              <View style={s.inputWrap}>
                <TextInput
                  style={s.input}
                  value={typed}
                  onChangeText={setTyped}
                  keyboardType="number-pad"
                  placeholder="e.g. 0 64200 11589 6"
                  placeholderTextColor="#9CA3AF"
                  autoFocus={typing}
                  onSubmitEditing={() => submit(typed)}
                />
              </View>
              <Button title="Look up" onPress={() => submit(typed)} disabled={busy || typed.replace(/\D/g, '').length < 6} style={{ marginTop: 12 }} />
            </View>
          ) : (
            <View style={{ alignItems: 'center' }}>
              <View style={{ width: 280, height: 160, borderWidth: 3, borderColor: '#fff', borderRadius: 16, opacity: 0.9 }} />
              <Text style={{ color: '#fff', marginTop: 16, fontSize: 15 }}>Point at the barcode on the package</Text>
            </View>
          )}

          <View style={{ alignItems: 'center', padding: 24, minHeight: 80 }}>
            {busy && (
              <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.7)', padding: 12, borderRadius: 12 }}>
                <ActivityIndicator color="#fff" />
                <Text style={{ color: '#fff', marginLeft: 10, fontSize: 15 }}>Looking up product…</Text>
              </View>
            )}
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}
