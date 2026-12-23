import { useState } from "react"
import { Popover } from "@base-ui/react/popover"
import { History, KeyRound, LogOut } from "lucide-react"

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
import { changePassword, errorMessage, signOut, type User } from "@/lib/api"

function PasswordDialog({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function submit() {
    setBusy(true)
    setError("")
    try {
      await changePassword(current, next)
      toast.add({ type: "success", title: "Password changed" })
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
          <DialogTitle className="text-base">Change password</DialogTitle>
          <DialogDescription>Your other devices will be signed out.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="password-current">Current password</Label>
            <Input id="password-current" type="password" autoComplete="current-password" required maxLength={128} value={current} onChange={(e) => setCurrent(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password-new">New password</Label>
            <Input id="password-new" type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={next} onChange={(e) => setNext(e.target.value)} />
            <p className="text-xs text-muted-foreground">At least 8 characters.</p>
          </div>
          {error && <p role="alert" className="text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy}>Change password</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

type AccountMenuProps = {
  user: User
  onShowActivity: () => void
  onSignedOut: () => void
}

export default function AccountMenu({ user, onShowActivity, onSignedOut }: AccountMenuProps) {
  const [open, setOpen] = useState(false)
  const [changing, setChanging] = useState(false)

  async function leave() {
    try {
      await signOut()
      onSignedOut()
    } catch (error) {
      toast.add({ type: "error", title: errorMessage(error) })
    }
  }

  return (
    <>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger render={<Button variant="outline" size="sm" className="ml-1 max-w-40" aria-label={`Account: ${user.username}`} />}>
          <span className="truncate">{user.username}</span>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner sideOffset={8} align="end" className="z-50">
            <Popover.Popup className="w-60 rounded-xl bg-popover p-2 text-sm text-popover-foreground shadow-lg ring-1 ring-foreground/10 outline-none">
              <div className="mb-1 border-b px-2 pt-1 pb-3">
                <Popover.Title className="truncate font-medium">{user.username}</Popover.Title>
                <p className="truncate text-xs text-muted-foreground">{user.email}</p>
              </div>
              <Button
                variant="ghost"
                className="w-full justify-start"
                onClick={() => {
                  setOpen(false)
                  onShowActivity()
                }}
              >
                <History /> Activity
              </Button>
              <Button
                variant="ghost"
                className="w-full justify-start"
                onClick={() => {
                  setOpen(false)
                  setChanging(true)
                }}
              >
                <KeyRound /> Change password
              </Button>
              <Button variant="ghost" className="w-full justify-start" onClick={leave}>
                <LogOut /> Sign out
              </Button>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
      {changing && <PasswordDialog onClose={() => setChanging(false)} />}
    </>
  )
}
