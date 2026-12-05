import { close } from 'node:inspector'
import { app } from 'electron'
import { disablePackagedDebugging } from './debugging-policy'

// Run before application modules and before Electron becomes ready. Node may have opened
// an inspector before JS startup; close it here as well as removing Chromium's switches.
disablePackagedDebugging(app.isPackaged, app.commandLine, close)
