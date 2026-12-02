import cors from 'cors'
import express from 'express'
import multer from 'multer'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApiRouter } from './api/routes.js'
import { getDimseInfo, startDimseServer } from './dicom/dimse.js'
import { storeDicomBuffer } from './dicom/store.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT || 8042)
const HOST = process.env.HOST || '0.0.0.0'

const app = express()
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 512 * 1024 * 1024 },
})

app.use(
  cors({
    origin: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept'],
  }),
)

app.use(express.static(path.join(__dirname, 'public')))

// Orthanc accepts raw DICOM on POST /instances
app.use(
  '/instances',
  express.raw({
    type: [
      'application/dicom',
      'application/octet-stream',
      'application/x-www-form-urlencoded',
      '*/*',
    ],
    limit: '512mb',
  }),
)

app.use(express.json({ limit: '2mb' }))

app.use(createApiRouter())

app.post('/tools/upload-multipart', upload.array('files', 500), (req, res) => {
  const files = req.files as Express.Multer.File[] | undefined
  if (!files?.length) {
    return res.status(400).json({ error: 'Nenhum ficheiro enviado (campo files)' })
  }
  const results = []
  const errors = []
  for (const file of files) {
    try {
      const result = storeDicomBuffer(file.buffer)
      results.push({
        fileName: file.originalname,
        status: result.status,
        instanceId: result.ids.instanceId,
        studyId: result.ids.studyId,
        patientId: result.ids.patientId,
      })
    } catch (err) {
      errors.push({
        fileName: file.originalname,
        error: err instanceof Error ? err.message : 'parse error',
      })
    }
  }
  res.json({
    stored: results.length,
    failed: errors.length,
    results,
    errors,
  })
})

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'ams-orthanc', httpPort: PORT, dicom: getDimseInfo() })
})

app.get('/ams/connection', (_req, res) => {
  const dimse = getDimseInfo()
  res.json({
    name: 'AMS Orthanc',
    aet: dimse.aet,
    dicomPort: dimse.port,
    dicomListening: dimse.listening,
    httpPort: PORT,
    howToConnect: {
      fromViewer: `No Weasis/RadiAnt/outro PACS: Host=IP_DESTE_PC Port=${dimse.port} AET=${dimse.aet}`,
      cEcho: `Teste C-ECHO para AET ${dimse.aet} na porta ${dimse.port}`,
      cStore: `Envie estudos (C-STORE) para AET ${dimse.aet}:${dimse.port}`,
      webUpload: 'Também pode carregar .dcm pela UI / multipart',
    },
  })
})

async function main() {
  await startDimseServer()
  app.listen(PORT, HOST, () => {
    const dimse = getDimseInfo()
    console.log(`AMS Orthanc HTTP  http://127.0.0.1:${PORT}`)
    console.log(`AMS Orthanc DICOM ${dimse.aet} @ 0.0.0.0:${dimse.port} (C-ECHO / C-STORE / C-FIND)`)
    console.log(`UI:  http://127.0.0.1:${PORT}/`)
    console.log(`API: http://127.0.0.1:${PORT}/system`)
  })
}

main().catch((err) => {
  console.error('Falha a arrancar AMS Orthanc:', err)
  process.exit(1)
})
