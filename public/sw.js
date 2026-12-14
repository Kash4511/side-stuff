const timers = new Map();

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

function show(alarm) {
  return self.registration.showNotification(alarm.title, {
    body: alarm.body,
    tag: alarm.tag,
    renotify: false,
    requireInteraction: true,
    data: alarm,
    actions: [
      { action: "snooze", title: "Snooze" },
      { action: "stop", title: "Stop" },
    ],
  });
}

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "schedule") return;
  for (const handle of timers.values()) clearTimeout(handle);
  timers.clear();
  const now = Date.now();
  for (const alarm of data.alarms ?? []) {
    const wait = alarm.at - now;
    if (wait < -15 * 60 * 1000 || wait > 18 * 60 * 60 * 1000) continue;
    const handle = setTimeout(() => {
      show(alarm).catch(() => undefined);
    }, Math.max(wait, 0));
    timers.set(alarm.tag, handle);
  }
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const alarm = event.notification.data || {};
  if (event.action === "snooze") {
    const wait = Math.max(1, Number(alarm.snoozeMinutes) || 5) * 60 * 1000;
    const again = { ...alarm, tag: `${alarm.tag}:snooze:${Date.now() + wait}`, at: Date.now() + wait };
    const handle = setTimeout(() => {
      show(again).catch(() => undefined);
    }, wait);
    timers.set(again.tag, handle);
    event.waitUntil(tell({ type: "snooze", alarm: again }));
    return;
  }
  if (event.action === "stop") {
    event.waitUntil(tell({ type: "stop", tag: alarm.tag }));
    return;
  }
  event.waitUntil(openAndTell(alarm));
});

async function tell(message) {
  const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const page of pages) page.postMessage(message);
}

async function openAndTell(alarm) {
  const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  if (pages[0]) {
    await pages[0].focus();
    pages[0].postMessage({ type: "open", alarm });
    return;
  }
  await self.clients.openWindow("/");
}
