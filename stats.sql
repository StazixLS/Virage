-- Des compteurs par jour : ni adresse, ni identifiant, ni heure.
CREATE TABLE IF NOT EXISTS counts (day TEXT NOT NULL, what TEXT NOT NULL, value TEXT NOT NULL DEFAULT '', n INTEGER NOT NULL, PRIMARY KEY (day, what, value)) WITHOUT ROWID;
-- Liens de partage en cours. token : empreinte du jeton qui permet d'effacer. Les photos, chiffrées, sont dans R2.
CREATE TABLE IF NOT EXISTS envois (id TEXT PRIMARY KEY, token TEXT NOT NULL, sizes TEXT NOT NULL, bytes INTEGER NOT NULL, until INTEGER NOT NULL) WITHOUT ROWID;
