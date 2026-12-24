import * as WebBrowser from 'expo-web-browser'
import { Linking } from 'react-native'

import { isWebAddress } from './address'

/**
 * Opens a web page in the in-app browser, or the phone's browser when that isn't available. Only
 * web pages: Android would hand any other address to whatever app takes it, and closes this one for
 * a `file:` address.
 */
export function openLink(url: string): void {
  if (!isWebAddress(url)) return
  void WebBrowser.openBrowserAsync(url).catch(() => Linking.openURL(url).catch(() => undefined))
}
