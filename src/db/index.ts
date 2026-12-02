import Database, { type Database as SqliteDatabase } from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const ROOT = path.resolve(__dirname, '../..')
export const DATA_DIR = path.join(ROOT, 'data')
export const INSTANCES_DIR = path.join(DATA_DIR, 'instances')
export const DB_PATH = path.join(DATA_DIR, 'ams-orthanc.db')

fs.mkdirSync(INSTANCES_DIR, { recursive: true })

export const db: SqliteDatabase = new Database(DB_PATH)
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

db.exec(`
  CREATE TABLE IF NOT EXISTS patients (
    id TEXT PRIMARY KEY,
    patient_id TEXT NOT NULL,
    patient_name TEXT NOT NULL DEFAULT '',
    patient_sex TEXT NOT NULL DEFAULT '',
    patient_birth_date TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS studies (
    id TEXT PRIMARY KEY,
    patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    study_instance_uid TEXT NOT NULL UNIQUE,
    study_date TEXT NOT NULL DEFAULT '',
    study_time TEXT NOT NULL DEFAULT '',
    study_description TEXT NOT NULL DEFAULT '',
    accession_number TEXT NOT NULL DEFAULT '',
    referring_physician TEXT NOT NULL DEFAULT '',
    institution TEXT NOT NULL DEFAULT '',
    modalities TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS series (
    id TEXT PRIMARY KEY,
    study_id TEXT NOT NULL REFERENCES studies(id) ON DELETE CASCADE,
    series_instance_uid TEXT NOT NULL UNIQUE,
    series_number INTEGER NOT NULL DEFAULT 0,
    series_description TEXT NOT NULL DEFAULT '',
    modality TEXT NOT NULL DEFAULT 'OT',
    body_part TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS instances (
    id TEXT PRIMARY KEY,
    series_id TEXT NOT NULL REFERENCES series(id) ON DELETE CASCADE,
    sop_instance_uid TEXT NOT NULL UNIQUE,
    sop_class_uid TEXT NOT NULL DEFAULT '',
    instance_number INTEGER NOT NULL DEFAULT 0,
    rows INTEGER NOT NULL DEFAULT 0,
    columns INTEGER NOT NULL DEFAULT 0,
    file_path TEXT NOT NULL,
    file_size INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_studies_patient ON studies(patient_id);
  CREATE INDEX IF NOT EXISTS idx_series_study ON series(study_id);
  CREATE INDEX IF NOT EXISTS idx_instances_series ON instances(series_id);
`)

export type PatientRow = {
  id: string
  patient_id: string
  patient_name: string
  patient_sex: string
  patient_birth_date: string
  created_at: string
}

export type StudyRow = {
  id: string
  patient_id: string
  study_instance_uid: string
  study_date: string
  study_time: string
  study_description: string
  accession_number: string
  referring_physician: string
  institution: string
  modalities: string
  created_at: string
}

export type SeriesRow = {
  id: string
  study_id: string
  series_instance_uid: string
  series_number: number
  series_description: string
  modality: string
  body_part: string
  created_at: string
}

export type InstanceRow = {
  id: string
  series_id: string
  sop_instance_uid: string
  sop_class_uid: string
  instance_number: number
  rows: number
  columns: number
  file_path: string
  file_size: number
  created_at: string
}
