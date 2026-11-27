import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'sortarm.serverUrl';

export async function getServerUrl(): Promise<string | null> {
  return AsyncStorage.getItem(KEY);
}

export async function setServerUrl(u: string): Promise<void> {
  await AsyncStorage.setItem(KEY, u);
}
