import {resolveAccessPolicy} from '../AccessPolicyService';
import {DEFAULT_APP_ACCESS_CONFIG} from '../AppAccessConfigService';

jest.mock('@react-native-firebase/remote-config', () => ({}));

const usage = {
  periodId: '2026-08-25',
  consumedSeconds: 55 * 60,
  updatedAt: '2026-08-25T00:00:00.000Z',
};

describe('AccessPolicyService', () => {
  it('keeps Plus features disabled for free users on both platforms', () => {
    const policy = resolveAccessPolicy(DEFAULT_APP_ACCESS_CONFIG, usage);
    expect(policy.accessLabel).toBe('Plan gratuito');
    expect(policy.canUsePictureInPicture).toBe(false);
    expect(policy.canUsePhraseMode).toBe(true);
    expect(policy.canUseContinuousMode).toBe(false);
    expect(policy.quotaBlocked).toBe(false);
  });

  it('enables rolled-out Plus features for a paid user', () => {
    const policy = resolveAccessPolicy(DEFAULT_APP_ACCESS_CONFIG, usage, true);
    expect(policy.accessLabel).toBe('VOZUAL Plus');
    expect(policy.canUsePictureInPicture).toBe(false);
    expect(policy.canUseContinuousMode).toBe(true);
  });

  it('provides 600 free minutes per day and keeps Plus unlimited', () => {
    const config = DEFAULT_APP_ACCESS_CONFIG;
    expect(resolveAccessPolicy(config, {...usage, consumedSeconds: 0}).remainingMinutes).toBe(600);
    expect(resolveAccessPolicy(config, usage).remainingMinutes).toBe(545);
    const exhausted = {...usage, consumedSeconds: 600 * 60};
    expect(resolveAccessPolicy(config, {...usage, consumedSeconds: 600 * 60 - 1}).quotaBlocked).toBe(false);
    expect(resolveAccessPolicy(config, exhausted).quotaBlocked).toBe(true);
    expect(resolveAccessPolicy(config, exhausted, true).quotaBlocked).toBe(false);
    expect(resolveAccessPolicy(config, exhausted, false, true).quotaBlocked).toBe(false);
  });

  it('keeps a test account unlimited for two minutes, then applies its one-minute allowance', () => {
    const config = {
      ...DEFAULT_APP_ACCESS_CONFIG,
      monetizationEnabled: true,
      quotaEnforcementEnabled: true,
      freeDailyMinutes: 1,
      accessPolicyTestMode: true,
      freeTrialMinutes: 2,
    };
    const usedOneMinute = {...usage, consumedSeconds: 60};
    expect(resolveAccessPolicy(config, usedOneMinute, false, true).quotaBlocked).toBe(false);
    expect(resolveAccessPolicy(config, usedOneMinute, false, false).quotaBlocked).toBe(true);
    expect(resolveAccessPolicy(config, usedOneMinute, true, false).quotaBlocked).toBe(false);
  });

  it('keeps a feature disabled for everyone when its rollout switch is off', () => {
    const policy = resolveAccessPolicy({
      ...DEFAULT_APP_ACCESS_CONFIG,
      continuousModeEnabled: false,
      pictureInPictureEnabled: false,
    }, usage, true);
    expect(policy.canUsePictureInPicture).toBe(false);
    expect(policy.canUseContinuousMode).toBe(false);
  });

  it('applies Plus feature rules only after monetization is enabled', () => {
    const config = {
      ...DEFAULT_APP_ACCESS_CONFIG,
      monetizationEnabled: true,
      quotaEnforcementEnabled: true,
      freeDailyMinutes: 50,
      pictureInPictureEnabled: true,
    };
    const freePolicy = resolveAccessPolicy(config, usage);
    const plusPolicy = resolveAccessPolicy(config, usage, true);
    expect(freePolicy.quotaBlocked).toBe(true);
    expect(freePolicy.canUsePictureInPicture).toBe(false);
    expect(freePolicy.canUseContinuousMode).toBe(false);
    expect(plusPolicy.quotaBlocked).toBe(false);
    expect(plusPolicy.canUsePictureInPicture).toBe(true);
    expect(plusPolicy.canUseContinuousMode).toBe(true);
  });
});
