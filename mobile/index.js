import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';
import {NOTIFICATIONS_ENABLED} from './src/config/featureFlags';
import {startAppCheck} from './src/services/AppCheckService';

// Must run before any Firebase request so each one carries an App Check token.
startAppCheck();

if (NOTIFICATIONS_ENABLED) {
  const {getMessaging, setBackgroundMessageHandler} = require('@react-native-firebase/messaging');
  const {handleBackgroundNotificationMessage} = require('./src/services/NotificationService');
  setBackgroundMessageHandler(getMessaging(), handleBackgroundNotificationMessage);
}

AppRegistry.registerComponent(appName, () => App);
