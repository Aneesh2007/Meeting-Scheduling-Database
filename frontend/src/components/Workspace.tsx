import { useCallback, useEffect, useState } from "react"
import moment from "moment"
import { BarChart3, CalendarCheck, Database, Moon, Sun } from "lucide-react"

import AccountMenu from "@/components/AccountMenu"
import ActivityDialog from "@/components/ActivityDialog"
import BulkMoveDialog from "@/components/BulkMoveDialog"
import CalendarPanel from "@/components/CalendarPanel"
import ChatPanel from "@/components/ChatPanel"
import EventDialog, { newDraft, type EventDraft } from "@/components/EventDialog"
import InsightsDialog from "@/components/InsightsDialog"
import InvitationsButton from "@/components/InvitationsButton"
import SqlPanel from "@/components/SqlPanel"
import { Button } from "@/components/ui/button"
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable"
import { toast } from "@/components/ui/toast"
import {
  ApiError,
  errorMessage,
  getEvent,
  getPendingInvitations,
  listEvents,
  rescheduleEvent,
  setTraceListener,
  type Invitation,
  type RequestTrace,
  type User,
} from "@/lib/api"
import type { MeetingEvent } from "@/types/meeting"

const THEME_KEY = "meetingwise.theme"
const MAX_TRACES = 30

type OpenDialog =
  | { kind: "event"; target: MeetingEvent | EventDraft }
  | { kind: "insights" | "bulk-move" | "activity" }

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const media = window.matchMedia(query)
    const update = () => setMatches(media.matches)
    media.addEventListener("change", update)
    return () => media.removeEventListener("change", update)
  }, [query])
  return matches
}

function showError(error: unknown) {
  // The sign-in screen already explains an ended session.
  if (error instanceof ApiError && error.status === 401) return
  toast.add({ type: "error", title: errorMessage(error) })
}

type WorkspaceProps = {
  user: User
  onSignedOut: () => void
}

