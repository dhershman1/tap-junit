![GitHub Actions Workflow Status](https://img.shields.io/github/actions/workflow/status/dhershman1/tap-junit/tap-junit.yml?style=flat-square)
[![npm](https://img.shields.io/npm/v/tap-junit.svg?style=flat-square)](https://www.npmjs.com/package/tap-junit)
[![Downloads](https://img.shields.io/npm/dm/tap-junit.svg?style=flat-square)](https://www.npmjs.com/package/tap-junit)
[![codecov](https://codecov.io/gh/dhershman1/tap-junit/graph/badge.svg)](https://codecov.io/gh/dhershman1/tap-junit)

# tap-junit

Silly small, silly easy junit output formatter for tap.

Pipe any [TAP](https://testanything.org/) output into tap-junit and get JUnit XML that CI tools like Jenkins, GitLab and GitHub Actions can read. It works with [tape](https://github.com/tape-testing/tape), `node --test`, [node-tap](https://node-tap.org/), [bats](https://github.com/bats-core/bats-core), Perl's `prove` and anything else that speaks TAP.

## Requirements

Node.js 22.12 or newer

## Installation

```
npm i -D tap-junit
```

## Usage

```sh
# Write the results to output/test/tap.xml
tape test/*.js | tap-junit --output output/test

# node's built in test runner
node --test --test-reporter=tap | tap-junit -o output/test -n node-tests

# Read TAP from a file instead of stdin
tap-junit -i results.tap -o output/test

# No --output prints the XML, so it can be redirected
tape tests/thing.js | tap-junit > output/thing.xml

# Name the suites, and pretty print the XML
bats --tap test/ | tap-junit -s my-project -c cli-tests -p -o output

# Several TAP outputs joined together are merged into one report
cat results/*.tap | tap-junit -o output
```

The bin can also be run directly with `./node_modules/tap-junit/bin/tap-junit`.

### Options

| Option | Description | Default |
| --- | --- | --- |
| `-o, --output <dir>` | Directory to write the XML file to, created if needed. Without it the XML is printed to stdout | |
| `-n, --name <file>` | Name of the output file. `.xml` is added if it has no extension, so `-n results` writes `results.xml` and `-n tape.xuni` writes `tape.xuni`. Only letters, numbers, `_`, `-` and `.` are kept, and directories are dropped | `tap.xml` |
| `-s, --suite <name>` | The `name` of the `<testsuites>` element | `Tap-Junit` |
| `-c, --classname <name>` | The `name` of the `<testsuite>` element | `Tap-Junit-Suite` |
| `-i, --input <file>` | Read TAP from a file instead of stdin | |
| `-p, --pretty` | Pretty print the XML | `false` |
| `-v, --version` | Print the tap-junit version | |

Unknown options, or options missing their value, print an error and exit with code `1`.

### Exit codes

tap-junit exits with code `1` when any test fails, when the TAP stream has a `Bail out!` or ends early (like a crashed test run), when there is no TAP at all, or when the input or output file can't be used. The XML is always written in full first, so CI can still pick up the report.

Failing `# TODO` tests do not fail the run, they are expected to fail.

## Output

tap-junit follows [this spec](https://github.com/junit-team/junit-framework/blob/main/platform-tests/src/test/resources/jenkins-junit.xsd) for its JUnit layout. This TAP:

```
TAP version 14
# math
ok 1 adds numbers
not ok 2 subtracts numbers
  ---
  operator: equal
  expected: 1
  actual: 2
  at: Test.<anonymous> (test/math.js:9:5)
  ...
ok 3 divides by zero # SKIP not supported yet
not ok 4 rounds numbers # TODO waiting on #12
1..4
```

with `tap-junit -p -s my-project -c math` becomes:

```xml
<?xml version="1.0"?>
<testsuites tests="4" name="my-project" failures="1" errors="0">
  <testsuite name="math" tests="4" skipped="2" failures="1" errors="0">
    <testcase name="adds numbers" id="1">
      <system-out># math
</system-out>
    </testcase>
    <testcase name="subtracts numbers" id="2">
      <failure message="subtracts numbers" type="fail">operator: equal
expected: 1
actual: 2
at: Test.&lt;anonymous&gt; (test/math.js:9:5)</failure>
      <system-out># math
</system-out>
    </testcase>
    <testcase name="divides by zero" id="3">
      <skipped message="not supported yet"/>
      <system-out># math
</system-out>
    </testcase>
    <testcase name="rounds numbers" id="4">
      <skipped message="waiting on #12"/>
      <system-out># math
</system-out>
    </testcase>
  </testsuite>
</testsuites>
```

### How TAP maps to JUnit

| TAP | JUnit |
| --- | --- |
| `ok` | `<testcase>` |
| `not ok` | `<testcase>` with a `<failure>` |
| `# SKIP reason` | `<testcase>` with `<skipped message="reason"/>` |
| failing `# TODO reason` | `<testcase>` with `<skipped message="reason"/>`, since TAP expects it to fail. A passing TODO is a normal passing `<testcase>` |
| Subtests | Flattened into the one `<testsuite>`, named by their full path like `math > nested > multiplies` |
| `Bail out! reason` | `<testcase name="Bail out!">` with `<error message="reason" type="bailout"/>` |
| A stream with no plan, or the wrong number of tests | `<testcase name="Invalid TAP stream">` with `<error message="no plan" type="tap-error"/>` |
| Input without any TAP (empty, or only other output) | `<testcase name="Invalid TAP stream">` with `<error message="no TAP input" type="tap-error"/>`, since it usually means the test runner crashed |
| `1..0 # SKIP reason` | No testcases, with `All tests skipped: reason` in the `<testsuite>`'s `<system-out>` |
| Output that is not TAP, like logging from the tests | The `<testsuite>`'s `<system-out>` |

But wait, there's more:

- **Failures**: the `message` attribute is the YAML `message`, or node's `error`, or else the test's description (in TAP that is the assertion message). The rest of the YAML diagnostics, like the stack trace, are the text of the `<failure>` element, which tools like Jenkins show as the stacktrace
- **Subtests**: a parent test is left out when it only summarises its subtests, so a failure is not counted twice. It is kept when it has an error of its own, like a failing `before` hook, or when none of its subtests failed
- **Several TAP streams**: TAP outputs joined together (like `cat a.tap b.tap`) are merged into the one `<testsuite>`. A new stream starts at a `TAP version` line, a second plan, or a test after a plan that ended the previous stream
- **prove and pg_prove**: in verbose mode, Perl's `prove` ends each file with a bare `ok` on its own line. Once a file's planned tests are done, that `ok` is kept in `<system-out>` with the rest of prove's output instead of being counted as a test
- **Broken YAML**: a YAML block that can't be parsed after a failing test is still put in its `<failure>`, as plain text
- **Valid XML**: terminal color codes and other characters that are not allowed in XML are removed

## Comments

TAP does not say which test a comment belongs to, so tap-junit follows how the common TAP producers use them:

- **Comments before a test** are put in that test's `<system-out>`. tape prints each test's name as a comment before its asserts, so the comment block carries over to every following test until the next comment block. That way every assert keeps its test name
- **Comments after a failing test without a YAML block** are that test's diagnostics, and become the text of its `<failure>`. This is how bats and Perl's `Test::More` report failures
- `# Subtest:` headers and tape's `# failed N of M tests` summary are left out

## Programmatic use

tap-junit is an ES module that exports a function. It takes the same options as the CLI (using their long names), and returns a writable stream to write TAP into:

```js
import { createReadStream } from 'node:fs'
import tapJunit from 'tap-junit'

createReadStream('results.tap')
  .pipe(tapJunit({ output: 'output/test', name: 'results', suite: 'my-project', pretty: true }))
```

It writes the XML the same way the CLI does: to the `output` directory, or to stdout without one. When tests fail, it sets `process.exitCode` to `1`.

`require('tap-junit')` also works and returns the same function.

## Docker

The `Dockerfile` builds an image that runs tap-junit, with the current directory mounted at `/io`:

```sh
docker build -t tap-junit .
docker run --rm -i -v "$PWD:/io" --user "$(id -u):$(id -g)" tap-junit -i results.tap -o output

# Or pipe TAP in, and the XML out
tape test/*.js | docker run --rm -i tap-junit > results.xml
```

- `--user` makes the output files owned by you instead of root. Rootless Podman already does this, so leave it out there
- On hosts with SELinux (like Fedora or RHEL), add `:Z` to the volume: `-v "$PWD:/io:Z"`

## Upgrading from v5

v6 has a number of breaking changes, all listed in the [changelog](changelog.md), but here are the important bits:

- Node.js 22.12 or newer is required
- tap-junit exits with code `1` on failing tests even when printing to stdout
- `-s` now names the `<testsuites>` element, and `-n` is only the file name
- Failing `# TODO` tests are reported as skipped, and subtests are included
