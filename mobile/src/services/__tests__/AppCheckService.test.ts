const mockInitialize = jest.fn();
const mockConfigure = jest.fn();
const mockRecord = jest.fn();

jest.mock('@react-native-firebase/app', () => ({getApp: () => ({name: 'default'})}));
jest.mock('@react-native-firebase/app-check', () => ({
  initializeAppCheck: (...args: unknown[]) => mockInitialize(...args),
  ReactNativeFirebaseAppCheckProvider: jest.fn().mockImplementation(() => ({
    configure: mockConfigure,
  })),
}));
jest.mock('../CrashlyticsService', () => ({
  recordNonFatalError: (...args: unknown[]) => mockRecord(...args),
}));

describe('AppCheckService', () => {
  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    mockInitialize.mockReset();
  });

  it('initializes once and shares the instance with notifications', () => {
    const instance = {app: {name: 'default'}};
    mockInitialize.mockReturnValue(instance);
    const service = require('../AppCheckService');

    service.startAppCheck();
    expect(service.initializeVozualAppCheck()).toBe(instance);
    expect(mockInitialize).toHaveBeenCalledTimes(1);
    expect(mockInitialize).toHaveBeenCalledWith(
      {name: 'default'}, expect.objectContaining({isTokenAutoRefreshEnabled: true}),
    );
  });

  it('does not block startup when initialization fails', () => {
    mockInitialize.mockImplementation(() => { throw new Error('unavailable'); });
    const service = require('../AppCheckService');

    expect(() => service.startAppCheck()).not.toThrow();
    expect(mockRecord).toHaveBeenCalledWith('app_init', expect.any(Error), {stage: 'app_check'});
  });
});
