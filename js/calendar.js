// Générateur de fichiers .ics (iCalendar) pour planifier un bloc Pomodoro dans Calendrier iOS

function formatICSDate(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return (
    date.getUTCFullYear() +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    'T' +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes()) +
    pad(date.getUTCSeconds()) +
    'Z'
  );
}

export function downloadICS({ title, tag, dateStr, timeStr, count, settings }) {
  const start = new Date(`${dateStr}T${timeStr}:00`);
  const focusMin = settings.focusMinutes;
  const breakMin = settings.shortBreakMinutes;
  const totalMinutes = count * focusMin + Math.max(0, count - 1) * breakMin;
  const end = new Date(start.getTime() + totalMinutes * 60 * 1000);

  const launchUrl = new URL('./index.html?autostart=1', window.location.href).href;
  const summary = `Pomodoro — ${title || tag}`;
  const description = `Session de ${count} × ${focusMin} min (${tag}).\nDémarrer directement : ${launchUrl}`;
  const uid = `pomodoro-${Date.now()}@local`;

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Focus Pomodoro PWA//FR',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${formatICSDate(new Date())}`,
    `DTSTART:${formatICSDate(start)}`,
    `DTEND:${formatICSDate(end)}`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:${description}`,
    `URL:${launchUrl}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT5M',
    'ACTION:DISPLAY',
    'DESCRIPTION:Session Pomodoro dans 5 minutes',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `pomodoro-${dateStr}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
