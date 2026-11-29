import type {TranslationKey, TranslationValues} from '../i18n/I18n';

type TimeTranslator = (key: TranslationKey, values?: TranslationValues) => string;

const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 60 * SECONDS_PER_MINUTE;
const SECONDS_PER_DAY = 24 * SECONDS_PER_HOUR;

export function formatAccessDuration(totalSeconds: number, t: TimeTranslator): string {
  const seconds = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const unit = (key: TranslationKey, count: number) => t(key, {count});
  const pair = (first: string, second: string) => t('listener.accessTime.unitPair', {first, second});

  if (seconds <= SECONDS_PER_MINUTE) {
    return unit('listener.accessTime.unitSeconds', seconds);
  }

  if (seconds >= SECONDS_PER_DAY) {
    const days = Math.floor(seconds / SECONDS_PER_DAY);
    const remainder = seconds % SECONDS_PER_DAY;
    const hours = Math.floor(remainder / SECONDS_PER_HOUR);
    const minutes = Math.floor((remainder % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
    const dayText = unit(days === 1
      ? 'listener.accessTime.unitDay'
      : 'listener.accessTime.unitDays', days);
    if (hours > 0) return pair(dayText, unit('listener.accessTime.unitHours', hours));
    if (minutes > 0) return pair(dayText, unit('listener.accessTime.unitMinutes', minutes));
    return dayText;
  }

  if (seconds >= SECONDS_PER_HOUR) {
    const hours = Math.floor(seconds / SECONDS_PER_HOUR);
    const minutes = Math.floor((seconds % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
    const hourText = unit('listener.accessTime.unitHours', hours);
    return minutes > 0 ? pair(hourText, unit('listener.accessTime.unitMinutes', minutes)) : hourText;
  }

  return unit('listener.accessTime.unitMinutes', Math.ceil(seconds / SECONDS_PER_MINUTE));
}
