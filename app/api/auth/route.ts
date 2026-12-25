import { env } from 'cloudflare:workers';
import { scrypt, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { z } from 'zod';
import { cookieName, forbidden, hash, member, reply, secret, sessionDigest, validSource } from '../../membership';
export const dynamic='force-dynamic';
const lifetime = 90*86400;
const authSchema = z.object({
  op:z.enum(['login','join','attach','setup','change']),
  login:z.string().trim().regex(/^[A-Za-z0-9._-]{3,32}$/).toLowerCase(),
  password:z.string().min(10).max(128),
  previous:z.string().max(128).optional(),
  token:z.string().regex(/^[a-f0-9]{64}$/).optional(),
});
function derive(password:string,salt:string) {
  return new Promise<Buffer>((resolve,reject)=>{
    scrypt(password,Buffer.from(salt,'hex'),32,{N:16384,r:8,p:5,maxmem:33554432},
      (err,key)=>err?reject(err):resolve(key));
  });
}
function cookie(token:string) {
  const res = reply({ok:true});
  res.headers.set('Set-Cookie',cookieName+'='+token+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+(token?lifetime:0));
  return res;
}
async function issue(uid:string) {
  const token=secret(), now=Date.now();
  const db=env.DB!;
  const [,row]=await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires<=?').bind(now),
    db.prepare('INSERT INTO sessions(digest,uid,expires) SELECT ?,uid,? FROM members WHERE uid=? AND active=1')
      .bind(await hash(token),now+lifetime*1000,uid),
  ]);
  return row.meta.changes ? cookie(token) : forbidden();
}
async function limited(key:string, cap:number) {
  const now=Date.now();
  const row=await env.DB!.prepare(`INSERT INTO limits(key,count,expires) VALUES(?,1,?)
    ON CONFLICT(key) DO UPDATE SET count=CASE WHEN expires<=? THEN 1 ELSE count+1 END,
    expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING count`)
    .bind(await hash(key),now+5*60000,now,now).first<{count:number}>();
  return !row || row.count>cap;
}
const invalid=()=>reply({error:'아이디 또는 비밀번호가 맞지 않습니다.'},401);
const expired=()=>reply({error:'만료되었거나 이미 사용한 초대 링크입니다.'},403);
export async function POST(req:Request) {
  if (!validSource(req)) return forbidden();
  const db=env.DB!;
  const body=await req.json().catch(()=>null) as Record<string,unknown>|null;
  if (body?.op==='logout') {
    const digest=await sessionDigest();
    if(digest) await db.prepare('DELETE FROM sessions WHERE digest=?').bind(digest).run();
    return cookie('');
  }
  const parsed=authSchema.safeParse(body);
  if(!parsed.success) return body?.op==='login'?invalid():reply({error:'아이디는 영문, 숫자, 점, 밑줄, 하이픈 3~32자, 비밀번호는 10~128자로 입력해 주세요.'},400);
  const {op,login,password,token,previous}=parsed.data;
  const ip=req.headers.get('cf-connecting-ip');
  if ((ip && await limited('ip:'+ip,100)) || await limited('login:'+login,15)) {
    return reply({error:'시도가 너무 많습니다. 5분 뒤 다시 시도해 주세요.'},429);
  }
  if (Math.random()<0.05) await db.prepare('DELETE FROM limits WHERE expires<?').bind(Date.now()).run();
  const account=await db.prepare(`SELECT a.uid,a.salt,a.verifier FROM accounts a
    JOIN members m ON a.uid=m.uid WHERE login=? AND m.active=1`).bind(login).first<{uid:string;salt:string;verifier:string}>();
  if(op==='login') {
    const key=await derive(password,account?.salt??secret());
    if(!account || !timingSafeEqual(key,Buffer.from(account.verifier,'hex'))) return invalid();
    return issue(account.uid);
  }
  let uid=crypto.randomUUID() as string;
  let digest='';
  const setup=op==='setup';
  if (op==='attach'||op==='change') {
    const who=await member();
    if(!who) return forbidden();
    uid=who.uid;
    if(op==='attach'&&who.login) return forbidden();
    if(op==='change' && (!account||account.uid!==uid||!previous||
      !timingSafeEqual(await derive(previous,account.salt),Buffer.from(account.verifier,'hex')))) return invalid();
  } else if (setup) {
    if(!token || !env.CALENDAR_SETUP || env.CALENDAR_ADMIN || !timingSafeEqual(
      Buffer.from(await hash(token)),Buffer.from(await hash(env.CALENDAR_SETUP)))) return forbidden();
  } else {
    if(!token) return expired();
    digest=await hash(token);
    if(!await db.prepare('SELECT id FROM tickets WHERE digest=? AND expires>?').bind(digest,Date.now()).first()) return expired();
  }
  const salt=secret(), verifier=(await derive(password,salt)).toString('hex');
  const taken=()=>reply({error:'이미 사용 중인 아이디입니다.'},409);
  if(op==='change'){
    const [changed]=await db.batch([
      db.prepare('UPDATE accounts SET salt=?, verifier=? WHERE uid=? AND verifier=?').bind(salt,verifier,uid,account!.verifier),
      db.prepare('DELETE FROM sessions WHERE uid=?').bind(uid),
    ]);
    return changed.meta.changes?issue(uid):invalid();
  }
  if(account) return taken();
  try {
    const writes:D1PreparedStatement[]=[];
    if(op==='join'||setup) {
      const create='INSERT INTO members(uid,email,nickname,manager) SELECT ?,?,?,? ';
      const args=[uid,'local:'+uid,login,setup?1:0];
      writes.push(setup ? db.prepare(create+'WHERE NOT EXISTS(SELECT 1 FROM members)').bind(...args)
        : db.prepare(create+'FROM tickets WHERE digest=? AND expires>?').bind(...args,digest,Date.now()));
      if (!setup) writes.push(db.prepare('DELETE FROM tickets WHERE digest=?').bind(digest));
    }
    writes.push(db.prepare(`INSERT INTO accounts(uid,login,salt,verifier)
      SELECT uid,?,?,? FROM members WHERE uid=? AND active=1`).bind(login,salt,verifier,uid));
    writes.push(db.prepare('UPDATE members SET version=version+1 WHERE uid=?').bind(uid));
    const result=await db.batch(writes);
    if(!result[0].meta.changes) return expired();
  } catch(e) {
    if(String(e).includes('UNIQUE')) return taken();
    throw e;
  }
  return issue(uid);
}
