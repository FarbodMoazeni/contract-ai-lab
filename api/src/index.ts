
import { Hono } from 'hono'
import { Pool } from 'pg'

type Bindings = {
  DATABASE_URL: string
}

const app = new Hono<{ Bindings: Bindings }>()

function getPool(connectionString: string) {
  return new Pool({
    connectionString,
    ssl: { rejectUnauthorized: false },
    max: 1,
  })
}

app.get('/api/health', async (c) => {
  const start = Date.now()
  if (!c.env.DATABASE_URL) {
    return c.json({ ok: false, error: 'DATABASE_URL is missing' }, 500)
  }

  const pool = getPool(c.env.DATABASE_URL)
  try {
    await pool.query('SELECT 1')
    const dbLatencyMs = Date.now() - start
    return c.json({
      ok: true,
      service: 'api',
      db: 'connected',
      dbLatencyMs,
      timestamp: new Date().toISOString(),
    })
  } catch (err) {
    return c.json(
      {
        ok: false,
        db: 'error',
        latencyMs: Date.now() - start,
        message: err instanceof Error ? err.message : 'Unknown DB error',
      },
      500
    )
  } finally {
    await pool.end()
  }
})

app.post('/api/test-record', async (c) => {
  const start = Date.now()
  if (!c.env.DATABASE_URL) {
    return c.json({ ok: false, error: 'DATABASE_URL is missing' }, 500)
  }

  const pool = getPool(c.env.DATABASE_URL)
  const correlationId = crypto.randomUUID()

  try {
    const inserted = await pool.query(
      `INSERT INTO analyses (input_text, summary, risk_level, provider_used, latency_ms)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, created_at`,
      [
        'نمونه متن آزمایشی قرارداد برای تست روز اول',
        'خلاصه آزمایشی ثبت‌شده توسط مسیر تست',
        'low',
        'seed-test',
        0,
      ]
    )

    const analysisId = inserted.rows[0].id

    await pool.query(
      `INSERT INTO trace_logs (analysis_id, correlation_id, step_name, status, metadata)
       VALUES ($1, $2, $3, $4, $5::jsonb)`,
      [
        analysisId,
        correlationId,
        'day1_seed_check',
        'success',
        JSON.stringify({ elapsedMs: Date.now() - start }),
      ]
    )

    return c.json({
      ok: true,
      analysisId,
      correlationId,
      totalMs: Date.now() - start,
    })
  } catch (err) {
    return c.json(
      {
        ok: false,
        message: err instanceof Error ? err.message : 'Insert failed',
      },
      500
    )
  } finally {
    await pool.end()
  }
})

export default app
