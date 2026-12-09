# Changelog

## v6.0.0

### BREAKING CHANGES

- Node.js 22.12 or newer is now required
- tap-junit is now an ES module
  - The CLI works the same, including running `./node_modules/tap-junit/bin/tap-junit` directly
  - `import tapJunit from 'tap-junit'` works as before
  - `require('tap-junit')` still returns the function itself on Node 22.12+ (on 22.12 itself, Node prints a one time `ExperimentalWarning`). It does not work on Node 22.0 to 22.11
  - Added an `exports` map, so only the main entry and `tap-junit/package.json` can be imported. Deep imports like `tap-junit/src/serialize.js` are no longer possible
- Command line arguments are now parsed strictly
  - Unknown flags (like a typo of `--output`) now print an error and exit with code `1` instead of being silently ignored
  - Flags that need a value (`-o`, `-n`, `-s`, `-c`, `-i`) now error if the value is missing, instead of being treated as `true`
  - Positional arguments are no longer allowed, so pass input files with `-i`/`--input`
  - `-p`/`--pretty` and `-v`/`--version` no longer accept a value
- `-n`/`--name` now only sets the output file name, and `-s`/`--suite` now sets the `<testsuites name>` (as the README always said). Previously `-s` did nothing and `-n` was also used as the suite name
  - For programmatic use, the suite name option is now `suite` instead of `name`
- Failing `# TODO` tests are now reported as `<skipped message="reason"/>` instead of `<failure>`, since TAP treats them as expected failures
- The `failures` and `skipped` attributes are now counted from the test cases that are written. Previously tap-parser's counts were used, which also counted failing TODO and SKIP tests as failures
- `<failure>` elements now follow the JUnit convention: a short `message` attribute, with the details as the element's text
  - `message` is the YAML `message`, or node:test's `error`, or else the test's description so it is never empty anymore
  - The text holds the rest of the YAML diagnostics
  - For failures without YAML (bats, `Test::More`), the text holds the diagnostic comments
- tap-junit now exits with code `1` when tests fail even when the XML is written to stdout (no `-o`)
  - This also covers a "Bail out!" and a TAP stream that ends early, with or without `-o`
  - The "Looks like some test suites failed" notice is now a single line on stderr, instead of an error with a stack trace
