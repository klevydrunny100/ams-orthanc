# AMS Orthanc

Servidor DICOM **leve** inspirado no [Orthanc](https://www.orthanc-server.com/), feito para a Anytech Medical Service.

O que inclui (v0.2):

- **DICOM SCP** na porta **4242** — C-ECHO, C-STORE, C-FIND (AET `AMSORTHANC`)
- REST estilo Orthanc (`/patients`, `/studies`, `/series`, `/instances`)
- Upload DICOM pela UI / `POST /instances`
- Armazenamento em disco + índice SQLite
- UI web com dados de ligação (AET / portas)

> Não é o Orthanc oficial (ainda sem C-MOVE completo nem DICOMweb).

## Arranque

```bash
npm install
npm run dev
```

- UI / REST: [http://127.0.0.1:8042](http://127.0.0.1:8042)
- DICOM: **AET `AMSORTHANC`**, porta **4242**

No Windows pode fazer duplo clique em `ABRIR-NO-PC.bat` (precisa de Node.js LTS).

### Ligar um viewer (Weasis, RadiAnt, outro Orthanc)

| Campo | Valor |
| --- | --- |
| Host | IP do PC onde corre o AMS Orthanc (`127.0.0.1` se for o mesmo PC) |
| Porta DICOM | `4242` |
| Called AET | `AMSORTHANC` |
| Calling AET | o AET do viewer (ex. `WEASIS`) |

Teste primeiro com **C-ECHO**. Depois envie estudos com **C-STORE**.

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
