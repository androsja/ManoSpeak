import React from 'react';
import {AccessPolicyGuide, type AccessGuideConfig} from '../AccessPolicyGuide';
import type {AppLocale} from '../../i18n/I18n';

const {act, create} = require('react-test-renderer');
let mockLocale: AppLocale = 'es-CO';
jest.mock('react-native', () => ({
  Text: 'Text', View: 'View', StyleSheet: {create: (styles: unknown) => styles},
}));
jest.mock('../../i18n/I18n', () => ({
  useI18n: () => ({t: (key: string, values?: Record<string, string | number>) => (
    jest.requireActual('../../i18n/I18n').translate(mockLocale, key, values)
  )}),
}));

const config: AccessGuideConfig = {
  monetizationEnabled: true, quotaEnforcementEnabled: true,
  accessPolicyTestMode: false, freeTrialDays: 7, freeTrialMinutes: 0, freeDailyMinutes: 60,
  freeDailySignPreviewLimit: 30, trialDailySignPreviewLimit: 30,
};
let tree: ReturnType<typeof create>;
async function render(overrides: Partial<AccessGuideConfig> = {}) {
  await act(async () => { tree = create(<AccessPolicyGuide config={{...config, ...overrides}} />); });
  return JSON.stringify(tree.toJSON());
}
beforeEach(() => {
  mockLocale = 'es-CO';
  (globalThis as {IS_REACT_ACT_ENVIRONMENT?: boolean}).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(async () => { if (tree) await act(async () => tree.unmount()); });

it('distinguishes guests, account creation, daily renewal, Plus and explicit purchase confirmation', async () => {
  const content = await render();
  expect(content).toContain('Sin iniciar sesión');
  expect(content).toContain('1 h de escucha y 30 reproducciones de señas gratis al día');
  expect(content).toContain('Cuenta nueva: 7 días sin límite de escucha');
  expect(content).toContain('cuenta con Google o Apple');
  expect(content).toContain('aunque no uses la app');
  expect(content).toContain('Después: 1 h gratis al día');
  expect(content).toContain('ambos saldos vuelven a estar disponibles a medianoche');
  expect(content).toContain('incluso durante los silencios');
  expect(content).toContain('DETENER ESCUCHA');
  expect(content).toContain('reinstalar o cambiar de teléfono no reinicia');
  expect(content).toContain('mientras tu suscripción esté activa');
  expect(content).toContain('Plus solo se compra si lo confirmas en la tienda');
  expect(content).not.toMatch(/\{(?:dailyTime|trialDays|signPreviewLimit|trialSignPreviewLimit)\}/);
});

it('uses the configured durations instead of fixed seven-day and one-hour copy', async () => {
  const content = await render({freeTrialDays: 3, freeDailyMinutes: 5});
  expect(content).toContain('Cuenta nueva: 3 días sin límite de escucha');
  expect(content).toContain('Después: 5 min gratis al día');
  expect(content).not.toContain('7 días');
  expect(content).not.toContain('1 h');
});

it('does not advertise a new-account trial when its duration is zero', async () => {
  const content = await render({freeTrialDays: 0});
  expect(content).toContain('1 h gratis al día');
  expect(content).not.toContain('Cuenta nueva:');
  expect(content).not.toContain('Después:');
});

it.each(['monetizationEnabled', 'quotaEnforcementEnabled'] as const)(
  'does not promise a quota or trial when %s is disabled', async flag => {
    const content = await render({[flag]: false});
    expect(content).toContain('Actualmente no se aplican límites diarios');
    expect(content).not.toContain('Cuenta nueva:');
    expect(content).not.toContain('gratis al día');
  },
);

it('identifies local test timing without presenting it as a normal customer trial', async () => {
  const content = await render({accessPolicyTestMode: true, freeTrialMinutes: 2, freeDailyMinutes: 1});
  expect(content).toContain('PRUEBA LOCAL DEL BLOQUEO');
  expect(content).toContain('2 minutos de escucha sin límite');
  expect(content).toContain('60 s de escucha activa al día');
  expect(content).not.toContain('7 días');
  expect(content).not.toContain('Sin iniciar sesión');
});

it('provides the same account and payment explanation in English', async () => {
  mockLocale = 'en-US';
  const content = await render();
  expect(content).toContain('New account: 7 days of unlimited listening');
  expect(content).toContain('account with Google or Apple');
  expect(content).toContain('without the new-account trial');
  expect(content).toContain('reinstalling, or changing phones does not restart');
  expect(content).toContain('Plus is only purchased if you confirm it in the store');
});
