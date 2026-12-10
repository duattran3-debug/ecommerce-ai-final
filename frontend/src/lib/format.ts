const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 });
const dateTime = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

export const formatVnd = (amount: number): string => vnd.format(amount);
export const formatDateTime = (iso: string): string => dateTime.format(new Date(iso));
/** "2026-12-09" -> "09/12" (chart axis) */
export const formatDayMonth = (isoDay: string): string => {
  const [, m, d] = isoDay.split('-');
  return `${d}/${m}`;
};
