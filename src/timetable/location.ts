/**
 * Where a class's room is (api #66 / PR #70): its building, with an address and coordinates, and
 * its floor, when known. Some are "likely" rather than confirmed, and say so; an unknown room has
 * no location and shows nothing extra.
 */
import { useTranslation } from 'react-i18next'
import { Linking, Platform } from 'react-native'

import type { components } from '@/api/schema'

export type RoomLocation = components['schemas']['RoomLocationResponse']
type Building = components['schemas']['BuildingResponse']

/** "Electro B, floor 5"; "Electro B, probably floor 3"; "probably Electro B"; "Electro B, ground floor". */
export function useLocationText() {
  const { t } = useTranslation()
  return (location: RoomLocation | null | undefined): string | null => {
    if (!location) return null
    const likely = location.buildingConfidence === 'likely'
    const building = likely
      ? t('location.likelyBuilding', { name: location.building.shortName })
      : location.building.shortName
    if (location.floor === null) return building
    const floor =
      location.floor === 0 ? t('location.groundFloor') : t('location.floor', { n: location.floor })
    return location.floorConfidence === 'likely'
      ? t('location.withLikelyFloor', { building, floor })
      : t('location.withFloor', { building, floor })
  }
}

/**
 * Directions to the building in the phone's own maps app: Android's `geo:` intent (Google Maps, or
 * whatever the student uses), Apple Maps on iOS. Google Maps in the browser when neither opens.
 * Plain links through `Linking`, no native module. Opening the platform's app needs no map credit
 * (the coordinates are © OpenStreetMap contributors; a screen that drew a map would credit them).
 */
export async function openDirections(building: Building): Promise<void> {
  const at = `${building.latitude},${building.longitude}`
  const app =
    Platform.OS === 'android'
      ? `geo:${at}?q=${at}(${encodeURIComponent(building.shortName)})`
      : Platform.OS === 'ios'
        ? `maps://?daddr=${at}`
        : null
  const web = `https://www.google.com/maps/dir/?api=1&destination=${at}`
  if (app) {
    try {
      await Linking.openURL(app)
      return
    } catch {
      // No app takes it: the browser does.
    }
  }
  await Linking.openURL(web).catch(() => undefined)
}
