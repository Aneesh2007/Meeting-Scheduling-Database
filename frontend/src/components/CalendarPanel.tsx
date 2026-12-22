import { useEffect, useState } from "react"
import moment from "moment"
import { momentLocalizer, type EventProps, type View } from "react-big-calendar"
import type { EventInteractionArgs } from "react-big-calendar/lib/addons/dragAndDrop"
import { ArrowRightLeft, Plus, Search, Star, Users } from "lucide-react"

import ShadcnBigCalendar from "@/components/shadcn-big-calendar/shadcn-big-calendar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { searchEvents, type EventSummary } from "@/lib/api"
import { formatRange } from "@/lib/dates"
import type { MeetingEvent } from "@/types/meeting"

const localizer = momentLocalizer(moment)
const views: View[] = ["month", "week", "day", "agenda"]
const scrollToTime = new Date(1970, 0, 1, 8)

type CalendarPanelProps = {
  userId: number
  events: MeetingEvent[]
  loading: boolean
  date: Date
  onDateChange: (date: Date) => void
  onOpenEvent: (event: MeetingEvent) => void
  onOpenEventId: (eventId: number) => void
  onCreate: (range?: { start: Date; end: Date }) => void
  onMove: (event: MeetingEvent, start: Date, end: Date) => void
  onBulkMove: () => void
}

function EventContent({ event }: EventProps<MeetingEvent>) {
  return (
    <span title={`${event.title}\n${formatRange(event.start, event.end)}`}>
      {event.starred && <Star className="mr-1 inline size-3 fill-current" aria-label="Starred" />}
      {event.title}
      {event.participantCount > 0 && (
        <span className="ml-1.5 inline-flex items-center gap-0.5 text-[0.7rem] opacity-80">
          <Users className="size-3" aria-label="People" /> {event.participantCount + 1}
        </span>
      )}
    </span>
  )
}

function eventProps(event: MeetingEvent) {
  const kind =
    event.status === "PENDING" ? "event-pending" : event.isOwner ? "event-variant-primary" : "event-guest"
  return { className: event.end < new Date() ? `${kind} event-past` : kind }
}

function EventSearch({ userId, onOpen }: { userId: number; onOpen: (event: EventSummary) => void }) {
  const [text, setText] = useState("")
  const [results, setResults] = useState<EventSummary[] | null>(null)
  const term = text.trim()

  useEffect(() => {
    if (!term) return
    let stale = false
    const timer = setTimeout(() => {
      searchEvents(userId, term)
        .catch(() => [])
        .then((rows) => !stale && setResults(rows))
    }, 250)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [userId, term])

  function close() {
    setText("")
    setResults(null)
  }

  return (
    <div className="relative min-w-0 flex-1 sm:max-w-64">
      <Search className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground" />
      <Input
        type="search"
        value={text}
        aria-label="Search meetings"
        placeholder="Search meetings"
        className="h-8 pl-8"
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => event.key === "Escape" && close()}
      />
      {term && results && (
        <ul className="absolute top-full right-0 left-0 z-40 mt-1 max-h-72 min-w-64 overflow-y-auto rounded-md border bg-popover p-1 shadow-md">
          {results.map((row) => (
            <li key={row.event_id}>
              <button
                type="button"
                className="w-full rounded-sm px-2 py-1.5 text-left text-sm hover:bg-muted"
                onClick={() => {
                  onOpen(row)
                  close()
                }}
              >
                <span className="block truncate">{row.title}</span>
                <span className="text-xs text-muted-foreground">
                  {formatRange(new Date(row.start_time), new Date(row.end_time))}
                </span>
              </button>
            </li>
          ))}
          {results.length === 0 && (
            <li className="px-2 py-1.5 text-sm text-muted-foreground">No meetings match.</li>
          )}
        </ul>
      )}
    </div>
  )
}

export default function CalendarPanel({
  userId,
  events,
  loading,
  date,
  onDateChange,
  onOpenEvent,
  onOpenEventId,
  onCreate,
  onMove,
  onBulkMove,
}: CalendarPanelProps) {
  const [view, setView] = useState<View>(() =>
    window.matchMedia("(max-width: 767px)").matches ? "day" : "week",
  )

  function handleMove({ event, start, end }: EventInteractionArgs<MeetingEvent>) {
    const newStart = new Date(start)
    const newEnd = new Date(end)
    const unchanged = +newStart === +event.start && +newEnd === +event.end
    if (!unchanged && newEnd > newStart) onMove(event, newStart, newEnd)
  }

  return (
    <section
      aria-label="Calendar"
      aria-busy={loading}
      className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border bg-card"
    >
      <header className="flex shrink-0 items-center gap-2 border-b px-3 py-2">
        <EventSearch
          key={userId}
          userId={userId}
          onOpen={(row) => {
            onDateChange(new Date(row.start_time))
            onOpenEventId(row.event_id)
          }}
        />
        <Button variant="outline" size="sm" className="ml-auto" onClick={onBulkMove} title="Shift many meetings at once">
          <ArrowRightLeft /> <span className="hidden sm:inline">Shift meetings</span>
        </Button>
        <Button size="sm" onClick={() => onCreate()}>
          <Plus /> New meeting
        </Button>
      </header>

      <div className="min-h-0 min-w-0 flex-1 p-1">
        <ShadcnBigCalendar
          localizer={localizer}
          events={events}
          startAccessor="start"
          endAccessor="end"
          titleAccessor="title"
          date={date}
          onNavigate={onDateChange}
          view={view}
          views={views}
          onView={setView}
          scrollToTime={scrollToTime}
          showMultiDayTimes
          dayLayoutAlgorithm="no-overlap"
          popup
          selectable
          resizable
          draggableAccessor="isOwner"
          resizableAccessor="isOwner"
          onEventDrop={handleMove}
          onEventResize={handleMove}
          onSelectSlot={({ start, end, action }) => {
            // A click in month view selects a whole day, so offer 9 to 10 AM instead.
            const wholeDay = view === "month"
            const from = wholeDay ? moment(start).hour(9).toDate() : start
            const to = wholeDay || action === "click" ? moment(from).add(1, "hour").toDate() : end
            onCreate({ start: from, end: to })
          }}
          onSelectEvent={onOpenEvent}
          onKeyPressEvent={(event, key) => {
            if ((key as unknown as KeyboardEvent).key === "Enter") onOpenEvent(event)
          }}
          eventPropGetter={eventProps}
          components={{ event: EventContent }}
          messages={{ noEventsInRange: "No meetings in this period." }}
          style={{ height: "100%", width: "100%" }}
        />
      </div>
    </section>
  )
}
