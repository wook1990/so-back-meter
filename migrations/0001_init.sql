CREATE TABLE days (
  day TEXT PRIMARY KEY,
  over_count INTEGER NOT NULL DEFAULT 0,
  back_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE votes (
  vote_key TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  choice TEXT NOT NULL CHECK (choice IN ('over', 'back'))
);
