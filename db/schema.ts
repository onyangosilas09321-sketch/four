import { sql } from 'drizzle-orm';
import { check, index, integer, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const accounts = pgTable('finance_accounts', {
  id: uuid().defaultRandom().primaryKey(),
  email: text().notNull().unique(),
  name: text().notNull(),
  salt: text().notNull(),
  verifier: text().notNull(),
});

export const sessions = pgTable('finance_sessions', {
  digest: text().primaryKey(),
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});

export const entryType = pgEnum('finance_entry_type', ['income', 'expense']);

export const entries = pgTable('finance_entries', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  description: text().notNull(),
  type: entryType().notNull(),
  cents: integer().notNull(),
}, (table) => [
  index('finance_entries_account_id_idx').on(table.accountId, table.id),
  check('finance_entries_positive_amount', sql`${table.cents} > 0`),
]);