- Subtests are now included, flattened into the one `<testsuite>` (previously only the parent's result was kept)
  - Each subtest is named by its full path, for example `math > nested > multiplies`
  - A parent result is left out when it only summarises its subtests, so failures are not counted twice. It is kept when it has its own error (like a failing `before` hook in `node:test`) or when none of its subtests failed
  - Testcase `id`s are now the position of the test in the output (1, 2, 3...), since TAP numbers restart in every subtest
- Problems with the TAP stream itself are now reported as a testcase with an `<error>` element, so CI tools show them
  - `Bail out!` becomes `<testcase name="Bail out!"><error message="reason" type="bailout"/></testcase>`
  - A stream that ends early (no plan, usually a crashed test run) or has the wrong number of tests becomes `<testcase name="Invalid TAP stream"><error message="no plan" type="tap-error"/></testcase>`
  - `<testsuites>` and `<testsuite>` now have an `errors` attribute with the count
- Comment handling now works for TAP in general, not only tape
  - Comments after a failing test without a YAML block (how bats and Perl's `Test::More` report failures) are now that test's diagnostics, written as the text of its `<failure>` element. Previously they were lost, or attached to the next test
  - Every comment line before a test is now kept in its `system-out`
  - `# Subtest:` headers are no longer recorded as comments
- Input without any TAP (empty, or only other output) is now reported as an `Invalid TAP stream` error with the message `no TAP input`, and exits with code `1`
- For programmatic use, the returned stream is now a plain writable stream, not a tap-parser `Parser`, so it no longer emits tap-parser's events

### Fixed

- Output is now always valid XML 1.0
  - Terminal escape sequences (like ANSI colours) are removed, so `\u001b[32mgreen\u001b[0m` becomes `green`
  - Other characters that are not allowed in XML are removed, and lone surrogates are replaced with `�`
  - Previously these were written as is, which made the whole file unreadable for XML parsers
- Line breaks and tabs in attributes (like multi line failure messages) are now encoded as `&#10;`/`&#9;`, so XML parsers keep them instead of turning them into spaces
- Failure details built from YAML diagnostics now keep multi line values, so stack traces and diffs are readable in CI tools instead of being squashed onto one line
  - Nested values and lists are now indented under their key (previously only the first nested line was), and there is no trailing space after keys
- Crash when a YAML diagnostic block contained a `null` value (for example `found: null`)
- `-i`/`--input` now works with absolute paths
- A missing or unreadable `-i`/`--input` file now prints a readable error and exits with code `1`, instead of an unhandled stream error
- The `# failed N of M tests` summary comment is now ignored when either number has more than one digit, instead of being recorded as the next test's `system-out`
- Skipped tests now include their reason, as `<skipped message="reason"/>`
- Removed an unreachable code path for `operator` failures, which would have produced an invalid `<type>` element
- Verbose output from Perl's `prove` and pgTAP's `pg_prove` no longer fails. They end each file with a bare `ok`, which was counted as an extra, nameless test and made the run fail. Once a file's planned tests are done, that `ok` is now kept in `<system-out>` instead [#44](https://github.com/dhershman1/tap-junit/issues/44)
- Several TAP streams joined together (like `cat a.tap b.tap | tap-junit`) are now merged into one report. Previously everything after the first stream was silently dropped, so its failures were lost and the run could pass
- Characters that take more than one byte (accents, CJK, emoji) are no longer garbled into `�` when they are split between two chunks of input, which could happen at random in large outputs
- `-n`/`--name` now keeps letters in any language (`-n résultats` writes `résultats.xml` instead of `rsultats.xml`), and falls back to `tap.xml` when nothing usable is left
- A YAML block that can't be parsed after a failing test is now kept as plain text in its `<failure>`, instead of being dropped
- Subtest results that came before a `Bail out!` inside the subtest are no longer dropped

### Improved

- Cut the runtime dependencies from 3 to 1. A fresh install of tap-junit went from 13 packages (7.1 MB) to 6 (2.2 MB)
  - Removed `minimist` in favour of Node's built in `util.parseArgs`
  - Removed `xmlbuilder2` in favour of a small built in XML writer (`src/xml.js`). Output is byte for byte identical (the output changes in this release come from the fixes above)
- Writing the output file now uses `fs/promises` `mkdir({ recursive: true })` instead of a hand rolled recursive callback
- Output that is not TAP (like logging from the tests) is now kept in the `<testsuite>`'s `<system-out>`, instead of being dropped
- The reason of a skip all plan (`1..0 # SKIP no database`) is now kept in the `<testsuite>`'s `<system-out>`, as `All tests skipped: no database`

### Chore
- Bumped `tap-parser` to `18.3.4`
- Replaced `standard` with `eslint` + `neostandard` (flat config); linting now covers `bin/` and `tests/` too, not just `src/`
- Removed the `cross-env` and `npm-run-all` dev dependencies; scripts now call `node bin/tap-junit` directly
- CI now runs on Node 22.12.0 (the minimum supported), the latest 22.x and 24.x with current GitHub Actions, uses npm caching, and runs the test suite with coverage
- Coverage is now uploaded to [Codecov](https://codecov.io/gh/dhershman1/tap-junit) from CI (Node 24), and CI fails if coverage drops below 90%
- Added a `ci-passed` CI job that only passes when every test and lint job passed, so it can be the one required status check
- Added a `files` whitelist to `package.json` (removed `.npmignore`) so the tests, fixtures, Dockerfile and `.github` folder are no longer published to npm
- Simplified `.gitattributes` to normalize every text file to LF
- `npm audit fix` for dev dependency advisories
- Replaced the `tape` + manual CLI script runs with a real `node:test` suite that asserts on the generated XML
  - Every TAP fixture (now in `tests/fixtures`) is checked against an expected XML file in `tests/expected`
  - Added fixtures for real tape output (passing, failing, skipped, crashed mid run) and `node --test` output with nested subtests
  - Covers CLI flags, file output, and exit codes
  - Removed the `tape` dev dependency
- The `Dockerfile` now builds from the repo's source on Node 24 (Alpine), instead of installing an old published version (5.0.3) on Node 20
  - Runs `node` directly as the entrypoint, so the exit code is passed through
- Rewrote the README: an options table with defaults, exit codes, a TAP to JUnit mapping table, how comments are handled, programmatic use, Docker usage, and upgrade notes from v5

## v5.0.4

### New

- Added `.gitattributes` file

### Fixed

- Line endings in the bin file from crlf to lf

### Chore

- Dependency version bumps

## v5.0.3

### New

- Setup github actions

### Fixed

- Removed LGTM badge from README
- Remove circleci workflow

### Chore

- Dependency version bumps to next major releases
- Audit cleanup

## v5.0.2

### Fixed

- Dependency version bumps ([#42](https://github.com/dhershman1/tap-junit/pull/42))

## v5.0.1

### Added

- Language Grade

### Fixed

- Error/Failure messaging returning `undefined` becuase it was preferring todo instead of message, which might not exist. [#39](https://github.com/dhershman1/tap-junit/issues/39)


## v5.0.0

Please report any issues or serliazation that does not follow the below spec for output! Thanks!

### BREAKING CHANGES

- Changed the output generation of tap-junit to follow [this spec](https://github.com/junit-team/junit5/blob/main/platform-tests/src/test/resources/jenkins-junit.xsd) more closely
  - This means no more floating comments, they are now either in the `system-out` tag or the `message` attribute
- Changed how handling tap comments works, please see the [Comments](https://github.com/dhershman1/tap-junit#comments) section in the Readme

### Improved

- Bit of re organization of the tool
- Bumped Docker node and tap versions

### Fixed

- Broken comments on some tap outputs


## v4.2.0

### Improved

- Made the error diag more dynamic to handle different types of outputs instead of static and expecting

## v4.1.0

### New

- Added the `-c` argument which sets the `testsuite` (NOT `testsuites`) name
  - This should fix [#32](https://github.com/dhershman1/tap-junit/issues/32) for the jenkins plugin it uses

### Improved

- Tweaked the github bug report template a little to ask for the CLI use of tap-junit

### Fixed

- Removed the old `xmlbuilder` dependency, woops

## v4.0.0

### BREAKING CHANGES

- Converted from [tap-out](https://github.com/scottcorgan/tap-out) to [tap-parser](https://github.com/tapjs/tap-parser)
  - This change means that the xml generated is now "Flat" (see below)
  - This removes the error count as there isn't an event for this anymore
  - Skips are handled WAY better and more naturally with TAP
  - This should flow better with proper tap output
- If a file extension is set in the command, it will be used for the generated file, if not `.xml` will be used
- Error counter removed with new parser
- The `testcase` name no longer has test number, the test number is now provided in the `id` attribute of `testcase`

### New

- Todo support
- Added new argument support `-p` or `--pretty` use this if you want the xml output to be "pretty" (this is `false` by default)

### Improved

- Optimized performance from both parsing and serializing
- Data is built more dynamically, instead of relying on certain keys to exist
- Better JUnit formatting
- Moved from [xmlbuilder](https://github.com/oozcitak/xmlbuilder-js) to [xmlbuilder2](https://github.com/oozcitak/xmlbuilder2)

#### Flat XML

Now `<testsuits>` containes only a singular `<testsuite>` element, within that all of the `<testcase>` elements now live. Here's an example:

v3 tap-junit output:
```xml
<testsuites tests="4" name="suite-name" failures="0" errors="0">
  <testsuite tests="3" failures="0" errors="0" name="1 === 1">
    <testcase name="#1 test is equal"/>
    <testcase name="#2 test skip extra # SKIP">
      <skipped/>
    </testcase>
    <testcase name="#3 should not be equal"/>
  </testsuite>
  <testsuite tests="1" failures="0" errors="0" name="2 === 2">
    <testcase name="#4 should be equal"/>
  </testsuite>
  <testsuite tests="0" failures="0" errors="0" name="SKIP skipped test"/>
</testsuites>
```

v4 tap-junit output:
```xml
<testsuites tests="4" name="Tap-Junit" failures="2">
  <testsuite tests="4" failures="2" skipped="1">
    <testcase id="1" name="test is equal"/>
    <testcase id="2" name="test skip extra # SKIP">
      <skipped/>
    </testcase>
    <testcase id="3" name="should not be equal"/>
    <testcase id="4" name="should be equal"/>
  </testsuite>
</testsuites>
```


## v3.1.2

### Fixed

- All dependencies have been updated in hopes to address yarn issue
- Fixed linting errors on some tests

## v3.1.1

### Fixed

- Updated minimiist dependency to fix vulnerability [juanpaco](https://github.com/juanpaco)

## v3.1.0

### New
- You can now use custom extensions, just apply then to your file name in the `-n` option (#24)
  - Example: `tape test/*.js | tap-junit -o output/tests -n tape.xuni`
  - If no extension is provided `tap-junit` will default to `.xml` automatically

### Improved

- Slight tweak to the contribution and PR template mark down files

## v3.0.2

- Added two new test cases for failing tap.txt and [bats](https://github.com/sstephenson/bats) tap output.
- Fixed failing output which was causing a hard error within serialization of the output
  - This was happening mainly due to results created by the above (failing tap output & failing bats output)
  - For these types of inputs `tap-junit` will simply omit the type attribute and the stack trace from its output (since they don't technically exist anyway)
- Upped [tape](https://github.com/substack/tape) version to latest
- Swapped travis ci in favor of [circleci](https://circleci.com/)

- TODO Side note
  - I want to revisit the serializer since it is being so lightly used it may be better to just ship a simple rendering engine of our own
    - This would free up a dependency, but also give better control and possibly improved performance
  - The above would also introduce an opportunity to do major cleanup with [Kyanite](https://github.com/dhershman1/kyanite)

## v3.0.1

- Fixed Readme typo

## v3.0.0

### POSSIBLE BREAKING CHANGES

- Output changed slightly, adding attributes to the main wrapper
- Removed `fs-extra` dependency for internal `mkdirp` function
  - Please let me know if you migrate to v3.0.0 and experience any trouble right away so I can address it
  - This should still function the same but I can't plan for every situation

### New

- Added `-i, --input` option which allows you to use tap-junit as a command and specify tap input
- Added `-v, --version` option to output the version of tap-junit
- Added `-s, --suite` which sets the suite name of the testsuites wrapper

### Fixed

- root level output paths

## v2.1.0

### New

- Upon an error (in tap-junit) when either writing or if the tests are not passing we call the `exit` method instead of setting the exitCode

### Improved

- Tweaked the `.travis.yml` file for node 8, linting, and cache
- Updated all current dependencies including dev
- Removed the `through2` dependency as it was no longer needed
- Removed the `duplexer2` dependency as it is no longer needed
- Switched to just using `console.log` vs `process.stdout.write` (flip flop I know)
- Converted to using the promise chain with `fs-extra` vs callbacks

### Fixed

- If you place the extension at the end of a name it will no longer get attached (Fixed in string sanitizer)
  - Example: `tap-junit -n tap.xml` will no longer result in `tapxml.xml` but instead `tap.xml` still

## v2.0.0

### BREAKING CHANGES

- **Dropped the `.setOutput` and `.main` layout (Remove support for API Usage overall)**
- An API system is not technically supported however requiring the module will give you the source `index.js` function

### New

- Convert to use `standard` instead of `eslint` for linting
- Update all of the dependencies

### Improved

- Some bits of the flow are improved to hopefully make things easier to follow
- Slight tweaks and optimizations

## v1.2.11

- `tap-junit` will now exit with an error if an error happens in the code instead of writing anyway
- Added a test set based around bad/erroring code
- Broke apart some testing to keep things organized
- Slight tweak for code cleanup and keeping things consistent
- Brought all of the dependencies up to date

## v1.2.10

- Fix for undefined test names [@jscriptcoder](https://github.com/jscriptcoder)

## v1.2.9

- Added type and message attr. Removed nested system-out elem [@jscriptcoder](https://github.com/jscriptcoder)

## v1.2.8

- Fix initialization of new test-suite - name is not passed correctly by [@hsalokor](https://github.com/hsalokor)
- Use --name passed from command line as default test suite name by [@hsalokor](https://github.com/hsalokor)
- Add lazy initialization to case if the tested software logs before first tap line by [@hsalokor](https://github.com/hsalokor)

## v1.2.7

- Some general cleanup and better practice rules

## v1.2.6

- Relax filename sanitation to allow - and _ and report correct output filename by [@hsalokor](https://github.com/hsalokor)

## v1.2.5

- Fix corner-case with testCase initialization by [@hsalokor](https://github.com/hsalokor), thanks!

## v1.2.4

- Tweaked readme
- Removed a console that was committed by accident

## v1.2.3

- Fixed line endings for outputs
- Fixed/cleaned XML output for proper jUnit XML

## v1.2.2

- Added a small API to allow this to be used with tools like Karma and webpack
  - This was mainly for a use case I needed I will happily expand on this if it is requested

## v1.2.1

- Failures will now build out xml as well to give you more info on failures
- Outputs will stdout to the console instead of a file if `--output` is not specified

## v1.2.0

- Continued optimizations
  - Removed `plan` event listening since it was currently valueless
  - Removed `extra` event listening since it was currently valueless
  - If the tests had any failures instead of hard calling `process.exit(1)` we now properly set the exitCode
  - Better error handling (no more throws because no one is catching them duh)
  - Added a `failure` counter to eliminate valueless computing
  - Dropped `console.log` in favor of `process.stdout.write` (since `console.log` uses this anyway)
  - Now running on `Stream3` instead of `Stream2` to stay on `Stream2` use `v1.1.0` or lower
- Added the ability to name your xml output file using the `--name` or `-n` options in the command
  - Values passed into name are sanitized to avoid passing paths or other weird things
- Added a shorthand for `--output` which is `-o` (soooo original)
- Removed our `^` on module versions in case someone releases a bad version
- Made Skip regex more strict when checking if an assert or test is skipped
- Did some structure reorg
  - Moved everything into a `src` folder and added a `lint` command for the module
  - Removed the makefile because I don't actually remember why it was there to begin with

## v1.1.0

- Dropped `tap-parser` in favor of `tap-out` module
- `tap-junit` will successfully record `skipped` tests now
- `skipped` main test suites now supported (not just skipped asserts)
- Added internal counting to make things process faster
- Should now properly record `comments` from both `console.log` and `t.comment`
- Currently none of the tap parsers properly support `Skips` or `TODOs`
- Lots of performance optimizations
- Added some messages for other errors if a write fails for the output

## v1.0.3
- Removed Tape Dependency
- Swapped stuff over to github
- Readme Tweaks
