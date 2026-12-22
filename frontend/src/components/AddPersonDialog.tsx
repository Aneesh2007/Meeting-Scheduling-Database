import { useState } from "react"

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
import { createUser, errorMessage, type User } from "@/lib/api"

type AddPersonDialogProps = {
  onClose: () => void
  onAdded: (user: User) => void
}

export default function AddPersonDialog({ onClose, onAdded }: AddPersonDialogProps) {
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function submit() {
    setBusy(true)
    setError("")
    try {
      onAdded(await createUser(name.trim(), email.trim()))
      onClose()
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-base">Add a person</DialogTitle>
          <DialogDescription>They can then be invited, or picked to see their calendar.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="person-name">Name</Label>
            <Input id="person-name" required maxLength={50} autoFocus value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="person-email">Email</Label>
            <Input id="person-email" type="email" required maxLength={100} value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {error && <p role="alert" className="text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy || !name.trim() || !email.trim()}>Add person</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
