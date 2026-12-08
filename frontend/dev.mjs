import { existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'

const backendDir = resolve(process.cwd(), '../backend')
const venvCandidates = [
  resolve(backendDir, '.venv/Scripts/python.exe'),
  resolve(backendDir, '../../.venv/Scripts/python.exe'),
  resolve(backendDir, '../../../.venv/Scripts/python.exe'),
  resolve(backendDir, '.venv/bin/python'),
]
const pythonExe = venvCandidates.find((p) => existsSync(p))

async function isBackendUp() {
  try {
    const res = await fetch('http://127.0.0.1:8000/api/health')
    return res.ok
  } catch {
    return false
  }
}

let backendProc = null
if (pythonExe && !(await isBackendUp())) {
  backendProc = spawn(
    pythonExe,
    ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8000'],
    { cwd: backendDir, stdio: 'inherit' },
  )
}

const viteCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx'
const viteProc = spawn(viteCmd, ['vite'], { stdio: 'inherit', shell: process.platform === 'win32' })

const shutdown = () => {
  if (backendProc && !backendProc.killed) backendProc.kill()
  if (!viteProc.killed) viteProc.kill()
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
viteProc.on('exit', (code) => {
  if (backendProc && !backendProc.killed) backendProc.kill()
  process.exit(code ?? 0)
})
