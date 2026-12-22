import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform, LayoutAnimation, UIManager } from 'react-native';
import { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, usePathname } from 'expo-router';

// Enable LayoutAnimation for Android
if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

// Exactly 5 allowed primary navigation tabs
const ALLOWED_TABS = ['home', 'bookings', 'wallet/index', 'notifications/index', 'profile/index'];

export default function FloatingCustomTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();

  const currentRoute = state.routes[state.index];
  const nestedState = (currentRoute as any)?.state;
  const nestedRouteName = nestedState?.routes?.[nestedState?.index]?.name;

  const isServiceSection =
    pathname.includes('/bookings/create') ||
    nestedRouteName === 'create';

  // Hide floating tab bar only on active live-tracking ([id]) and cart screens so forms and maps are never obscured
  if (
    nestedRouteName === '[id]' ||
    currentRoute?.name === 'cart/index' ||
    currentRoute?.name === 'cart' ||
    pathname.includes('/cart') ||
    (pathname.includes('/bookings/') && !pathname.includes('/bookings/create') && pathname !== '/bookings')
  ) {
    return null;
  }

  // Strictly filter to only the 5 allowed primary tabs
  const visibleRoutes = state.routes.filter(route => ALLOWED_TABS.includes(route.name));

  const getTabInfo = (routeName: string) => {
    switch (routeName) {
      case 'home':
        return { label: 'Home', iconActive: 'home', iconInactive: 'home-outline' };
      case 'bookings':
        return { label: 'Bookings', iconActive: 'calendar', iconInactive: 'calendar-outline' };
      case 'wallet/index':
        return { label: 'Services', iconActive: 'grid', iconInactive: 'grid-outline' };
      case 'notifications/index':
        return { label: 'Alerts', iconActive: 'notifications', iconInactive: 'notifications-outline' };
      case 'profile/index':
        return { label: 'Profile', iconActive: 'person', iconInactive: 'person-outline' };
      default:
        return { label: 'Tab', iconActive: 'ellipse', iconInactive: 'ellipse-outline' };
    }
  };

  const triggerSmoothAppleAnimation = () => {
    if (Platform.OS !== 'web') {
      LayoutAnimation.configureNext({
        duration: 300,
        create: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity },
        update: { type: LayoutAnimation.Types.spring, springDamping: 0.78 },
        delete: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity },
      });
    }
  };

  return (
    <View style={[styles.container, { paddingBottom: Math.max(6, insets.bottom), paddingLeft: insets.left, paddingRight: insets.right }]}>
      <View style={styles.pillBar}>
        {visibleRoutes.map((route) => {
          const isFocused = isServiceSection
            ? route.name === 'wallet/index'
            : route.name !== 'wallet/index' && currentRoute.key === route.key;
          const { label, iconActive, iconInactive } = getTabInfo(route.name);

          const onPress = () => {
            triggerSmoothAppleAnimation();

            if (route.name === 'wallet/index') {
              if (isServiceSection) {
                return;
              }
              router.push('/(customer)/bookings/create');
              return;
            }

            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });

            if (!isFocused && !event.defaultPrevented) {
              if (route.name === 'bookings') {
                navigation.navigate('bookings', { screen: 'index' });
              } else {
                navigation.navigate(route.name);
              }
            }
          };

          return (
            <TouchableOpacity
              key={route.key}
              activeOpacity={0.85}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected: isFocused }}
              onPress={onPress}
              style={styles.tabItem}
            >
              <View style={[styles.indicator, isFocused && styles.selected]} />
              <Ionicons name={(isFocused ? iconActive : iconInactive) as any}
                size={21} color={isFocused ? '#5416AF' : '#647084'} />
              <Text style={[styles.label, isFocused && styles.activeLabel]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#FFFFFF', alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#DDE0E7',
  },
  pillBar: { flexDirection: 'row', width: '100%', maxWidth: 560 },
  tabItem: { flex: 1, alignItems: 'center', paddingBottom: 4, gap: 4 },
  indicator: { height: 3, width: 32, borderRadius: 2, marginBottom: 4 },
  selected: { backgroundColor: '#5416AF' },
  label: { fontSize: 11, fontWeight: '500', color: '#576174', textAlign: 'center' },
  activeLabel: { fontWeight: '700', color: '#5416AF' },
});
