CREATE TABLE IF NOT EXISTS telemetry (
  ts INTEGER, vehicle_id INTEGER, lat REAL, lon REAL, speed_kmh REAL, heading REAL,
  accel REAL, roll INTEGER, pitch INTEGER, flags INTEGER, battery INTEGER,
  rssi INTEGER, pdr REAL, distance REAL, ttc REAL, warn INTEGER);
CREATE TABLE IF NOT EXISTS alarms (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, vehicle_id INTEGER,
  type TEXT, severity TEXT, lat REAL, lon REAL,
  acked INTEGER DEFAULT 0, ack_ts INTEGER, cleared_ts INTEGER);
CREATE TABLE IF NOT EXISTS owners (
  id INTEGER PRIMARY KEY AUTOINCREMENT, created_ts INTEGER NOT NULL,
  name TEXT NOT NULL, mobile TEXT NOT NULL UNIQUE, vehicle TEXT NOT NULL UNIQUE, obu_id INTEGER NOT NULL UNIQUE,
  family1 TEXT NOT NULL, family2 TEXT, pw_salt TEXT NOT NULL, pw_hash TEXT NOT NULL,
  family1_name TEXT, family1_rel TEXT, family2_name TEXT, family2_rel TEXT,
  email TEXT, dob TEXT, blood_group TEXT, licence TEXT, address TEXT, medical TEXT);
CREATE TABLE IF NOT EXISTS sos_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, owner_id INTEGER, obu_id INTEGER NOT NULL,
  owner_name TEXT, vehicle TEXT, alert_type TEXT NOT NULL, lat REAL, lon REAL, maps_url TEXT,
  recipient TEXT NOT NULL, read_ts INTEGER);
CREATE INDEX IF NOT EXISTS sos_recipient ON sos_messages (recipient, vehicle, ts);
