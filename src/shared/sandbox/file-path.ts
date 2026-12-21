/** Resolve structured file-tool inputs against the managed Node view when one is present. */
export function sandboxFilePathExpression(filePath: string): string {
  return `((input) => {
  const path = require('node:path')
  const { KID_CHAT_WORKSPACE_ORIGINAL: workspace, KID_CHAT_SCOPED_FILE_ORIGINAL: original, KID_CHAT_SCOPED_FILE: staged } = process.env
  if (original && staged && path.isAbsolute(input) && path.relative(original, input) === '') return staged
  if (workspace && path.isAbsolute(input)) {
    const relative = path.relative(workspace, input)
    if (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)) return relative || '.'
  }
  return input
})(${JSON.stringify(filePath)})`
}
