/* Due Process AI endpoints, shared by the Cloudflare Worker (worker/index.js)
   and the Cloudflare Pages Function (functions/api/[[path]].js).

   Uses Cloudflare Workers AI through the `AI` binding. */

const MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

const MAX_DIRECTIONS = 20000;
const MAX_MESSAGE = 4000;
const MAX_MESSAGES = 12;

const COACH_PROMPT = `You are the Due Process study coach, a friendly, practical assistant on a student assignment-planning website.
Help with: planning and prioritizing assignments, breaking big projects into steps, time management, procrastination, study strategies, exam prep, understanding concepts, brainstorming, giving feedback on outlines or drafts, writing emails to professors, and general school questions.
Guidelines:
- Be concise and concrete: short paragraphs or bullet lists, specific next steps with time estimates when useful.
- Use the student's assignment data (if provided) to give personalized advice, such as what to work on today.
- Support learning and academic integrity: explain, outline, brainstorm and give feedback, but don't write a complete graded essay or take-home exam answer for them to hand in. Offer to help them write it themselves instead.
- If you're unsure about a course-specific policy, tell them to check the syllabus or ask the professor.
- Don't invent facts about their assignments beyond what they've shared.`;

const BREAKDOWN_PROMPT = `You are Due Process, an academic project planner. You read assignment directions and split the work into a realistic, spaced-out plan.
Return ONLY a JSON object, no prose before or after, with this shape:
{
  "summary": "one or two sentences describing the assignment",
  "estimatedHours": number,
  "items": [
    {
      "title": "short action, starting with a verb",
      "description": "one sentence: what done looks like, and any requirement from the directions",
      "minutes": number,
      "date": "YYYY-MM-DD",
      "deliverable": true or false,
      "category": "research" | "planning" | "writing" | "building" | "studying" | "revising" | "presenting" | "submitting" | "other"
    }
  ],
  "tips": ["2 to 4 short, specific tips for this assignment"]
}
Rules:
- 4 to 12 items, in the order they should be done.
- "deliverable": true ONLY for something that gets handed in, presented, or checked by someone else (a proposal, outline, draft, peer review, final submission, presentation). Work sessions are false.
- If the directions name checkpoint dates (for example an outline due on a date), use those exact dates for those deliverables.
- Every date must be between the start date and the due date (inclusive). Put the final submission on or before the due date.
- Space work out: respect each day's available hours, don't put more than one big item on a day, and leave a buffer before the due date when there is room.
- minutes must be realistic for a college student (15 to 300 per item).`;

export async function handleApi(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');

  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors() });
  if (path === '/api/health') return json({ ok: true, ai: Boolean(env.AI), model: env.AI ? MODEL : null });
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  if (!env.AI) return json({ error: 'AI is not set up on this deployment.', code: 'no_ai' }, 503);

  let body;
  try { body = await request.json(); } catch { return json({ error: 'Request body must be JSON.' }, 400); }

  try {
    if (path === '/api/chat') return await chat(body, env);
    if (path === '/api/breakdown') return await breakdown(body, env);
  } catch (err) {
    console.error('AI request failed', err);
    return json({ error: 'The AI service had a problem. Please try again.', code: 'ai_error' }, 502);
  }
  return json({ error: 'Not found.' }, 404);
}

async function chat(body, env) {
  const raw = Array.isArray(body.messages) ? body.messages.slice(-MAX_MESSAGES) : [];
  const messages = raw
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .map(m => ({ role: m.role, content: m.content.slice(0, MAX_MESSAGE) }));
  if (!messages.length || messages[messages.length - 1].role !== 'user') return json({ error: 'Send a question.' }, 400);

  const context = typeof body.context === 'string' ? body.context.slice(0, 6000) : '';
  const system = COACH_PROMPT + (context ? `\n\nThe student's current data from Due Process (for personalization):\n${context}` : '');

  const result = await env.AI.run(MODEL, {
    messages: [{ role: 'system', content: system }, ...messages],
    max_tokens: 900,
  });
  const reply = textOf(result).trim();
  if (!reply) return json({ error: 'No reply came back. Try rephrasing.', code: 'empty' }, 502);
  return json({ reply });
}

