import { useEffect, useState } from "react"
import { Copy, Trash2, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { toast } from "@/components/ui/toast"
import { errorMessage, getQueryPlan, getQuerySql, type RequestTrace } from "@/lib/api"

type SqlPanelProps = {
  traces: RequestTrace[]
  onClear: () => void
  onClose: () => void
}

/** Shows which .sql files the backend ran, newest request first. */
export default function SqlPanel({ traces, onClear, onClose }: SqlPanelProps) {
  const [picked, setPicked] = useState<string | null>(null)
  const [view, setView] = useState<"sql" | "plan">("sql")
  const [preferIndexes, setPreferIndexes] = useState(false)
  const [loaded, setLoaded] = useState<{ key: string; text: string } | null>(null)
  const selected = picked ?? traces[0]?.queries[0]?.query ?? null

  const key = `${selected} ${view} ${preferIndexes}`

  useEffect(() => {
    if (!selected) return
    let stale = false
    const loading =
      view === "sql"
        ? getQuerySql(selected).then(({ sql }) => sql)
        : getQueryPlan(selected, preferIndexes).then(({ plan }) => plan.join("\n"))
    loading
      .catch((error) => `-- ${errorMessage(error)}`)
      .then((text) => !stale && setLoaded({ key, text }))
    return () => {
      stale = true
    }
  }, [selected, view, preferIndexes, key])

  const text = loaded?.key === key ? loaded.text : ""

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      toast.add({ type: "success", title: view === "sql" ? "SQL copied" : "Plan copied" })
    } catch {
      toast.add({ type: "error", title: "The browser blocked copying." })
    }
  }

  return (
    <section aria-label="SQL activity" className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-card">
      <header className="flex shrink-0 items-center gap-1 border-b px-3 py-1.5">
        <h2 className="mr-auto text-sm font-semibold">SQL activity</h2>
        <Button variant="ghost" size="xs" disabled={!text} onClick={copy}><Copy /> Copy</Button>
        <Button variant="ghost" size="xs" disabled={traces.length === 0} onClick={() => { setPicked(null); onClear() }}>
          <Trash2 /> Clear
        </Button>
        <Button variant="ghost" size="icon-xs" aria-label="Hide SQL activity" onClick={onClose}><X /></Button>
      </header>

      {traces.length === 0 ? (
        <p className="p-3 text-sm text-muted-foreground">Queries appear here as you use the app.</p>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(12rem,2fr)_3fr]">
          <ol className="overflow-y-auto border-r p-1.5 text-xs">
            {traces.map((trace) => (
              <li key={trace.id} className="mb-1.5">
                <p className="truncate px-1.5 text-muted-foreground">{trace.method} {trace.path}</p>
                {trace.queries.map((query, index) => (
                  <button
                    key={index}
                    type="button"
                    aria-pressed={query.query === selected}
                    onClick={() => setPicked(query.query)}
                    className="flex w-full justify-between gap-2 rounded px-1.5 py-1 text-left hover:bg-muted aria-pressed:bg-muted"
                  >
                    <span className="truncate font-mono">{query.query.split("/")[1]}</span>
                    <span className="shrink-0 text-muted-foreground tabular-nums">
                      {query.rows} row{query.rows === 1 ? "" : "s"}, {query.ms} ms
                    </span>
                  </button>
                ))}
              </li>
            ))}
          </ol>
          <div className="flex min-h-0 min-w-0 flex-col">
            <div className="flex shrink-0 flex-wrap items-center gap-1 border-b px-2 py-1 text-xs">
              {(["sql", "plan"] as const).map((name) => (
                <Button
                  key={name}
                  size="xs"
                  variant={view === name ? "secondary" : "ghost"}
                  aria-pressed={view === name}
                  onClick={() => setView(name)}
                >
                  {name === "sql" ? "SQL" : "Query plan"}
                </Button>
              ))}
              {view === "plan" && (
                <label
                  className="ml-2 flex items-center gap-1.5"
                  title="Small tables are quickest to read in full. This shows which indexes would help once they grow."
                >
                  <input
                    type="checkbox"
                    className="accent-primary"
                    checked={preferIndexes}
                    onChange={(e) => setPreferIndexes(e.target.checked)}
                  />
                  Prefer indexes
                </label>
              )}
            </div>
            <pre className="min-h-0 flex-1 overflow-auto p-3 font-mono text-xs leading-5">{text}</pre>
          </div>
        </div>
      )}
    </section>
  )
}
