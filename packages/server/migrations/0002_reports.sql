-- Problem reports: which checks passed on someone's computer. Deliberately nowhere to put music or chat.
CREATE TABLE reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id),
  at INTEGER NOT NULL,
  version TEXT NOT NULL,
  checks TEXT NOT NULL
);
CREATE INDEX reports_by_user ON reports(user_id, at);
