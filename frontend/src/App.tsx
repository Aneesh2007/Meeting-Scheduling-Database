import { useCallback, useEffect, useState } from "react"
import moment from "moment"
import { BarChart3, CalendarCheck, Database, Moon, Sun, UserPlus } from "lucide-react"

import AddPersonDialog from "@/components/AddPersonDialog"
import BulkMoveDialog from "@/components/BulkMoveDialog"
import CalendarPanel from "@/components/CalendarPanel"
import ChatPanel from "@/components/ChatPanel"
import EventDialog, { newDraft, type EventDraft } from "@/components/EventDialog"
import InsightsDialog from "@/components/InsightsDialog"
import InvitationsButton from "@/components/InvitationsButton"
import SqlPanel from "@/components/SqlPanel"
import { Button } from "@/components/ui/button"
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { toast } from "@/components/ui/toast"
import {
  errorMessage,
  findUsers,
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

const USER_KEY = "meetingwise.user"
const THEME_KEY = "meetingwise.theme"
const MAX_TRACES = 30

type OpenDialog =
  | { kind: "event"; target: MeetingEvent | EventDraft }
  | { kind: "person" | "insights" | "bulk-move" }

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
  toast.add({ type: "error", title: errorMessage(error) })
}

export default function App() {
  const [users, setUsers] = useState<User[] | null>(null)
  const [userId, setUserId] = useState<number | null>(
    () => Number(localStorage.getItem(USER_KEY)) || null,
  )
  const [loadError, setLoadError] = useState("")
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

  const loadUsers = useCallback(() => {
    findUsers("", 100)
      .then((found) => {
        setUsers(found)
        setLoadError("")
        // Forget a remembered person who no longer exists.
        setUserId((current) =>
          found.some((user) => user.user_id === current) ? current : null,
        )
      })
      .catch((error) => setLoadError(errorMessage(error)))
  }, [])

  useEffect(loadUsers, [loadUsers])

  // Load a window around the visible month. The agenda view looks 30 days ahead.
  const month = moment(date).format("YYYY-MM")
  useEffect(() => {
    if (userId === null || users === null) return
    let stale = false
    const from = moment(month, "YYYY-MM").subtract(7, "days").toDate()
    const to = moment(month, "YYYY-MM").add(1, "month").add(38, "days").toDate()
    Promise.all([listEvents(userId, from, to), getPendingInvitations(userId)])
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
  }, [userId, users, month, version])

  // Pick up changes other people made while this tab was in the background.
  useEffect(() => {
    window.addEventListener("focus", refresh)
    return () => window.removeEventListener("focus", refresh)
  }, [refresh])

  function selectUser(id: number) {
    localStorage.setItem(USER_KEY, String(id))
    setUserId(id)
    setEvents([])
    setInvitations([])
    setTraces([])
    setLoading(true)
  }

  function toggleTheme() {
    const next = !dark
    document.documentElement.classList.toggle("dark", next)
    localStorage.setItem(THEME_KEY, next ? "dark" : "light")
    setDark(next)
  }

  async function openEventById(eventId: number) {
    if (userId === null) return
    try {
      setDialog({ kind: "event", target: await getEvent(userId, eventId) })
    } catch (error) {
      showError(error)
    }
  }

  async function moveEvent(event: MeetingEvent, start: Date, end: Date) {
    if (userId === null) return
    const place = (from: Date, to: Date) =>
      setEvents((current) =>
        current.map((item) => (item.id === event.id ? { ...item, start: from, end: to } : item)),
      )
    place(start, end)
    try {
      const { participants_reset } = await rescheduleEvent(userId, event.id, start, end)
      toast.add({
        type: "success",
        title: `Moved “${event.title}”`,
        description: participants_reset > 0 ? "Guests were asked to answer again." : undefined,
        actionProps: {
          children: "Undo",
          onClick: () => {
            place(event.start, event.end)
            rescheduleEvent(userId, event.id, event.start, event.end)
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
  const currentUser = users?.find((user) => user.user_id === userId)

  const personDialog = dialog?.kind === "person" && (
    <AddPersonDialog
      onClose={closeDialog}
      onAdded={(user) => {
        setUsers((current) =>
          [...(current ?? []), user].sort((a, b) => a.username.localeCompare(b.username)),
        )
        if (!currentUser) selectUser(user.user_id)
        toast.add({ type: "success", title: `${user.username} was added` })
      }}
    />
  )

  if (!users || !currentUser) {
    return (
      <main className="flex h-dvh items-center justify-center overflow-y-auto p-4">
        <div className="w-full max-w-sm space-y-6">
          <div>
            <CalendarCheck className="mb-4 size-8 text-primary" />
            <h1 className="text-2xl font-semibold tracking-tight">MeetingWise</h1>
            <p className="mt-1 text-sm text-muted-foreground">Whose calendar do you want to open?</p>
          </div>
          {loadError ? (
            <div role="alert" className="space-y-3 text-sm">
              <p className="text-destructive">{loadError}</p>
              <Button variant="outline" onClick={loadUsers}>Try again</Button>
            </div>
          ) : !users ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : (
            <>
              {users.length > 0 && (
                <ul className="max-h-80 divide-y overflow-y-auto rounded-xl border bg-card">
                  {users.map((user) => (
                    <li key={user.user_id}>
                      <button
                        type="button"
                        className="w-full px-4 py-3 text-left outline-none hover:bg-muted focus-visible:bg-muted"
                        onClick={() => selectUser(user.user_id)}
                      >
                        <span className="block text-sm font-medium">{user.username}</span>
                        <span className="text-xs text-muted-foreground">{user.email}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <Button
                variant={users.length > 0 ? "outline" : "default"}
                onClick={() => setDialog({ kind: "person" })}
              >
                <UserPlus /> Add a person
              </Button>
            </>
          )}
        </div>
        {personDialog}
      </main>
    )
  }

  const id = currentUser.user_id
  const chat = <ChatPanel key={id} userId={id} onActionCompleted={refresh} />
  const calendar = (
    <CalendarPanel
      userId={id}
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
        <h1 className="mr-2 ml-1 hidden font-semibold tracking-tight sm:block">MeetingWise</h1>
        <Select value={String(id)} onValueChange={(value) => value && selectUser(Number(value))}>
          <SelectTrigger size="sm" aria-label="Whose calendar" className="min-w-0 max-w-52">
            <SelectValue>{currentUser.username}</SelectValue>
          </SelectTrigger>
          <SelectContent className="w-auto" alignItemWithTrigger={false} align="start">
            {users.map((user) => (
              <SelectItem key={user.user_id} value={String(user.user_id)}>
                {user.username}
                <span className="text-muted-foreground">{user.email}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="ghost" size="icon-sm" aria-label="Add a person" title="Add a person" onClick={() => setDialog({ kind: "person" })}>
          <UserPlus />
        </Button>

        <div className="ml-auto flex items-center gap-1">
          <InvitationsButton key={id} userId={id} invitations={invitations} onChanged={refresh} />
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
          userId={id}
          target={dialog.target}
          onClose={closeDialog}
          onChanged={refresh}
        />
      )}
      {dialog?.kind === "bulk-move" && (
        <BulkMoveDialog userId={id} date={date} onClose={closeDialog} onChanged={refresh} />
      )}
      {dialog?.kind === "insights" && (
        <InsightsDialog userId={id} date={date} onOpenEventId={openEventById} onClose={closeDialog} />
      )}
      {personDialog}
    </main>
  )
}
