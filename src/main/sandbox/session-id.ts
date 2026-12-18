export function isSandboxSessionId(value: string): boolean {
  if (!value || value === '.' || value === '..' || /[/\\\0]/.test(value)) return false
  return (
    process.platform !== 'win32' ||
    (!/[<>:"|?*\x00-\x1f~]|[ .]$/.test(value) &&
      !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(value))
  )
}
