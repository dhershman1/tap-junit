---
name: Bug report
about: Create a report to help tap-junit improve

---

**Describe the bug**
A clear and concise description of what the bug is.

**To Reproduce**
The TAP input that causes the problem, trimmed down to the smallest part that still shows it if possible:
```tap
TAP version 13
ok 1 should be equal
not ok 2 should not be equal
1..2
```

**Expected behavior**
A clear and concise description of what you expected to happen.

**Actual output**
The XML (or error) tap-junit produced, if applicable.

**Command Line Usage**
If you're able please specify the command line format you used for tap-junit for example:
```cli
tap-junit -o output -n dependencies.xml -i tests/j-tap.tap
```

**Screenshots**
If applicable, add screenshots to help explain your problem.

**Environment (please complete the following information):**
 - OS: [e.g. Ubuntu 24.04, macOS 15, Windows 11]
 - Node Version: [e.g. 22.12.0, run `node -v`]
 - tap-junit Version: [e.g. 6.0.0, run `tap-junit -v`]
 - TAP producer and version: [e.g. tape 5.9.0, node:test, node-tap, bats 1.11.0]

**Additional context**
Add any other context about the problem here.
