import moment from "moment"

export const browserTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"

const HOUR = 60 * 60 * 1000

/** Value for an <input type="datetime-local">, in the browser's timezone. */
export function toDateTimeLocal(date: Date) {
  return moment(date).format("YYYY-MM-DDTHH:mm")
}

export function nextFullHour() {
  return moment().add(1, "hour").startOf("hour").toDate()
}

export function addHours(date: Date, hours: number) {
  return new Date(date.getTime() + hours * HOUR)
}

export function formatRange(start: Date, end: Date) {
  const sameDay = moment(start).isSame(end, "day")
  return `${moment(start).format("ddd D MMM, h:mm A")} – ${moment(end).format(
    sameDay ? "h:mm A" : "ddd D MMM, h:mm A",
  )}`
}
