const tree = document.getElementById('tree')
const statsEl = document.getElementById('stats')
const drop = document.getElementById('drop')
const fileInput = document.getElementById('fileInput')
const progress = document.getElementById('progress')
const refreshBtn = document.getElementById('refresh')

function esc(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

async function loadConnection() {
  try {
    const res = await fetch('/ams/connection')
    const data = await res.json()
    document.getElementById('connAet').textContent = data.aet
    document.getElementById('connDicom').textContent = String(data.dicomPort)
    document.getElementById('connHttp').textContent = String(data.httpPort)
    document.getElementById('connState').textContent = data.dicomListening
      ? 'DICOM a escutar'
      : 'DICOM parado'
    document.getElementById('connHint').textContent = data.howToConnect?.fromViewer || ''
  } catch {
    document.getElementById('connState').textContent = 'erro'
  }
}

async function loadExplorer() {
  const res = await fetch('/ams/explorer')
  const data = await res.json()
  const s = data.statistics
  statsEl.textContent = `${s.patients} pacientes · ${s.studies} estudos · ${s.series} séries · ${s.instances} instâncias`

  if (!data.patients.length) {
    tree.innerHTML = '<p class="empty">Ainda sem estudos. Carregue DICOM para começar.</p>'
    return
  }

  tree.innerHTML = data.patients
    .map((p) => {
      const studies = p.studies
        .map((st) => {
          const series = st.series
            .map((se) => {
              const instances = se.instances
                .map(
                  (i) =>
                    `<li><a href="${esc(i.fileUrl)}" download>#${esc(i.instanceNumber)} · ${esc(i.id.slice(0, 10))}…</a></li>`,
                )
                .join('')
              return `
                <details class="series" open>
                  <summary>
                    <span><strong>S${esc(se.seriesNumber)}</strong> · ${esc(se.seriesDescription || se.modality)}</span>
                    <span class="meta">${esc(se.modality)} · ${esc(se.instanceCount)} img</span>
                  </summary>
                  <ul class="instances">${instances}</ul>
                </details>`
            })
            .join('')
          return `
            <details class="study" open>
              <summary>
                <span>${esc(st.studyDescription || 'Estudo')} <span class="meta">${esc(st.studyDate)}</span></span>
                <span class="actions">
                  <span class="meta">${esc(st.modalities)}</span>
                  <button class="danger" data-del-study="${esc(st.id)}" type="button">Apagar</button>
                </span>
              </summary>
              <div class="nested">${series}</div>
            </details>`
        })
        .join('')
      return `
        <details class="patient" open>
          <summary>
            <span>
              <strong>${esc(p.patientName || p.patientId)}</strong>
              <span class="meta">${esc(p.patientId)} · ${esc(p.patientSex)}</span>
            </span>
            <button class="danger" data-del-patient="${esc(p.id)}" type="button">Apagar</button>
          </summary>
          <div class="nested">${studies}</div>
        </details>`
    })
    .join('')
}

async function uploadFiles(fileList) {
  const files = [...fileList]
  if (!files.length) return
  progress.hidden = false
  progress.textContent = `A enviar ${files.length} ficheiro(s)…`
  const body = new FormData()
  for (const f of files) body.append('files', f, f.name)
  try {
    const res = await fetch('/tools/upload-multipart', { method: 'POST', body })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || 'upload failed')
    progress.textContent = `Guardados: ${data.stored} · Falhas: ${data.failed}`
    if (data.errors?.length) {
      progress.textContent += ` · ${data.errors[0].fileName}: ${data.errors[0].error}`
    }
    await loadExplorer()
  } catch (err) {
    progress.textContent = err instanceof Error ? err.message : 'Erro no upload'
  }
}

drop.addEventListener('click', () => fileInput.click())
fileInput.addEventListener('change', () => {
  if (fileInput.files) uploadFiles(fileInput.files)
  fileInput.value = ''
})

;['dragenter', 'dragover'].forEach((ev) => {
  drop.addEventListener(ev, (e) => {
    e.preventDefault()
    drop.classList.add('drag')
  })
})
;['dragleave', 'drop'].forEach((ev) => {
  drop.addEventListener(ev, (e) => {
    e.preventDefault()
    drop.classList.remove('drag')
  })
})
drop.addEventListener('drop', (e) => {
  const files = e.dataTransfer?.files
  if (files) uploadFiles(files)
})

refreshBtn.addEventListener('click', () => loadExplorer())

tree.addEventListener('click', async (e) => {
  const t = e.target
  if (!(t instanceof HTMLElement)) return
  const patientId = t.getAttribute('data-del-patient')
  const studyId = t.getAttribute('data-del-study')
  if (patientId) {
    if (!confirm('Apagar paciente e todos os estudos?')) return
    await fetch(`/patients/${patientId}`, { method: 'DELETE' })
    await loadExplorer()
  }
  if (studyId) {
    if (!confirm('Apagar este estudo?')) return
    await fetch(`/studies/${studyId}`, { method: 'DELETE' })
    await loadExplorer()
  }
})

loadConnection()
loadExplorer().catch((err) => {
  tree.innerHTML = `<p class="empty">Erro a carregar: ${esc(err.message)}</p>`
})
