import * as Notifications from 'expo-notifications';
import {Platform} from 'react-native';
const {configure}=require('./controller.cjs');
export default function createExpoNotifications(options){
 return configure({...options,native:Notifications,platform:Platform.OS});
}
