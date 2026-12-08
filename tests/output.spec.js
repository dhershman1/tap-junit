const { describe, it } = require('node:test')
const assert = require('node:assert/strict')
const { readdirSync } = require('node:fs')
const path = require('node:path')

const { FIXTURES, INVALID_XML_CHARS, fixture, matchesExpected, run, tap } = require('./helpers')

describe('fixtures', () => {
  for (const file of readdirSync(FIXTURES)) {
    const name = path.parse(file).name

    it(`${file} matches tests/expected/${name}.xml`, () => {
      const { stdout } = run(['-p'], { input: fixture(file) })

      matchesExpected(stdout, name)
    })
  }
})

describe('output', () => {
  it('is compact by default', () => {
    const { stdout } = run([], { input: tap('ok 1 a', 'not ok 2 b', 'ok 3 c # SKIP', '1..3') })

    assert.equal(stdout.trim().split('\n').length, 1)
  })

  it('writes an empty testsuite when there are no tests', () => {
    const { stdout } = run(['-p'], { input: tap('1..0') })

    assert.match(stdout, /\n {2}<testsuite name="Tap-Junit-Suite" tests="0" skipped="0" failures="0"\/>\n/)
  })

  it('escapes XML special characters', () => {
    const { stdout } = run([], { input: tap('ok 1 a & b < c > d "e" \'f\'', '1..1') })

    assert.match(stdout, /name="a &amp; b &lt; c &gt; d &quot;e&quot; 'f'"/)
  })

  it('marks skipped tests with <skipped/>', () => {
    const { stdout } = run([], { input: tap('ok 1 later # SKIP not now', '1..1') })

    assert.match(stdout, /<testcase name="later" id="1"><skipped\/><\/testcase>/)
    assert.match(stdout, /skipped="1"/)
  })

  it('uses the YAML message as the failure message', () => {
    const { stdout } = run([], {
      input: tap('not ok 1 broken', '  ---', '  message: it broke', '  severity: error', '  ...', '1..1')
    })

    assert.match(stdout, /<failure message="it broke" type="error"\/>/)
  })

  it('attaches the comment before a test as system-out', () => {
    const { stdout } = run([], { input: tap('# group one', 'ok 1 a', '1..1') })

    assert.match(stdout, /<system-out># group one\n<\/system-out>/)
  })

  it('does not record the "failed N of M tests" summary comment', () => {
    const { stdout } = run([], { input: tap('ok 1 a', '# failed 1 of 2 tests', 'ok 2 b', '1..2') })

    assert.doesNotMatch(stdout, /failed 1 of 2 tests/)
  })
})

// Each of these is a confirmed bug. They are marked as todo so they run and
// report, without failing the suite, until they are fixed in step 4/5.
describe('known bugs', () => {
  it('does not crash on null values in YAML diagnostics', { todo: 'formatDiag treats null as an object' }, () => {
    const { stdout, stderr } = run([], {
      input: tap('not ok 1 a', '  ---', '  found: null', '  wanted: 1', '  ...', '1..1')
    })

    assert.doesNotMatch(stderr, /TypeError/)
    assert.match(stdout, /found: null/)
  })

  it('strips characters that are invalid in XML (ANSI colours)', { todo: 'control characters are written as-is' }, () => {
    const { stdout } = run([], { input: tap('ok 1 \u001b[32mgreen\u001b[0m', '1..1') })

    assert.doesNotMatch(stdout, INVALID_XML_CHARS)
    assert.match(stdout, /green/)
  })

  it('does not record a multi-digit "failed N of M tests" comment', { todo: 'regex only matches single digit failures' }, () => {
    const { stdout } = run([], { input: tap('ok 1 a', '# failed 12 of 40 tests', 'ok 2 b', '1..2') })

    assert.doesNotMatch(stdout, /failed 12 of 40 tests/)
  })

  it('does not report failing TODO tests as failures', { todo: 'TODO tests are reported as <failure>' }, () => {
    const { stdout } = run([], { input: tap('not ok 1 later # TODO not written', 'ok 2 b', '1..2') })

    assert.doesNotMatch(stdout, /<failure/)
    assert.match(stdout, /<testsuites [^>]*failures="0"/)
  })

  it('includes the results of subtests', { todo: 'subtests are dropped, only the parent assert is kept (output shape undecided)' }, () => {
    const { stdout } = run([], { input: fixture('node-test.tap') })

    for (const name of ['adds', 'subtracts', 'multiplies']) {
      assert.match(stdout, new RegExp(`name="${name}"`))
    }
  })
})
