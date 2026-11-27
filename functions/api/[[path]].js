const HISTORY_DAYS = 30;
const COOKIE = "sbm_vid";

function utcDay(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function historyStart(today) {
  const end = Date.parse(`${today}T00:00:00.000Z`);
  return utcDay(new Date(end - (HISTORY_DAYS - 1) * 86400000));
}

function cookieValue(request, name) {
  const raw = request.headers.get("Cookie") || "";
  for (const part of raw.split(";")) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    if (trimmed.slice(0, eq) === name) return trimmed.slice(eq + 1);
  }
  return "";
}

function isVoterId(value) {
  return /^[0-9a-f]{32}$/.test(value);
}

function newVoterId() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function voterId(request) {
  const existing = cookieValue(request, COOKIE);
  return isVoterId(existing) ? existing : newVoterId();
}

async function voteKey(id, day) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`so-back-meter:${day}:${id}`),
  );
  return [...new Uint8Array(bytes)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function json(data, status, id) {
  const res = Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
  if (id) {
    res.headers.append(
      "Set-Cookie",
      `${COOKIE}=${id}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=31536000`,
    );
  }
  return res;
}

function uniqueFailed(err) {
  return /unique constraint|SQLITE_CONSTRAINT/i.test(
    String(err && err.message ? err.message : err),
  );
}

function fillHistory(rows, start, end) {
  const byDay = new Map((rows || []).map((row) => [row.day, row]));
  const startMs = Date.parse(`${start}T00:00:00.000Z`);
  const out = [];
  for (let i = 0; i < HISTORY_DAYS; i++) {
    const day = utcDay(new Date(startMs + i * 86400000));
    if (day > end) break;
    const row = byDay.get(day);
    out.push({
      day,
      over: row ? Number(row.over) : 0,
      back: row ? Number(row.back) : 0,
    });
  }
  return out;
}

async function readState(env, request, id) {
  const day = utcDay();
  const start = historyStart(day);
  const key = await voteKey(id, day);
  const today = await env.DB.prepare(
    "SELECT over_count AS over, back_count AS back FROM days WHERE day = ?",
  )
    .bind(day)
    .first();
  const vote = await env.DB.prepare("SELECT choice FROM votes WHERE vote_key = ?")
    .bind(key)
    .first();
  const { results } = await env.DB.prepare(
    "SELECT day, over_count AS over, back_count AS back FROM days WHERE day >= ? AND day <= ? ORDER BY day",
  )
    .bind(start, day)
    .all();
  return {
    day,
    over: today ? Number(today.over) : 0,
    back: today ? Number(today.back) : 0,
    voted: Boolean(vote),
    choice: vote ? vote.choice : null,
    history: fillHistory(results, start, day),
  };
}

async function getState(context, id) {
  return json(await readState(context.env, context.request, id), 200, id);
}

async function postVote(context, id) {
  const { env, request } = context;
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Send JSON with a choice of over or back." }, 400, id);
  }
  const choice = body && body.choice;
  if (choice !== "over" && choice !== "back") {
    return json({ error: "Choice must be over or back." }, 400, id);
  }

  const day = utcDay();
  const key = await voteKey(id, day);
  const overInc = choice === "over" ? 1 : 0;
  const backInc = choice === "back" ? 1 : 0;

  try {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO votes (vote_key, day, choice) VALUES (?, ?, ?)").bind(
        key,
        day,
        choice,
      ),
      env.DB.prepare(
        `INSERT INTO days (day, over_count, back_count) VALUES (?, ?, ?)
         ON CONFLICT(day) DO UPDATE SET
           over_count = over_count + excluded.over_count,
           back_count = back_count + excluded.back_count`,
      ).bind(day, overInc, backInc),
    ]);
  } catch (err) {
    if (uniqueFailed(err)) {
      const state = await readState(env, request, id);
      return json({ error: "Already voted today.", ...state }, 409, id);
    }
    throw err;
  }

  return json(await readState(env, request, id), 200, id);
}

export async function onRequest(context) {
  const { request } = context;
  const path = new URL(request.url).pathname.replace(/\/+$/, "") || "/";
  const id = voterId(request);
  try {
    if (path === "/api/state" && request.method === "GET") return await getState(context, id);
    if (path === "/api/vote" && request.method === "POST") return await postVote(context, id);
    return json({ error: "Not found." }, 404, id);
  } catch (err) {
    console.error(err);
    return json({ error: "The meter failed. Try again." }, 500, id);
  }
}
