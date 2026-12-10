import { registerRootComponent } from 'expo';

// Arka plan görevi (otomatik giriş-çıkış) uygulama arayüzü açılmadan önce tanımlanmalı
import './src/autoAttendance';
import App from './App';

// registerRootComponent, AppRegistry.registerComponent('main', () => App) çağırır.
registerRootComponent(App);
