import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { authorize, forbidden, reply, validSource } from '../../membership';

export const dynamic = 'force-dynamic';

// Plain text runs and underline flags only. No editable HTML crosses the API.
const input = z.object({
  owner: z.string(),
  revision: z.number().int().nonnegative(),
  size: z.number().int().min(12).max(30),
  runs: z.array(z.tuple([z.string(), z.boolean()])).max(20000)
}).strict();

export async function GET() {
  const user = await authorize();
  if (user instanceof Response) return user;
  const row = await env.DB!.prepare('SELECT content,size,revision FROM notepads WHERE owner=?')
    .bind(user.uid).first<{content:string; size:number; revision:number}>();
  return reply({owner:user.uid, runs:row ? JSON.parse(row.content) : [], size:row?.size ?? 16, revision:row?.revision ?? 0});
}

export async function POST(request:Request) {
  if (!validSource(request)) return forbidden();
  const user = await authorize();
  if (user instanceof Response) return user;
  const parsed = input.safeParse(await request.json().catch(()=>null));
  if (!parsed.success) return reply({error:'메모 내용을 확인해 주세요.'},400);
  const {owner,runs,size,revision}=parsed.data;
  if (owner!==user.uid) return forbidden();
  const content=JSON.stringify(runs);
  if (new TextEncoder().encode(content).length>500000) return reply({error:'메모가 너무 깁니다. 내용을 조금 줄여 주세요.'},413);
  const db=env.DB!;
  const result=revision===0
    ? await db.prepare('INSERT OR IGNORE INTO notepads(owner,content,size,revision) VALUES(?,?,?,1)')
      .bind(user.uid,content,size).run()
    : await db.prepare('UPDATE notepads SET content=?,size=?,revision=revision+1 WHERE owner=? AND revision=?')
      .bind(content,size,user.uid,revision).run();
  if (!result.meta.changes) return reply({error:'다른 창에서 메모가 바뀌었습니다.'},409);
  return reply({revision:revision+1});
}
