import { Router, type Request, type Response } from 'express'
import fs from 'node:fs'
import { getDimseInfo } from '../dicom/dimse.js'
import {
  deleteInstance,
  deletePatient,
  deleteStudy,
  getInstance,
  getPatient,
  getSeries,
  getStudy,
  listInstances,
  listPatients,
  listSeries,
  listStudies,
  stats,
  storeDicomBuffer,
} from '../dicom/store.js'

const VERSION = '0.2.0'
const NAME = 'AMS Orthanc'
const AET = process.env.AMS_AET || 'AMSORTHANC'

function orthancPatient(p: ReturnType<typeof getPatient>) {
  if (!p) return null
  const studies = listStudies(p.id).map((s) => s.id)
  return {
    ID: p.id,
    IsStable: true,
    LastUpdate: p.created_at,
    MainDicomTags: {
      PatientID: p.patient_id,
      PatientName: p.patient_name,
      PatientSex: p.patient_sex,
      PatientBirthDate: p.patient_birth_date,
    },
    Studies: studies,
    Type: 'Patient',
  }
}

function orthancStudy(s: ReturnType<typeof getStudy>) {
  if (!s) return null
  const patient = getPatient(s.patient_id)
  const series = listSeries(s.id).map((x) => x.id)
  return {
    ID: s.id,
    IsStable: true,
    LastUpdate: s.created_at,
    MainDicomTags: {
      StudyInstanceUID: s.study_instance_uid,
      StudyDate: s.study_date,
      StudyTime: s.study_time,
      StudyDescription: s.study_description,
      AccessionNumber: s.accession_number,
      ReferringPhysicianName: s.referring_physician,
      InstitutionName: s.institution,
    },
    ParentPatient: s.patient_id,
    PatientMainDicomTags: patient
      ? {
          PatientID: patient.patient_id,
          PatientName: patient.patient_name,
          PatientSex: patient.patient_sex,
          PatientBirthDate: patient.patient_birth_date,
        }
      : {},
    Series: series,
    Type: 'Study',
  }
}

function orthancSeries(s: ReturnType<typeof getSeries>) {
  if (!s) return null
  const instances = listInstances(s.id).map((x) => x.id)
  return {
    ID: s.id,
    IsStable: true,
    LastUpdate: s.created_at,
    MainDicomTags: {
      SeriesInstanceUID: s.series_instance_uid,
      SeriesNumber: String(s.series_number),
      SeriesDescription: s.series_description,
      Modality: s.modality,
      BodyPartExamined: s.body_part,
    },
    ParentStudy: s.study_id,
    ExpectedNumberOfInstances: instances.length,
    Instances: instances,
    Status: 'Complete',
    Type: 'Series',
  }
}

function orthancInstance(i: ReturnType<typeof getInstance>) {
  if (!i) return null
  return {
    ID: i.id,
    FileSize: i.file_size,
    FileUuid: i.id,
    IndexInSeries: i.instance_number,
    MainDicomTags: {
      SOPInstanceUID: i.sop_instance_uid,
      SOPClassUID: i.sop_class_uid,
      InstanceNumber: String(i.instance_number),
    },
    ParentSeries: i.series_id,
    Type: 'Instance',
  }
}

async function readBodyBuffer(req: Request): Promise<Buffer> {
  if (Buffer.isBuffer(req.body)) return req.body
  if (req.body instanceof Uint8Array) return Buffer.from(req.body)
  if (typeof req.body === 'string') return Buffer.from(req.body)
  // raw stream fallback
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  return Buffer.concat(chunks)
}

