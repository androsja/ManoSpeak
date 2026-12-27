module.exports = {
  preset: '@react-native/jest-preset',
  watchman: false,
  testEnvironment: 'node',
  testMatch: ['**/?(*.)+(spec|test).ts?(x)'],
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/build/'],
  modulePathIgnorePatterns: ['<rootDir>/build/'],
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json', 'node'],
  // Binary asset extensions are resolved to a numeric handle by Metro.
  // In Jest (non-Metro), return a stub number so require('./model.tflite') works.
  moduleNameMapper: {
    '\\.tflite$': '<rootDir>/src/__mocks__/fileMock.js',
    '\\.onnx$': '<rootDir>/src/__mocks__/fileMock.js',
    '\\.(png|jpe?g)$': '<rootDir>/src/__mocks__/fileMock.js',
    '^@react-native-firebase/remote-config$': '<rootDir>/src/__mocks__/remoteConfigMock.js',
  },
};
