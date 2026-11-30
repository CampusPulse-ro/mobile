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

/**
 * "Electro B, floor 5"; "Electro B, probably floor 3"; "probably Electro B"; "Electro B, ground
 * floor"; "Electro B, basement".
 */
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
      location.floor === 0
        ? t('location.groundFloor')
        : location.floor < 0
          ? t('location.basement')
          : t('location.floor', { n: location.floor })
    return location.floorConfidence === 'likely'
      ? t('location.withLikelyFloor', { building, floor })
      : t('location.withFloor', { building, floor })
  }
}

/**
 * Directions (a route, not just a pin) to the building in the phone's own maps app: on Android the
 * Google Maps directions link, which the Maps app opens itself (the browser when it isn't
 * installed); Apple Maps on iOS, falling back to the same link. Plain links through `Linking`, no
 * native module. Opening the platform's app needs no map credit (the coordinates are ©
 * OpenStreetMap contributors; a screen that drew a map would credit them).
 */
export async function openDirections(building: Pick<Building, 'latitude' | 'longitude'>) {
  const at = `${building.latitude},${building.longitude}`
  const app = Platform.OS === 'ios' ? `maps://?daddr=${at}` : null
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
