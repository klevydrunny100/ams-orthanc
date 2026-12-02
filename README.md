# AMS Orthanc

Servidor DICOM **leve** inspirado no [Orthanc](https://www.orthanc-server.com/), feito para a Anytech Medical Service.

Pacote MVP:

- REST compatível com o estilo Orthanc (`/patients`, `/studies`, `/series`, `/instances`)
- Upload DICOM (raw `POST /instances` ou multipart na UI)
- Armazenamento em disco + índice SQLite
- UI web para explorar pacientes / estudos / séries

> Não é o Orthanc oficial. Não inclui ainda C-STORE/C-FIND/C-MOVE nem DICOMweb completo.

## Arranque

```bash
npm install
npm run dev
```

Abra [http://127.0.0.1:8042](http://127.0.0.1:8042) (porta padrão Orthanc).

## API rápida

| Método | Caminho | Descrição |
| --- | --- | --- |
| GET | `/system` | Info do servidor |
| GET | `/statistics` | Contagens |
| GET | `/patients` | IDs de pacientes |
| GET | `/patients/{id}` | Detalhe Orthanc-like |
| GET | `/studies` | IDs de estudos |
| GET | `/studies/{id}` | Detalhe + séries |
| GET | `/series/{id}` | Detalhe + instâncias |
| GET | `/instances/{id}/file` | Ficheiro DICOM |
| POST | `/instances` | Upload raw DICOM |
| POST | `/tools/upload-multipart` | Upload via formulário (`files`) |
| GET | `/ams/explorer` | Árvore pronta para UI / AMS PACS |
| DELETE | `/patients/{id}` | Apaga paciente e ficheiros |

### Upload (curl)

```bash
curl -X POST http://127.0.0.1:8042/instances \
  --data-binary @exame.dcm \
  -H 'Content-Type: application/dicom'
```

### Sample DICOM

```bash
node scripts/make-sample-dicom.mjs
curl -X POST http://127.0.0.1:8042/instances \
  --data-binary @data/samples/sample-ct.dcm \
  -H 'Content-Type: application/dicom'
```

## Dados

- Base SQLite: `data/ams-orthanc.db`
- Ficheiros: `data/instances/*.dcm`

## Variáveis

| Variável | Default | Uso |
| --- | --- | --- |
| `PORT` | `8042` | HTTP |
| `HOST` | `0.0.0.0` | Bind |
| `AMS_AET` | `AMSORTHANC` | Nome AET reportado em `/system` |

## Ligação futura ao AMS PACS

O endpoint `/ams/explorer` devolve a hierarquia Patient → Study → Series → Instances com URLs `/instances/{id}/file` para o visualizador importar.

## Nota

Protótipo de demonstração. Não é um dispositivo médico certificado.
