import { useEffect, useState } from "react"

import HistoryList from "@/components/HistoryList"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { errorMessage, getActivity, type HistoryEntry } from "@/lib/api"

const PAGE = 30

type ActivityDialogProps = {
  userId: number
  onOpenEventId: (eventId: number) => void
  onClose: () => void
}

/** Every recorded change to the user's meetings, deleted ones included. */
export default function ActivityDialog({ userId, onOpenEventId, onClose }: ActivityDialogProps) {
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null)
  const [more, setMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    let stale = false
    getActivity(PAGE)
      .then((rows) => {
        if (stale) return
        setEntries(rows)
        setMore(rows.length === PAGE)
      })
      .catch((err) => !stale && setError(errorMessage(err)))
    return () => {
      stale = true
    }
  }, [])

  async function loadOlder() {
    if (!entries) return
    setBusy(true)
    setError("")
    try {
      const rows = await getActivity(PAGE, entries.at(-1)?.audit_id)
      setEntries([...entries, ...rows])
      setMore(rows.length === PAGE)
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
          <DialogTitle className="text-base">Activity</DialogTitle>
          <DialogDescription>Changes to your meetings, including deleted ones.</DialogDescription>
        </DialogHeader>
        {!entries && !error && <p className="text-muted-foreground">Loading…</p>}
        {entries?.length === 0 && <p className="text-muted-foreground">No changes recorded yet.</p>}
        {entries && <HistoryList entries={entries} userId={userId} onOpenEventId={onOpenEventId} />}
        {error && <p role="alert" className="text-destructive">{error}</p>}
        {more && (
          <Button variant="outline" disabled={busy} onClick={loadOlder}>Show older</Button>
        )}
      </DialogContent>
    </Dialog>
  )
}
