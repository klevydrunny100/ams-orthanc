import fs from 'node:fs'
import path from 'node:path'
import {
  db,
  INSTANCES_DIR,
  type InstanceRow,
  type PatientRow,
  type SeriesRow,
  type StudyRow,
} from '../db/index.js'
import { orthancId, parseDicom, type DicomMeta } from './parse.js'

export type StoreResult = {
  status: 'success' | 'already-stored'
  meta: DicomMeta
  ids: {
    patientId: string
    studyId: string
    seriesId: string
    instanceId: string
  }
  path: string
}

function upsertPatient(meta: DicomMeta): string {
  const id = orthancId('Patient', meta.patientId)
  const existing = db.prepare('SELECT id FROM patients WHERE id = ?').get(id) as
    | { id: string }
    | undefined
  if (existing) {
    db.prepare(
      `UPDATE patients SET patient_name = ?, patient_sex = ?, patient_birth_date = ?
       WHERE id = ? AND (patient_name = '' OR patient_name = ?)`,
    ).run(meta.patientName, meta.patientSex, meta.patientBirthDate, id, meta.patientName)
    return id
  }
  db.prepare(
    `INSERT INTO patients (id, patient_id, patient_name, patient_sex, patient_birth_date)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(id, meta.patientId, meta.patientName, meta.patientSex, meta.patientBirthDate)
  return id
}

function upsertStudy(patientDbId: string, meta: DicomMeta): string {
  const id = orthancId('Study', meta.studyInstanceUid)
  const existing = db.prepare('SELECT id, modalities FROM studies WHERE id = ?').get(id) as
    | { id: string; modalities: string }
    | undefined
  if (existing) {
    const mods = new Set(
      existing.modalities
        .split('\\')
        .map((m) => m.trim())
        .filter(Boolean),
    )
    if (meta.modality) mods.add(meta.modality)
    db.prepare(
      `UPDATE studies SET modalities = ?, study_description = COALESCE(NULLIF(study_description, ''), ?)
       WHERE id = ?`,
    ).run([...mods].join('\\'), meta.studyDescription, id)
    return id
  }
  db.prepare(
    `INSERT INTO studies (
      id, patient_id, study_instance_uid, study_date, study_time, study_description,
      accession_number, referring_physician, institution, modalities
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    patientDbId,
    meta.studyInstanceUid,
    meta.studyDate,
    meta.studyTime,
    meta.studyDescription,
    meta.accessionNumber,
    meta.referringPhysician,
    meta.institution,
    meta.modality,
  )
  return id
}

function upsertSeries(studyDbId: string, meta: DicomMeta): string {
  const id = orthancId('Series', meta.seriesInstanceUid)
  const existing = db.prepare('SELECT id FROM series WHERE id = ?').get(id) as
    | { id: string }
    | undefined
  if (existing) return id
  db.prepare(
    `INSERT INTO series (
      id, study_id, series_instance_uid, series_number, series_description, modality, body_part
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    studyDbId,
    meta.seriesInstanceUid,
    meta.seriesNumber,
    meta.seriesDescription,
    meta.modality,
    meta.bodyPart,
  )
  return id
}

export function storeDicomBuffer(buffer: Buffer): StoreResult {
  const meta = parseDicom(buffer)
  const instanceId = orthancId('Instance', meta.sopInstanceUid)
  const existing = db
    .prepare('SELECT id, file_path FROM instances WHERE id = ?')
    .get(instanceId) as { id: string; file_path: string } | undefined

  if (existing) {
    return {
      status: 'already-stored',
      meta,
      ids: {
        patientId: orthancId('Patient', meta.patientId),
        studyId: orthancId('Study', meta.studyInstanceUid),
        seriesId: orthancId('Series', meta.seriesInstanceUid),
        instanceId,
      },
      path: existing.file_path,
    }
  }

  const patientDbId = upsertPatient(meta)
  const studyDbId = upsertStudy(patientDbId, meta)
  const seriesDbId = upsertSeries(studyDbId, meta)

  const fileName = `${instanceId}.dcm`
  const filePath = path.join(INSTANCES_DIR, fileName)
  fs.writeFileSync(filePath, buffer)

  db.prepare(
    `INSERT INTO instances (
      id, series_id, sop_instance_uid, sop_class_uid, instance_number,
      rows, columns, file_path, file_size
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    instanceId,
    seriesDbId,
    meta.sopInstanceUid,
    meta.sopClassUid,
    meta.instanceNumber,
    meta.rows,
    meta.columns,
    filePath,
    buffer.length,
  )

  return {
    status: 'success',
    meta,
    ids: {
      patientId: patientDbId,
      studyId: studyDbId,
      seriesId: seriesDbId,
      instanceId,
    },
    path: filePath,
  }
}

export function listPatients(): PatientRow[] {
  return db.prepare('SELECT * FROM patients ORDER BY patient_name, patient_id').all() as PatientRow[]
}

export function getPatient(id: string): PatientRow | undefined {
  return db.prepare('SELECT * FROM patients WHERE id = ?').get(id) as PatientRow | undefined
}

export function listStudies(patientId?: string): StudyRow[] {
  if (patientId) {
    return db
      .prepare('SELECT * FROM studies WHERE patient_id = ? ORDER BY study_date DESC, created_at DESC')
      .all(patientId) as StudyRow[]
  }
  return db
    .prepare('SELECT * FROM studies ORDER BY study_date DESC, created_at DESC')
    .all() as StudyRow[]
}

export function getStudy(id: string): StudyRow | undefined {
  return db.prepare('SELECT * FROM studies WHERE id = ?').get(id) as StudyRow | undefined
}

export function listSeries(studyId?: string): SeriesRow[] {
  if (studyId) {
    return db
      .prepare('SELECT * FROM series WHERE study_id = ? ORDER BY series_number, created_at')
      .all(studyId) as SeriesRow[]
  }
  return db.prepare('SELECT * FROM series ORDER BY created_at DESC').all() as SeriesRow[]
}

export function getSeries(id: string): SeriesRow | undefined {
  return db.prepare('SELECT * FROM series WHERE id = ?').get(id) as SeriesRow | undefined
}

export function listInstances(seriesId?: string): InstanceRow[] {
  if (seriesId) {
    return db
      .prepare(
        'SELECT * FROM instances WHERE series_id = ? ORDER BY instance_number, created_at',
      )
      .all(seriesId) as InstanceRow[]
  }
  return db.prepare('SELECT * FROM instances ORDER BY created_at DESC').all() as InstanceRow[]
}

export function getInstance(id: string): InstanceRow | undefined {
  return db.prepare('SELECT * FROM instances WHERE id = ?').get(id) as InstanceRow | undefined
}

export function deletePatient(id: string): boolean {
  const series = db
    .prepare(
      `SELECT i.file_path FROM instances i
       JOIN series s ON s.id = i.series_id
       JOIN studies st ON st.id = s.study_id
       WHERE st.patient_id = ?`,
    )
    .all(id) as { file_path: string }[]
  for (const row of series) {
    try {
      fs.unlinkSync(row.file_path)
    } catch {
      /* ignore missing */
    }
  }
  const info = db.prepare('DELETE FROM patients WHERE id = ?').run(id)
  return info.changes > 0
}

export function deleteStudy(id: string): boolean {
  const files = db
    .prepare(
      `SELECT i.file_path FROM instances i
       JOIN series s ON s.id = i.series_id
       WHERE s.study_id = ?`,
    )
    .all(id) as { file_path: string }[]
  for (const row of files) {
    try {
      fs.unlinkSync(row.file_path)
    } catch {
      /* ignore */
    }
  }
  const info = db.prepare('DELETE FROM studies WHERE id = ?').run(id)
  return info.changes > 0
}

export function deleteInstance(id: string): boolean {
  const row = getInstance(id)
  if (!row) return false
  try {
    fs.unlinkSync(row.file_path)
  } catch {
    /* ignore */
  }
  db.prepare('DELETE FROM instances WHERE id = ?').run(id)
  return true
}

export function stats() {
  const patients = (db.prepare('SELECT COUNT(*) AS n FROM patients').get() as { n: number }).n
  const studies = (db.prepare('SELECT COUNT(*) AS n FROM studies').get() as { n: number }).n
  const series = (db.prepare('SELECT COUNT(*) AS n FROM series').get() as { n: number }).n
  const instances = (db.prepare('SELECT COUNT(*) AS n FROM instances').get() as { n: number }).n
  return { patients, studies, series, instances }
}
