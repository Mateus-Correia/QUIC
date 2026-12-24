// Stub de expo-notifications: guarda o que o app agendou, sem tocar em nada nativo.
export const scheduled: { identifier: string; content: any; trigger: any }[] = [];
export const SchedulableTriggerInputTypes = { WEEKLY: 'weekly', DAILY: 'daily', DATE: 'date', TIME_INTERVAL: 'timeInterval' };
export const AndroidImportance = { HIGH: 4, MAX: 5, DEFAULT: 3 };
export function setNotificationHandler() {}
export async function setNotificationChannelAsync() {
  return null;
}
export async function getPermissionsAsync() {
  return { granted: true, canAskAgain: true };
}
export async function requestPermissionsAsync() {
  return { granted: true, canAskAgain: true };
}
export async function getExpoPushTokenAsync() {
  return { data: 'ExponentPushToken[stub]' };
}
export async function scheduleNotificationAsync(req: { content: any; trigger: any }) {
  const identifier = `n${scheduled.length + 1}`;
  scheduled.push({ identifier, ...req });
  return identifier;
}
export async function getAllScheduledNotificationsAsync() {
  return scheduled.slice();
}
export async function cancelScheduledNotificationAsync(id: string) {
  const i = scheduled.findIndex((n) => n.identifier === id);
  if (i >= 0) scheduled.splice(i, 1);
}
export function getLastNotificationResponse() {
  return null;
}
export function clearLastNotificationResponse() {}
export function addNotificationResponseReceivedListener() {
  return { remove() {} };
}
