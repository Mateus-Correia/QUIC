import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useApp } from '@/store/app-store';
import { fonts, radius, useTheme } from '@/theme';

import { T } from './ui';

/** Sino do topo: abre as notificações e mostra quantas não foram lidas. */
export function Bell() {
  const { unreadCount } = useApp();
  const { c } = useTheme();
  const label = unreadCount
    ? `Notificações, ${unreadCount} ${unreadCount === 1 ? 'nova' : 'novas'}`
    : 'Notificações';

  return (
    <Pressable
      testID="bell"
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={() => router.push('/notifications')}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: radius.pill,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? c.surfaceAlt : c.surface,
        borderWidth: 1,
        borderColor: c.border,
      })}>
      <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
        <Path
          d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Z"
          stroke={c.text}
          strokeWidth={1.8}
          strokeLinejoin="round"
        />
        <Path d="M10 20.5a2 2 0 0 0 4 0" stroke={c.text} strokeWidth={1.8} strokeLinecap="round" />
      </Svg>
      {unreadCount > 0 && (
        <View
          testID="bell-badge"
          style={{
            position: 'absolute',
            top: 4,
            right: 4,
            minWidth: 18,
            height: 18,
            paddingHorizontal: 4,
            borderRadius: 9,
            backgroundColor: c.danger,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 2,
            borderColor: c.surface,
          }}>
          <T v="caption" color="#FFFFFF" style={{ fontFamily: fonts.bold, fontSize: 10, lineHeight: 12 }}>
            {unreadCount > 9 ? '9+' : String(unreadCount)}
          </T>
        </View>
      )}
    </Pressable>
  );
}
