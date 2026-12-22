import { useEffect, useState } from "react"
import moment from "moment"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { errorMessage, getInsights, type Insights } from "@/lib/api"

type Period = "week" | "month"

type InsightsDialogProps = {
  userId: number
  date: Date
  onOpenEventId: (eventId: number) => void
  onClose: () => void
}

function DayBars({ byDay, start, days }: { byDay: Insights["byDay"]; start: moment.Moment; days: number }) {
  const counts = new Map(byDay.map((row) => [row.day, row.n_events]))
  const max = Math.max(1, ...counts.values())
  const columns = Array.from({ length: days }, (_, index) => {
    const day = moment(start).add(index, "days")
    return { day, count: counts.get(day.format("YYYY-MM-DD")) ?? 0 }
  })
  const weekly = days <= 7

  return (
    <ul className="flex h-36 items-stretch gap-0.5" aria-label="Meetings per day">
      {columns.map(({ day, count }, index) => (
        <li
          key={day.format("YYYY-MM-DD")}
          title={`${day.format("ddd D MMM")}: ${count} meeting${count === 1 ? "" : "s"}`}
          className="flex min-w-0 flex-1 flex-col items-center rounded-sm hover:bg-muted"
        >
          <span className="sr-only">{`${day.format("dddd D MMMM")}: ${count}`}</span>
          <div aria-hidden className="flex w-full flex-1 flex-col items-center justify-end border-b">
            {weekly && count > 0 && <span className="text-xs">{count}</span>}
            <div
              className="w-3/4 max-w-7 rounded-t bg-primary"
              style={{ height: `${(count / max) * 80}%` }}
            />
          </div>
          <span aria-hidden className="h-5 pt-1 text-[0.7rem] whitespace-nowrap text-muted-foreground">
            {weekly ? day.format("ddd") : index % 5 === 0 ? day.format("D") : ""}
          </span>
        </li>
      ))}
    </ul>
  )
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-semibold tracking-tight">{value}</dd>
    </div>
  )
}

export default function InsightsDialog({ userId, date, onOpenEventId, onClose }: InsightsDialogProps) {
  const [period, setPeriod] = useState<Period>("week")
  const [data, setData] = useState<Insights | null>(null)
  const [error, setError] = useState("")

  const start = moment(date).startOf(period)
  const end = moment(start).add(1, period)
  const startMs = start.valueOf()
  const endMs = end.valueOf()

  useEffect(() => {
    let stale = false
    getInsights(userId, new Date(startMs), new Date(endMs))
      .then((result) => {
        if (stale) return
        setData(result)
        setError("")
      })
      .catch((err) => !stale && setError(errorMessage(err)))
    return () => {
      stale = true
    }
  }, [userId, startMs, endMs])

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-base">Insights</DialogTitle>
          <DialogDescription>
            {start.format("D MMM")} to {moment(end).subtract(1, "day").format("D MMM YYYY")}
          </DialogDescription>
          <div className="flex gap-1">
            {(["week", "month"] as const).map((name) => (
              <Button
                key={name}
                size="xs"
                variant={period === name ? "secondary" : "ghost"}
                aria-pressed={period === name}
                onClick={() => setPeriod(name)}
              >
                {name === "week" ? "Week" : "Month"}
              </Button>
            ))}
          </div>
        </DialogHeader>

        {error && <p role="alert" className="text-destructive">{error}</p>}
        {!data && !error && <p className="text-muted-foreground">Loading…</p>}
        {data && (
          <div className="space-y-6">
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Stat label="Meetings" value={data.total.n_events} />
              <Stat label="Hours" value={data.total.hours} />
              <Stat label="Back to back" value={data.backToBack.length} />
              <Stat label="Overlaps" value={data.overlaps.length} />
            </dl>

            <section className="space-y-2">
              <h3 className="font-medium">Meetings per day</h3>
              <DayBars byDay={data.byDay} start={start} days={end.diff(start, "days")} />
            </section>

            {data.overlaps.length > 0 && (
              <section className="space-y-1">
                <h3 className="font-medium">Overlapping meetings</h3>
                <ul className="divide-y">
                  {data.overlaps.map((row) => (
                    <li key={`${row.event_a_id}-${row.event_b_id}`} className="py-1.5">
                      <button className="text-left hover:underline" onClick={() => onOpenEventId(row.event_b_id)}>
                        {row.event_a_title} and {row.event_b_title}
                        <span className="text-muted-foreground">, {moment(row.b_start).format("ddd D MMM, h:mm A")}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {data.people.length > 0 && (
              <section className="space-y-1">
                <h3 className="font-medium">People you meet most</h3>
                <ul className="divide-y">
                  {data.people.map((person) => (
                    <li key={person.user_id} className="flex justify-between py-1.5">
                      {person.username}
                      <span className="text-muted-foreground tabular-nums">{person.shared_events}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
