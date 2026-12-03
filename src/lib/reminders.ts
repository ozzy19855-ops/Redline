import { isTauri } from "./platform";
import { today } from "./dates";
import { goalMetToday, liveStreak, progress, todayXp } from "../state/progress";

export const remindersSupported = isTauri || (typeof window !== "undefined" && "Notification" in window);

export async function requestReminderPermission(): Promise<boolean> {
  if (isTauri) {
    const n = await import("@tauri-apps/plugin-notification");
    if (await n.isPermissionGranted()) return true;
    return (await n.requestPermission()) === "granted";
  }
  if (!("Notification" in window)) return false;
  if (Notification.permission === "granted") return true;
  return (await Notification.requestPermission()) === "granted";
}

async function notify(title: string, body: string) {
  if (isTauri) {
    const n = await import("@tauri-apps/plugin-notification");
    if (await n.isPermissionGranted()) n.sendNotification({ title, body });
    return;
  }
  if ("Notification" in window && Notification.permission === "granted") new Notification(title, { body, icon: "icons/icon-192.png" });
}

function reminderText() {
  const p = progress.get();
  const left = Math.max(0, p.settings.dailyGoal - todayXp(p));
  const streak = liveStreak(p);
  return streak > 0
    ? `${left} XP left today to keep your ${streak} day streak.`
    : `${left} XP to reach today's goal. A quick review counts.`;
}

function check() {
  const p = progress.get();
  const { enabled, time } = p.settings.reminder;
  const day = today();
  if (!enabled || p.lastReminder === day || goalMetToday(p)) return;
  const [h, m] = time.split(":").map(Number);
  const now = new Date();
  if (now.getHours() * 60 + now.getMinutes() < h * 60 + m) return;
  progress.markReminded(day);
  void notify("Time to practise", reminderText());
}

let timer: number | undefined;

/** Reminders fire while the app is open or minimised; it checks every 30 seconds. */
export function startReminders() {
  if (!remindersSupported || timer !== undefined) return;
  check();
  timer = window.setInterval(check, 30_000);
}
