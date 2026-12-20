import { execFile } from 'node:child_process';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { ProviderFetchError } from './errors.js';
import { parseAntigravity, type ProviderData } from './parsers.js';

const unavailable = () => new ProviderFetchError('local_unavailable');
let verifiedCli: string | undefined;

async function findCli(signal?: AbortSignal) {
  const directories = (process.env.PATH ?? '').split(path.delimiter).slice(0, 100);
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    directories.push(path.join(process.env.LOCALAPPDATA, 'agy', 'bin'));
  }
  // Skip batch wrappers even when they precede the native binary on PATH.
  for (const entry of directories) {
    if (signal?.aborted) throw unavailable();
    const directory = entry.replace(/^"|"$/g, '');
    if (!path.isAbsolute(directory)) continue;
    const file = path.join(directory, process.platform === 'win32' ? 'agy.exe' : 'agy');
    const info = await stat(file).catch(() => null);
    if (info?.isFile()) return { file, identity: JSON.stringify([file, info.ino, info.size, info.mtimeMs]) };
  }
  throw unavailable();
}

// Never start a shell, interactive session or updater during a background refresh.
// Keep CLI output (including any login diagnostics) out of logs and the renderer.
function run(file: string, cwd: string, args: string[], timeout: number, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(unavailable());
    const child = execFile(file, args, {
      cwd, shell: false, windowsHide: true, signal, timeout, maxBuffer: 1024 * 1024,
      env: { ...process.env, AGY_CLI_DISABLE_AUTO_UPDATE: 'true' },
    }, (error, stdout) => {
      if (error) reject(error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'
        ? new ProviderFetchError('unsupported_response') : unavailable());
      else resolve(stdout);
    });
    child.stdin?.end();
  });
}

export async function fetchAntigravity(signal?: AbortSignal): Promise<ProviderData> {
  const { file, identity } = await findCli(signal);
  // Avoid loading project-specific settings from the tracker's working directory.
  const cwd = await mkdtemp(path.join(tmpdir(), 'codextracker-agy-'));
  try {
    // Older versions could interpret "usage" as a prompt. Recheck after a CLI update.
    if (verifiedCli !== identity) {
      const version = (await run(file, cwd, ['--version'], 5000, signal)).match(/\b(\d+)\.(\d+)\.(\d+)\b/);
      if (!version) throw unavailable();
      const [major, minor, patch] = version.slice(1).map(Number);
      if (major < 1 || (major === 1 && (minor < 5 || (minor === 5 && patch < 22)))) throw unavailable();
      verifiedCli = identity;
    }
    const output = await run(file, cwd, ['usage', '--json'], 60000, signal);
    try { return parseAntigravity(JSON.parse(output.replace(/^\uFEFF/, ''))); }
    catch { throw new ProviderFetchError('unsupported_response'); }
  } finally {
    await rm(cwd, { recursive: true, force: true }).catch(() => {});
  }
}
