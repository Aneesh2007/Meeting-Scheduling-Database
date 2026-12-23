import { useCallback, useEffect, useState } from "react"
import { CalendarCheck } from "lucide-react"

import AuthScreen from "@/components/AuthScreen"
import Workspace from "@/components/Workspace"
import { Button } from "@/components/ui/button"
import { ApiError, errorMessage, getMe, setSignedOutListener, type User } from "@/lib/api"

type Session =
  | { state: "loading" }
  | { state: "failed"; message: string }
  | { state: "guest"; notice?: string }
  | { state: "user"; user: User }

export default function App() {
  const [session, setSession] = useState<Session>({ state: "loading" })

  const loadSession = useCallback(() => {
    getMe()
      .then((user) => setSession({ state: "user", user }))
      .catch((error) =>
        setSession(
          error instanceof ApiError && error.status === 401
            ? { state: "guest" }
            : { state: "failed", message: errorMessage(error) },
        ),
      )
  }, [])

  useEffect(loadSession, [loadSession])

  useEffect(() => {
    setSignedOutListener(() =>
      setSession({ state: "guest", notice: "Your session has ended. Please sign in again." }),
    )
    return () => setSignedOutListener(null)
  }, [])

  if (session.state === "user") {
    return (
      <Workspace
        key={session.user.user_id}
        user={session.user}
        onSignedOut={() => setSession({ state: "guest" })}
      />
    )
  }

  return (
    <main className="flex h-dvh justify-center overflow-y-auto p-4">
      <div className="my-auto w-full max-w-sm space-y-6 py-4">
        <div className="flex items-center gap-2.5">
          <CalendarCheck className="size-7 text-primary" />
          <h1 className="text-2xl font-semibold tracking-tight">MeetingWise</h1>
        </div>
        {session.state === "loading" && <p className="text-sm text-muted-foreground">Loading…</p>}
        {session.state === "failed" && (
          <div role="alert" className="space-y-3 text-sm">
            <p className="text-destructive">{session.message}</p>
            <Button variant="outline" onClick={loadSession}>Try again</Button>
          </div>
        )}
        {session.state === "guest" && (
          <AuthScreen
            notice={session.notice}
            onSignedIn={(user) => setSession({ state: "user", user })}
          />
        )}
      </div>
    </main>
  )
}
