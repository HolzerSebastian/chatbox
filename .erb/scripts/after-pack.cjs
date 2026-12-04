const patchLibsql = require('./patch-libsql.cjs')
const runtimeDeps = require('./runtime-deps.cjs')
const copyRipgrep = require('./copy-ripgrep.cjs')
const copyMxc = require('./copy-mxc.cjs')

exports.default = async function afterPack(context) {
  await copyRipgrep.default(context)
  await copyMxc.default(context)
  await patchLibsql.default(context)
  runtimeDeps.ensureUnpackedRuntimeDeps(context)
  await runtimeDeps.default(context)
}
