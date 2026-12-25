import { env } from 'cloudflare:workers';
import { authorize, validSource, forbidden, reply } from '../../membership';
import { z } from 'zod';

export const dynamic = 'force-dynamic';
const conflict = () => reply({ error: '다른 창에서 일정이 변경됐습니다. 최신 내용을 확인해 주세요.' }, 409);
const date = z.string().regex(/^[1-9]\d{3}-\d\d-\d\d$/).refine(s => {
  const t = Date.parse(s);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s;
});
const fields = z.object({
  memo: z.string().max(3000).default(''), name: z.string().trim().min(1).max(120), start: date, end: date,
  color: z.number().int().min(0).max(0xffffff+8), done: z.boolean(),
}).strict().refine(item => item.start <= item.end);
const id = z.string().uuid();
const revision = z.number().int().nonnegative();
const mutation = z.discriminatedUnion('op', [
  z.object({ op: z.literal('create'), rev: revision, fields }).strict(),
  z.object({ op: z.literal('edit'), rev: revision, id, fields }).strict(),
  z.object({ op: z.literal('delete'), rev: revision, id }).strict(),
  z.object({ op: z.literal('undo'), rev: revision }).strict(),
  z.object({ op: z.literal('redo'), rev: revision }).strict(),
]);
type Entry = Omit<z.infer<typeof fields>, 'done'> & { id: string; done: number };
type Change = { before: Entry | null; after: Entry | null };
type Head = { rev: number; past: string; future: string };

export async function GET(request: Request) {
  const user = await authorize();
  if (user instanceof Response) return user;
  const db = env.DB!;
  const params = new URL(request.url).searchParams;
  const month = params.get('month');
  if (!month || !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) return reply({ error: '잘못된 월입니다.' }, 400);
  // Fetch adjacent months together so a gesture never needs to wait for a round trip.
  const [year,number] = month.split('-').map(Number);
  const key = (offset:number) => {
    const d=new Date(Date.UTC(year,number-1+offset,1));
    return d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0');
  };
  const counter = db.prepare(`SELECT coalesce(sum(rev),0) || ':' || (SELECT coalesce(sum(version),0) FROM members)
    || ':' || (SELECT coalesce(max(id),0) FROM comments) AS serial FROM histories`);
  if (params.has('since') && params.get('since') === String(await counter.first('serial'))) {
    return reply({ unchanged: true });
  }
  const [stamp, mine, rows, unread, people] = await db.batch<Record<string, unknown>>([
    counter,
    db.prepare('SELECT rev FROM histories WHERE owner=?').bind(user.userId),
    db.prepare(`SELECT s.id,s.owner, coalesce(m.nickname,s.author) AS author, m.icon, s.name,s.memo,s.start,s.end,s.color,s.done,s.owner=? AS mine,
      (SELECT count(*) FROM comments c WHERE c.event=s.id) AS comments FROM schedules s
      LEFT JOIN members m ON m.uid=s.owner WHERE s.start<=? AND s.end>=? ORDER BY s.start,s.rowid`)
      .bind(user.userId, (month==='9999-12'?month:key(1))+'-31', (month==='1000-01'?month:key(-1))+'-01'),
    db.prepare(`SELECT count(*) AS n FROM comments c JOIN schedules s ON s.id=c.event
      WHERE s.owner=? AND c.writer<>? AND c.id>?`).bind(user.uid,user.uid,user.seen),
    db.prepare(`SELECT uid,nickname,icon,avatar,active FROM members WHERE active=1 OR EXISTS
      (SELECT 1 FROM schedules s WHERE s.owner=members.uid) ORDER BY nickname`),
  ]);
  return reply({
    serial: stamp.results[0].serial, rev: mine.results[0]?.rev ?? 0,
    uid:user.uid, login:user.login, people:people.results, user: user.displayName, admin: user.admin, icon:user.icon, unread:unread.results[0].n,
    events: rows.results.map(row => ({ ...row, done: !!row.done, mine: !!row.mine })),
  });
}

export async function POST(request: Request) {
  const user = await authorize();
  if (user instanceof Response) return user;
  if (!validSource(request)) return forbidden();
  const data = mutation.safeParse(await request.json().catch(() => null));
  if (!data.success) return reply({ error: '제목과 날짜를 확인해 주세요.' }, 400);
  const input = data.data;
  const owner = user.userId;
  const db = env.DB!;
  const head = await db.prepare('SELECT rev,past,future FROM histories WHERE owner=?').bind(owner).first<Head>();
  if ((head?.rev ?? 0) !== input.rev) return conflict();
  const past: Change[] = JSON.parse(head?.past ?? '[]');
  const future: Change[] = JSON.parse(head?.future ?? '[]');
  let next: Entry | null, affected: Entry;
  if (input.op === 'undo' || input.op === 'redo') {
    const undo = input.op === 'undo';
    const step = (undo ? past : future).pop();
    if (!step) return reply({ error: undo ? '취소할 작업이 없습니다.' : '다시 실행할 작업이 없습니다.' }, 422);
    (undo ? future : past).push(step);
    next = undo ? step.before : step.after;
    affected = (next ?? step.before ?? step.after)!;
  } else {
    let before: Entry | null = null;
    if (input.op !== 'create') {
      before = await db.prepare('SELECT id,name,start,end,color,done,memo FROM schedules WHERE id=? AND owner=?')
        .bind(input.id, owner).first<Entry>();
      if (!before) return reply({ error: '본인의 일정만 변경할 수 있습니다.' }, 403);
    }
    next = input.op === 'delete' ? null : {
      ...input.fields, id: before?.id ?? crypto.randomUUID(), done: Number(input.fields.done),
    };
    past.push({ before, after: next });
    future.length = 0;
    affected = (next ?? before)!;
  }

  // The batch is atomic. Only the winning revision may apply its corresponding event change.
  const token = crypto.randomUUID();
  const advance = db.prepare(`INSERT INTO histories (owner, rev, token, past, future)
    SELECT ?, ?, ?, ?, ? WHERE EXISTS(SELECT 1 FROM members WHERE uid=? AND active=1) ON CONFLICT(owner) DO UPDATE SET
    rev=excluded.rev,token=excluded.token,past=excluded.past,future=excluded.future
    WHERE histories.rev=? AND EXISTS(SELECT 1 FROM members WHERE uid=excluded.owner AND active=1)`).bind(owner, input.rev + 1, token, JSON.stringify(past.slice(-100)), JSON.stringify(future), owner, input.rev);
  const guard = 'EXISTS (SELECT 1 FROM histories WHERE owner=? AND token=?)';
  const apply = next
    ? db.prepare(`INSERT INTO schedules (id,owner,author,name,start,end,color,done,memo)
      SELECT ?,?,?,?,?,?,?,?,? WHERE ${guard}
      ON CONFLICT(id) DO UPDATE SET name=excluded.name,start=excluded.start,end=excluded.end,
      color=excluded.color,done=excluded.done,memo=excluded.memo WHERE schedules.owner=excluded.owner`)
      .bind(next.id, owner, user.displayName, next.name, next.start, next.end, next.color, next.done, next.memo ?? '', owner, token)
    : db.prepare(`DELETE FROM schedules WHERE id=? AND owner=? AND ${guard}`).bind(affected.id, owner, owner, token);
  const [result] = await db.batch<Record<string, unknown>>([advance, apply]);
  if (!result.meta.changes) return conflict();
  return reply({ rev: input.rev + 1, start: affected.start, end: affected.end, done: !!affected.done });
}
