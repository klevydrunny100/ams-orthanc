#!/usr/bin/env node
/** Minimal Explicit VR Little Endian DICOM for smoke tests. */
import fs from 'node:fs'
import path from 'node:path'

function u16(n) {
  const b = Buffer.alloc(2)
  b.writeUInt16LE(n >>> 0, 0)
  return b
}
function u32(n) {
  const b = Buffer.alloc(4)
  b.writeUInt32LE(n >>> 0, 0)
  return b
}
function tag(group, element) {
  return Buffer.concat([u16(group), u16(element)])
}
function padEven(buf, padByte = 0x20) {
  return buf.length % 2 === 1 ? Buffer.concat([buf, Buffer.from([padByte])]) : buf
}

const LONG_VR = new Set(['OB', 'OD', 'OF', 'OL', 'OV', 'OW', 'SQ', 'UC', 'UR', 'UT', 'UN'])

function el(group, element, vr, value) {
  let data
  if (Buffer.isBuffer(value)) data = value
  else if (typeof value === 'number' && (vr === 'US' || vr === 'SS')) data = u16(value)
  else if (typeof value === 'number' && (vr === 'UL' || vr === 'SL')) data = u32(value)
  else data = Buffer.from(String(value), 'ascii')

  const padByte = vr === 'UI' ? 0 : LONG_VR.has(vr) || vr === 'OB' || vr === 'OW' ? 0 : 0x20
  data = padEven(data, padByte)

  if (LONG_VR.has(vr)) {
    return Buffer.concat([tag(group, element), Buffer.from(vr, 'ascii'), u16(0), u32(data.length), data])
  }
  return Buffer.concat([tag(group, element), Buffer.from(vr, 'ascii'), u16(data.length), data])
}

const rows = 16
const cols = 16
const pixels = Buffer.alloc(rows * cols * 2)
for (let y = 0; y < rows; y++) {
  for (let x = 0; x < cols; x++) {
    pixels.writeUInt16LE(((x + y) * 1000) % 4000, (y * cols + x) * 2)
  }
}

const uid = (suffix) => `1.2.826.0.1.3680043.8.498.ams.${suffix}`
const sop = uid('sop.1')
const study = uid('study.1')
const series = uid('series.1')
const transferSyntax = '1.2.840.10008.1.2.1' // Explicit VR Little Endian

const metaWithoutGroupLength = Buffer.concat([
  el(0x0002, 0x0001, 'OB', Buffer.from([0x00, 0x01])),
  el(0x0002, 0x0002, 'UI', '1.2.840.10008.5.1.4.1.1.2'),
  el(0x0002, 0x0003, 'UI', sop),
  el(0x0002, 0x0010, 'UI', transferSyntax),
  el(0x0002, 0x0012, 'UI', '1.2.826.0.1.3680043.8.498.ams'),
  el(0x0002, 0x0013, 'SH', 'AMSORTHANC'),
])
const fileMeta = Buffer.concat([
  el(0x0002, 0x0000, 'UL', metaWithoutGroupLength.length),
  metaWithoutGroupLength,
])

const dataset = Buffer.concat([
  el(0x0008, 0x0016, 'UI', '1.2.840.10008.5.1.4.1.1.2'),
  el(0x0008, 0x0018, 'UI', sop),
  el(0x0008, 0x0020, 'DA', '20260315'),
  el(0x0008, 0x0030, 'TM', '101500'),
  el(0x0008, 0x0050, 'SH', 'ACC-AMS-001'),
  el(0x0008, 0x0060, 'CS', 'CT'),
  el(0x0008, 0x0070, 'LO', 'AMS'),
  el(0x0008, 0x0080, 'LO', 'Anytech Medical Service'),
  el(0x0008, 0x0090, 'PN', 'Dr^AMS'),
  el(0x0008, 0x1030, 'LO', 'AMS Orthanc Sample CT'),
  el(0x0008, 0x103e, 'LO', 'Axial Sample'),
  el(0x0010, 0x0010, 'PN', 'SAMPLE^AMS'),
  el(0x0010, 0x0020, 'LO', 'AMS-PAT-001'),
  el(0x0010, 0x0030, 'DA', '19800101'),
  el(0x0010, 0x0040, 'CS', 'O'),
  el(0x0020, 0x000d, 'UI', study),
  el(0x0020, 0x000e, 'UI', series),
  el(0x0020, 0x0011, 'IS', '1'),
  el(0x0020, 0x0013, 'IS', '1'),
  el(0x0028, 0x0002, 'US', 1),
  el(0x0028, 0x0004, 'CS', 'MONOCHROME2'),
  el(0x0028, 0x0010, 'US', rows),
  el(0x0028, 0x0011, 'US', cols),
  el(0x0028, 0x0100, 'US', 16),
  el(0x0028, 0x0101, 'US', 16),
  el(0x0028, 0x0102, 'US', 15),
  el(0x0028, 0x0103, 'US', 0),
  el(0x7fe0, 0x0010, 'OW', pixels),
])

const out = Buffer.concat([Buffer.alloc(128, 0), Buffer.from('DICM'), fileMeta, dataset])
const dest = path.resolve('data/samples/sample-ct.dcm')
fs.mkdirSync(path.dirname(dest), { recursive: true })
fs.writeFileSync(dest, out)

// verify with dicom-parser
const dicomParser = (await import('dicom-parser')).default
const ds = dicomParser.parseDicom(new Uint8Array(out))
console.log('Wrote', dest, `(${out.length} bytes)`)
console.log('PatientID', ds.string('x00100020'))
console.log('StudyUID', ds.string('x0020000d'))
console.log('SOP', ds.string('x00080018'))
