import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

import { FIXTURES, fixture, run, tap, tempDir } from './helpers.js'

const { version } = createRequire(import.meta.url)('../package.json')

const PASSING = tap('TAP version 13', 'ok 1 a', 'ok 2 b', '1..2')
const FAILING = tap('TAP version 13', 'ok 1 a', 'not ok 2 b', '1..2')

describe('--version', () => {
  for (const flag of ['-v', '--version']) {
    it(`${flag} prints the package version`, () => {
      const { code, stdout } = run([flag])

      assert.equal(code, 0)
      assert.equal(stdout.trim(), version)
    })
  }
})

describe('arguments', () => {
  it('accepts --flag=value', t => {
    const dir = tempDir(t)

    run([`--output=${dir}`, '--name=results'], { input: PASSING })

    assert.ok(existsSync(path.join(dir, 'results.xml')))
  })

  it('accepts grouped short flags', () => {
    const { stdout } = run(['-pc', 'grouped'], { input: PASSING })

    assert.match(stdout, /\n {2}<testsuite name="grouped"/)
  })

  it('exits 1 on an unknown flag', () => {
    const { code, stderr } = run(['--outptu', 'dir'], { input: PASSING })

    assert.equal(code, 1)
    assert.match(stderr, /Tap-Junit: Unknown option '--outptu'/)
  })

  it('exits 1 when a flag is missing its value', () => {
    const { code, stderr } = run(['-o'], { input: PASSING })

    assert.equal(code, 1)
    assert.match(stderr, /Tap-Junit: Option '-o, --output <value>' argument missing/)
  })
})

describe('input', () => {
  it('reads TAP from stdin and writes XML to stdout', () => {
    const { code, stdout } = run([], { input: PASSING })

    assert.equal(code, 0)
    assert.match(stdout, /^<\?xml version="1.0"\?><testsuites tests="2"/)
  })

  it('--input reads a file relative to the working directory', () => {
    const { code, stdout } = run(['--input', 'fixtures/j-tap.tap'], { cwd: path.join(FIXTURES, '..') })

    assert.equal(code, 0)
    assert.match(stdout, /is using registered runtime dependency rxjs/)
  })

  it('-i reads a file given as an absolute path', () => {
    const { stdout } = run(['-i', path.join(FIXTURES, 'bat.txt')])

    assert.match(stdout, /simple comparison - successful/)
  })

  it('-i with a missing file exits 1 with a readable error', () => {
    const { code, stderr } = run(['-i', 'does-not-exist.tap'])

    assert.equal(code, 1)
    assert.match(stderr, /does-not-exist\.tap/)
    assert.doesNotMatch(stderr, /node:events/)
  })
})

describe('--output and --name', () => {
  it('-o writes tap.xml into the directory, creating it if needed', t => {
    const dir = path.join(tempDir(t), 'nested', 'deeper')
    const { code, stdout } = run(['-o', dir], { input: PASSING })
    const file = path.join(dir, 'tap.xml')

    assert.equal(code, 0)
    assert.ok(existsSync(file))
    assert.match(readFileSync(file, 'utf8'), /<testsuites tests="2"/)
    assert.match(stdout, /Finished! tap\.xml created at/)
  })

  it('-n without an extension gets .xml added', t => {
    const dir = tempDir(t)

    run(['-o', dir, '-n', 'results'], { input: PASSING })

    assert.ok(existsSync(path.join(dir, 'results.xml')))
  })

  it('--name keeps a custom extension', t => {
    const dir = tempDir(t)

    run(['--output', dir, '--name', 'api.xuni'], { input: PASSING })

    assert.ok(existsSync(path.join(dir, 'api.xuni')))
  })

  it('-n cannot escape the output directory', t => {
    const dir = tempDir(t)

    run(['-o', path.join(dir, 'out'), '-n', '../../evil'], { input: PASSING })

    assert.ok(existsSync(path.join(dir, 'out', 'evil.xml')))
  })

  for (const [name, file] of [
    ['', 'tap.xml'],
    ['!!!', 'tap.xml'],
    ['..', 'tap.xml'],
    ['résultats', 'résultats.xml'],
    ['测试', '测试.xml'],
    ['my results', 'myresults.xml'],
    ['report.XML', 'report.XML'],
    ['x.y"z', 'x.yz'],
    ['a.', 'a.xml']
  ]) {
    it(`-n '${name}' writes ${file}`, t => {
      const dir = tempDir(t)

      run(['-o', dir, '-n', name], { input: PASSING })

      assert.deepEqual(readdirSync(dir), [file])
    })
  }

  it('-o pointing at an existing file exits 1 with an error', t => {
    const file = path.join(tempDir(t), 'not-a-dir')

    writeFileSync(file, '')

    const { code, stderr } = run(['-o', file], { input: PASSING })

    assert.equal(code, 1)
    assert.match(stderr, /There was an error writing the output/)
  })

  it('writes the same XML to the file as to stdout', t => {
    const dir = tempDir(t)
    const { stdout } = run(['-p'], { input: fixture('tape-pass.tap') })

    run(['-p', '-o', dir], { input: fixture('tape-pass.tap') })

    assert.equal(`${readFileSync(path.join(dir, 'tap.xml'), 'utf8')}\n\n`, stdout)
  })
})

