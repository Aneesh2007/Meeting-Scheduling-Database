import { browserTimeZone } from "@/lib/dates"
import type { MeetingEvent, RsvpStatus } from "@/types/meeting"

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000"

export type User = {
  user_id: number
  username: string
  email: string
}

export type BackendEvent = {
  event_id: number
  owner_username: string
  title: string
  description: string | null
  start_time: string
  end_time: string
  role: "OWNER" | "PARTICIPANT"
  status: RsvpStatus
  participant_count: number
  starred: boolean
}

export type EventInput = {
  title: string
  description: string
  start: Date
  end: Date
}

export type Participant = User & {
  role: "OWNER" | "PARTICIPANT"
  status: RsvpStatus
}

export type TimeSpan = { start_time: string; end_time: string }
export type EventSummary = TimeSpan & { event_id: number; title: string }
export type Invitation = EventSummary & { owner_username: string }

/** One .sql file the backend ran while serving a request. */
export type TracedQuery = { query: string; ms: number; rows: number }
export type RequestTrace = {
  id: string
  method: string
  path: string
  queries: TracedQuery[]
}

let onTrace: ((trace: RequestTrace) => void) | null = null

export function setTraceListener(listener: typeof onTrace) {
  onTrace = listener
}

type ErrorDetail = string | { loc?: (string | number)[]; msg: string }[]

function describeError(detail: ErrorDetail | undefined, status: number) {
  if (typeof detail === "string") return detail
  if (Array.isArray(detail) && detail.length > 0) {
    const { loc, msg } = detail[0]
    const field = loc?.at(-1)
    return field === undefined || field === "body" ? msg : `${field}: ${msg}`
  }
  return `Request failed (${status})`
}

async function request<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const method = options.method ?? "GET"
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers:
        options.body === undefined
          ? undefined
          : { "Content-Type": "application/json" },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })
  } catch {
    throw new Error(`Can't reach the server at ${API_BASE_URL}. Is it running?`)
  }

  const trace = response.headers.get("X-Query-Trace")
  if (trace) {
    onTrace?.({
      id: crypto.randomUUID(),
      method,
      path: path.split("?")[0],
      queries: JSON.parse(trace) as TracedQuery[],
    })
  }

  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as {
      detail?: ErrorDetail
    }
    throw new Error(describeError(payload.detail, response.status))
  }
  return response.json() as Promise<T>
}

function query(params: Record<string, string | number | Date | undefined>) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue
    search.set(key, value instanceof Date ? value.toISOString() : String(value))
  }
  return search.toString()
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong."
}

// Users

export function findUsers(text = "", limit = 10) {
  return request<User[]>(`/users/?${query({ q: text, limit })}`)
}

export function createUser(username: string, email: string) {
  return request<User>("/users/", {
    method: "POST",
    body: { username, email, timezone: browserTimeZone },
  })
}

// Events

export function toMeetingEvent(event: BackendEvent): MeetingEvent {
  return {
    id: event.event_id,
    title: event.title,
    description: event.description ?? "",
    start: new Date(event.start_time),
    end: new Date(event.end_time),
    isOwner: event.role === "OWNER",
    ownerName: event.owner_username,
    status: event.status,
    participantCount: event.participant_count,
    starred: event.starred,
  }
}

export async function listEvents(userId: number, start: Date, end: Date) {
  const events = await request<BackendEvent[]>(
    `/events?${query({ user_id: userId, range_start: start, range_end: end, limit: 500 })}`,
  )
  return events.map(toMeetingEvent)
}

export async function getEvent(userId: number, eventId: number) {
  return toMeetingEvent(
    await request<BackendEvent>(`/events/${eventId}?user_id=${userId}`),
  )
}

export function searchEvents(userId: number, text: string) {
  return request<EventSummary[]>(`/events/search?${query({ user_id: userId, q: text })}`)
}

export function createEvent(userId: number, input: EventInput, participantIds: number[]) {
  return request<EventSummary>(`/events?user_id=${userId}`, {
    method: "POST",
    body: { ...input, participant_ids: participantIds },
  })
}

export function updateEvent(userId: number, eventId: number, input: EventInput) {
  return request<{ participants_reset: number }>(
    `/events/${eventId}?user_id=${userId}`,
    { method: "PUT", body: input },
  )
}

export function deleteEvent(userId: number, eventId: number) {
  return request(`/events/${eventId}?user_id=${userId}`, { method: "DELETE" })
}

