export function formatTimestamp(iso: string): string {
  const date = new Date(iso)
  const hours = date.getUTCHours()
  const minutes = date.getUTCMinutes()
  const ampm = hours >= 12 ? 'PM' : 'AM'
  const h = hours % 12 || 12
  const m = minutes.toString().padStart(2, '0')
  return `${h.toString().padStart(2, '0')}:${m} ${ampm}`
}
