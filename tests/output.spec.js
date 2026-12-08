import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import path from 'node:path'

import { FIXTURES, INVALID_XML_CHARS, fixture, matchesExpected, run, tap } from './helpers.js'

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

  it('writes an empty testsuite when there are no tests (1..0)', () => {
    const { code, stdout } = run(['-p'], { input: tap('1..0') })

    assert.equal(code, 0)
    assert.match(stdout, /\n {2}<testsuite name="Tap-Junit-Suite" tests="0" skipped="0" failures="0" errors="0">\n {4}<system-out>All tests skipped\n<\/system-out>\n {2}<\/testsuite>\n/)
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

    assert.match(stdout, /<testsuites tests="4" name="Tap-Junit" failures="1" errors="0">/)
    assert.match(stdout, /<testsuite name="Tap-Junit-Suite" tests="4" skipped="2" failures="1" errors="0">/)
  })

  it('uses the YAML message as the failure message, with the other details as its text', () => {
    const { stdout } = run([], {
      input: tap('not ok 1 broken', '  ---', '  message: it broke', '  severity: error', '  at: file.js:3:1', '  ...', '1..1')
    })

    assert.match(stdout, /<failure message="it broke" type="error">at: file.js:3:1<\/failure>/)
  })

  it('leaves the failure text out when the message is the only detail', () => {
    const { stdout } = run([], {
      input: tap('not ok 1 broken', '  ---', '  message: it broke', '  severity: error', '  ...', '1..1')
    })

    assert.match(stdout, /<failure message="it broke" type="error"\/>/)
  })

  it('uses the node:test error as the failure message', () => {
    const { stdout } = run([], {
      input: tap('not ok 1 a', '  ---', '  error: |-', '    Expected 1', '    to be 2', '  code: ERR_ASSERTION', '  ...', '1..1')
    })

    assert.match(stdout, /<failure message="Expected 1&#10;to be 2" type="fail">code: ERR_ASSERTION<\/failure>/)
  })

  it('uses the test description as the failure message when the YAML has none (tape)', () => {
    const { stdout } = run([], {
      input: tap('not ok 1 should be equal', '  ---', '  operator: equal', '  expected: 2', '  actual: 1', '  ...', '1..1')
    })

    assert.match(stdout, /<failure message="should be equal" type="fail">operator: equal\nexpected: 2\nactual: 1<\/failure>/)
  })

  it('uses the test description as the failure message when there are no diagnostics', () => {
    const { stdout } = run([], { input: tap('not ok 1 bare', '1..1') })

    assert.match(stdout, /<failure message="bare" type="fail"\/>/)
  })

  it('does not use an empty message', () => {
    const { stdout } = run([], { input: tap('not ok 1 a', '  ---', "  message: ''", '  error: real', '  ...', '1..1') })

    assert.match(stdout, /<failure message="real" type="fail">message: <\/failure>/)
  })

  it('formats null values in the YAML diagnostics', () => {
    const { stdout, stderr } = run([], {
      input: tap('not ok 1 a', '  ---', '  found: null', '  wanted: 1', '  ...', '1..1')
    })

    assert.doesNotMatch(stderr, /TypeError/)
    assert.match(stdout, /<failure message="a" type="fail">found: null\nwanted: 1<\/failure>/)
  })

  it('keeps the lines of multi line diagnostics, like stack traces', () => {
    const { stdout } = run([], {
      input: tap(
        'not ok 1 a',
        '  ---',
        '  operator: equal',
        '  stack: |-',
        '    Error: nope',
        '        at one (a.js:1:1)',
        '',
        '        at two (b.js:2:2)',
        '  ...',
        '1..1'
      )
    })

    assert.match(stdout, />operator: equal\nstack:\n {2}Error: nope\n {6}at one \(a.js:1:1\)\n\n {6}at two \(b.js:2:2\)<\/failure>/)
  })

  it('indents nested diagnostics and lists', () => {
    const { stdout } = run([], {
      input: tap('not ok 1 a', '  ---', '  data:', '    got: 1', '    list: [x, y]', '  at: here', '  ...', '1..1')
    })

    assert.match(stdout, />data:\n {2}got: 1\n {2}list:\n {4}- x\n {4}- y\nat: here<\/failure>/)
  })

  it('encodes whitespace in attributes so parsers keep it', () => {
    const { stdout } = run([], {
      input: tap('not ok 1 a', '  ---', '  message: "line one\\n\\tline two\\r\\nline three"', '  ...', '1..1')
    })

    assert.match(stdout, /message="line one&#10;&#9;line two&#13;&#10;line three"/)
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

describe('subtests', () => {
  it('flattens subtests into testcases named by their full path', () => {
    const { stdout } = run([], { input: fixture('node-test.tap') })

    for (const name of ['math &gt; adds', 'math &gt; subtracts', 'math &gt; nested &gt; multiplies']) {
      assert.match(stdout, new RegExp(`<testcase name="${name}"`))
    }
  })

  it('numbers the flattened testcases in order', () => {
    const { stdout } = run([], { input: fixture('node-test.tap') })
    const ids = [...stdout.matchAll(/<testcase [^>]*id="(\d+)"/g)].map(([, id]) => Number(id))

    assert.deepEqual(ids, [1, 2, 3, 4, 5])
  })

  it('leaves out parents that only summarise their subtests', () => {
    const { stdout } = run([], { input: fixture('node-test.tap') })

    assert.doesNotMatch(stdout, /<testcase name="math"/)
    assert.doesNotMatch(stdout, /<testcase name="math &gt; nested"/)
    assert.match(stdout, /<testsuites tests="5" name="Tap-Junit" failures="1" errors="0">/)
  })

  it('keeps a failing parent that has its own error, like a failing hook', () => {
    const { stdout } = run([], {
      input: tap(
        '# Subtest: db',
        '    not ok 1 - reads',
        '      ---',
        "      failureType: 'cancelledByParent'",
        '      ...',
        '    1..1',
        'not ok 1 - db',
        '  ---',
        "  failureType: 'hookFailed'",
        "  error: 'connection refused'",
        '  ...',
        '1..1'
      )
    })

    assert.match(stdout, /<testcase name="db &gt; reads" id="1"><failure/)
    assert.match(stdout, /<testcase name="db" id="2"><failure message="connection refused" type="fail">failureType: hookFailed<\/failure>/)
  })

  it('keeps a failing parent when none of its subtests failed', () => {
    const { stdout } = run([], {
      input: tap('# Subtest: group', '    ok 1 - inner', '    1..2', 'not ok 1 - group', '1..1')
    })

    assert.match(stdout, /<testcase name="group &gt; inner" id="1"\/>/)
    assert.match(stdout, /<testcase name="group" id="2"><failure/)
  })

  it('does not record "# Subtest:" headers as comments', () => {
    const { stdout } = run([], { input: fixture('node-test.tap') })

    assert.doesNotMatch(stdout, /Subtest:/)
  })
})

describe('comments', () => {
  it('keeps every comment line before a test, not only the last one', () => {
    const { stdout } = run([], { input: tap('# setup', '# more setup', 'ok 1 a', '1..1') })

    assert.match(stdout, /<system-out># setup\n# more setup\n<\/system-out>/)
  })

  it('applies a comment block to the following tests until a new block (tape test names)', () => {
    const { stdout } = run([], { input: tap('# first', 'ok 1 a', 'ok 2 b', '# second', 'ok 3 c', '1..3') })

    assert.match(stdout, /name="a" id="1"><system-out># first\n/)
    assert.match(stdout, /name="b" id="2"><system-out># first\n/)
    assert.match(stdout, /name="c" id="3"><system-out># second\n/)
  })

  it('puts comments after a failing test without YAML in its failure (bats, Test::More)', () => {
    const { stdout } = run([], {
      input: tap('not ok 1 broken', '# (in test file x.bats, line 4)', "#   `false' failed", '#', 'ok 2 fine', '1..2')
    })

    assert.match(stdout, /<testcase name="broken" id="1"><failure message="broken" type="fail">\(in test file x.bats, line 4\)\n {2}`false' failed<\/failure><\/testcase>/)
    assert.match(stdout, /<testcase name="fine" id="2"\/>/)
  })

  it('does not take comments after a failing test that has YAML diagnostics (tape)', () => {
    const { stdout } = run([], {
      input: tap('# one', 'not ok 1 a', '  ---', '  message: nope', '  ...', '# two', 'ok 2 b', '1..2')
    })

    assert.match(stdout, /<failure message="nope" type="fail"\/>/)
    assert.match(stdout, /name="b" id="2"><system-out># two\n/)
  })

  it('keeps bats diagnostics with the test that failed', () => {
    const { stdout } = run([], { input: fixture('bats-1.1.0.txt') })

    assert.match(stdout, /name="assert_success - FAIL" id="2"><failure message="assert_success - FAIL" type="fail">\(from function `assert_success'[^<]*foobar: command not found/)
    assert.doesNotMatch(stdout, /<system-out>#\n/)
  })
})

describe('stream errors', () => {
  it('reports a TAP stream that ends early (missing plan) as an error testcase', () => {
    const { stdout } = run([], { input: fixture('tape-error.tap') })

    assert.match(stdout, /<testcase name="Invalid TAP stream" id="2"><error message="no plan" type="tap-error"\/><\/testcase>/)
    assert.match(stdout, /<testsuites tests="2" name="Tap-Junit" failures="0" errors="1">/)
  })

  it('reports a TAP stream with the wrong number of tests as an error testcase', () => {
    const { stdout } = run([], { input: tap('1..3', 'ok 1 a') })

    assert.match(stdout, /<error message="incorrect number of tests" type="tap-error"\/>/)
  })

  it('reports "Bail out!" as an error testcase with its reason', () => {
    const { stdout } = run([], { input: tap('ok 1 a', 'Bail out! db down') })

    assert.match(stdout, /<testcase name="Bail out!" id="2"><error message="db down" type="bailout"\/><\/testcase>/)
  })

  it('reports "Bail out!" without a reason', () => {
    const { stdout } = run([], { input: tap('ok 1 a', 'Bail out!') })

    assert.match(stdout, /<testcase name="Bail out!" id="2"><error message="" type="bailout"\/><\/testcase>/)
  })
})
