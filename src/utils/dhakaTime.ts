export const DHAKA_TZ = 'Asia/Dhaka';

/**
 * Returns current YYYY-MM-DD in Asia/Dhaka timezone.
 */
export function getDhakaTodayISO(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: DHAKA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

/**
 * Returns current YYYY-MM-DD HH:mm:ss in Asia/Dhaka timezone.
 */
export function getDhakaDateTimeString(date: Date = new Date()): string {
  const isoDate = getDhakaTodayISO(date);
  const timeParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: DHAKA_TZ,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
  return `${isoDate} ${timeParts}`;
}

export function formatDisplayDate(isoDate: string): string {
  if (!isoDate || isoDate.length < 10) return '—';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d, 6, 0, 0));
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: DHAKA_TZ,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

export function addDaysToISO(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

/**
 * Bangladesh business week rule:
 * Week ALWAYS starts on Saturday (day 6) and ends on Friday (day 5).
 */
export function getDhakaWeekRange(referenceISO: string): { from: string; to: string } {
  const [y, m, d] = referenceISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayOfWeek = dt.getUTCDay(); // 0=Sun, 1=Mon, ..., 5=Fri, 6=Sat
  const daysSinceSaturday = (dayOfWeek + 1) % 7; // Sat=0, Sun=1, ..., Fri=6
  const from = addDaysToISO(referenceISO, -daysSinceSaturday);
  const to = addDaysToISO(from, 6);
  return { from, to };
}

export type ReportPeriodType = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';

export function getReportDateRange(params: {
  period: ReportPeriodType;
  dailyDate: string;
  weeklyRefDate: string;
  monthYear: string; // YYYY-MM
  year: string; // YYYY
  customFrom: string;
  customTo: string;
}): { from: string; to: string; label: string } {
  switch (params.period) {
    case 'daily':
      return {
        from: params.dailyDate,
        to: params.dailyDate,
        label: `Daily (${formatDisplayDate(params.dailyDate)})`,
      };
    case 'weekly': {
      const { from, to } = getDhakaWeekRange(params.weeklyRefDate);
      return {
        from,
        to,
        label: `Weekly Sat–Fri (${formatDisplayDate(from)} – ${formatDisplayDate(to)})`,
      };
    }
    case 'monthly': {
      const [y, m] = params.monthYear.split('-').map(Number);
      const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const from = `${params.monthYear}-01`;
      const to = `${params.monthYear}-${String(lastDay).padStart(2, '0')}`;
      return {
        from,
        to,
        label: `Monthly (${params.monthYear})`,
      };
    }
    case 'yearly': {
      const from = `${params.year}-01-01`;
      const to = `${params.year}-12-31`;
      return {
        from,
        to,
        label: `Yearly (${params.year})`,
      };
    }
    case 'custom': {
      const from = params.customFrom <= params.customTo ? params.customFrom : params.customTo;
      const to = params.customFrom <= params.customTo ? params.customTo : params.customFrom;
      return {
        from,
        to,
        label: `Custom (${formatDisplayDate(from)} – ${formatDisplayDate(to)})`,
      };
    }
  }
}
