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

  it('marks skipped tests with <skipped/> and their reason', () => {
    const { stdout } = run([], { input: tap('ok 1 later # SKIP not now', 'ok 2 bare # SKIP', '1..2') })

    assert.match(stdout, /<testcase name="later" id="1"><skipped message="not now"\/><\/testcase>/)
    assert.match(stdout, /<testcase name="bare" id="2"><skipped\/><\/testcase>/)
    assert.match(stdout, /skipped="2"/)
  })

  it('reports failing TODO tests as skipped, not failed', () => {
    const { stdout } = run([], { input: tap('not ok 1 later # TODO not written', 'ok 2 b', '1..2') })

    assert.doesNotMatch(stdout, /<failure/)
    assert.match(stdout, /<testcase name="later" id="1"><skipped message="not written"\/><\/testcase>/)
    assert.match(stdout, /<testsuites [^>]*failures="0"/)
    assert.match(stdout, /skipped="1"/)
  })

  it('reports passing TODO tests as passing', () => {
    const { stdout } = run([], { input: tap('ok 1 early # TODO done early', '1..1') })

    assert.match(stdout, /<testcase name="early" id="1"\/>/)
    assert.match(stdout, /skipped="0" failures="0"/)
  })

  it('only counts real failures in the failures attributes', () => {
    const { stdout } = run([], {
      input: tap('not ok 1 a', 'not ok 2 b # TODO later', 'not ok 3 c # SKIP', 'ok 4 d', '1..4')
    })

    assert.match(stdout, /<testsuites tests="4" name="Tap-Junit" failures="1">/)
    assert.match(stdout, /<testsuite name="Tap-Junit-Suite" tests="4" skipped="2" failures="1">/)
  })

  it('uses the YAML message as the failure message', () => {
    const { stdout } = run([], {
      input: tap('not ok 1 broken', '  ---', '  message: it broke', '  severity: error', '  ...', '1..1')
    })

    assert.match(stdout, /<failure message="it broke" type="error"\/>/)
  })

  it('formats the YAML diagnostics as the message when there is no message', () => {
    const { stdout, stderr } = run([], {
      input: tap('not ok 1 a', '  ---', '  found: null', '  wanted: 1', '  ...', '1..1')
    })

    assert.equal(stderr, '')
    assert.match(stdout, /<failure message="found: null&#10;wanted: 1" type="fail"\/>/)
  })

  it('encodes whitespace in attributes so parsers keep it', () => {
    const { stdout } = run([], {
      input: tap('not ok 1 a', '  ---', '  message: "line one\\n\\tline two\\r\\n"', '  ...', '1..1')
    })

    assert.match(stdout, /message="line one&#10;&#9;line two&#13;&#10;"/)
  })

  it('removes terminal colour codes', () => {
    const { stdout } = run([], { input: tap('# \u001b[1mbold\u001b[22m', 'ok 1 \u001b[32mgreen\u001b[0m', '1..1') })

    assert.doesNotMatch(stdout, INVALID_XML_CHARS)
    assert.match(stdout, /<testcase name="green" id="1"><system-out># bold\n<\/system-out>/)
  })

  it('removes other characters that are invalid in XML', () => {
    const { stdout } = run([], { input: tap('ok 1 a\u0000b\u0007c\u000Bd', '1..1') })

    assert.match(stdout, /<testcase name="abcd" id="1"\/>/)
  })

  it('attaches the comment before a test as system-out', () => {
    const { stdout } = run([], { input: tap('# group one', 'ok 1 a', '1..1') })

    assert.match(stdout, /<system-out># group one\n<\/system-out>/)
  })

  for (const summary of ['failed 1 of 2 tests', 'failed 12 of 40 tests']) {
    it(`does not record the "${summary}" summary comment`, () => {
      const { stdout } = run([], { input: tap('ok 1 a', `# ${summary}`, 'ok 2 b', '1..2') })

      assert.doesNotMatch(stdout, new RegExp(summary))
    })
  }
})

// Confirmed bugs that need a design decision first. They are marked as todo so
// they run and report, without failing the suite, until they are fixed.
describe('known bugs', () => {
  it('includes the results of subtests', { todo: 'subtests are dropped, only the parent assert is kept (output shape undecided)' }, () => {
    const { stdout } = run([], { input: fixture('node-test.tap') })

    for (const name of ['adds', 'subtracts', 'multiplies']) {
      assert.match(stdout, new RegExp(`name="${name}"`))
    }
  })

  it('reports a TAP stream that ends early (missing plan) in the XML', { todo: 'stream errors only exist in tap-parser, output shape undecided' }, () => {
    const { stdout } = run([], { input: fixture('tape-error.tap') })

    assert.match(stdout, /no plan/)
  })

  it('reports a TAP stream with the wrong number of tests in the XML', { todo: 'stream errors only exist in tap-parser, output shape undecided' }, () => {
    const { stdout } = run([], { input: tap('1..3', 'ok 1 a') })

    assert.match(stdout, /incorrect number of tests/)
  })

  it('reports "Bail out!" in the XML', { todo: 'bail out is never written, output shape undecided' }, () => {
    const { stdout } = run([], { input: tap('ok 1 a', 'Bail out! db down') })

    assert.match(stdout, /db down/)
  })
})
