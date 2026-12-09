import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import path from 'node:path'

import { run, tap } from './helpers.js'

const BIN = path.join(import.meta.dirname, '..', 'bin', 'tap-junit')

const caseNames = stdout => [...stdout.matchAll(/<testcase name="([^"]*)" id="(\d+)"/g)].map(([, name, id]) => `${id}:${name}`)

describe('unusual input that is handled', () => {
  it('reads Windows line endings (CRLF)', () => {
    const { stdout } = run([], { input: 'TAP version 13\r\nok 1 first\r\nnot ok 2 second\r\n1..2\r\n' })

    assert.deepEqual(caseNames(stdout), ['1:first', '2:second'])
    assert.doesNotMatch(stdout, /&#13;/)
  })

  it('reads input that starts with a UTF-8 byte order mark', () => {
    const { code, stdout } = run([], { input: '\uFEFFTAP version 13\nok 1 a\n1..1\n' })

    assert.deepEqual(caseNames(stdout), ['1:a'])
    assert.equal(code, 0)
  })

  it('keeps an escaped # in a test name', () => {
    const { stdout } = run([], { input: tap('ok 1 issue \\# 12 is fixed', '1..1') })

    assert.deepEqual(caseNames(stdout), ['1:issue # 12 is fixed'])
  })

  it('keeps names in any language', () => {
    const { stdout } = run([], { input: tap('ok 1 测试 ✓ é 😀', '1..1') })

    assert.deepEqual(caseNames(stdout), ['1:测试 ✓ é 😀'])
  })

  it('keeps tests without a description', () => {
    const { stdout } = run([], { input: tap('ok 1', 'ok 2 # SKIP', '1..2') })

    assert.deepEqual(caseNames(stdout), ['1:', '2:'])
  })

  it('reads TAP 14 subtests in braces', () => {
    const { stdout } = run([], {
      input: tap('TAP version 14', 'ok 1 - group {', '    ok 1 - inner a', '    not ok 2 - inner b', '    1..2', '}', '1..1')
    })

    assert.deepEqual(caseNames(stdout), ['1:group &gt; inner a', '2:group &gt; inner b'])
  })

  it('keeps tests that come out of order', () => {
    const { code, stdout } = run([], { input: tap('ok 2 b', 'ok 1 a', '1..2') })

    assert.deepEqual(caseNames(stdout), ['1:b', '2:a'])
    assert.equal(code, 0)
  })

  it('reports non-TAP output in strict mode as an error', () => {
    const { code, stdout } = run([], { input: tap('TAP version 14', 'pragma +strict', 'ok 1 a', 'this is not tap', '1..1') })

    assert.match(stdout, /<error message="Non-TAP data encountered in strict mode" type="tap-error"\/>/)
    assert.equal(code, 1)
  })

  it('handles a large number of tests', () => {
    const lines = Array.from({ length: 20000 }, (_, i) => `ok ${i + 1} test ${i + 1}`)
    const { code, stdout } = run([], { input: tap('TAP version 13', ...lines, '1..20000') })

    assert.match(stdout, /<testsuites tests="20000" name="Tap-Junit" failures="0" errors="0">/)
    assert.match(stdout, /<testcase name="test 20000" id="20000"\/>/)
    assert.equal(code, 0)
  })
})

describe('output edge cases', () => {
  it('does not crash when stdout is closed early (like piping into head)', async () => {
    const child = spawn(process.execPath, [BIN, '-p'])
    let stderr = ''

    child.stderr.on('data', chunk => { stderr += chunk })
    // Close stdout as soon as the first piece of XML arrives
    child.stdout.once('data', () => child.stdout.destroy())
    child.stdin.end(tap('TAP version 13', ...Array.from({ length: 5000 }, (_, i) => `ok ${i + 1} test ${i + 1}`), '1..5000'))

    const code = await new Promise(resolve => child.on('close', resolve))

    assert.doesNotMatch(stderr, /EPIPE|at .*\(/)
    assert.equal(code, 0)
  })
})
