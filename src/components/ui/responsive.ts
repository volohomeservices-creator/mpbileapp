import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function layoutFor(width: number, fontScale: number, bottom: number) {
  const room = width / Math.max(1, fontScale);
  const tabBottom = Math.max(12, bottom + 6);
  return {
    compact: room < 420,
    narrow: room < 350,
    stack: room < 300,
    tabBottom,
    tabClearance: tabBottom + 84,
    categoryColumns: room < 350 ? 2 : room < 460 ? 3 : 4,
    actionColumns: room < 460 ? 2 : 4,
  };
}

export function useResponsiveLayout() {
  const { width, fontScale } = useWindowDimensions();
  const { left, right, bottom } = useSafeAreaInsets();
  return layoutFor(width - left - right, fontScale, bottom);
}
