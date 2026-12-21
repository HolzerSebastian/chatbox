function makePdf(jpeg, kind) {
  const mixed = kind === 'mixed'
  const pages = mixed ? ['/Count 2', '3 0 R 4 0 R'] : ['/Count 1', kind === 'text' ? '3 0 R' : '4 0 R']
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages ${pages[0]} /Kids [${pages[1]}] >>`,
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 500 360] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 500 360] /Resources << /Font << /F1 5 0 R >> /XObject << /Scan 8 0 R >> >> /Contents 7 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    stream('BT /F1 22 Tf 22 314 Td (Born digital page) Tj ET'),
    stream([mixed ? 'BT /F1 22 Tf 24 324 Td (Native heading) Tj ET' : '', 'q 460 0 0 120 20 140 cm /Scan Do Q'].join('\n')),
    stream(jpeg, '/Type /XObject /Subtype /Image /Width 1000 /Height 240 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode'),
  ]
  const parts = [Buffer.from('%PDF-1.4\n')]
  const offsets = ['0000000000 65535 f \n']
  let offset = parts[0].length
  for (let i = 0; i < objects.length; i++) {
    const object = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), Buffer.from(objects[i]), Buffer.from('\nendobj\n')])
    offsets.push(`${String(offset).padStart(10, '0')} 00000 n \n`)
    parts.push(object)
    offset += object.length
  }
  parts.push(Buffer.from(`xref\n0 ${offsets.length}\n${offsets.join('')}trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${offset}\n%%EOF\n`))
  return Buffer.concat(parts)
}

function stream(input, metadata = '') {
  const data = Buffer.from(input)
  return Buffer.concat([Buffer.from(`<< /Length ${data.length} ${metadata} >>\nstream\n`), data, Buffer.from('\nendstream')])
}

function drawScan(createCanvas, lines, font = 'Arial, Liberation Sans, sans-serif') {
  const canvas = createCanvas(1000, 240)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, 1000, 240)
  ctx.fillStyle = 'black'
  ctx.font = `42px ${font}`
  for (const [index, line] of lines.entries()) ctx.fillText(line, 70, 100 + index * 85)
  return canvas
}

module.exports = { drawScan, makePdf }
