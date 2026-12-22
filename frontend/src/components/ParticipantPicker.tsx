import { useEffect, useState } from "react"
import { Check, Clock, X } from "lucide-react"

import { Input } from "@/components/ui/input"
import { findUsers, type User } from "@/lib/api"
import type { RsvpStatus } from "@/types/meeting"

export type Person = User & { status?: RsvpStatus }

const statusLabel: Record<RsvpStatus, string> = {
  ACCEPTED: "Accepted",
  DECLINED: "Declined",
  PENDING: "No answer yet",
}

function StatusIcon({ status }: { status: RsvpStatus }) {
  const Icon = { ACCEPTED: Check, DECLINED: X, PENDING: Clock }[status]
  return (
    <span title={statusLabel[status]}>
      <Icon className="size-3 text-muted-foreground" aria-label={statusLabel[status]} />
    </span>
  )
}

type ParticipantPickerProps = {
  userId: number
  people: Person[]
  /** Omit to show the list read-only. */
  onChange?: (people: Person[]) => void
}

export default function ParticipantPicker({ userId, people, onChange }: ParticipantPickerProps) {
  const [text, setText] = useState("")
  const [results, setResults] = useState<User[]>([])
  const [searched, setSearched] = useState("")
  const term = text.trim()

  useEffect(() => {
    if (!term) return
    let stale = false
    const timer = setTimeout(() => {
      findUsers(term, 8)
        .catch(() => [])
        .then((users) => {
          if (stale) return
          setResults(users)
          setSearched(term)
        })
    }, 200)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [term])

  const chosen = new Set([userId, ...people.map((person) => person.user_id)])
  const options = term ? results.filter((user) => !chosen.has(user.user_id)) : []

  function add(user: User) {
    onChange?.([...people, user])
    setText("")
  }

  return (
    <div className="space-y-2">
      {people.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {people.map((person) => (
            <li
              key={person.user_id}
              title={person.email}
              className="flex items-center gap-1.5 rounded-full bg-muted py-1 pr-2 pl-2.5 text-xs"
            >
              {person.status && <StatusIcon status={person.status} />}
              {person.username}
              {onChange && (
                <button
                  type="button"
                  aria-label={`Remove ${person.username}`}
                  className="rounded-full text-muted-foreground hover:text-foreground"
                  onClick={() => onChange(people.filter((p) => p.user_id !== person.user_id))}
                >
                  <X className="size-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {onChange && (
        <div>
          <Input
            id="event-participants"
            value={text}
            autoComplete="off"
            placeholder="Type a name or email"
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return
              event.preventDefault()
              if (options[0]) add(options[0])
            }}
          />
          {options.length > 0 && (
            <ul className="mt-1 max-h-40 overflow-y-auto rounded-md border bg-background p-1">
              {options.map((user) => (
                <li key={user.user_id}>
                  <button
                    type="button"
                    className="flex w-full justify-between gap-3 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-muted"
                    onClick={() => add(user)}
                  >
                    <span>{user.username}</span>
                    <span className="truncate text-muted-foreground">{user.email}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {term && searched === term && options.length === 0 && (
            <p className="mt-1 text-xs text-muted-foreground">No one else matches “{term}”.</p>
          )}
        </div>
      )}
    </div>
  )
}
