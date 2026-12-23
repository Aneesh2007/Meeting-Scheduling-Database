import { useEffect, useState, type FormEvent } from "react"
import { CalendarSearch, Copy, History, Star, Trash2, TriangleAlert } from "lucide-react"

import HistoryList from "@/components/HistoryList"
import ParticipantPicker, { type Person } from "@/components/ParticipantPicker"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import {
  addParticipants,
  checkConflicts,
  createEvent,
  deleteEvent,
  duplicateEvent,
  errorMessage,
  getEventHistory,
  getParticipants,
  removeParticipant,
  respondToInvitation,
  setStarred,
  suggestSlots,
  updateEvent,
  type EventSummary,
  type HistoryEntry,
  type TimeSpan,
} from "@/lib/api"
import { addHours, formatRange, nextFullHour, toDateTimeLocal } from "@/lib/dates"
import type { MeetingEvent, RsvpStatus } from "@/types/meeting"

export type EventDraft = { start: Date; end: Date }

type EventDialogProps = {
  userId: number
  /** The meeting to show, or a draft time for a new one. */
  target: MeetingEvent | EventDraft
  onClose: () => void
  onChanged: () => void
}

/** Create, view, edit, move, copy, answer or delete one meeting. */
export default function EventDialog({ userId, target, onClose, onChanged }: EventDialogProps) {
  const event = "id" in target ? target : null
  const eventId = event?.id
  const canEdit = !event || event.isOwner

  const [title, setTitle] = useState(event?.title ?? "")
  const [description, setDescription] = useState(event?.description ?? "")
  const [start, setStart] = useState(() => toDateTimeLocal(target.start))
  const [end, setEnd] = useState(() => toDateTimeLocal(target.end))
  const [invited, setInvited] = useState<Person[]>([])
  const [people, setPeople] = useState<Person[] | null>(event ? null : [])
  const [starred, setStarredState] = useState(event?.starred ?? false)

  const [conflicts, setConflicts] = useState<EventSummary[]>([])
  const [slots, setSlots] = useState<TimeSpan[] | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const startDate = new Date(start)
  const endDate = new Date(end)
  const durationMinutes = Math.round((endDate.getTime() - startDate.getTime()) / 60_000)
  const validTimes = durationMinutes > 0

  useEffect(() => {
    if (eventId === undefined) return
    let stale = false
    getParticipants(eventId)
      .then((rows) => {
        if (stale) return
        const guests = rows.filter((row) => row.role === "PARTICIPANT")
        setInvited(guests)
        setPeople(guests)
      })
      .catch((err) => !stale && setError(errorMessage(err)))
    return () => {
      stale = true
    }
  }, [eventId])

  useEffect(() => {
    const from = new Date(start)
    const to = new Date(end)
    if (!(to > from)) return
    let stale = false
    const timer = setTimeout(() => {
      checkConflicts(from, to, eventId)
        .catch(() => [])
        .then((rows) => !stale && setConflicts(rows))
    }, 250)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [eventId, start, end])

  function changeStart(value: string) {
    const moved = new Date(value)
    // Keep the length when the start moves.
    if (validTimes && !Number.isNaN(moved.getTime())) {
      setEnd(toDateTimeLocal(new Date(moved.getTime() + durationMinutes * 60_000)))
    }
    setStart(value)
  }

  async function run(work: () => Promise<string>) {
    setBusy(true)
    setError("")
    try {
      const message = await work()
      toast.add({ type: "success", title: message })
      onChanged()
      onClose()
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  function handleSubmit(submitEvent: FormEvent<HTMLFormElement>) {
    submitEvent.preventDefault()
    if (!validTimes) {
      setError("The end time must be after the start time.")
      return
    }
    const input = { title: title.trim(), description: description.trim(), start: startDate, end: endDate }
    const ids = (people ?? []).map((person) => person.user_id)

    void run(async () => {
      if (!event) {
        await createEvent(input, ids)
        return "Meeting created"
      }
      const { participants_reset } = await updateEvent(event.id, input)
      if (people) {
        const before = invited.map((person) => person.user_id)
        const added = ids.filter((id) => !before.includes(id))
        const removed = before.filter((id) => !ids.includes(id))
        if (added.length > 0) await addParticipants(event.id, added)
        for (const id of removed) await removeParticipant(event.id, id)
      }
      return participants_reset > 0 ? "Saved. Guests were asked to answer again." : "Meeting saved"
    })
  }

  async function findTime() {
    setBusy(true)
    setError("")
    try {
      const from = new Date(Math.max(Date.now(), new Date(startDate).setHours(0, 0, 0, 0)))
      const everyone = [userId, ...(people ?? []).map((person) => person.user_id)]
      setSlots(await suggestSlots(everyone, from, addHours(from, 24 * 7), durationMinutes))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function toggleStar() {
    if (!event) return
    const next = !starred
    setStarredState(next)
    try {
      await setStarred(event.id, next)
      onChanged()
    } catch (err) {
      setStarredState(!next)
      setError(errorMessage(err))
    }
  }

  function respond(status: RsvpStatus) {
    if (!event) return
    void run(async () => {
      await respondToInvitation(event.id, status)
      return status === "ACCEPTED" ? "Invitation accepted" : "Invitation declined"
    })
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-1 pr-8">
            <DialogTitle className="text-base">
              {!event ? "New meeting" : canEdit ? "Edit meeting" : event.title}
            </DialogTitle>
            {event && (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-pressed={starred}
                aria-label={starred ? "Remove star" : "Star this meeting"}
                onClick={toggleStar}
              >
                <Star className={starred ? "fill-current text-primary" : ""} />
              </Button>
            )}
          </div>
          <DialogDescription>
            {!event
              ? "Pick a time and invite people."
              : canEdit
                ? formatRange(event.start, event.end)
                : `${formatRange(event.start, event.end)}, organised by ${event.ownerName}`}
          </DialogDescription>
        </DialogHeader>

        {event && !canEdit ? (
          <div className="space-y-4">
            {event.description && <p className="whitespace-pre-wrap">{event.description}</p>}
            <div className="space-y-2">
              <h3 className="font-medium">Guests</h3>
              {people ? <ParticipantPicker userId={userId} people={people} /> : !error && <p className="text-muted-foreground">Loading…</p>}
            </div>
            <ConflictNotice conflicts={conflicts} />
            <EventHistory eventId={event.id} userId={userId} isOwner={false} />
            {error && <p role="alert" className="text-destructive">{error}</p>}
            <DialogFooter>
              <Button variant="outline" disabled={busy} onClick={() => respond("DECLINED")}>
                Decline
              </Button>
              {event.status === "PENDING" ? (
                <Button disabled={busy} onClick={() => respond("ACCEPTED")}>Accept</Button>
              ) : (
                <Button onClick={onClose}>Keep accepted</Button>
              )}
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="event-title">Title</Label>
              <Input
                id="event-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Project planning"
                required
                maxLength={100}
                autoFocus
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="event-start">Start</Label>
                <Input
                  id="event-start"
                  type="datetime-local"
                  value={start}
                  onChange={(e) => changeStart(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="event-end">End</Label>
                <Input
                  id="event-end"
                  type="datetime-local"
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                  aria-invalid={!validTimes}
                  required
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="event-participants">Guests</Label>
              {people ? (
                <ParticipantPicker userId={userId} people={people} onChange={setPeople} />
              ) : (
                <p className="text-muted-foreground">Loading guests…</p>
              )}
            </div>

            <div className="space-y-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy || !validTimes || durationMinutes > 720}
                onClick={findTime}
              >
                <CalendarSearch /> Find a time that suits everyone
              </Button>
              {slots && (
                <div className="flex flex-wrap gap-1.5">
                  {slots.map((slot) => (
                    <Button
                      key={slot.start_time}
                      type="button"
                      variant="secondary"
                      size="xs"
                      onClick={() => {
                        setStart(toDateTimeLocal(new Date(slot.start_time)))
                        setEnd(toDateTimeLocal(new Date(slot.end_time)))
                        setSlots(null)
                      }}
                    >
                      {formatRange(new Date(slot.start_time), new Date(slot.end_time))}
                    </Button>
                  ))}
                  {slots.length === 0 && (
                    <p className="text-xs text-muted-foreground">
                      No shared weekday slot between 9 AM and 6 PM in the 7 days from this date.
                    </p>
                  )}
                </div>
              )}
            </div>

            {validTimes && <ConflictNotice conflicts={conflicts} />}

            <div className="space-y-2">
              <Label htmlFor="event-description">Description</Label>
              <Textarea
                id="event-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What is this meeting about?"
                maxLength={5000}
                rows={3}
              />
            </div>

            {event && <EventHistory eventId={event.id} userId={userId} isOwner />}

            {error && <p role="alert" className="text-destructive">{error}</p>}

            <DialogFooter>
              {event && (
                <div className="flex gap-2 sm:mr-auto">
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={busy}
                    onClick={() => {
                      if (!confirmingDelete) return setConfirmingDelete(true)
                      void run(async () => {
                        await deleteEvent(event.id)
                        return "Meeting deleted"
                      })
                    }}
                  >
                    <Trash2 /> {confirmingDelete ? "Really delete?" : "Delete"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy || !validTimes}
                    title="Copy without guests, to the start time above or to next week if you haven't changed it"
                    onClick={() =>
                      void run(async () => {
                        const moved = start !== toDateTimeLocal(event.start)
                        const copyStart = moved ? startDate : addHours(event.start, 24 * 7)
                        await duplicateEvent(event.id, copyStart)
                        return moved ? "Copy created" : "Copied to next week"
                      })
                    }
                  >
                    <Copy /> Duplicate
                  </Button>
                </div>
              )}
              <Button type="submit" disabled={busy || !title.trim() || !validTimes}>
                {event ? "Save changes" : "Create meeting"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** Loaded only when asked for. */
function EventHistory({ eventId, userId, isOwner }: { eventId: number; userId: number; isOwner: boolean }) {
  const [open, setOpen] = useState(false)
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null)
  const [error, setError] = useState("")

  function toggle() {
    setOpen(!open)
    if (open || entries) return
    setError("")
    getEventHistory(eventId)
      .then(setEntries)
      .catch((err) => setError(errorMessage(err)))
  }

  return (
    <section className="space-y-3">
      <Button type="button" variant="outline" size="sm" aria-expanded={open} onClick={toggle}>
        <History /> {open ? "Hide history" : "Show history"}
      </Button>
      {open && (
        <>
          {!isOwner && (
            <p className="text-xs text-muted-foreground">You see changes about your own invitation.</p>
          )}
          {error && <p role="alert" className="text-destructive">{error}</p>}
          {!entries && !error && <p className="text-muted-foreground">Loading…</p>}
          {entries?.length === 0 && <p className="text-muted-foreground">No changes recorded yet.</p>}
          {entries && <HistoryList entries={entries} userId={userId} />}
        </>
      )}
    </section>
  )
}

function ConflictNotice({ conflicts }: { conflicts: EventSummary[] }) {
  if (conflicts.length === 0) return null
  return (
    <div role="status" className="flex gap-2 rounded-md border px-3 py-2 text-xs">
      <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warning" />
      <p>
        Overlaps with{" "}
        {conflicts
          .map((c) => `${c.title} (${formatRange(new Date(c.start_time), new Date(c.end_time))})`)
          .join(", ")}
      </p>
    </div>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function newDraft(): EventDraft {
  const start = nextFullHour()
  return { start, end: addHours(start, 1) }
}
