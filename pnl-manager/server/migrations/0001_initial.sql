PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS auth_identities (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('google', 'email')),
  subject TEXT NOT NULL,
  password_hash TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE(provider, subject),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CHECK ((provider = 'email' AND password_hash IS NOT NULL) OR (provider = 'google' AND password_hash IS NULL))
);
CREATE INDEX IF NOT EXISTS auth_identities_user ON auth_identities(user_id);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS trading_accounts (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
  broker TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL CHECK (currency IN ('USD', 'USC', 'IDR', 'EUR')),
  initial_balance REAL NOT NULL DEFAULT 0 CHECK (initial_balance >= 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (id, user_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS trades (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  external_id TEXT,
  symbol TEXT NOT NULL CHECK (length(trim(symbol)) BETWEEN 1 AND 32),
  side TEXT NOT NULL CHECK (side IN ('BUY', 'SELL')),
  status TEXT NOT NULL CHECK (status IN ('OPEN', 'CLOSED')),
  opened_at TEXT NOT NULL,
  closed_at TEXT,
  entry_price REAL NOT NULL CHECK (entry_price > 0),
  exit_price REAL CHECK (exit_price IS NULL OR exit_price > 0),
  volume REAL NOT NULL CHECK (volume > 0),
  gross_pnl REAL,
  commission REAL NOT NULL DEFAULT 0 CHECK (commission >= 0),
  swap REAL NOT NULL DEFAULT 0,
  other_fees REAL NOT NULL DEFAULT 0 CHECK (other_fees >= 0),
  risk_amount REAL CHECK (risk_amount IS NULL OR risk_amount > 0),
  notes TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL CHECK (source IN ('MANUAL', 'IMPORT')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK ((status = 'OPEN' AND closed_at IS NULL AND exit_price IS NULL AND gross_pnl IS NULL) OR (status = 'CLOSED' AND closed_at IS NOT NULL AND exit_price IS NOT NULL AND gross_pnl IS NOT NULL)),
  FOREIGN KEY (account_id, user_id) REFERENCES trading_accounts(id, user_id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS trades_account_external_id_unique ON trades(account_id, external_id) WHERE external_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS trades_user_account_closed_at ON trades(user_id, account_id, closed_at);
CREATE INDEX IF NOT EXISTS trades_user_account_opened_at ON trades(user_id, account_id, opened_at);

CREATE TABLE IF NOT EXISTS trading_expenses (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  date TEXT NOT NULL,
  category TEXT NOT NULL CHECK (length(trim(category)) BETWEEN 1 AND 60),
  description TEXT NOT NULL DEFAULT '',
  amount REAL NOT NULL CHECK (amount > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (account_id, user_id) REFERENCES trading_accounts(id, user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS expenses_user_account_date ON trading_expenses(user_id, account_id, date);

CREATE TABLE IF NOT EXISTS risk_profiles (
  user_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  risk_per_trade_percent REAL NOT NULL CHECK (risk_per_trade_percent > 0 AND risk_per_trade_percent <= 10),
  daily_loss_limit_percent REAL NOT NULL CHECK (daily_loss_limit_percent > 0 AND daily_loss_limit_percent <= 100),
  max_open_positions INTEGER NOT NULL DEFAULT 3 CHECK (max_open_positions BETWEEN 1 AND 100),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (account_id),
  FOREIGN KEY (account_id, user_id) REFERENCES trading_accounts(id, user_id) ON DELETE CASCADE
);