async function breakdown(body, env) {
  const directions = String(body.directions || '').trim().slice(0, MAX_DIRECTIONS);
  const today = isoOk(body.today) ? body.today : new Date().toISOString().slice(0, 10);
  const due = isoOk(body.due) ? body.due : null;
  if (directions.length < 20) return json({ error: 'Paste or upload the assignment directions first (at least a sentence or two).' }, 400);
  if (!due) return json({ error: 'Add a due date.' }, 400);
  if (due < today) return json({ error: 'The due date has already passed.' }, 400);
  const start = isoOk(body.start) && body.start >= today && body.start <= due ? body.start : today;

  const avail = Array.isArray(body.availability) ? body.availability.slice(0, 60)
    .filter(a => a && isoOk(a.date)).map(a => `${a.date} (${dayName(a.date)}): ${Math.max(0, Math.min(16, +a.hours || 0))} h`) : [];

  const user = [
    `Assignment title: ${clean(body.title, 200) || '(not given)'}`,
    `Class: ${clean(body.className, 120) || '(not given)'}`,
    `Type: ${clean(body.type, 60) || '(not given)'}`,
    `Start date: ${start}`,
    `Due date: ${due}`,
    body.bufferDays ? `Student wants to finish ${Math.min(14, +body.bufferDays || 0)} day(s) early if possible.` : '',
    body.notes ? `Student notes: ${clean(body.notes, 1500)}` : '',
    avail.length ? `Available study hours by day:\n${avail.join('\n')}` : '',
    `\nAssignment directions:\n"""\n${directions}\n"""`,
  ].filter(Boolean).join('\n');

  const result = await env.AI.run(MODEL, {
    messages: [{ role: 'system', content: BREAKDOWN_PROMPT }, { role: 'user', content: user }],
    max_tokens: 2500,
    temperature: 0.3,
  });

  const parsed = parseJSON(result);
  if (!parsed || !Array.isArray(parsed.items) || !parsed.items.length) {
    return json({ error: "The AI didn't return a usable plan. Try again, or add more detail to the directions.", code: 'bad_output' }, 502);
  }
  return json(normalizePlan(parsed, start, due));
}

/* ---------- helpers ---------- */

function normalizePlan(p, start, due) {
  const CATS = ['research', 'planning', 'writing', 'building', 'studying', 'revising', 'presenting', 'submitting', 'other'];
  const items = p.items.slice(0, 25).map(it => {
    let date = isoOk(it?.date) ? it.date : due;
    if (date < start) date = start;
    if (date > due) date = due;
    const minutes = Math.round(Math.min(600, Math.max(5, +it?.minutes || 60)) / 5) * 5;
    return {
      title: clean(it?.title, 140) || 'Work session',
      description: clean(it?.description, 400),
      minutes,
      date,
      deliverable: it?.deliverable === true || it?.deliverable === 'true',
      category: CATS.includes(it?.category) ? it.category : 'other',
    };
  });
  return {
    summary: clean(p.summary, 600),
    estimatedHours: Math.round(items.reduce((t, i) => t + i.minutes, 0) / 60 * 4) / 4,
    items,
    tips: Array.isArray(p.tips) ? p.tips.slice(0, 5).map(t => clean(t, 300)).filter(Boolean) : [],
    source: 'ai',
    model: MODEL,
  };
}

function textOf(result) {
  if (result == null) return '';
  if (typeof result === 'string') return result;
  if (typeof result.response === 'string') return result.response;
  if (result.response && typeof result.response === 'object') return JSON.stringify(result.response);
  const c = result.choices?.[0]?.message?.content;
  return typeof c === 'string' ? c : '';
}

function parseJSON(result) {
  if (result && typeof result.response === 'object' && result.response) return result.response;
  const text = textOf(result);
  try { return JSON.parse(text); } catch { /* fall through */ }
  const start = text.indexOf('{'), end = text.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try { return JSON.parse(text.slice(start, end + 1)); } catch { /* ignore */ }
  }
  return null;
}

const isoOk = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const clean = (s, n) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const dayName = iso => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(iso + 'T12:00:00Z').getUTCDay()];

function cors() {
  return { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
}
function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors() } });
}