/** Mount with key={user.user_id} so nothing carries over between accounts. */
export default function Workspace({ user, onSignedOut }: WorkspaceProps) {
  const [events, setEvents] = useState<MeetingEvent[]>([])
  const [invitations, setInvitations] = useState<Invitation[]>([])
  const [loading, setLoading] = useState(true)
  const [version, setVersion] = useState(0)
  const [date, setDate] = useState(() => new Date())
  const [dialog, setDialog] = useState<OpenDialog | null>(null)
  const [traces, setTraces] = useState<RequestTrace[]>([])
  const [showSql, setShowSql] = useState(false)
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"))
  const [mobileTab, setMobileTab] = useState<"calendar" | "assistant">("calendar")
  const wide = useMediaQuery("(min-width: 768px)")

  const refresh = useCallback(() => setVersion((current) => current + 1), [])

  useEffect(() => {
    setTraceListener((trace) =>
      setTraces((current) => [trace, ...current].slice(0, MAX_TRACES)),
    )
    return () => setTraceListener(null)
  }, [])

  // Load a window around the visible month. The agenda view looks 30 days ahead.
  const month = moment(date).format("YYYY-MM")
  useEffect(() => {
    let stale = false
    const from = moment(month, "YYYY-MM").subtract(7, "days").toDate()
    const to = moment(month, "YYYY-MM").add(1, "month").add(38, "days").toDate()
    Promise.all([listEvents(from, to), getPendingInvitations()])
      .then(([nextEvents, nextInvitations]) => {
        if (stale) return
        setEvents(nextEvents)
        setInvitations(nextInvitations)
        setLoading(false)
      })
      .catch((error) => {
        if (stale) return
        setLoading(false)
        showError(error)
      })
    return () => {
      stale = true
    }
  }, [month, version])

  // Pick up changes other people made while this tab was in the background.
  useEffect(() => {
    window.addEventListener("focus", refresh)
    return () => window.removeEventListener("focus", refresh)
  }, [refresh])

  function toggleTheme() {
    const next = !dark
    document.documentElement.classList.toggle("dark", next)
    localStorage.setItem(THEME_KEY, next ? "dark" : "light")
    setDark(next)
  }

  async function openEventById(eventId: number) {
    try {
      setDialog({ kind: "event", target: await getEvent(eventId) })
    } catch (error) {
      showError(error)
    }
  }

  async function moveEvent(event: MeetingEvent, start: Date, end: Date) {
    const place = (from: Date, to: Date) =>
      setEvents((current) =>
        current.map((item) => (item.id === event.id ? { ...item, start: from, end: to } : item)),
      )
    place(start, end)
    try {
      const { participants_reset } = await rescheduleEvent(event.id, start, end)
      toast.add({
        type: "success",
        title: `Moved “${event.title}”`,
        description: participants_reset > 0 ? "Guests were asked to answer again." : undefined,
        actionProps: {
          children: "Undo",
          onClick: () => {
            place(event.start, event.end)
            rescheduleEvent(event.id, event.start, event.end)
              .catch(showError)
              .finally(refresh)
          },
        },
      })
      refresh()
    } catch (error) {
      place(event.start, event.end)
      showError(error)
    }
  }

  const closeDialog = () => setDialog(null)
  const chat = <ChatPanel onActionCompleted={refresh} />
  const calendar = (
    <CalendarPanel
      events={events}
      loading={loading}
      date={date}
      onDateChange={setDate}
      onOpenEvent={(event) => setDialog({ kind: "event", target: event })}
      onOpenEventId={openEventById}
      onCreate={(range) => setDialog({ kind: "event", target: range ?? newDraft() })}
      onMove={moveEvent}
      onBulkMove={() => setDialog({ kind: "bulk-move" })}
    />
  )
  const sqlPanel = (
    <SqlPanel traces={traces} onClear={() => setTraces([])} onClose={() => setShowSql(false)} />
  )

  return (
    <main className="flex h-dvh flex-col gap-2 overflow-hidden p-2 md:gap-3 md:p-3">
      <header className="flex shrink-0 items-center gap-1 px-1">
        <CalendarCheck className="size-5 shrink-0 text-primary" />
        <h1 className="sr-only ml-1 font-semibold tracking-tight sm:not-sr-only">MeetingWise</h1>
        <div className="ml-auto flex items-center gap-1">
          <InvitationsButton invitations={invitations} onChanged={refresh} />
          <Button variant="ghost" size="icon-sm" aria-label="Insights" title="Insights" onClick={() => setDialog({ kind: "insights" })}>
            <BarChart3 />
          </Button>
          <Button
            variant={showSql ? "secondary" : "ghost"}
            size="icon-sm"
            aria-label="SQL activity"
            title="SQL activity"
            aria-pressed={showSql}
            onClick={() => setShowSql((shown) => !shown)}
          >
            <Database />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label={dark ? "Use light theme" : "Use dark theme"} title={dark ? "Light theme" : "Dark theme"} onClick={toggleTheme}>
            {dark ? <Sun /> : <Moon />}
          </Button>
          <AccountMenu
            user={user}
            onShowActivity={() => setDialog({ kind: "activity" })}
            onSignedOut={onSignedOut}
          />
        </div>
      </header>

      {wide ? (
        <ResizablePanelGroup orientation="vertical" className="min-h-0 flex-1">
          <ResizablePanel id="main" minSize="30%">
            <ResizablePanelGroup orientation="horizontal" className="min-h-0">
              <ResizablePanel id="chat" defaultSize="28%" minSize="20%" maxSize="60%" className="min-h-0 min-w-0">
                {chat}
              </ResizablePanel>
              <ResizableHandle className="w-3 shrink-0 bg-transparent after:hidden" />
              <ResizablePanel id="calendar" minSize="30%" className="min-h-0 min-w-0">
                {calendar}
              </ResizablePanel>
            </ResizablePanelGroup>
          </ResizablePanel>
          {showSql && (
            <>
              <ResizableHandle className="h-3 shrink-0 bg-transparent after:hidden" />
              <ResizablePanel id="sql" defaultSize="32%" minSize="12%" maxSize="60%" className="min-h-0">
                {sqlPanel}
              </ResizablePanel>
            </>
          )}
        </ResizablePanelGroup>
      ) : (
        <>
          <div className="min-h-0 flex-1">
            {showSql ? (
              sqlPanel
            ) : (
              <>
                <div className={mobileTab === "calendar" ? "h-full" : "hidden"}>{calendar}</div>
                <div className={mobileTab === "assistant" ? "h-full" : "hidden"}>{chat}</div>
              </>
            )}
          </div>
          <nav className="grid shrink-0 grid-cols-2 gap-2">
            {(["calendar", "assistant"] as const).map((tab) => (
              <Button
                key={tab}
                variant={!showSql && mobileTab === tab ? "secondary" : "ghost"}
                aria-pressed={!showSql && mobileTab === tab}
                onClick={() => {
                  setMobileTab(tab)
                  setShowSql(false)
                }}
              >
                {tab === "calendar" ? "Calendar" : "Assistant"}
              </Button>
            ))}
          </nav>
        </>
      )}

      {dialog?.kind === "event" && (
        <EventDialog
          key={"id" in dialog.target ? dialog.target.id : "new"}
          userId={user.user_id}
          target={dialog.target}
          onClose={closeDialog}
          onChanged={refresh}
        />
      )}
      {dialog?.kind === "bulk-move" && (
        <BulkMoveDialog date={date} onClose={closeDialog} onChanged={refresh} />
      )}
      {dialog?.kind === "activity" && (
        <ActivityDialog userId={user.user_id} onOpenEventId={openEventById} onClose={closeDialog} />
      )}
      {dialog?.kind === "insights" && (
        <InsightsDialog date={date} onOpenEventId={openEventById} onClose={closeDialog} />
      )}
    </main>
  )
}
