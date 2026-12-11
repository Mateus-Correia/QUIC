import { StyleSheet, View } from 'react-native';

import type { Stop } from '@/data/types';
import { space, useTheme } from '@/theme';

import { T } from './ui';

/** Linha do tempo das paradas do Click — o "mapa" minimalista da Fase 0. */
export function RouteTimeline({ stops }: { stops: Stop[] }) {
  const { c } = useTheme();
  return (
    <View>
      {stops.map((s, i) => {
        const last = i === stops.length - 1;
        const isMine = !!s.me;
        const dot = isMine ? c.primary : s.kind === 'start' || s.kind === 'end' ? c.textMuted : c.border;
        return (
          <View key={`${s.time}-${s.label}`} style={styles.row}>
            <T v="caption" muted={!isMine} style={styles.time}>
              {s.time}
            </T>
            <View style={styles.rail}>
              <View
                style={[
                  styles.dot,
                  { backgroundColor: isMine ? c.primary : c.surface, borderColor: dot },
                  isMine && styles.dotMine,
                ]}
              />
              {!last && <View style={[styles.line, { backgroundColor: c.border }]} />}
            </View>
            <View style={styles.label}>
              <T v={isMine ? 'body' : 'caption'} muted={!isMine} style={isMine ? { fontWeight: '700' } : undefined}>
                {s.label}
              </T>
              {isMine && (
                <T v="caption" color={c.primaryInk}>
                  {s.kind === 'pickup' ? 'Você embarca aqui' : 'Você desce aqui'}
                </T>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', minHeight: 48 },
  time: { width: 44, paddingTop: 1 },
  rail: { width: 24, alignItems: 'center' },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, marginTop: 3 },
  dotMine: { width: 16, height: 16, borderRadius: 8, marginTop: 1 },
  line: { flex: 1, width: 2, marginVertical: 2 },
  label: { flex: 1, paddingLeft: space.sm, paddingBottom: space.sm, gap: 2 },
});
