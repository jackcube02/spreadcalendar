import { integer, sqliteTable, text, index } from 'drizzle-orm/sqlite-core';

export const schedules = sqliteTable('schedules', {
  id: text('id').primaryKey(),
  owner: text('owner').notNull(),
  author: text('author').notNull(),
  name: text('name').notNull(),
  memo: text("memo").notNull().default(""),
  start: text('start').notNull(),
  end: text('end').notNull(),
  color: integer('color').notNull(),
  done: integer('done').notNull(),
}, t => [index('by_end_date').on(t.end)]);

export const histories = sqliteTable('histories', {
  owner: text('owner').primaryKey(),
  rev: integer('rev').notNull(),
  token: text('token').notNull(),
  past: text('past').notNull(),
  future: text('future').notNull(),
});

export const members = sqliteTable('members', {
  uid: text('uid').primaryKey(),
  email: text('email').notNull().unique(),
  nickname: text('nickname').notNull(),
  icon: integer('icon').notNull().default(0),
  avatar: text("avatar").notNull().default(""),
  manager: integer("manager").notNull().default(0),
  active: integer('active').notNull().default(1),
  seen: integer('seen').notNull().default(0),
  version: integer('version').notNull().default(1),
});

export const invites = sqliteTable('invites', {
  email: text('email').primaryKey(),
  digest: text('digest').notNull(),
  expires: integer('expires').notNull(),
});

export const comments = sqliteTable('comments', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  event: text('event').notNull(),
  writer: text('writer').notNull(),
  body: text('body').notNull(),
  sent: integer('sent').notNull(),
}, t => [index('by_event').on(t.event, t.id)]);

export const accounts = sqliteTable('accounts', {
  uid: text('uid').primaryKey(),
  login: text('login').notNull().unique(),
  salt: text('salt').notNull(),
  verifier: text('verifier').notNull(),
});
export const sessions = sqliteTable('sessions', {
  digest: text('digest').primaryKey(),
  uid: text('uid').notNull(),
  expires: integer('expires').notNull(),
}, t=>[index('session_expiry').on(t.expires),index('session_owner').on(t.uid)]);
export const tickets = sqliteTable('tickets', {
  id: text('id').primaryKey(),
  digest: text('digest').notNull().unique(),
  expires: integer('expires').notNull(),
});
export const limits = sqliteTable('limits', {
  key: text('key').primaryKey(),
  count: integer('count').notNull(),
  expires: integer('expires').notNull(),
});

export const notepads = sqliteTable('notepads', {
  owner: text('owner').primaryKey(),
  content: text('content').notNull(),
  size: integer('size').notNull(),
  revision: integer('revision').notNull(),
});
