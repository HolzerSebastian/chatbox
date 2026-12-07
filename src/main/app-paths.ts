import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import { appDataFolder } from './app-data-folder'
import { CHATBOX_QA_PREFLIGHT } from './qa-preflight'

// Run before migrations, stores, logging, or browser sessions initialize.
const appName = app.isPackaged ? 'KID-Chat-Desktop' : 'KID-Chat-Desktop-DEV'
app.setName(appName)

// Keep explicit profiles available for isolated QA and automation runs.
const profileOverride =
  CHATBOX_QA_PREFLIGHT.launchArguments?.userDataDir || app.commandLine.getSwitchValue('user-data-dir')
const userDataPath = profileOverride
  ? path.resolve(profileOverride)
  : path.join(app.getPath('appData'), appDataFolder(app.isPackaged))
fs.mkdirSync(userDataPath, { recursive: true })
app.setPath('userData', userDataPath)
app.setPath('sessionData', userDataPath)
app.setAppLogsPath(CHATBOX_QA_PREFLIGHT.paths?.logsDir ?? path.join(userDataPath, 'logs'))
