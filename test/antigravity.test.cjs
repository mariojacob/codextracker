const test = require('node:test');
const assert = require('node:assert/strict');
const cp = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { fetchAntigravity } = require('../dist-main/main/providers/antigravity.js');

const report = JSON.stringify({ status: 'SUCCESS', command: { name: 'usage', data: {
  groups: [{ display_name: 'Gemini', buckets: [{ bucket_id: 'weekly', remaining_fraction: .5 }] }],
} } });

async function cliFixture(t, version = '1.5.22', output = report) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tracker cli test '));
  const { PATH, LOCALAPPDATA } = process.env;
  t.after(async () => {
    process.env.PATH = PATH;
    if (LOCALAPPDATA === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = LOCALAPPDATA;
    await fs.rm(root, { recursive: true, force: true });
  });
  const dir = path.join(root, 'bin');
  await fs.mkdir(dir);
  await fs.writeFile(path.join(root, 'agy.cmd'), '');
  const file = path.join(dir, process.platform === 'win32' ? 'agy.exe' : 'agy');
  await fs.writeFile(file, '');
  process.env.PATH = [root, dir].join(path.delimiter);
  process.env.LOCALAPPDATA = root;
  const calls = [];
  t.mock.method(cp, 'spawn', () => assert.fail('Unexpected process launch'));
  t.mock.method(cp, 'execFile', (executable, args, options, done) => {
    assert.equal(executable, file);
    assert.equal(options.windowsHide, true);
    assert.equal(options.shell, false);
    assert.equal(options.env.AGY_CLI_DISABLE_AUTO_UPDATE, 'true');
    assert.equal(options.maxBuffer, 1048576);
    assert.ok(options.timeout > 0 && options.timeout <= 60000);
    calls.push(args);
    return { stdin: { end: () => done(null, args[0] === '--version' ? version : output) } };
  });
  return { calls, file };
}

test('Antigravity refreshes skip wrappers, use hidden native quota commands and recheck changed binaries', async t => {
  const { calls, file } = await cliFixture(t);
  assert.equal((await fetchAntigravity()).windows[0].used_percent, 50);
  await fetchAntigravity();
  assert.deepEqual(calls, [['--version'], ['usage', '--json'], ['usage', '--json']]);
  await fs.appendFile(file, 'updated');
  await fetchAntigravity();
  assert.deepEqual(calls.slice(3), [['--version'], ['usage', '--json']]);
});

test('missing CLI and cancelled refresh never start a process or shell fallback', async t => {
  const { calls, file } = await cliFixture(t);
  await assert.rejects(fetchAntigravity(AbortSignal.abort()), { code: 'local_unavailable' });
  await fs.unlink(file);
  await assert.rejects(fetchAntigravity(), { code: 'local_unavailable' });
  assert.deepEqual(calls, []);
});

test('older Antigravity versions never receive usage as a chat prompt', async t => {
  const { calls } = await cliFixture(t, '1.5.21');
  await assert.rejects(fetchAntigravity(), { code: 'local_unavailable' });
  assert.deepEqual(calls, [['--version']]);
});

test('invalid quota output stays private and never triggers a shell fallback', async t => {
  const { calls } = await cliFixture(t, '1.6.1', 'private diagnostic');
  await assert.rejects(fetchAntigravity(), { code: 'unsupported_response', message: 'unsupported_response' });
  assert.deepEqual(calls, [['--version'], ['usage', '--json']]);
});
