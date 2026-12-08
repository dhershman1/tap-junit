const { EOL } = require('node:os')
const { element, render } = require('./xml')

function formatDiag (diag) {
  return Object.entries(diag).reduce((acc, [key, value]) => {
    if (value !== null && typeof value === 'object') {
      acc.push(`${key}: \n  ${formatDiag(value)}`)
    } else {
      acc.push(`${key}: ${String(value).replace(/\n/g, ' ')}`)
    }

    return acc
  }, []).join('\n')
}

/**
 * Gets the reason given for a SKIP or TODO directive, tap-parser gives `true` when there is none
 * @function
 * @private
 * @param {string|boolean} directive
 * @returns {string|undefined}
 */
function reason (directive) {
  return typeof directive === 'string' && directive !== '' ? directive : undefined
}

/**
 * Gathers information from the test object to build the attributes of the failure element
 * @function
 * @private
 * @param {Object} fail The failing test result
 * @returns {{ message: string, type: string }} The failure element attributes
 */
function buildFailureAttrs (fail) {
  if (!fail.diag) {
    return { message: '', type: 'fail' }
  }

  return {
    message: fail.diag.message || formatDiag(fail.diag),
    type: fail.diag.severity || 'fail'
  }
}

/**
 * Builds the testcase element for a single test result
 * A failing TODO test is expected to fail, so it is reported as skipped with its reason
 * @function
 * @private
 * @param {Object} t The test result
 * @returns {import('./xml').XmlElement}
 */
function buildTestCase (t) {
  const children = []

  if (t.skip) {
    children.push(element('skipped', { message: reason(t.skip) }))
  } else if (!t.ok && t.todo) {
    children.push(element('skipped', { message: reason(t.todo) }))
  } else if (!t.ok) {
    children.push(element('failure', buildFailureAttrs(t)))
  }

  if (t.comments) {
    children.push(element('system-out', {}, t.comments))
  }

  return element('testcase', { name: t.name, id: t.id }, children)
}

const countOf = (cases, name) => cases.filter(c => c.children.some(child => child.name === name)).length

module.exports = (testCases, { suite = 'Tap-Junit', pretty = false, classname = 'Tap-Junit-Suite' }) => {
  const cases = testCases.map(buildTestCase)
  // Count from what is written, tap-parser's fail count also includes failing TODO and SKIP tests
  const failures = countOf(cases, 'failure')
  const skipped = countOf(cases, 'skipped')

  const root = element('testsuites', { tests: cases.length, name: suite, failures }, [
    element('testsuite', {
      name: classname,
      tests: cases.length,
      skipped,
      failures
    }, cases)
  ])

  return render(root, { pretty, newline: EOL })
}
