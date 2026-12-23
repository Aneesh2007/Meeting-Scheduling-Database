import { browserTimeZone } from "@/lib/dates"
import type { MeetingEvent, RsvpStatus } from "@/types/meeting"

// The dev server forwards /api to the backend, so the session cookie stays on one origin.
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "/api"
const UNREACHABLE = "Can't reach the server. Is the backend running?"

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

type Change = { old: unknown; new: unknown }

/** One row of the audit log, written by database triggers. */
export type HistoryEntry = {
  audit_id: number
  changed_at: string
  kind: "EVENT" | "PARTICIPANT"
  action: "INSERT" | "UPDATE" | "DELETE"
  event_id: number
  event_title: string
  /** null when the change was made outside the app */
  actor_id: number | null
  actor_name: string | null
  subject_id: number | null
  subject_name: string | null
  changes: Record<string, Change | undefined>
  can_open?: boolean
}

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

let onSignedOut: (() => void) | null = null

/** Called when the server no longer accepts the session, for example after it expires. */
export function setSignedOutListener(listener: typeof onSignedOut) {
  onSignedOut = listener
}

export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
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
      credentials: "include",
      headers:
        options.body === undefined
          ? undefined
          : { "Content-Type": "application/json" },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })
  } catch {
    throw new Error(UNREACHABLE)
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
    const payload = (await response.json().catch(() => null)) as {
      detail?: ErrorDetail
    } | null
    // The dev server answers for a stopped backend with an error that isn't JSON.
    if (!payload && response.status >= 500) throw new Error(UNREACHABLE)
    if (response.status === 401 && !path.startsWith("/auth/")) onSignedOut?.()
    throw new ApiError(describeError(payload?.detail, response.status), response.status)
  }
  if (response.status === 204) return undefined as T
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

export function findUsers(text: string, limit = 10) {
  return request<User[]>(`/users/?${query({ q: text, limit })}`)
}

// Account

export function getMe() {
  return request<User>("/auth/me")
}

export function signIn(email: string, password: string) {
  return request<User>("/auth/login", { method: "POST", body: { email, password } })
}

export function signUp(username: string, email: string, password: string) {
  return request<User>("/auth/signup", {
    method: "POST",
    body: { username, email, password, timezone: browserTimeZone },
  })
}

export function signOut() {
  return request<void>("/auth/logout", { method: "POST" })
}

export function changePassword(currentPassword: string, newPassword: string) {
  return request<User>("/auth/password", {
    method: "POST",
    body: { current_password: currentPassword, new_password: newPassword },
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

export async function listEvents(start: Date, end: Date) {
  const events = await request<BackendEvent[]>(
    `/events?${query({ range_start: start, range_end: end, limit: 500 })}`,
  )
  return events.map(toMeetingEvent)
}

export async function getEvent(eventId: number) {
  return toMeetingEvent(
    await request<BackendEvent>(`/events/${eventId}`),
  )
}

export function searchEvents(text: string) {
  return request<EventSummary[]>(`/events/search?${query({ q: text })}`)
}

export function createEvent(input: EventInput, participantIds: number[]) {
  return request<EventSummary>("/events", {
    method: "POST",
    body: { ...input, participant_ids: participantIds },
  })
}

export function updateEvent(eventId: number, input: EventInput) {
  return request<{ participants_reset: number }>(
    `/events/${eventId}`,
    { method: "PUT", body: input },
  )
}

export function deleteEvent(eventId: number) {
  return request(`/events/${eventId}`, { method: "DELETE" })
}

export function rescheduleEvent(eventId: number, start: Date, end: Date) {
  return request<{ participants_reset: number }>(
    `/events/${eventId}/reschedule`,
    { method: "POST", body: { new_start: start, new_end: end } },
  )
}

export function duplicateEvent(eventId: number, start: Date) {
  return request<EventSummary>(`/events/${eventId}/duplicate`, {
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

export function previewBulkMove(move: BulkMove) {
  return request<BulkMovePreview[]>("/events/bulk-move/preview", {
    method: "POST",
    body: move,
  })
}

export function bulkMove(move: BulkMove) {
  return request<{ events_moved: number }>("/events/bulk-move", {
    method: "POST",
    body: move,
  })
}

export function setStarred(eventId: number, starred: boolean) {
  return starred
    ? request("/calendar/entries", {
        method: "POST",
        body: { event_id: eventId },
      })
    : request(`/calendar/entries/${eventId}`, { method: "DELETE" })
}

// Participants and invitations

export function getParticipants(eventId: number) {
  return request<Participant[]>(`/events/${eventId}/participants`)
}

export function addParticipants(eventId: number, ids: number[]) {
  return request(`/events/${eventId}/participants`, {
    method: "POST",
    body: { participant_user_ids: ids },
  })
}

export function removeParticipant(eventId: number, participantId: number) {
  return request(`/events/${eventId}/participants/${participantId}`, {
    method: "DELETE",
  })
}

export function respondToInvitation(eventId: number, status: RsvpStatus) {
  return request(`/events/${eventId}/respond`, {
    method: "PUT",
    body: { status },
  })
}

export function getPendingInvitations() {
  return request<Invitation[]>("/invitations/pending")
}

// Availability

export function checkConflicts(start: Date, end: Date, excludeEventId?: number) {
  return request<EventSummary[]>(
    `/availability/check?${query({ start, end, exclude_event_id: excludeEventId })}`,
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

export async function getInsights(start: Date, end: Date) {
  const range = { range_start: start, range_end: end }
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

export function sendChat(message: string,
  history: { role: "user" | "assistant"; content: string }[],
  confirmActionId?: string,
) {
  return request<ChatResponse>("/chat", {
    method: "POST",
    body: {
      message,
      history,
      timezone: browserTimeZone,
      confirm_action_id: confirmActionId,
    },
  })
}

export function getEventHistory(eventId: number) {
  return request<HistoryEntry[]>(`/history/events/${eventId}`)
}

export function getActivity(limit: number, before?: number) {
  return request<HistoryEntry[]>(`/history?${query({ limit, before })}`)
}

/** How Postgres would run a query. The query itself is not run. */
export function getQueryPlan(name: string, preferIndexes: boolean) {
  return request<{ plan: string[] }>(
    `/queries/${name}/plan?${query({ prefer_indexes: String(preferIndexes) })}`,
  )
}

export function getQuerySql(name: string) {
  return request<{ sql: string }>(`/queries/${name}`)
}
