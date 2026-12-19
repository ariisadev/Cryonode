import { useEffect, useState } from 'react'
import { FIX_MAX_AGE, freshLocation, validLocation } from './protocol.js'

export function useGps() {
  const [gps, setGps] = useState({ status: 'Waiting for fix', location: null })

  useEffect(() => {
    let active = true
    let expiration

    const update = (status, location = null) => {
      if (!active) return
      clearTimeout(expiration)
      setGps({ status, location })
      if (location) {
        expiration = setTimeout(() => update('Fix expired'),
          Math.max(0, location.timestamp + FIX_MAX_AGE - Date.now()))
      }
    }

    if (!navigator.geolocation) {
      const timer = setTimeout(() => update('Unavailable'), 0)
      return () => clearTimeout(timer)
    }

    const watchId = navigator.geolocation.watchPosition(({ coords, timestamp }) => {
      const location = { lat: coords.latitude, lng: coords.longitude, timestamp }
      if (!validLocation(location) || timestamp > Date.now()) {
        update('Invalid fix')
      } else if (freshLocation(location)) {
        update('Live', location)
      } else {
        update('Fix expired')
      }
    }, ({ code }) => {
      update({ 1: 'Permission denied', 2: 'Position unavailable', 3: 'Request timed out' }[code] ??
        'Position unavailable')
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 })

    return () => {
      active = false
      clearTimeout(expiration)
      navigator.geolocation.clearWatch(watchId)
    }
  }, [])

  return gps
}
