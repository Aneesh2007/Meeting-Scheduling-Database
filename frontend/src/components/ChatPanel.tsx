import { useState, type FormEvent, type KeyboardEvent } from "react"
import { ArrowUp, RotateCcw } from "lucide-react"

import { Bubble, BubbleContent } from "@/components/ui/bubble"
import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { Message, MessageContent } from "@/components/ui/message"
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller"
import { errorMessage, sendChat, type PendingAction } from "@/lib/api"

type ChatMessage = {
  id: string
  role: "user" | "assistant"
  content: string
  failed?: boolean
}

type ChatPanelProps = {
  userId: number
  onActionCompleted: () => void
}

const suggestions = [
  "What's on this week?",
  "When am I free tomorrow?",
  "Any pending invitations?",
]
const HISTORY_LENGTH = 10
const MAX_MESSAGE = 4000

/** Mount with key={userId} so one person's chat never carries over to another. */
export default function ChatPanel({ userId, onActionCompleted }: ChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState("")
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null)
  const [thinking, setThinking] = useState(false)

  function append(role: ChatMessage["role"], content: string, failed = false) {
    setMessages((current) => [...current, { id: crypto.randomUUID(), role, content, failed }])
  }

  async function send(text: string) {
    if (!text || thinking) return
    const history = messages
      .filter((message) => !message.failed)
      .slice(-HISTORY_LENGTH)
      .map(({ role, content }) => ({ role, content: content.slice(0, 6000) }))
    append("user", text)
    setInput("")
    setPendingAction(null)
    setThinking(true)
    try {
      const response = await sendChat(userId, text, history)
      append("assistant", response.reply)
      setPendingAction(response.pending_action)
    } catch (error) {
      append("assistant", errorMessage(error), true)
    } finally {
      setThinking(false)
    }
  }

  async function confirmAction() {
    if (!pendingAction || thinking) return
    const { id } = pendingAction
    setPendingAction(null)
    setThinking(true)
    try {
      append("assistant", (await sendChat(userId, "Confirm", [], id)).reply)
      onActionCompleted()
    } catch (error) {
      append("assistant", errorMessage(error), true)
    } finally {
      setThinking(false)
    }
  }

  function dismissAction() {
    setPendingAction(null)
    append("assistant", "Okay, I left your calendar as it is.")
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void send(input.trim())
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      void send(input.trim())
    }
  }

  return (
    <section aria-label="Assistant" className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-card">
      <header className="flex shrink-0 items-center justify-between border-b px-3 py-2">
        <h2 className="text-sm font-semibold">Assistant</h2>
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={thinking || messages.length === 0}
          onClick={() => {
            setMessages([])
            setPendingAction(null)
          }}
          aria-label="Start a new chat"
          title="New chat"
        >
          <RotateCcw />
        </Button>
      </header>

      {messages.length === 0 ? (
        <div className="flex min-h-0 flex-1 flex-col justify-end gap-3 overflow-y-auto p-4">
          <p className="text-sm text-muted-foreground">
            Ask about your schedule, find a time, or describe a meeting to set up. Nothing changes until you confirm.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {suggestions.map((text) => (
              <Button key={text} variant="outline" size="xs" onClick={() => void send(text)}>
                {text}
              </Button>
            ))}
          </div>
        </div>
      ) : (
        <MessageScrollerProvider autoScroll>
          <MessageScroller className="min-h-0 flex-1">
            <MessageScrollerViewport>
              <MessageScrollerContent className="gap-4 p-4" aria-live="polite">
                {messages.map((message) => (
                  <MessageScrollerItem
                    key={message.id}
                    messageId={message.id}
                    scrollAnchor={message.role === "user"}
                  >
                    <Message align={message.role === "user" ? "end" : "start"}>
                      <MessageContent>
                        {message.role === "user" ? (
                          <Bubble align="end" variant="muted">
                            <BubbleContent className="whitespace-pre-wrap">{message.content}</BubbleContent>
                          </Bubble>
                        ) : (
                          <div className={`text-sm leading-6 break-words whitespace-pre-wrap ${message.failed ? "text-destructive" : ""}`}>
                            {message.content}
                          </div>
                        )}
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                ))}
                {thinking && (
                  <MessageScrollerItem messageId="thinking">
                    <p className="animate-pulse text-sm text-muted-foreground">Thinking…</p>
                  </MessageScrollerItem>
                )}
              </MessageScrollerContent>
            </MessageScrollerViewport>
            <MessageScrollerButton />
          </MessageScroller>
        </MessageScrollerProvider>
      )}

      {pendingAction && (
        <div className="max-h-48 shrink-0 overflow-y-auto border-t bg-muted/50 p-3">
          <p className="mb-2 text-sm whitespace-pre-wrap">{pendingAction.summary}</p>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant={pendingAction.kind === "delete_event" ? "destructive" : "default"}
              onClick={confirmAction}
            >
              {pendingAction.kind === "delete_event" ? "Delete meeting" : "Confirm"}
            </Button>
            <Button size="sm" variant="outline" onClick={dismissAction}>Cancel</Button>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="shrink-0 border-t p-3">
        <InputGroup>
          <InputGroupTextarea
            value={input}
            maxLength={MAX_MESSAGE}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Book 30 minutes with Alex on Friday"
            aria-label="Message the assistant"
            className="max-h-36 min-h-14 p-3"
          />
          <InputGroupAddon align="block-end">
            <span className="px-2 text-xs text-muted-foreground">Shift+Enter for a new line</span>
            <InputGroupButton
              type="submit"
              size="icon-sm"
              variant="default"
              className="ml-auto rounded-full"
              disabled={!input.trim() || thinking}
              aria-label="Send message"
            >
              <ArrowUp className="size-4" />
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      </form>
    </section>
  )
}
