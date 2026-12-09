import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'

import { fixture, run, tap } from './helpers.js'

const ROOT = path.join(import.meta.dirname, '..')

const caseNames = stdout => [...stdout.matchAll(/<testcase name="([^"]*)" id="(\d+)"/g)].map(([, name, id]) => `${id}:${name}`)

describe('several TAP streams in one input (like cat a.tap b.tap)', () => {
  it('merges streams that start with a TAP version line', () => {
    const { code, stdout } = run([], {
      input: tap('TAP version 13', 'ok 1 a1', 'ok 2 a2', '1..2', 'TAP version 13', 'ok 1 b1', 'not ok 2 b2', '1..2')
    })

    assert.deepEqual(caseNames(stdout), ['1:a1', '2:a2', '3:b1', '4:b2'])
    assert.match(stdout, /<testsuites tests="4" name="Tap-Junit" failures="1" errors="0">/)
    assert.equal(code, 1)
  })

  it('merges streams with plans at the start and no TAP version (bats)', () => {
    const { stdout } = run([], { input: tap('1..2', 'ok 1 a1', 'ok 2 a2', '1..2', 'ok 1 b1', 'not ok 2 b2') })

    assert.deepEqual(caseNames(stdout), ['1:a1', '2:a2', '3:b1', '4:b2'])
    assert.match(stdout, /errors="0"/)
  })

  it('merges streams with plans at the end and no TAP version', () => {
    const { code, stdout } = run([], { input: tap('ok 1 a1', '1..1', 'ok 1 b1', '1..1') })

    assert.deepEqual(caseNames(stdout), ['1:a1', '2:b1'])
    assert.equal(code, 0)
  })

  it('merges real tape and node:test output', () => {
    const { stdout } = run([], { input: fixture('tape-pass.tap') + fixture('node-test.tap') })

    assert.deepEqual(caseNames(stdout).slice(3, 6), ['4:should be strictly equal', '5:math &gt; adds', '6:math &gt; subtracts'])
    assert.match(stdout, /<testsuites tests="9" name="Tap-Junit" failures="1" errors="0">/)
  })

  it('reports a stream that ended early without losing the streams after it', () => {
    const { code, stdout } = run([], { input: tap('TAP version 13', 'ok 1 a1', 'TAP version 13', 'ok 1 b1', '1..1') })

    assert.deepEqual(caseNames(stdout), ['1:a1', '2:b1', '3:Invalid TAP stream'])
    assert.match(stdout, /<error message="no plan" type="tap-error"\/>/)
    assert.equal(code, 1)
  })

  it('keeps reading the streams after a "Bail out!"', () => {
    const { stdout } = run([], { input: tap('TAP version 13', 'ok 1 a1', 'Bail out! db down', 'TAP version 13', 'ok 1 b1', '1..1') })

    assert.deepEqual(caseNames(stdout), ['1:a1', '2:b1', '3:Bail out!'])
  })

  it('keeps tests after a plan at the start in the same stream (a plan count mistake, not a new stream)', () => {
    const { stdout } = run([], { input: tap('1..2', 'ok 1 a', 'ok 2 b', 'ok 3 c') })

    assert.deepEqual(caseNames(stdout), ['1:a', '2:b', '3:c', '4:Invalid TAP stream'])
    assert.match(stdout, /<error message="id greater than plan end" type="tap-error"\/>/)
  })
})

// Prove (and pgTAP's pg_prove) prints each file's summary "ok" on its own line in verbose mode
describe('prove verbose output', () => {
  it('does not count the "ok" after each file as a test (issue #44)', () => {
    const { code, stdout } = run([], { input: fixture('pg-prove.tap') })

    assert.deepEqual(caseNames(stdout), ['1:slugify function test 1', '2:slugify function test 2', '3:slugify function test 3'])
    assert.match(stdout, /<testsuites tests="3" name="Tap-Junit" failures="0" errors="0">/)
    assert.equal(code, 0)
  })

  it('keeps the "ok" with the rest of prove\'s output in system-out', () => {
    const { stdout } = run([], { input: fixture('pg-prove.tap') })

    assert.match(stdout, /<system-out>t\/utils.sql .......\nok\nAll tests successful.\n/)
  })

  it('handles several files', () => {
    const { code, stdout } = run([], { input: fixture('pg-prove-multi.tap') })

    assert.deepEqual(caseNames(stdout), [
      '1:group test 1', '2:group test 2', '3:slugify function test 1', '4:slugify function test 2', '5:slugify function test 3'
    ])
    assert.match(stdout, /errors="0"/)
    assert.equal(code, 0)
  })

  it('handles files with the plan at the end (done_testing)', () => {
    const { code, stdout } = run([], { input: tap('t/a.t ..', 'ok 1 a', '1..1', 'ok', 't/b.t ..', 'ok 1 b', '1..1', 'ok') })

    assert.deepEqual(caseNames(stdout), ['1:a', '2:b'])
    assert.equal(code, 0)
  })

  it('still reports a failing file', () => {
    const { code, stdout } = run([], { input: tap('t/x.t ..', '1..2', 'ok 1 a', 'not ok 2 b', 'Failed 1/2 subtests') })

    assert.match(stdout, /<testcase name="b" id="2"><failure/)
    assert.equal(code, 1)
  })

  it('counts a bare "ok" as a test before the planned number of tests is reached', () => {
    const { stdout } = run([], { input: tap('1..3', 'ok 1 a', 'ok', 'ok 3 c') })

    assert.deepEqual(caseNames(stdout), ['1:a', '2:', '3:c'])
    assert.match(stdout, /errors="0"/)
  })

  it('counts a bare "ok" as a test when there is no plan yet', () => {
    const { stdout } = run([], { input: tap('ok 1 a', 'ok', '1..2') })

    assert.deepEqual(caseNames(stdout), ['1:a', '2:'])
  })

  it('counts an "ok" with a number or description as a test, even after the plan is complete', () => {
    for (const extra of ['ok 2', 'ok - extra']) {
      const { stdout } = run([], { input: tap('1..1', 'ok 1 a', extra) })

      assert.equal(caseNames(stdout)[1].startsWith('2:'), true)
      assert.match(stdout, /errors="1"/)
    }
  })
})

