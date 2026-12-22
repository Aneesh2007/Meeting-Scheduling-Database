import { useState } from "react"
import { Popover } from "@base-ui/react/popover"
import { Bell } from "lucide-react"

import { Button } from "@/components/ui/button"
import { toast } from "@/components/ui/toast"
import { errorMessage, respondToInvitation, type Invitation } from "@/lib/api"
import { formatRange } from "@/lib/dates"
import type { RsvpStatus } from "@/types/meeting"

type InvitationsButtonProps = {
  userId: number
  invitations: Invitation[]
  onChanged: () => void
}

export default function InvitationsButton({ userId, invitations, onChanged }: InvitationsButtonProps) {
  const [busyId, setBusyId] = useState<number | null>(null)

  async function respond(invitation: Invitation, status: RsvpStatus) {
    setBusyId(invitation.event_id)
    try {
      await respondToInvitation(userId, invitation.event_id, status)
      onChanged()
      if (status === "PENDING") return
      toast.add({
        type: "success",
        title: `${status === "ACCEPTED" ? "Accepted" : "Declined"} “${invitation.title}”`,
        actionProps: { children: "Undo", onClick: () => void respond(invitation, "PENDING") },
      })
    } catch (error) {
      toast.add({ type: "error", title: errorMessage(error) })
    } finally {
      setBusyId(null)
    }
  }

  const count = invitations.length

  return (
    <Popover.Root>
      <Popover.Trigger
        render={<Button variant="ghost" size="icon-sm" className="relative" aria-label={`Invitations (${count})`} title="Invitations" />}
      >
        <Bell />
        {count > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-primary px-1 text-[0.65rem] leading-4 text-primary-foreground">
            {count}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={8} align="end" className="z-50">
          <Popover.Popup className="w-80 max-w-[calc(100vw-1.5rem)] rounded-xl bg-popover p-4 text-sm text-popover-foreground shadow-lg ring-1 ring-foreground/10 outline-none">
            <Popover.Title className="font-medium">Invitations</Popover.Title>
            {count === 0 && <p className="mt-2 text-muted-foreground">You're all caught up.</p>}
            <ul className="mt-1 max-h-96 divide-y overflow-y-auto">
              {invitations.map((invitation) => (
                <li key={invitation.event_id} className="py-3">
                  <p className="font-medium">{invitation.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatRange(new Date(invitation.start_time), new Date(invitation.end_time))}, from {invitation.owner_username}
                  </p>
                  <div className="mt-2 flex gap-2">
                    <Button size="xs" disabled={busyId === invitation.event_id} onClick={() => respond(invitation, "ACCEPTED")}>
                      Accept
                    </Button>
                    <Button size="xs" variant="outline" disabled={busyId === invitation.event_id} onClick={() => respond(invitation, "DECLINED")}>
                      Decline
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
