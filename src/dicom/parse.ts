import crypto from 'node:crypto'
import dicomParser from 'dicom-parser'

export type DicomMeta = {
  patientId: string
  patientName: string
  patientSex: string
  patientBirthDate: string
  studyInstanceUid: string
  studyDate: string
  studyTime: string
  studyDescription: string
  accessionNumber: string
  referringPhysician: string
  institution: string
  seriesInstanceUid: string
  seriesNumber: number
  seriesDescription: string
  modality: string
  bodyPart: string
  sopInstanceUid: string
  sopClassUid: string
  instanceNumber: number
  rows: number
  columns: number
}

function str(ds: dicomParser.DataSet, tag: string, fallback = ''): string {
  try {
    const v = ds.string(tag)
    return (v ?? fallback).trim()
  } catch {
    return fallback
  }
}

function num(ds: dicomParser.DataSet, tag: string, fallback = 0): number {
  try {
    const v = ds.intString(tag)
    if (v == null || Number.isNaN(v)) return fallback
    return v
  } catch {
    return fallback
  }
}

/** Orthanc-style ID: SHA-1 hex of a DICOM UID / key. */
export function orthancId(...parts: string[]): string {
  return crypto.createHash('sha1').update(parts.join('|')).digest('hex')
}

export function parseDicom(buffer: Buffer): DicomMeta {
  if (!buffer?.length) {
    throw new Error('DICOM vazio')
  }
  const byteArray = new Uint8Array(buffer)
  let ds: dicomParser.DataSet
  try {
    ds = dicomParser.parseDicom(byteArray)
  } catch (err) {
    const detail =
      err && typeof err === 'object' && 'exception' in err
        ? String((err as { exception: unknown }).exception)
        : err instanceof Error
          ? err.message
          : 'parse error'
    throw new Error(`DICOM inválido: ${detail}`)
  }

  const patientId = str(ds, 'x00100020', 'UNKNOWN')
  const studyInstanceUid = str(ds, 'x0020000d')
  const seriesInstanceUid = str(ds, 'x0020000e')
  const sopInstanceUid = str(ds, 'x00080018')

  if (!studyInstanceUid || !seriesInstanceUid || !sopInstanceUid) {
    throw new Error('DICOM inválido: faltam Study/Series/SOP Instance UID')
  }

  return {
    patientId,
    patientName: str(ds, 'x00100010'),
    patientSex: str(ds, 'x00100040'),
    patientBirthDate: str(ds, 'x00100030'),
    studyInstanceUid,
    studyDate: str(ds, 'x00080020'),
    studyTime: str(ds, 'x00080030'),
    studyDescription: str(ds, 'x00081030'),
    accessionNumber: str(ds, 'x00080050'),
    referringPhysician: str(ds, 'x00080090'),
    institution: str(ds, 'x00080080'),
    seriesInstanceUid,
    seriesNumber: num(ds, 'x00200011'),
    seriesDescription: str(ds, 'x0008103e'),
    modality: str(ds, 'x00080060', 'OT'),
    bodyPart: str(ds, 'x00180015'),
    sopInstanceUid,
    sopClassUid: str(ds, 'x00080016'),
    instanceNumber: num(ds, 'x00200013'),
    rows: num(ds, 'x00280010'),
    columns: num(ds, 'x00280011'),
  }
}
