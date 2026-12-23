-- Des compteurs par jour, rien d'autre : ni adresse, ni identifiant, ni heure.
CREATE TABLE IF NOT EXISTS counts (day TEXT NOT NULL, what TEXT NOT NULL, value TEXT NOT NULL DEFAULT '', n INTEGER NOT NULL, PRIMARY KEY (day, what, value)) WITHOUT ROWID;
