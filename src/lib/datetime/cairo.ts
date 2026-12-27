const CAIRO_TIME_ZONE = "Africa/Cairo";
const DATE_PART_KEYS = ["year", "month", "day", "hour", "minute"] as const;

const cairoDateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: CAIRO_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function cairoParts(date: Date): Record<string, number> {
  return Object.fromEntries(
    cairoDateTimeFormatter
      .formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, Number(part.value)]),
  );
}

function asUtcMilliseconds(parts: Record<string, number>): number {
  const date = new Date(0);
  date.setUTCFullYear(parts.year, parts.month - 1, parts.day);
  date.setUTCHours(parts.hour, parts.minute, 0, 0);
  return date.getTime();
}

export function formatCairoDateTimeInput(date: Date | null): string {
  if (!date) return "";
  const parts = cairoParts(date);
  return `${parts.year.toString().padStart(4, "0")}-${parts.month
    .toString()
    .padStart(2, "0")}-${parts.day.toString().padStart(2, "0")}T${parts.hour
    .toString()
    .padStart(2, "0")}:${parts.minute.toString().padStart(2, "0")}`;
}

export function parseCairoDateTimeLocal(value: string, rejectAmbiguous = false): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;

  const [, yearText, monthText, dayText, hourText, minuteText] = match;
  const localParts = {
    year: Number(yearText),
    month: Number(monthText),
    day: Number(dayText),
    hour: Number(hourText),
    minute: Number(minuteText),
  };
  const localMilliseconds = asUtcMilliseconds(localParts);
  const normalized = new Date(localMilliseconds);
  if (
    normalized.getUTCFullYear() !== localParts.year ||
    normalized.getUTCMonth() + 1 !== localParts.month ||
    normalized.getUTCDate() !== localParts.day ||
    normalized.getUTCHours() !== localParts.hour ||
    normalized.getUTCMinutes() !== localParts.minute
  ) {
    return null;
  }

  const offsets = new Set<number>();
  for (const delta of [-24, 0, 24]) {
    const sample = new Date(localMilliseconds + delta * 60 * 60 * 1000);
    offsets.add(asUtcMilliseconds(cairoParts(sample)) - sample.getTime());
  }

  const candidates = [...offsets]
    .map((offset) => new Date(localMilliseconds - offset))
    .filter((candidate) => {
      const actual = cairoParts(candidate);
      return DATE_PART_KEYS.every((key) => actual[key] === localParts[key]);
    })
    .sort((left, right) => left.getTime() - right.getTime());

  return rejectAmbiguous && candidates.length !== 1 ? null : candidates[0] ?? null;
}

export function cairoDayStart(day: string): Date | null {
  // A Cairo calendar day can start at 01:00 if DST advances at midnight.
  return parseCairoDateTimeLocal(`${day}T00:00`) ?? parseCairoDateTimeLocal(`${day}T01:00`);
}

export function addCalendarDays(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

export function formatCairoDateTime(date: Date, locale: "ar" | "en" = "ar"): string {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    timeZone: CAIRO_TIME_ZONE,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function formatCairoDate(date: Date): string {
  const parts = cairoParts(date);
  return `${parts.year.toString().padStart(4, "0")}-${parts.month
    .toString()
    .padStart(2, "0")}-${parts.day.toString().padStart(2, "0")}`;
}
