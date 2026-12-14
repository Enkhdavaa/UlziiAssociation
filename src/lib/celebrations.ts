/**
 * Which celebration, if any, the site is dressed for today. MainLayout puts the
 * answer on `<html data-celebration>` (styled in src/styles/celebrations.css)
 * and shows a one-line greeting, the `celebration.<name>` translation.
 *
 * The admin picks the setting in the admin panel: "auto" (the default) follows
 * the calendar below, "off" shows no theme, and a celebration's name shows that
 * theme every day until it is changed back.
 *
 * Christmas and New Year are one season, `winterHolidays`: both are celebrated
 * in Mongolia and in the Netherlands. Days are counted in Dutch time, where the
 * association is.
 */

export const CELEBRATIONS = [
  "winterHolidays",
  "sinterklaas",
  "tsagaanSar",
  "kingsDay",
  "naadam",
] as const;
export type Celebration = (typeof CELEBRATIONS)[number];

/** The settings the admin can pick from, in the order the admin panel lists them */
export const CELEBRATION_SETTINGS = ["auto", "off", ...CELEBRATIONS] as const;
export type CelebrationSetting = (typeof CELEBRATION_SETTINGS)[number];

/** Names for the admin panel, which is in English only */
export const CELEBRATION_NAMES: Record<Celebration, string> = {
  winterHolidays: "Christmas & New Year",
  sinterklaas: "Sinterklaas",
  tsagaanSar: "Tsagaan Sar",
  kingsDay: "King's Day",
  naadam: "Naadam",
};

/** Shown on either side of the greeting; decoration only */
export const CELEBRATION_ICONS: Record<Celebration, [string, string]> = {
  winterHolidays: ["🎄", "🎆"],
  sinterklaas: ["🎁", "🍪"],
  tsagaanSar: ["🌙", "🥟"],
  kingsDay: ["👑", "🧡"],
  naadam: ["🏇", "🏹"],
};

/**
 * First day of Tsagaan Sar (Mongolian lunar new year), which moves every year.
 * Taken from timeanddate.com and viewmongolia.com; Mongolia's government sets
 * each year's date, so add years as they are announced. A year missing here
 * just has no Tsagaan Sar theme.
 */
const TSAGAAN_SAR_DAY_ONE: Record<number, string> = {
  2027: "02-06",
  2028: "02-24",
  2029: "02-13",
  2030: "02-03",
};

const DAY_MS = 86_400_000;

/**
 * Next year, when its Tsagaan Sar date is not in the table yet; the admin
 * panel shows a reminder so the theme doesn't quietly stop. Checking next
 * year gives about a year's notice.
 */
export function unknownTsagaanSarYear(now: Date = new Date()): number | null {
  const nextYear = now.getUTCFullYear() + 1;
  return nextYear in TSAGAAN_SAR_DAY_ONE ? null : nextYear;
}

export function isCelebration(name: unknown): name is Celebration {
  return CELEBRATIONS.includes(name as Celebration);
}

export function isCelebrationSetting(value: unknown): value is CelebrationSetting {
  return CELEBRATION_SETTINGS.includes(value as CelebrationSetting);
}

/** The theme to show for the admin's setting */
export function celebrationFor(
  setting: CelebrationSetting,
  now: Date = new Date(),
): Celebration | null {
  if (setting === "auto") return celebrationOn(now);
  if (setting === "off") return null;
  return setting;
}

export function celebrationOn(now: Date = new Date()): Celebration | null {
  // Today's date in the Netherlands, as midnight UTC so whole days subtract cleanly
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam" })
    .format(now); // "2026-12-14"
  const day = Date.parse(`${ymd}T00:00:00Z`);
  const year = Number(ymd.slice(0, 4));
  const monthDay = Number(ymd.slice(5, 7)) * 100 + Number(ymd.slice(8, 10)); // 1214
  const daysAfter = (date: string) =>
    (day - Date.parse(`${year}-${date}T00:00:00Z`)) / DAY_MS;

  // After Sinterklaas until Epiphany, 6 January
  if (monthDay >= 1206 || monthDay <= 106) return "winterHolidays";
  // From his arrival in mid-November to pakjesavond on 5 December
  if (monthDay >= 1115) return "sinterklaas";
  // Naadam is 11–15 July; start a few days early
  if (monthDay >= 708 && monthDay <= 715) return "naadam";

  // 27 April, or the 26th when the 27th is a Sunday; and the three days before
  const kingsDay = new Date(Date.UTC(year, 3, 27)).getUTCDay() === 0
    ? "04-26"
    : "04-27";
  const toKingsDay = daysAfter(kingsDay);
  if (toKingsDay >= -3 && toKingsDay <= 0) return "kingsDay";

  // The three days before (the last is Bituun, the eve) to the third day
  const tsagaanSar = TSAGAAN_SAR_DAY_ONE[year];
  if (tsagaanSar) {
    const sinceTsagaanSar = daysAfter(tsagaanSar);
    if (sinceTsagaanSar >= -3 && sinceTsagaanSar <= 2) return "tsagaanSar";
  }

  return null;
}
