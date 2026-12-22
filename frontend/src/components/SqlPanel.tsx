import { useEffect, useState } from "react"
import { Copy, Trash2, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { toast } from "@/components/ui/toast"
import { errorMessage, getQuerySql, type RequestTrace } from "@/lib/api"

type SqlPanelProps = {
  traces: RequestTrace[]
  onClear: () => void
  onClose: () => void
}

/** Shows which .sql files the backend ran, newest request first. */
export default function SqlPanel({ traces, onClear, onClose }: SqlPanelProps) {
  const [picked, setPicked] = useState<string | null>(null)
  const [loaded, setLoaded] = useState<{ name: string; sql: string } | null>(null)
  const selected = picked ?? traces[0]?.queries[0]?.query ?? null

  useEffect(() => {
    if (!selected) return
    let stale = false
    getQuerySql(selected)
      .then(({ sql }) => !stale && setLoaded({ name: selected, sql }))
      .catch((error) => !stale && setLoaded({ name: selected, sql: `-- ${errorMessage(error)}` }))
    return () => {
      stale = true
    }
  }, [selected])

  const sql = loaded && loaded.name === selected ? loaded.sql : ""

  async function copy() {
    try {
      await navigator.clipboard.writeText(sql)
      toast.add({ type: "success", title: "SQL copied" })
    } catch {
      toast.add({ type: "error", title: "The browser blocked copying." })
    }
  }

  return (
    <section aria-label="SQL activity" className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-card">
      <header className="flex shrink-0 items-center gap-1 border-b px-3 py-1.5">
        <h2 className="mr-auto text-sm font-semibold">SQL activity</h2>
        <Button variant="ghost" size="xs" disabled={!sql} onClick={copy}><Copy /> Copy</Button>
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
          <pre className="overflow-auto p-3 font-mono text-xs leading-5">{sql}</pre>
        </div>
      )}
    </section>
  )
}
