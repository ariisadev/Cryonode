export const FIX_MAX_AGE = 60_000
export const NOTE_LIMIT = 500
export const PEER_ID = /^FL-[0-9]{5}$/
const MESSAGE_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const SKIER_CODES = ['200', '201', '202', '203', '204', '999']
const DISPATCH_CODES = ['801', '999']
export const DISTRESS_CODES = ['201', '202', '203']

export function validLocation(location) {
  return location && Number.isFinite(location.lat) && Math.abs(location.lat) <= 90 &&
    Number.isFinite(location.lng) && Math.abs(location.lng) <= 180 &&
    Number.isFinite(location.timestamp) && location.timestamp > 0 && location.timestamp <= 8.64e15
}

export function freshLocation(location, now = Date.now()) {
  return validLocation(location) && location.timestamp <= now &&
    now - location.timestamp < FIX_MAX_AGE ? location : null
}

export function makePeerId() {
  const sample = new Uint32Array(1)
  const codeCount = 100_000
  const limit = Math.floor(2 ** 32 / codeCount) * codeCount
  do {
    crypto.getRandomValues(sample)
  } while (sample[0] >= limit)
  return 'FL-' + String(sample[0] % codeCount).padStart(5, '0')
}

export function readPacket(value, { directPeer, shared = false } = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      value.version !== 1 || typeof value.id !== 'string' || !MESSAGE_ID.test(value.id)) return null

  if (value.type === 'ack') return { version: 1, type: 'ack', id: value.id }
  if (value.type !== 'message') return null

  const { id, from, role, c, uuid, location, msg } = value
  const codes = role === 'skier' ? SKIER_CODES : role === 'rescuer' ? DISPATCH_CODES : []
  if (typeof from !== 'string' || !PEER_ID.test(from) || (directPeer && from !== directPeer) ||
      !codes.includes(c) || typeof uuid !== 'string' || (uuid !== '' && !PEER_ID.test(uuid)) ||
      typeof msg !== 'string' || msg.length > NOTE_LIMIT ||
      (shared && (location !== null || (role === 'skier' && (!DISTRESS_CODES.includes(c) || uuid !== '')))) ||
      (location !== null && !validLocation(location))) return null

  return {
    version: 1, type: 'message', id, from, role, c, uuid, msg,
    location: location && { lat: location.lat, lng: location.lng, timestamp: location.timestamp },
  }
}