export function createApiRouter(): Router {
  const api = Router()

  api.get('/system', (_req, res) => {
    const s = stats()
    const dimse = getDimseInfo()
    res.json({
      Name: NAME,
      Version: VERSION,
      ApiVersion: 8,
      DatabaseVersion: 1,
      DicomAet: dimse.aet || AET,
      DicomPort: dimse.port,
      DicomListening: dimse.listening,
      HttpPort: Number(process.env.PORT || 8042),
      IsHttpServerSecure: false,
      PluginsEnabled: false,
      StorageAreaVersion: 1,
      Username: '',
      Stats: s,
      Vendor: 'Anytech Medical Service',
      Product: 'AMS Orthanc (DICOM SCP + REST)',
    })
  })

  api.get('/statistics', (_req, res) => {
    const s = stats()
    res.json({
      CountPatients: s.patients,
      CountStudies: s.studies,
      CountSeries: s.series,
      CountInstances: s.instances,
    })
  })

  api.get('/patients', (_req, res) => {
    res.json(listPatients().map((p) => p.id))
  })

  api.get('/patients/:id', (req, res) => {
    const body = orthancPatient(getPatient(req.params.id))
    if (!body) return res.status(404).json({ error: 'Patient not found' })
    res.json(body)
  })

  api.get('/patients/:id/studies', (req, res) => {
    if (!getPatient(req.params.id)) return res.status(404).json({ error: 'Patient not found' })
    res.json(listStudies(req.params.id).map((s) => s.id))
  })

  api.delete('/patients/:id', (req, res) => {
    if (!deletePatient(req.params.id)) return res.status(404).json({ error: 'Patient not found' })
    res.status(200).json({})
  })

  api.get('/studies', (_req, res) => {
    res.json(listStudies().map((s) => s.id))
  })

  api.get('/studies/:id', (req, res) => {
    const body = orthancStudy(getStudy(req.params.id))
    if (!body) return res.status(404).json({ error: 'Study not found' })
    res.json(body)
  })

  api.get('/studies/:id/series', (req, res) => {
    if (!getStudy(req.params.id)) return res.status(404).json({ error: 'Study not found' })
    res.json(listSeries(req.params.id).map((s) => s.id))
  })

  api.get('/studies/:id/patient', (req, res) => {
    const study = getStudy(req.params.id)
    if (!study) return res.status(404).json({ error: 'Study not found' })
    const body = orthancPatient(getPatient(study.patient_id))
    res.json(body)
  })

  api.delete('/studies/:id', (req, res) => {
    if (!deleteStudy(req.params.id)) return res.status(404).json({ error: 'Study not found' })
    res.status(200).json({})
  })

  api.get('/series', (_req, res) => {
    res.json(listSeries().map((s) => s.id))
  })

  api.get('/series/:id', (req, res) => {
    const body = orthancSeries(getSeries(req.params.id))
    if (!body) return res.status(404).json({ error: 'Series not found' })
    res.json(body)
  })

  api.get('/series/:id/instances', (req, res) => {
    if (!getSeries(req.params.id)) return res.status(404).json({ error: 'Series not found' })
    res.json(listInstances(req.params.id).map((i) => i.id))
  })

  api.get('/series/:id/study', (req, res) => {
    const series = getSeries(req.params.id)
    if (!series) return res.status(404).json({ error: 'Series not found' })
    res.json(orthancStudy(getStudy(series.study_id)))
  })

  api.get('/instances', (_req, res) => {
    res.json(listInstances().map((i) => i.id))
  })

  api.get('/instances/:id', (req, res) => {
    const body = orthancInstance(getInstance(req.params.id))
    if (!body) return res.status(404).json({ error: 'Instance not found' })
    res.json(body)
  })

  api.get('/instances/:id/file', (req, res) => {
    const inst = getInstance(req.params.id)
    if (!inst) return res.status(404).json({ error: 'Instance not found' })
    if (!fs.existsSync(inst.file_path)) {
      return res.status(404).json({ error: 'File missing on disk' })
    }
    res.setHeader('Content-Type', 'application/dicom')
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${inst.sop_instance_uid}.dcm"`,
    )
    fs.createReadStream(inst.file_path).pipe(res)
  })

  api.get('/instances/:id/simplified-tags', (req, res) => {
    const inst = getInstance(req.params.id)
    if (!inst) return res.status(404).json({ error: 'Instance not found' })
    const series = getSeries(inst.series_id)
    const study = series ? getStudy(series.study_id) : undefined
    const patient = study ? getPatient(study.patient_id) : undefined
    res.json({
      PatientID: patient?.patient_id ?? '',
      PatientName: patient?.patient_name ?? '',
      PatientSex: patient?.patient_sex ?? '',
      StudyInstanceUID: study?.study_instance_uid ?? '',
      StudyDescription: study?.study_description ?? '',
      StudyDate: study?.study_date ?? '',
      SeriesInstanceUID: series?.series_instance_uid ?? '',
      SeriesDescription: series?.series_description ?? '',
      Modality: series?.modality ?? '',
      SOPInstanceUID: inst.sop_instance_uid,
      InstanceNumber: String(inst.instance_number),
      Rows: String(inst.rows),
      Columns: String(inst.columns),
    })
  })

  api.delete('/instances/:id', (req, res) => {
    if (!deleteInstance(req.params.id)) return res.status(404).json({ error: 'Instance not found' })
    res.status(200).json({})
  })

  /** Orthanc-compatible: POST raw DICOM body to /instances */
  api.post('/instances', async (req: Request, res: Response) => {
    try {
      const buffer = await readBodyBuffer(req)
      if (!buffer.length) {
        return res.status(400).json({ error: 'Empty body — send raw DICOM bytes' })
      }
      const result = storeDicomBuffer(buffer)
      res.status(result.status === 'success' ? 200 : 200).json({
        ID: result.ids.instanceId,
        ParentPatient: result.ids.patientId,
        ParentStudy: result.ids.studyId,
        ParentSeries: result.ids.seriesId,
        Path: `/instances/${result.ids.instanceId}`,
        Status: result.status,
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upload failed'
      res.status(400).json({ error: message })
    }
  })

  /** Explorer payload for the AMS UI (not Orthanc-native, but useful) */
  api.get('/ams/explorer', (_req, res) => {
    const patients = listPatients().map((p) => {
      const studies = listStudies(p.id).map((st) => {
        const series = listSeries(st.id).map((se) => {
          const instances = listInstances(se.id)
          return {
            id: se.id,
            seriesNumber: se.series_number,
            seriesDescription: se.series_description,
            modality: se.modality,
            instanceCount: instances.length,
            instances: instances.map((i) => ({
              id: i.id,
              instanceNumber: i.instance_number,
              fileUrl: `/instances/${i.id}/file`,
            })),
          }
        })
        return {
          id: st.id,
          studyInstanceUid: st.study_instance_uid,
          studyDate: st.study_date,
          studyDescription: st.study_description,
          accessionNumber: st.accession_number,
          modalities: st.modalities,
          series,
        }
      })
      return {
        id: p.id,
        patientId: p.patient_id,
        patientName: p.patient_name,
        patientSex: p.patient_sex,
        studies,
      }
    })
    res.json({ patients, statistics: stats() })
  })

  return api
}
