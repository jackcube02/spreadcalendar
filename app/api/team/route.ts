import { env } from 'cloudflare:workers';
import { z } from 'zod';

import { authorize, forbidden, hash, secret, reply, validSource } from '../../membership';
export const dynamic = 'force-dynamic';

const avatar=z.string().max(48000).refine(value=>{
  if(!value) return true;
  if(value.startsWith('data:')) return /^data:image\/(?:webp|png|jpeg);base64,[a-zA-Z0-9+/]+={0,2}$/.test(value);
  return value.length<=128 && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value) &&
    Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(value)).length===1;
});
const op = z.discriminatedUnion('op', [
  z.object({op:z.literal('invite')}),
  z.object({op:z.literal('revoke'),id:z.string().uuid()}),
  z.object({op:z.literal('remove'),id:z.string().min(1).max(256)}),
  z.object({op:z.literal('profile'),avatar,nickname:z.string().trim().min(1).max(24),icon:z.number().int().min(0).max(15)}),
  z.object({op:z.literal('comment'),id:z.string().uuid(),body:z.string().trim().min(1).max(1000)}),
  z.object({op:z.literal('seen'),id:z.number().int().nonnegative()}),
]);
export async function GET(req: Request) {
  const me = await authorize();
  if (me instanceof Response) return me;
  const db = env.DB!;
  const q = new URL(req.url).searchParams;
  if (q.has('thread')) {
    const id = q.get('thread')!;
    const event = await db.prepare(`SELECT s.id,s.name,s.memo,s.start,s.end,s.color,s.done,
      s.owner,s.owner=? AS mine,coalesce(m.nickname,s.author) AS author,m.icon FROM schedules s
      LEFT JOIN members m ON m.uid=s.owner WHERE s.id=?`).bind(me.uid,id).first();
    if (!event) return reply({error:'삭제된 일정입니다.'},404);
    const rows = await db.prepare(`SELECT c.id,c.body,c.sent,c.writer,m.nickname,m.icon FROM comments c
      JOIN members m ON c.writer=m.uid WHERE c.event=? ORDER BY c.id`).bind(id).all();
    return reply({comments: rows.results, event:{...event,done:!!event.done,mine:!!event.mine}});
  }
  if (q.has('alerts')) {
    const alerts = await db.prepare(`SELECT c.id,c.event,c.body,c.sent,s.name,c.writer,m.nickname,m.icon
      FROM comments c JOIN schedules s ON c.event=s.id JOIN members m ON c.writer=m.uid
      WHERE s.owner=? AND c.writer<>? ORDER BY c.id DESC LIMIT 100`).bind(me.uid,me.uid).all();
    return reply({alerts: alerts.results,seen:me.seen});
  }
  if (!me.admin) return forbidden();
  const [people,links] = await db.batch([
    db.prepare(`SELECT m.uid AS id, m.nickname,m.icon,coalesce(a.login,m.email) AS login FROM members m
      LEFT JOIN accounts a ON m.uid=a.uid WHERE m.active=1 ORDER BY m.rowid`),
    db.prepare('SELECT id,expires FROM tickets WHERE expires>? ORDER BY expires DESC').bind(Date.now()),
  ]);
  return reply({people:people.results,links:links.results,self:me.uid});
}

export async function POST(req: Request) {
  if (!validSource(req)) return forbidden();
  const me = await authorize();
  if (me instanceof Response) return me;
  const parsed = op.safeParse(await req.json().catch(()=>null));
  if (!parsed.success) return reply({error:'입력 내용을 확인해 주세요.'},400);
  const action = parsed.data;
  const db = env.DB!;
  if (action.op === 'profile') {
    await db.prepare('UPDATE members SET nickname=?,icon=?,avatar=?,version=version+1 WHERE uid=? AND active=1')
      .bind(action.nickname,action.icon,action.avatar,me.uid).run();
  } else if (action.op === 'comment') {
    const saved = await db.prepare(`INSERT INTO comments(event,writer,body,sent)
      SELECT id,?,?,? FROM schedules WHERE id=? AND EXISTS(SELECT 1 FROM members WHERE uid=? AND active=1)`)
      .bind(me.uid,action.body,Date.now(),action.id,me.uid).run();
    if (!saved.meta.changes) return reply({error:'일정을 찾을 수 없습니다.'},404);
  } else if (action.op === 'seen') {
    await db.prepare(`UPDATE members SET seen=max(seen,?), version=version+1 WHERE uid=?
      AND seen<? AND EXISTS(SELECT 1 FROM comments c JOIN schedules s ON c.event=s.id WHERE s.owner=? AND c.id=?)`)
      .bind(action.id,me.uid,action.id,me.uid,action.id).run();
  } else {
    if (!me.admin) return forbidden();
    if(action.op==='invite') {
      const token=secret(), expires=Date.now()+48*3600000, id=crypto.randomUUID();
      await db.batch([
        db.prepare('DELETE FROM tickets WHERE expires<=?').bind(Date.now()),
        db.prepare('INSERT INTO tickets(id,digest,expires) VALUES(?,?,?)').bind(id,await hash(token),expires)
      ]);
      return reply({token,id,expires});
    }
    if(action.op==='revoke') await db.prepare('DELETE FROM tickets WHERE id=?').bind(action.id).run();
    else {
      if(action.id===me.uid) return forbidden();
      await db.batch([
        db.prepare('UPDATE members SET active=0,version=version+1 WHERE uid=? AND manager=0').bind(action.id),
        db.prepare('DELETE FROM sessions WHERE uid=?').bind(action.id)
      ]);
    }
  }
  return reply({ok:true});
}
