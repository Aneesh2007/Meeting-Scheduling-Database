-- get_events_missing_embeddings
-- params: $1 batch limit, $2 model name. INTERNAL: backfill/re-embed job, not for the LLM
-- returns: events with no embedding, one older than the last edit, or one from a different model
SELECT e.event_id, e.title, e.description
FROM Events e
LEFT JOIN EventEmbeddings v ON v.event_id = e.event_id
WHERE v.event_id IS NULL
   OR v.embedded_at < e.updated_at
   OR v.model IS DISTINCT FROM $2::text
ORDER BY e.updated_at DESC
LIMIT $1;
