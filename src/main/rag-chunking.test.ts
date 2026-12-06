import { MDocument } from '@mastra/rag'
import { expect, test } from 'vitest'
import { resolveRagSettings } from '../shared/types/settings'
import { chunkRagDocument, mergeSmallChunks } from './rag-chunking'
import { buildAttachmentChunks } from './session-attachment-rag/chunking'

test('keeps configured chunk size and overlap for unbroken text', async () => {
  const chunks = await chunkRagDocument(MDocument.fromText('abcdefghijklmnopqrstuvwxyz'.repeat(20)), {
    chunkSize: 100,
    chunkOverlap: 20,
  })
  expect(chunks.length).toBeGreaterThan(1)
  expect(chunks.every((text) => text.length <= 100)).toBe(true)
  expect(chunks[1].slice(0, 20)).toBe(chunks[0].slice(-20))
})

test('merges small neighbors without doubling their overlap or exceeding the cap', () => {
  expect(mergeSmallChunks(['abcdefgh', 'ghijk'], 12, 6, 2)).toEqual(['abcdefghijk'])
  expect(mergeSmallChunks(['abcdefgh', 'ghijk'], 10, 6, 2)).toEqual(['abcdefgh', 'ghijk'])
  expect(mergeSmallChunks(['abc', 'def'], 10, 4, 0)).toEqual(['abc\n\ndef'])
  expect(mergeSmallChunks(['abc', 'def'], 10, 0, 0)).toEqual(['abc', 'def'])
})

test.each(['document.txt', 'document.md'])('uses the configured searchable chunk cap for %s', async (filename) => {
  const result = await buildAttachmentChunks('abcdefghijklmnopqrstuvwxyz'.repeat(200), filename, {
    chunkSize: 80,
    chunkOverlap: 12,
  })
  expect(result.children.length).toBeGreaterThan(10)
  expect(result.children.every((chunk) => chunk.rawText.length <= 80)).toBe(true)
  expect(
    result.children.every((chunk) => result.parents.some((parent) => parent.parentOrder === chunk.parentOrder))
  ).toBe(true)
})

test('normalizes invalid chunk settings and dependent bounds', () => {
  expect(resolveRagSettings({ chunkSize: 10, chunkOverlap: 100, chunkMinSizeTarget: 50 })).toMatchObject({
    chunkSize: 10,
    chunkOverlap: 9,
    chunkMinSizeTarget: 10,
  })
  expect(resolveRagSettings({ chunkSize: 0, chunkOverlap: -1, chunkMinSizeTarget: -1 })).toMatchObject({
    chunkSize: 1200,
    chunkOverlap: 150,
    chunkMinSizeTarget: 0,
    alwaysUseFullText: false,
  })
})
