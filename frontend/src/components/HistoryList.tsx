import moment from "moment"

import { Button } from "@/components/ui/button"
import type { HistoryEntry } from "@/lib/api"
import { formatRange } from "@/lib/dates"

type HistoryListProps = {
  entries: HistoryEntry[]
  userId: number
  /** Give this to name the meeting in each entry, linked while it can still be opened. */
  onOpenEventId?: (eventId: number) => void
}

function name(id: number | null, username: string | null, userId: number, self: string) {
  if (id === null) return "Someone outside the app"
  return id === userId ? self : (username ?? "A deleted user")
}

/** What happened, worded to follow the actor's name. */
function describe(entry: HistoryEntry, userId: number): string[] {
  const { action, changes } = entry
  if (entry.kind === "PARTICIPANT") {
    const isSelf = entry.actor_id !== null && entry.actor_id === entry.subject_id
    const guest = name(entry.subject_id, entry.subject_name, userId, "you")
    if (action === "INSERT") return [`invited ${guest}`]
    if (action === "DELETE") return [isSelf ? "left the meeting" : `removed ${guest}`]
    const status = changes.status?.new
    if (!isSelf) return [`asked ${guest} to answer again`]
    if (status === "ACCEPTED") return ["accepted the invitation"]
    if (status === "DECLINED") return ["declined the invitation"]
    return ["took back their answer"]
  }
  if (action === "INSERT") return ["created the meeting"]
  if (action === "DELETE") return ["deleted the meeting"]

  const lines: string[] = []
  if (changes.title) lines.push(`renamed it from “${changes.title.old}” to “${changes.title.new}”`)
  const { start_time: start, end_time: end } = changes
  if (start && end) {
    const range = (side: "old" | "new") =>
      formatRange(new Date(String(start[side])), new Date(String(end[side])))
    lines.push(`moved it from ${range("old")} to ${range("new")}`)
  } else if (start || end) {
    const time = (side: "old" | "new") =>
      moment(String((start ?? end)?.[side])).format("ddd D MMM, h:mm A")
    lines.push(`changed the ${start ? "start" : "end"} from ${time("old")} to ${time("new")}`)
  }
  if (changes.description) {
    lines.push(changes.description.new ? "changed the description" : "removed the description")
  }
  return lines
}

export default function HistoryList({ entries, userId, onOpenEventId }: HistoryListProps) {
  return (
    <ol className="space-y-3">
      {entries.map((entry) => {
        const when = moment(entry.changed_at)
        return (
          <li key={entry.audit_id} className="border-l-2 pl-3">
            {onOpenEventId &&
              (entry.can_open ? (
                <Button
                  variant="link"
                  className="h-auto max-w-full p-0"
                  onClick={() => onOpenEventId(entry.event_id)}
                >
                  <span className="truncate">{entry.event_title}</span>
                </Button>
              ) : (
                <p className="truncate font-medium">{entry.event_title}</p>
              ))}
            <p className="break-words">
              <span className="font-medium">{name(entry.actor_id, entry.actor_name, userId, "You")}</span>{" "}
              {describe(entry, userId).join(", and ")}
            </p>
            <time dateTime={entry.changed_at} title={when.format("ddd D MMM YYYY, h:mm:ss A")} className="text-xs text-muted-foreground">
              {when.fromNow()}
            </time>
          </li>
        )
      })}
    </ol>
  )
}
