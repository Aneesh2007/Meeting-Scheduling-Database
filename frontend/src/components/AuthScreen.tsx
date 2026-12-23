import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { errorMessage, signIn, signUp, type User } from "@/lib/api"

type AuthScreenProps = {
  notice?: string
  onSignedIn: (user: User) => void
}

export default function AuthScreen({ notice, onSignedIn }: AuthScreenProps) {
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function submit() {
    setBusy(true)
    setError("")
    try {
      onSignedIn(
        creating
          ? await signUp(name.trim(), email.trim(), password)
          : await signIn(email.trim(), password),
      )
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4 text-sm">
      {notice && !creating && <p role="status">{notice}</p>}
      <form
        className="space-y-4 rounded-xl border bg-card p-5"
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <h2 className="text-base font-medium">{creating ? "Create your account" : "Sign in"}</h2>
        {creating && (
          <div className="space-y-2">
            <Label htmlFor="auth-name">Name</Label>
            <Input id="auth-name" autoComplete="name" required maxLength={50} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor="auth-email">Email</Label>
          <Input id="auth-email" type="email" autoComplete="email" required maxLength={100} value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="auth-password">Password</Label>
          <Input
            id="auth-password"
            type="password"
            autoComplete={creating ? "new-password" : "current-password"}
            required
            minLength={creating ? 8 : undefined}
            maxLength={128}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {creating && <p className="text-xs text-muted-foreground">At least 8 characters.</p>}
        </div>
        {error && <p role="alert" className="text-destructive">{error}</p>}
        <Button type="submit" className="w-full" disabled={busy}>
          {creating ? "Create account" : "Sign in"}
        </Button>
      </form>
      <p className="text-muted-foreground">
        {creating ? "Already have an account?" : "New here?"}{" "}
        <Button
          variant="link"
          className="h-auto p-0"
          onClick={() => {
            setCreating((current) => !current)
            setError("")
            setPassword("")
          }}
        >
          {creating ? "Sign in" : "Create an account"}
        </Button>
      </p>
    </div>
  )
}
