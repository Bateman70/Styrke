const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...CORS_HEADERS,
    },
  });
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '');

    if (request.method === 'GET' && path === '/health') {
      return jsonResponse({ ok: true });
    }

    // GET /api/sync/:code
    if (request.method === 'GET' && path.startsWith('/api/sync/')) {
      try {
        const rawCode = decodeURIComponent(path.slice('/api/sync/'.length));
        const cleanCode = rawCode.trim().toLowerCase();
        if (!cleanCode) {
          return jsonResponse({ success: false, error: 'Mangler sync-kode.' }, 400);
        }

        const row = await env.DB.prepare(
          'SELECT payload, updated_at FROM workout_sync WHERE id = ?'
        )
          .bind(cleanCode)
          .first();

        if (!row || !row.payload) {
          return jsonResponse(
            {
              success: false,
              error: `Fant ingen lagret data i skyen for koden "${cleanCode}". Trykk "1. Last opp til skyen" først!`,
            },
            404
          );
        }

        const parsed = typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload;
        return jsonResponse({
          success: true,
          syncCode: cleanCode,
          updatedAt: parsed.updatedAt || row.updated_at,
          logs: Array.isArray(parsed.logs) ? parsed.logs : [],
          scheduleConfig: parsed.scheduleConfig,
          userProfile: parsed.userProfile,
        });
      } catch (err) {
        return jsonResponse({ success: false, error: `Serverfeil: ${err.message}` }, 500);
      }
    }

    // POST /api/sync
    if (request.method === 'POST' && path === '/api/sync') {
      try {
        const body = await request.json();
        const cleanCode = String(body.syncCode || 'styrke55').trim().toLowerCase();
        const updatedAt = body.updatedAt || new Date().toISOString();

        const payload = {
          syncCode: cleanCode,
          updatedAt,
          logs: Array.isArray(body.logs) ? body.logs : [],
          scheduleConfig: body.scheduleConfig,
          userProfile: body.userProfile,
        };

        await env.DB.prepare(
          `INSERT INTO workout_sync (id, payload, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             payload = excluded.payload,
             updated_at = excluded.updated_at`
        )
          .bind(cleanCode, JSON.stringify(payload), updatedAt)
          .run();

        return jsonResponse({
          success: true,
          code: cleanCode,
          updatedAt,
          message: `Lagret ${payload.logs.length} økter i Cloudflare D1 for koden "${cleanCode}".`,
        });
      } catch (err) {
        return jsonResponse({ success: false, error: `Kunne ikke lagre i D1: ${err.message}` }, 500);
      }
    }

    return jsonResponse({ success: false, error: 'Not found' }, 404);
  },
};
