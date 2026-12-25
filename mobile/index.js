import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';
import {NOTIFICATIONS_ENABLED} from './src/config/featureFlags';

if (NOTIFICATIONS_ENABLED) {
  const {getMessaging, setBackgroundMessageHandler} = require('@react-native-firebase/messaging');
  const {handleBackgroundNotificationMessage} = require('./src/services/NotificationService');
  setBackgroundMessageHandler(getMessaging(), handleBackgroundNotificationMessage);
}

AppRegistry.registerComponent(appName, () => App);
