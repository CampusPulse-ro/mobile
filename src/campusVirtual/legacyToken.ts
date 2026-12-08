/**
 * The Campus Virtual token versions up to 0.1.x kept on the phone (SecureStore), before the API
 * kept the connection. 0.2.0 only reads it to hand it to the API once (`handover.ts`) and then
 * deletes it: the phone never stores a token again. Never log it.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as SecureStore from 'expo-secure-store'

const TOKEN_KEY = 'campusVirtual.token'
const STORED_AT_KEY = 'campusVirtual.storedAt'
const MARK_KEY = 'campusVirtual.serverSync'
const STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
}

/** The token a 0.1.x version left on this phone, or null. */
export async function legacyToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(TOKEN_KEY, STORE_OPTIONS)
  } catch {
    return null
  }
}

/** Deletes it, and what 0.1.x noted about it. */
export async function forgetLegacyToken(): Promise<void> {
  await SecureStore.deleteItemAsync(TOKEN_KEY, STORE_OPTIONS).catch(() => undefined)
  await AsyncStorage.multiRemove([STORED_AT_KEY, MARK_KEY]).catch(() => undefined)
}
