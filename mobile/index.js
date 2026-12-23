import { AppRegistry } from 'react-native';
import {getMessaging, setBackgroundMessageHandler} from '@react-native-firebase/messaging';
import App from './App';
import { name as appName } from './app.json';
import {
  handleBackgroundNotificationMessage,
  initializeNotificationAppCheck,
} from './src/services/NotificationService';

initializeNotificationAppCheck();
setBackgroundMessageHandler(getMessaging(), handleBackgroundNotificationMessage);

AppRegistry.registerComponent(appName, () => App);
