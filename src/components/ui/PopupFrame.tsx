import React from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type Props = React.PropsWithChildren<{ sheet?: boolean; dim?: string }>;

/** Keep the entire dialog reachable in short windows and with a keyboard open. */
export function PopupFrame({ children, sheet, dim = 'rgba(15, 10, 35, 0.62)' }: Props) {
  const insets = useSafeAreaInsets();
  const margin = sheet ? 0 : 16;
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: dim }}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{
          flexGrow: 1, alignItems: 'center', justifyContent: sheet ? 'flex-end' : 'center',
          paddingTop: Math.max(16, insets.top), paddingBottom: sheet ? 0 : Math.max(16, insets.bottom),
          paddingLeft: insets.left + margin, paddingRight: insets.right + margin,
        }}
      >
        <View accessibilityViewIsModal style={{ width: '100%', maxWidth: sheet ? 560 : 420, alignItems: 'stretch' }}>
          {children}
          {sheet && <View style={{ height: insets.bottom, backgroundColor: 'white' }} />}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
