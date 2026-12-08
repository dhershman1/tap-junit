import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'

const ROOT = path.join(import.meta.dirname, '..')
const BIN = path.join(ROOT, 'bin', 'tap-junit')
const FIXTURES = path.join(import.meta.dirname, 'fixtures')
const EXPECTED = path.join(import.meta.dirname, 'expected')

/**
 * Runs the tap-junit CLI the same way a user would
 * @param {string[]} args CLI arguments
 * @param {{ input?: string, cwd?: string }} [opts] TAP piped to stdin, working directory
 * @returns {{ code: number, stdout: string, stderr: string }}
 */
function run (args = [], { input = '', cwd = ROOT } = {}) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [BIN, ...args], {
    cwd,
    input,
    encoding: 'utf8'
  })

  return { code: status, stdout, stderr }
}

/**
 * Reads a fixture file from tests/fixtures
 * @param {string} name File name of the fixture
 * @returns {string}
 */
function fixture (name) {
  return readFileSync(path.join(FIXTURES, name), 'utf8')
}

/**
 * Builds TAP input from lines, so tests can describe small inputs inline
 * @param {...string} lines
 * @returns {string}
 */
function tap (...lines) {
  return `${lines.join('\n')}\n`
}

/**
 * Compares output against tests/expected/<name>.xml
 * Run with UPDATE_EXPECTED=1 to (re)write the expected files, then review the diff
 * @param {string} actual Output produced by the CLI
 * @param {string} name Name of the expected file (without extension)
 */
function matchesExpected (actual, name) {
  const file = path.join(EXPECTED, `${name}.xml`)

  if (process.env.UPDATE_EXPECTED) {
    mkdirSync(EXPECTED, { recursive: true })
    writeFileSync(file, actual)
    return
  }

  let expected

  try {
    expected = readFileSync(file, 'utf8')
  } catch {
    assert.fail(`Missing expected output ${path.relative(ROOT, file)}, run the tests with UPDATE_EXPECTED=1 to create it`)
  }

  assert.equal(actual, expected)
}

/**
 * Creates a temporary directory that is removed after the test finishes
 * @param {import('node:test').TestContext} t
 * @returns {string}
 */
function tempDir (t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'tap-junit-'))

  t.after(() => rmSync(dir, { recursive: true, force: true }))

  return dir
}

/**
 * Matches characters that are not allowed anywhere in an XML 1.0 document
 */
// eslint-disable-next-line no-control-regex
const INVALID_XML_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/

export {
  FIXTURES,
  INVALID_XML_CHARS,
  fixture,
  matchesExpected,
  run,
  tap,
  tempDir
}
