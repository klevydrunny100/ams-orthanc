import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import dcmjsDimse from 'dcmjs-dimse'
import { storeDicomBuffer, listStudies, getPatient } from './store.js'

const { Dataset, Server, Scp, Transcoding } = dcmjsDimse
const { CEchoResponse, CFindResponse, CStoreResponse } = dcmjsDimse.responses
const {
  Status,
  PresentationContextResult,
  TransferSyntax,
  SopClass,
} = dcmjsDimse.constants

type Association = {
  getCalledAeTitle: () => string
  getCallingAeTitle: () => string
  setMaxPduLength: (n: number) => void
  getPresentationContexts: () => { id: number }[]
  getPresentationContext: (id: number) => {
    getAbstractSyntaxUid: () => string
    getTransferSyntaxUids: () => string[]
    setResult: (result: number, transferSyntax?: string) => void
  }
}

const AET = process.env.AMS_AET || 'AMSORTHANC'
const DICOM_PORT = Number(process.env.AMS_DICOM_PORT || 4242)

function acceptPresentationContexts(association: Association) {
  const preferred = [
    TransferSyntax.ExplicitVRLittleEndian,
    TransferSyntax.ImplicitVRLittleEndian,
  ]
  for (const c of association.getPresentationContexts()) {
    const context = association.getPresentationContext(c.id)
    const abstract = context.getAbstractSyntaxUid()
    const transferSyntaxes = context.getTransferSyntaxUids()
    const chosen = preferred.find((ts) => transferSyntaxes.includes(ts)) || transferSyntaxes[0]
    const ok =
      abstract === SopClass.Verification ||
      abstract === SopClass.StudyRootQueryRetrieveInformationModelFind ||
      abstract.startsWith('1.2.840.10008.5.1.4.1.1') ||
      abstract.length > 0
    if (ok && chosen) {
      context.setResult(PresentationContextResult.Accept, chosen)
    } else {
      context.setResult(PresentationContextResult.RejectAbstractSyntaxNotSupported)
    }
  }
}

// Runtime subclass matching dcmjs-dimse Scp examples (typed loosely for compatibility).
const AmsOrthancScp = class extends Scp {
  association: Association | undefined

  constructor(socket: never, opts: Record<string, unknown>) {
    super(socket, opts)
    this.association = undefined
  }

  associationRequested(association: Association) {
    this.association = association
    const called = (association.getCalledAeTitle() || '').trim().toUpperCase()
    if (called && called !== AET && called !== 'ANY-SCP') {
      console.log(`[DIMSE] Called AET "${called}" (esperado ${AET}) — a aceitar na mesma`)
    }
    console.log(
      `[DIMSE] Associação de ${association.getCallingAeTitle()} → ${called || AET}`,
    )
    association.setMaxPduLength(65536)
    acceptPresentationContexts(association)
    this.sendAssociationAccept()
  }

  cEchoRequest(request: InstanceType<typeof dcmjsDimse.requests.CEchoRequest>, callback: (r: InstanceType<typeof CEchoResponse>) => void) {
    const response = CEchoResponse.fromRequest(request)
    response.setStatus(Status.Success)
    console.log('[DIMSE] C-ECHO OK')
    callback(response)
  }

  cFindRequest(
    request: InstanceType<typeof dcmjsDimse.requests.CFindRequest>,
    callback: (r: InstanceType<typeof CFindResponse>[]) => void,
  ) {
    const query = request.getDataset()
    const level = String(query?.getElement('QueryRetrieveLevel') || 'STUDY').toUpperCase()
    const responses: InstanceType<typeof CFindResponse>[] = []

    if (level === 'STUDY' || level === 'PATIENT') {
      for (const study of listStudies()) {
        const patient = getPatient(study.patient_id)
        const pending = CFindResponse.fromRequest(request)
        pending.setDataset(
          new Dataset({
            QueryRetrieveLevel: 'STUDY',
            PatientID: patient?.patient_id || '',
            PatientName: patient?.patient_name || '',
            PatientSex: patient?.patient_sex || '',
            StudyInstanceUID: study.study_instance_uid,
            StudyDate: study.study_date,
            StudyTime: study.study_time,
            StudyDescription: study.study_description,
            AccessionNumber: study.accession_number,
            ModalitiesInStudy: study.modalities,
          }),
        )
        pending.setStatus(Status.Pending)
        responses.push(pending)
      }
    }

    const finalResponse = CFindResponse.fromRequest(request)
    finalResponse.setStatus(Status.Success)
    responses.push(finalResponse)
    console.log(`[DIMSE] C-FIND ${level}: ${responses.length - 1} resultado(s)`)
    callback(responses)
  }

  cStoreRequest(
    request: InstanceType<typeof dcmjsDimse.requests.CStoreRequest>,
    callback: (r: InstanceType<typeof CStoreResponse>) => void,
  ) {
    const response = CStoreResponse.fromRequest(request)
    const tmp = path.join(
      os.tmpdir(),
      `ams-orthanc-cstore-${Date.now()}-${Math.random().toString(16).slice(2)}.dcm`,
    )
    try {
      const dataset = request.getDataset()
      if (!dataset) throw new Error('C-STORE sem dataset')
      dataset.toFile(tmp)
      const buffer = fs.readFileSync(tmp)
      const result = storeDicomBuffer(buffer)
      console.log(
        `[DIMSE] C-STORE ${result.status} instance=${result.ids.instanceId.slice(0, 10)}…`,
      )
      response.setStatus(Status.Success)
    } catch (err) {
      console.error('[DIMSE] C-STORE falhou:', err)
      response.setStatus(Status.ProcessingFailure)
    } finally {
      try {
        fs.unlinkSync(tmp)
      } catch {
        /* ignore */
      }
    }
    callback(response)
  }

  associationReleaseRequested() {
    this.sendAssociationReleaseResponse()
  }
}

let dimseServer: InstanceType<typeof Server> | null = null

export async function startDimseServer(): Promise<{ aet: string; port: number }> {
  if (dimseServer) return { aet: AET, port: DICOM_PORT }
  try {
    await Transcoding.initializeAsync()
  } catch (err) {
    console.warn('[DIMSE] Transcoding init falhou (continua com syntaxes não comprimidas):', err)
  }
  // Cast: subclass matches runtime Scp contract used by dcmjs-dimse examples.
  dimseServer = new Server(AmsOrthancScp as unknown as typeof Scp)
  dimseServer.on('networkError', (e: unknown) => {
    console.error('[DIMSE] networkError', e)
  })
  dimseServer.listen(DICOM_PORT)
  console.log(`[DIMSE] SCP ${AET} a escutar na porta ${DICOM_PORT} (C-ECHO / C-STORE / C-FIND)`)
  return { aet: AET, port: DICOM_PORT }
}

export function getDimseInfo() {
  return {
    aet: AET,
    port: DICOM_PORT,
    listening: Boolean(dimseServer),
  }
}
