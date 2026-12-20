export const TIMETABLE_FIRST_HOUR = 7
export const TIMETABLE_LAST_HOUR = 20
export const TIMETABLE_PIXELS_PER_HOUR = 56
export const TIMETABLE_PIXELS_PER_MINUTE = TIMETABLE_PIXELS_PER_HOUR / 60
export const TIMETABLE_MIN_CLASS_MINUTES = 30

export function timetableMinutes(value: string) {
  const [hours, minutes] = value.split(':').map(Number)
  return (hours || 0) * 60 + (minutes || 0)
}