describe('naming', () => {
  it('uses default names for testsuites and testsuite', () => {
    const { stdout } = run([], { input: PASSING })

    assert.match(stdout, /<testsuites tests="2" name="Tap-Junit"/)
    assert.match(stdout, /<testsuite name="Tap-Junit-Suite"/)
  })

  it('-c sets the testsuite name', () => {
    const { stdout } = run(['-c', 'my-classname'], { input: PASSING })

    assert.match(stdout, /<testsuite name="my-classname"/)
  })

  it('-s sets the testsuites name', () => {
    const { stdout } = run(['-s', 'my-suite'], { input: PASSING })

    assert.match(stdout, /<testsuites [^>]*name="my-suite"/)
  })

  it('-s does not change the file name', t => {
    const dir = tempDir(t)

    run(['-o', dir, '-s', 'my-suite'], { input: PASSING })

    assert.match(readFileSync(path.join(dir, 'tap.xml'), 'utf8'), /<testsuites [^>]*name="my-suite"/)
  })

  it('-n only names the file, not the testsuites element', t => {
    const dir = tempDir(t)

    run(['-o', dir, '-n', 'results'], { input: PASSING })

    assert.match(readFileSync(path.join(dir, 'results.xml'), 'utf8'), /<testsuites [^>]*name="Tap-Junit"/)
  })
})

describe('exit codes', () => {
  it('exits 0 when every test passes (stdout)', () => {
    assert.equal(run([], { input: PASSING }).code, 0)
  })

  it('exits 0 when every test passes (-o)', t => {
    assert.equal(run(['-o', tempDir(t)], { input: PASSING }).code, 0)
  })

  it('exits 1 when a test fails (-o)', t => {
    const { code, stderr } = run(['-o', tempDir(t)], { input: FAILING })

    assert.equal(code, 1)
    assert.match(stderr, /some test suites failed/)
  })

  it('exits 1 when a test fails (stdout), after writing the XML', () => {
    const { code, stdout, stderr } = run([], { input: FAILING })

    assert.equal(code, 1)
    assert.match(stdout, /<\/testsuites>/)
    assert.match(stderr, /some test suites failed/)
  })

  it('exits 1 on "Bail out!" (-o)', t => {
    assert.equal(run(['-o', tempDir(t)], { input: tap('ok 1 a', 'Bail out! db down') }).code, 1)
  })

  it('exits 1 on "Bail out!" (stdout)', () => {
    assert.equal(run([], { input: tap('ok 1 a', 'Bail out! db down') }).code, 1)
  })

  it('exits 0 when only TODO tests fail', t => {
    const input = tap('ok 1 a', 'not ok 2 b # TODO later', '1..2')

    assert.equal(run(['-o', tempDir(t)], { input }).code, 0)
    assert.equal(run([], { input }).code, 0)
  })

  it('exits 1 when the TAP stream ends early (missing plan)', t => {
    assert.equal(run(['-o', tempDir(t)], { input: fixture('tape-error.tap') }).code, 1)
    assert.equal(run([], { input: fixture('tape-error.tap') }).code, 1)
  })
})
