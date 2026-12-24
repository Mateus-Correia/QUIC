import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, View } from 'react-native';

import { Button, Card, Row, Screen, T } from '@/components/ui';
import { notificationTarget, type AppNotification } from '@/lib/notifications';
import { useApp } from '@/store/app-store';
import { radius, space, useTheme } from '@/theme';

/** "agora", "há 5 min", "há 3 h", "ontem", "12/12" */
function when(iso: string, now = Date.now()) {
  const diff = Math.max(0, now - new Date(iso).getTime());
  const min = Math.round(diff / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  if (h < 48) return 'ontem';
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default function Notifications() {
  const { notifications, unreadCount, markNotificationsRead, refreshNotifications } = useApp();
  const { c } = useTheme();

  // Ao abrir, busca de novo (caso o Realtime tenha perdido algo com o app em segundo plano).
  useFocusEffect(
    useCallback(() => {
      refreshNotifications().catch(() => {});
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const open = (n: AppNotification) => {
    markNotificationsRead([n.id]).catch(() => {});
    router.push(notificationTarget(n) as '/today');
  };

  return (
    <Screen edges={['bottom']} contentStyle={{ paddingTop: space.lg }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="h2">Notificações</T>
        {unreadCount > 0 && (
          <Button
            testID="notifications-read-all"
            title="Marcar como lidas"
            kind="ghost"
            onPress={() => markNotificationsRead().catch(() => {})}
          />
        )}
      </Row>

      {notifications.length === 0 ? (
        <Card>
          <T v="title">Nada por aqui ainda</T>
          <T muted>
            Avisamos quando alguém entrar no seu grupo, quando a carona for pausada ou retomada e quando sua reserva for
            confirmada. No celular, também lembramos 10 minutos antes do embarque.
          </T>
        </Card>
      ) : (
        <View style={{ gap: space.sm }}>
          {notifications.map((n) => {
            const unread = !n.readAt;
            return (
              <Pressable
                key={n.id}
                testID={`notification-${n.kind}`}
                accessibilityRole="button"
                accessibilityLabel={`${unread ? 'Nova. ' : ''}${n.title}. ${n.body}`}
                onPress={() => open(n)}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  gap: space.md,
                  padding: space.md,
                  borderRadius: radius.md,
                  borderWidth: 1,
                  borderColor: unread ? c.primarySoft : c.border,
                  backgroundColor: pressed ? c.surfaceAlt : unread ? c.primarySoft : c.surface,
                })}>
                <View
                  style={{
                    width: 8,
                    height: 8,
                    marginTop: 7,
                    borderRadius: 4,
                    backgroundColor: unread ? c.primary : 'transparent',
                  }}
                />
                <View style={{ flex: 1, gap: 2 }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <T v="bodyLg" style={{ fontWeight: '700', flexShrink: 1 }} color={unread ? c.primaryInk : undefined}>
                      {n.title}
                    </T>
                    <T v="caption" muted>
                      {when(n.createdAt)}
                    </T>
                  </Row>
                  <T muted>{n.body}</T>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
    </Screen>
  );
}
