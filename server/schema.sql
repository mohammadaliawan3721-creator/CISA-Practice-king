CREATE TABLE IF NOT EXISTS sections (
  section TEXT PRIMARY KEY, domain INTEGER NOT NULL, subdomain TEXT NOT NULL, topic TEXT NOT NULL,
  page_start INTEGER NOT NULL, page_end INTEGER NOT NULL,
  weight REAL NOT NULL -- share of a full mock exam, in percent
) STRICT;
CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  location TEXT NOT NULL CHECK (location IN ('MOCK1','MOCK2','MOCK3','MOCK4','MOCK5','DOMAIN_BANK')),
  domain INTEGER NOT NULL CHECK (domain BETWEEN 1 AND 5),
  section TEXT NOT NULL REFERENCES sections(section),
  task_statement TEXT NOT NULL, concept TEXT NOT NULL, concept_angle TEXT NOT NULL,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('recall','application','analysis')),
  stem TEXT NOT NULL, stem_key TEXT NOT NULL UNIQUE, -- normalised stem, blocks duplicates in every product
  options TEXT NOT NULL, correct TEXT NOT NULL CHECK (correct IN ('A','B','C','D')),
  rationale_correct TEXT NOT NULL, rationale_wrong TEXT NOT NULL,
  book_reference TEXT NOT NULL, source_confidence TEXT NOT NULL CHECK (source_confidence IN ('IN BOOK','NOT IN BOOK')),
  tags TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('draft','approved','retired')),
  fixed_order INTEGER NOT NULL DEFAULT 0 -- 1 = never shuffle the options
) STRICT;
CREATE INDEX IF NOT EXISTS q_pick ON questions(location, status, domain, section);
-- A question can never move between products, whatever code runs.
CREATE TRIGGER IF NOT EXISTS q_no_move BEFORE UPDATE OF location ON questions
  WHEN NEW.location <> OLD.location BEGIN SELECT RAISE(ABORT, 'questions cannot move between products'); END;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, password TEXT NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0, locked_sequence INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS attempts (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('MOCK1','MOCK2','MOCK3','MOCK4','MOCK5','PRACTICE','SPRINT')),
  started_at INTEGER NOT NULL, deadline INTEGER, submitted_at INTEGER, position INTEGER NOT NULL DEFAULT 0
) STRICT;
-- One open attempt per user and mode.
CREATE UNIQUE INDEX IF NOT EXISTS one_open ON attempts(user_id, mode) WHERE submitted_at IS NULL;
CREATE TABLE IF NOT EXISTS answers (
  attempt_id INTEGER NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  position INTEGER NOT NULL, question_id TEXT NOT NULL REFERENCES questions(id),
  option_order TEXT NOT NULL, choice TEXT CHECK (choice IN ('A','B','C','D')),
  is_correct INTEGER, -- fixed when graded, so later edits never change old scores
  flagged INTEGER NOT NULL DEFAULT 0, confidence INTEGER CHECK (confidence BETWEEN 1 AND 3), seconds INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (attempt_id, question_id)
) STRICT;
CREATE INDEX IF NOT EXISTS a_question ON answers(question_id);
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY, question_id TEXT NOT NULL REFERENCES questions(id), user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note TEXT NOT NULL, created_at INTEGER NOT NULL, resolved_at INTEGER
) STRICT;
