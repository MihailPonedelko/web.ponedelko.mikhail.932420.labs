CREATE TABLE IF NOT EXISTS reservations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
    party_size INTEGER NOT NULL CHECK (party_size BETWEEN 1 AND 6),
    date_time TEXT NOT NULL,
    end_time TEXT NOT NULL DEFAULT '24:00' CHECK (end_time > substr(date_time, 12) AND end_time <= '24:00'),
    status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'cancelled')),
    table_number INTEGER NOT NULL CHECK (table_number BETWEEN 1 AND 3)
) STRICT;

CREATE INDEX IF NOT EXISTS reservations_by_time ON reservations(date_time);

-- Отменённая бронь остаётся в журнале и освобождает место.
CREATE UNIQUE INDEX IF NOT EXISTS one_table_per_hour
ON reservations(date_time, table_number) WHERE status IN ('pending', 'confirmed');