describe('input without TAP', () => {
  it('reports empty input as an error, it usually means the test runner crashed', () => {
    const { code, stdout } = run([], { input: '' })

    assert.match(stdout, /<testcase name="Invalid TAP stream" id="1"><error message="no TAP input" type="tap-error"\/><\/testcase>/)
    assert.equal(code, 1)
  })

  it('reports input with only non-TAP output as an error, and keeps that output', () => {
    const { code, stdout } = run([], { input: tap('Error: Cannot find module x', '    at load (x.js:1:1)') })

    assert.match(stdout, /<error message="no TAP input" type="tap-error"\/>/)
    assert.match(stdout, /<system-out>Error: Cannot find module x\n {4}at load \(x.js:1:1\)\n<\/system-out>/)
    assert.equal(code, 1)
  })
})

describe('output that is not TAP', () => {
  it('keeps it in the testsuite system-out', () => {
    const { stdout } = run([], { input: tap('TAP version 13', 'ok 1 a', 'connecting to db...', 'ok 2 b', '1..2') })

    assert.match(stdout, /<testcase name="b" id="2"\/><system-out>connecting to db...\n<\/system-out><\/testsuite>/)
  })

  it('puts a YAML block that could not be parsed in the failure, without its markers', () => {
    const { stdout } = run([], { input: tap('not ok 1 a', '  ---', '  bad: [unclosed', '    nested: x', '  ...', '1..1') })

    assert.match(stdout, /<failure message="a" type="fail">bad: \[unclosed\n {2}nested: x<\/failure>/)
    assert.doesNotMatch(stdout, /<system-out>/)
  })

  it('keeps a YAML block that could not be parsed after a passing test in system-out', () => {
    const { stdout } = run([], { input: tap('ok 1 a', '  ---', '  bad: [unclosed', '  ...', '1..1') })

    assert.match(stdout, /<system-out>---\n {2}bad: \[unclosed\n\.\.\.\n<\/system-out>/)
  })
})

describe('skip all plans', () => {
  it('writes the reason to the testsuite system-out', () => {
    const { code, stdout } = run([], { input: tap('1..0 # SKIP no database') })

    assert.match(stdout, /<system-out>All tests skipped: no database\n<\/system-out>/)
    assert.equal(code, 0)
  })

  it('writes a note per stream when several streams skip', () => {
    const { stdout } = run([], { input: tap('1..0 # SKIP no database', '1..0 # SKIP no network') })

    assert.match(stdout, /<system-out>All tests skipped: no database\nAll tests skipped: no network\n<\/system-out>/)
  })
})

describe('subtests and "Bail out!"', () => {
  it('keeps the subtest results that came before a "Bail out!" inside a subtest', () => {
    const { stdout } = run([], {
      input: tap('TAP version 14', '# Subtest: group', '    ok 1 - inner', '    Bail out! disk full', 'not ok 1 - group', '1..1')
    })

    assert.deepEqual(caseNames(stdout), ['1:group &gt; inner', '2:Bail out!'])
    assert.match(stdout, /<error message="disk full" type="bailout"\/>/)
  })
})

describe('reading the input in chunks', () => {
  // The programmatic API, with the input written in small pieces
  const inChunks = (input, size) => spawnSync(process.execPath, ['--input-type=module', '-e', `
    import tapJunit from './src/index.js'
    const bytes = Buffer.from(${JSON.stringify(input)})
    const stream = tapJunit({})
    for (let i = 0; i < bytes.length; i += ${size}) stream.write(bytes.subarray(i, i + ${size}))
    stream.end()
  `], { cwd: ROOT, encoding: 'utf8' }).stdout

  it('handles lines split across chunks', () => {
    const stdout = inChunks(tap('TAP version 13', 'ok 1 first', 'not ok 2 second', '1..2', 'TAP version 13', 'ok 1 third', '1..1'), 3)

    assert.deepEqual(caseNames(stdout), ['1:first', '2:second', '3:third'])
  })

  it('handles characters split across chunks', () => {
    // Each of these takes several bytes, so 1 byte chunks split every one of them
    const stdout = inChunks(tap('ok 1 测试 ✓ é 😀', '1..1'), 1)

    assert.deepEqual(caseNames(stdout), ['1:测试 ✓ é 😀'])
  })

  it('handles input without a newline at the end', () => {
    const stdout = inChunks('ok 1 a\n1..1', 4)

    assert.deepEqual(caseNames(stdout), ['1:a'])
    assert.doesNotMatch(stdout, /errors="1"/)
  })
})
