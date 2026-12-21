import { expect, it } from 'vitest'
import { readTesseractTsv } from './tesseract-tsv'

it('converts Tesseract word geometry and confidence to lines in engine reading order', () => {
  const result = readTesseractTsv(
    [
      'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext',
      '4\t1\t1\t1\t1\t0\t0\t0\t300\t200\t-1\t',
      '5\t1\t1\t1\t1\t1\t50\t40\t80\t20\t96.0\tGrüße',
      '5\t1\t1\t1\t1\t2\t135\t43\t100\t22\t90.0\tworld',
      '5\t1\t2\t1\t1\t1\t500\t4\t50\t15\t83.0\tInvoice',
    ].join('\n')
  )
  expect(result).toEqual({
    text: 'Grüße world\nInvoice',
    lines: [
      {
        text: 'Grüße world',
        confidence: 0.93,
        box: [
          { x: 50, y: 40 },
          { x: 235, y: 40 },
          { x: 235, y: 65 },
          { x: 50, y: 65 },
        ],
      },
      {
        text: 'Invoice',
        confidence: 0.83,
        box: [
          { x: 500, y: 4 },
          { x: 550, y: 4 },
          { x: 550, y: 19 },
          { x: 500, y: 19 },
        ],
      },
    ],
  })
})
