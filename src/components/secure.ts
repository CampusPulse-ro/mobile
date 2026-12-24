import { createContext, useContext } from 'react'

/**
 * Inside a quiz attempt whose teacher set Moodle's secure window: no copying, cutting or pasting
 * from a field's menu, no text to select, a picture can be looked at but not shared or saved. Only
 * inside the attempt; the rest of the app is as always.
 */
export const SecureContext = createContext(false)
export const useSecure = () => useContext(SecureContext)
