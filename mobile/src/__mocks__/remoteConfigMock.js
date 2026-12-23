const remoteConfig = {defaultConfig: {}, settings: {}};

module.exports = {
  getRemoteConfig: () => remoteConfig,
  fetchAndActivate: async () => false,
  getBoolean: () => false,
  getNumber: () => 0,
  getString: () => '',
};