export function rescheduleEvent(userId: number, eventId: number, start: Date, end: Date) {
  return request<{ participants_reset: number }>(
    `/events/${eventId}/reschedule?user_id=${userId}`,
    { method: "POST", body: { new_start: start, new_end: end } },
  )
}

export function duplicateEvent(userId: number, eventId: number, start: Date) {
  return request<EventSummary>(`/events/${eventId}/duplicate?user_id=${userId}`, {
    method: "POST",
    body: { new_start: start },
  })
}

export type BulkMove = { range_start: Date; range_end: Date; shift_minutes: number }
export type BulkMovePreview = EventSummary & {
  new_start: string
  new_end: string
  participants_affected: number
}

export function previewBulkMove(userId: number, move: BulkMove) {
  return request<BulkMovePreview[]>(`/events/bulk-move/preview?user_id=${userId}`, {
    method: "POST",
    body: move,
  })
}

export function bulkMove(userId: number, move: BulkMove) {
  return request<{ events_moved: number }>(`/events/bulk-move?user_id=${userId}`, {
    method: "POST",
    body: move,
  })
}

export function setStarred(userId: number, eventId: number, starred: boolean) {
  return starred
    ? request(`/calendar/entries?user_id=${userId}`, {
        method: "POST",
        body: { event_id: eventId },
      })
    : request(`/calendar/entries/${eventId}?user_id=${userId}`, { method: "DELETE" })
}

// Participants and invitations

export function getParticipants(userId: number, eventId: number) {
  return request<Participant[]>(`/events/${eventId}/participants?user_id=${userId}`)
}

export function addParticipants(userId: number, eventId: number, ids: number[]) {
  return request(`/events/${eventId}/participants?user_id=${userId}`, {
    method: "POST",
    body: { participant_user_ids: ids },
  })
}

export function removeParticipant(userId: number, eventId: number, participantId: number) {
  return request(`/events/${eventId}/participants/${participantId}?user_id=${userId}`, {
    method: "DELETE",
  })
}

export function respondToInvitation(userId: number, eventId: number, status: RsvpStatus) {
  return request(`/events/${eventId}/respond?user_id=${userId}`, {
    method: "PUT",
    body: { status },
  })
}

export function getPendingInvitations(userId: number) {
  return request<Invitation[]>(`/invitations/pending?user_id=${userId}`)
}

// Availability

export function checkConflicts(userId: number, start: Date, end: Date, excludeEventId?: number) {
  return request<EventSummary[]>(
    `/availability/check?${query({ user_id: userId, start, end, exclude_event_id: excludeEventId })}`,
  )
}

export function suggestSlots(userIds: number[], from: Date, to: Date, durationMinutes: number) {
  return request<TimeSpan[]>(
    `/availability/suggest?${query({
      user_ids: userIds.join(","),
      range_start: from,
      range_end: to,
      duration_minutes: durationMinutes,
      timezone: browserTimeZone,
    })}`,
  )
}

// Insights

export async function getInsights(userId: number, start: Date, end: Date) {
  const range = { user_id: userId, range_start: start, range_end: end }
  const local = query({ ...range, timezone: browserTimeZone })
  const plain = query(range)
  const [total, byDay, overlaps, backToBack, people] = await Promise.all([
    request<{ hours: number; n_events: number }>(`/analytics/total-meeting-hours?${plain}`),
    request<{ day: string; n_events: number }[]>(`/analytics/events-by-day?${local}`),
    request<{ event_a_id: number; event_a_title: string; event_b_id: number; event_b_title: string; b_start: string }[]>(
      `/analytics/double-booked-events?${plain}`,
    ),
    request<unknown[]>(`/analytics/back-to-back-events?${query({ ...range, max_gap: "5 minutes" })}`),
    request<{ user_id: number; username: string; shared_events: number }[]>(
      `/analytics/frequent-collaborators?${query({ ...range, limit: 5 })}`,
    ),
  ])
  return { total, byDay, overlaps, backToBack, people }
}

export type Insights = Awaited<ReturnType<typeof getInsights>>

// Assistant

export type PendingAction = { id: string; kind: string; summary: string }

export type ChatResponse = {
  reply: string
  pending_action: PendingAction | null
}

export function sendChat(
  userId: number,
  message: string,
  history: { role: "user" | "assistant"; content: string }[],
  confirmActionId?: string,
) {
  return request<ChatResponse>("/chat", {
    method: "POST",
    body: {
      user_id: userId,
      message,
      history,
      timezone: browserTimeZone,
      confirm_action_id: confirmActionId,
    },
  })
}

export function getQuerySql(name: string) {
  return request<{ sql: string }>(`/queries/${name}`)
}
