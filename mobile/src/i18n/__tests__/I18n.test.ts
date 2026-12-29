import {SUPPORTED_APP_LOCALES, translate} from '../I18n';

describe('internationalization catalogue', () => {
  it('supports the published interface locales', () => {
    expect(SUPPORTED_APP_LOCALES).toEqual(['es-CO', 'en-US']);
  });

  it('keeps interface language independent from Colombian Spanish voice and LSC', () => {
    expect(translate('en-US', 'language.interface.detail')).toBe(
      'Voice and sign language remain Colombian Spanish (LSC).',
    );
    expect(translate('es-CO', 'language.interface.detail')).toBe(
      'La voz y las señas siguen en español colombiano (LSC).',
    );
  });

  it('formats singular and plural messages consistently in both locales', () => {
    expect(translate('es-CO', 'library.availableChanges', {count: 1})).toBe(
      '1 cambio disponible',
    );
    expect(translate('en-US', 'library.availableChanges', {count: 2})).toBe(
      '2 changes available',
    );
  });

  it('localizes notification delivery and inbox copy in both locales', () => {
    expect(translate('es-CO', 'notifications.frequency.immediateDetail')).toContain('cada lote');
    expect(translate('en-US', 'notifications.frequency.immediateDetail')).toContain('one message');
    expect(translate('es-CO', 'notifications.preferences.timeZoneValue', {
      timeZone: 'America/Bogota',
    })).toBe('Zona horaria America/Bogota');
    expect(translate('en-US', 'notifications.preferences.timeZoneValue', {
      timeZone: 'America/Bogota',
    })).toBe('Time zone America/Bogota');
    expect(translate('es-CO', 'notifications.inbox.eventTitle', {count: 1})).toBe(
      '1 seña nueva disponible',
    );
    expect(translate('en-US', 'notifications.inbox.eventTitle', {count: 2})).toBe(
      '2 new signs available',
    );
  });

  it('interpolates dynamic values without exposing raw tokens', () => {
    expect(translate('en-US', 'activation.support', {email: 'support@example.com'})).toBe(
      'Support: support@example.com',
    );
  });

  it('presents the free allowance as daily usage in both locales', () => {
    expect(translate('es-CO', 'listener.accessTime.label', {time: '60 min'})).toBe('Tiempo disponible hoy: 60 min. Abrir VOZUAL Plus.');
    expect(translate('en-US', 'listener.accessTime.label', {time: '60 min'})).toBe('Time available today: 60 min. Open VOZUAL Plus.');
    expect(translate('es-CO', 'settings.consumedTime', {time: '5 min'})).toBe('5 min de escucha activa hoy');
    expect(translate('en-US', 'settings.consumedTime', {time: '5 min'})).toBe('5 min of active listening today');
    expect(translate('es-CO', 'settings.minuteExplanation')).toContain('incluso durante los silencios');
    expect(translate('en-US', 'settings.minuteExplanation')).toContain('including during silence');
  });

  it('uses the unified brand slogan in both locales', () => {
    expect(translate('es-CO', 'activation.subtitle')).toBe('Tu voz, en señas.');
    expect(translate('es-CO', 'listener.subtitle')).toBe('Tu voz, en señas.');
    expect(translate('en-US', 'activation.subtitle')).toBe('Your voice, in signs.');
    expect(translate('en-US', 'listener.subtitle')).toBe('Your voice, in signs.');
  });
});
