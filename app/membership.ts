import { env } from 'cloudflare:workers';
import { headers } from 'next/headers';
import { getChatGPTUser } from './chatgpt-auth';

export const reply = (result: object, status = 200) =>
  Response.json(result, { status, headers: { 'Cache-Control': 'private, no-store' } });
export const forbidden = () => reply({ error: '접근 권한이 없습니다.' }, 403);
export function validSource(request: Request) {
  const origin = request.headers.get('origin');
  return request.headers.get('x-spread-calendar') === '1'
    && request.headers.get('content-type') === 'application/json'
    && (!origin || origin === new URL(request.url).origin)
    && (!request.headers.get('sec-fetch-site') || request.headers.get('sec-fetch-site') === 'same-origin');
}

export const hex = (b:Uint8Array) => Array.from(b,v=>v.toString(16).padStart(2,'0')).join('');
export const secret = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const hash = async (s:string) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))));
export const cookieName = '__Host-spread';
export async function sessionDigest(){
  const cookie = (await headers()).get('cookie') || '';
  const token = cookie.match(/(?:^|;\s*)__Host-spread=([0-9a-f]{64})(?:;|$)/)?.[1];
  return token ? hash(token) : null;
}
type Member = { uid:string; email:string; nickname:string; avatar:string; icon:number; seen:number; manager:number; login:string|null };
const columns = 'm.uid,m.email,m.nickname,m.avatar,m.icon,m.seen,m.manager,a.login';
export async function member() {
  const db = env.DB!;
  const digest = await sessionDigest();
  let row = digest ? await db.prepare(`SELECT ${columns} FROM sessions s JOIN members m ON m.uid=s.uid
    JOIN accounts a ON m.uid=a.uid WHERE s.digest=? AND s.expires>? AND m.active=1`).bind(digest,Date.now()).first<Member>() : null;
  // Only an existing Sites member, before attaching a local login, can migrate.
  // Standalone deployments do not enable the Sites identity bridge.
  if (!row && env.CALENDAR_ADMIN) {
    const u = await getChatGPTUser();
    if (u) {
      row = await db.prepare(`SELECT ${columns} FROM members m LEFT JOIN accounts a ON a.uid=m.uid
        WHERE m.uid=? AND m.email=? AND active=1 AND a.uid IS NULL`)
        .bind(u.userId,u.email.toLowerCase()).first<Member>();
    }
  }
  if (!row) return null;
  const admin = !!row.manager || row.email===env.CALENDAR_ADMIN?.trim().toLowerCase();
  return { ...row, admin, userId:row.uid,displayName:row.nickname };
}
export async function authorize() {
  return await member() ?? reply({error:'로그인이 필요합니다.'},401);
}
