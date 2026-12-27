-- Des compteurs par jour : ni adresse, ni identifiant, ni heure.
CREATE TABLE IF NOT EXISTS counts (day TEXT NOT NULL, what TEXT NOT NULL, value TEXT NOT NULL DEFAULT '', n INTEGER NOT NULL, PRIMARY KEY (day, what, value)) WITHOUT ROWID;
-- Liens de partage en cours. token : empreinte du jeton qui permet d'effacer. Les photos, chiffrées, sont dans R2.
CREATE TABLE IF NOT EXISTS envois (id TEXT PRIMARY KEY, token TEXT NOT NULL, sizes TEXT NOT NULL, bytes INTEGER NOT NULL, until INTEGER NOT NULL) WITHOUT ROWID;
-- Défis photo. Un défi et chaque retouche sont des envois ; quand un envoi s'efface, le reste suit. etape : 0 retouches, 1 vote, 2 résultat. qui : empreinte d'un numéro au hasard, différent pour chaque défi.
CREATE TABLE IF NOT EXISTS defis (id TEXT PRIMARY KEY, etape INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS essais (envoi TEXT PRIMARY KEY, defi TEXT NOT NULL, qui TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS voix (defi TEXT NOT NULL, qui TEXT NOT NULL, essai TEXT NOT NULL, PRIMARY KEY (defi, qui)) WITHOUT ROWID;
