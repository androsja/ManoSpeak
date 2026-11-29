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

  it('interpolates dynamic values without exposing raw tokens', () => {
    expect(translate('en-US', 'activation.support', {email: 'support@example.com'})).toBe(
      'Support: support@example.com',
    );
  });

  it('presents the free allowance as daily usage in both locales', () => {
    expect(translate('es-CO', 'listener.accessTime.remaining', {count: 60})).toBe('60 min disponibles hoy');
    expect(translate('en-US', 'listener.accessTime.remaining', {count: 60})).toBe('60 min available today');
    expect(translate('es-CO', 'settings.consumedMinutes', {count: 5})).toBe('5 min de escucha activa hoy');
    expect(translate('en-US', 'settings.consumedMinutes', {count: 5})).toBe('5 min of active listening today');
    expect(translate('es-CO', 'settings.minuteExplanation')).toContain('incluso durante los silencios');
    expect(translate('en-US', 'settings.minuteExplanation')).toContain('including during silence');
  });
});
