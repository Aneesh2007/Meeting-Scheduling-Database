import { useState } from "react"
import moment from "moment"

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
import { toast } from "@/components/ui/toast"
import { bulkMove, errorMessage, previewBulkMove, type BulkMovePreview } from "@/lib/api"
import { formatRange } from "@/lib/dates"

const unitMinutes = { minutes: 1, hours: 60, days: 1440 }
type Unit = keyof typeof unitMinutes

type BulkMoveDialogProps = {
  userId: number
  date: Date
  onClose: () => void
  onChanged: () => void
}

export default function BulkMoveDialog({ userId, date, onClose, onChanged }: BulkMoveDialogProps) {
  const [from, setFrom] = useState(moment(date).format("YYYY-MM-DD"))
  const [to, setTo] = useState(moment(date).format("YYYY-MM-DD"))
  const [amount, setAmount] = useState("1")
  const [unit, setUnit] = useState<Unit>("days")
  const [preview, setPreview] = useState<BulkMovePreview[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const shift = Number(amount) * unitMinutes[unit]
  const valid = Number.isInteger(shift) && shift !== 0 && from !== "" && to >= from
  const move = {
    range_start: moment(from).toDate(),
    range_end: moment(to).add(1, "day").toDate(),
    shift_minutes: shift,
  }
  const guests = preview?.some((row) => row.participants_affected > 0)

  // Any change makes the preview out of date.
  function edit(change: () => void) {
    change()
    setPreview(null)
  }

  async function submit() {
    setBusy(true)
    setError("")
    try {
      if (!preview) {
        setPreview(await previewBulkMove(userId, move))
      } else {
        const { events_moved } = await bulkMove(userId, move)
        toast.add({ type: "success", title: `Moved ${events_moved} meeting${events_moved === 1 ? "" : "s"}` })
        onChanged()
        onClose()
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-base">Shift meetings</DialogTitle>
          <DialogDescription>
            Move every meeting you organise in a period by the same amount.
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="shift-from">From</Label>
              <Input id="shift-from" type="date" required value={from} onChange={(e) => edit(() => setFrom(e.target.value))} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="shift-to">To (included)</Label>
              <Input id="shift-to" type="date" required min={from} value={to} onChange={(e) => edit(() => setTo(e.target.value))} />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="shift-amount">Move by (negative moves earlier)</Label>
            <div className="flex gap-2">
              <Input id="shift-amount" type="number" step={1} className="w-28" required value={amount} onChange={(e) => edit(() => setAmount(e.target.value))} />
              <select
                aria-label="Unit"
                className="h-9 rounded-md border border-input bg-background px-2"
                value={unit}
                onChange={(e) => edit(() => setUnit(e.target.value as Unit))}
              >
                {Object.keys(unitMinutes).map((name) => <option key={name}>{name}</option>)}
              </select>
            </div>
          </div>

          {preview && (
            <div className="space-y-2">
              {preview.length === 0 && <p className="text-muted-foreground">You organise no meetings in this period.</p>}
              <ul className="max-h-52 divide-y overflow-y-auto">
                {preview.map((row) => (
                  <li key={row.event_id} className="py-2">
                    <span className="font-medium">{row.title}</span>
                    <span className="block text-xs text-muted-foreground">
                      {formatRange(new Date(row.start_time), new Date(row.end_time))}
                    </span>
                    <span className="block text-xs">
                      to {formatRange(new Date(row.new_start), new Date(row.new_end))}
                    </span>
                  </li>
                ))}
              </ul>
              {guests && <p className="text-xs text-muted-foreground">Guests will be asked to answer again.</p>}
            </div>
          )}

          {error && <p role="alert" className="text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy || !valid || preview?.length === 0}>
              {preview ? `Move ${preview.length} meeting${preview.length === 1 ? "" : "s"}` : "Preview"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
