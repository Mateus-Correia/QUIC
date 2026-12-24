/**
 * Notificações: caixa de entrada (tabela `notifications`, migração 0008), aviso em
 * tempo real, lembrete local antes do embarque e registro do aparelho para push.
 *
 * As notificações nascem só no servidor (gatilhos → public.notify). Aqui o app lê
 * as suas, marca como lidas e escuta as novas pelo Realtime (a RLS filtra).
 */
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { supabase } from './supabase';

export type NotificationKind =
  | 'welcome'
  | 'ride_published'
  | 'member_joined'
  | 'member_left'
  | 'group_paused'
  | 'group_resumed'
  | 'group_closed'
  | 'reservation_confirmed';

export type AppNotification = {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  data: { groupId?: string };
  readAt: string | null;
  createdAt: string;
};

type Row = { id: string; kind: NotificationKind; title: string; body: string; data: unknown; read_at: string | null; created_at: string };

const toNotification = (r: Row): AppNotification => ({
  id: r.id,
  kind: r.kind,
  title: r.title,
  body: r.body,
  data: r.data && typeof r.data === 'object' ? (r.data as { groupId?: string }) : {},
  readAt: r.read_at,
  createdAt: r.created_at,
});

function db() {
  if (!supabase) throw new Error('Supabase não configurado');
  return supabase;
}

export async function fetchNotifications(limit = 50): Promise<AppNotification[]> {
  const { data, error } = await db()
    .from('notifications')
    .select('id, kind, title, body, data, read_at, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data as Row[]).map(toNotification);
}

/** Marca como lidas (todas as não lidas, se `ids` faltar). A RLS limita às suas. */
export async function markRead(ids?: string[]) {
  const now = new Date().toISOString();
  let q = db().from('notifications').update({ read_at: now }).is('read_at', null);
  if (ids) q = q.in('id', ids);
  const { error } = await q;
  if (error) throw error;
}

/** Escuta as notificações novas do usuário. Devolve a função que para de escutar. */
export function listenNotifications(userId: string, onNew: (n: AppNotification) => void) {
  const client = db();
  const channel = client
    .channel(`notifications:${userId}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
      (payload) => onNew(toNotification(payload.new as Row)),
    )
    .subscribe();
  return () => {
    client.removeChannel(channel);
  };
}

// ---------------------------------------------------------------------------
// Aparelho: permissão, aviso com o app aberto, lembrete local e token de push.
// Web não tem nada disso; o resto do app funciona igual sem.
// ---------------------------------------------------------------------------

const native = Platform.OS === 'ios' || Platform.OS === 'android';

if (native) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: false,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

/** Pede permissão (uma vez). No Android 13+ o pedido só aparece depois de criar o canal. */
export async function ensurePermission(): Promise<boolean> {
  if (!native) return false;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('click', {
      name: 'Caronas',
      // O enum existe (export * de NotificationChannelManager.types); o plugin de import não segue o re-export.
      // eslint-disable-next-line import/namespace
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

/** Token deste aparelho registrado nesta sessão (para apagar ao sair). */
let registeredToken: string | null = null;

/**
 * Ao sair da conta: apaga o token deste aparelho, para os avisos da conta não
 * chegarem a quem entrar depois no mesmo celular. Precisa da sessão ainda aberta (RLS).
 */
export async function unregisterPushToken() {
  if (!registeredToken || !supabase) return;
  const token = registeredToken;
  registeredToken = null;
  await supabase.from('push_tokens').delete().eq('token', token);
}

/**
 * Registra o token Expo Push do aparelho para o servidor mandar push (Fase 2).
 * Só em aparelho físico e com projectId do EAS; sem isso, segue sem push.
 */
export async function registerPushToken(userId: string) {
  if (!native || !Device.isDevice || !supabase) return null;
  if (!(await ensurePermission())) return null;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return null;
  try {
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    registeredToken = token;
    await supabase
      .from('push_tokens')
      // Já registrado: não faz nada (o dono do token não muda pelo app; ver migração 0008).
      .upsert({ token, user_id: userId, platform: Platform.OS as 'ios' | 'android' }, { onConflict: 'token', ignoreDuplicates: true });
    return token;
  } catch {
    // Expo Go no Android não tem push remoto; a caixa de entrada continua funcionando.
    return null;
  }
}

const REMINDER_TAG = 'pickup-reminder';

/** "07:32" menos N minutos → { hour, minute } (sem virar o dia: embarque é de manhã ou à tarde). */
function minus(time: string, min: number) {
  const [h, m] = time.split(':').map(Number);
  const t = Math.max(0, h * 60 + m - min);
  return { hour: Math.floor(t / 60), minute: t % 60 };
}

/**
 * Lembrete local em cada dia de carona do pacote, `minutesBefore` antes do embarque.
 * Uma data por viagem (no máximo 22), então os lembretes acabam junto com a reserva.
 * Troca os lembretes antigos. Sem servidor: funciona offline e até sem push.
 */
export async function schedulePickupReminders(opts: { dates: Date[]; pickupTime: string; driverName: string; minutesBefore?: number }) {
  if (!native) return 0;
  await cancelPickupReminders();
  if (!(await ensurePermission())) return 0;
  const before = opts.minutesBefore ?? 10;
  const { hour, minute } = minus(opts.pickupTime, before);
  const now = Date.now();
  let count = 0;
  for (const day of opts.dates) {
    const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute);
    if (at.getTime() <= now) continue;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `Seu Click passa às ${opts.pickupTime}`,
        body: `${opts.driverName} chega em ${before} min. Tenha o código de embarque à mão.`,
        data: { tag: REMINDER_TAG, url: '/today' },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: 'click' },
    });
    count++;
  }
  return count;
}

export async function cancelPickupReminders() {
  if (!native) return;
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    all
      .filter((n) => (n.content.data as { tag?: string } | null)?.tag === REMINDER_TAG)
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
}

/** Abre a tela certa quando a pessoa toca numa notificação do sistema. */
export function listenNotificationTaps(open: (url: string) => void) {
  if (!native) return () => {};
  const handle = (n: Notifications.Notification) => {
    const url = (n.request.content.data as { url?: unknown } | null)?.url;
    if (typeof url === 'string' && url.startsWith('/')) open(url);
  };
  const last = Notifications.getLastNotificationResponse();
  if (last?.notification) {
    handle(last.notification);
    Notifications.clearLastNotificationResponse();
  }
  const sub = Notifications.addNotificationResponseReceivedListener((r) => handle(r.notification));
  return () => sub.remove();
}

/** Destino no app de uma notificação da caixa de entrada. */
export function notificationTarget(n: AppNotification): string {
  switch (n.kind) {
    case 'ride_published':
    case 'member_joined':
    case 'member_left':
    case 'group_paused':
    case 'group_resumed':
    case 'reservation_confirmed':
      return '/today';
    case 'group_closed':
      return '/matches';
    default:
      return '/today';
  }
}
