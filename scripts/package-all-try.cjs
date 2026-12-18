const { spawnSync } = require('node:child_process')

function packagePlatforms(host, packageTarget, log = console.log) {
  let succeeded = 0

  for (const target of ['win', 'mac', 'linux']) {
    if (target === 'mac' && host !== 'darwin') {
      log('macOS skipped: electron-builder installers require a macOS host.')
      continue
    }

    const { status, signal, error } = packageTarget(target)
    if (status === 0) {
      succeeded++
      log(`${target}: packaging succeeded.`)
    } else {
      log(`${target}: packaging failed (${error?.message ?? signal ?? `exit ${status}`}).`)
    }
  }

  log(`${succeeded} platform(s) packaged successfully.`)
  return succeeded > 0 ? 0 : 1
}

if (require.main === module) {
  const builder = require.resolve('electron-builder/cli.js')
  process.exitCode = packagePlatforms(process.platform, (target) =>
    spawnSync(process.execPath, [builder, 'build', '--publish', 'never', `--${target}`], { stdio: 'inherit' }),
  )
}

module.exports = { packagePlatforms }
