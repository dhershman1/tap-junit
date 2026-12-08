const { EOL } = require('node:os')
const { element, render } = require('./xml')

function formatDiag (diag) {
  return Object.entries(diag).reduce((acc, [key, value]) => {
    if (typeof value === 'object') {
      acc.push(`${key}: \n  ${formatDiag(value)}`)
    } else {
      acc.push(`${key}: ${String(value).replace(/\n/g, ' ')}`)
    }

    return acc
  }, []).join('\n')
}

/**
 * Gathers information from the test object to build the attributes of the failure element
 * @function
 * @private
 * @param {Object} fail The failing test result
 * @returns {{ message: string, type: string }} The failure element attributes
 */
function buildFailureAttrs (fail) {
  const failObj = {
    message: '',
    type: 'fail'
  }

  // If there is an operator then its most likely a harness test
  if (fail.operator) {
    failObj.type = fail.diag.operator
    failObj.message = `
      ---
      operator: ${fail.diag.operator}
      expected: ${fail.diag.expected}
      actual: ${fail.diag.actual}
      at: ${fail.diag.at}
      stack: ${fail.diag.stack}
      ---
      `

    return failObj
  }

  if (fail.diag) {
    if (fail.todo) {
      failObj.message = fail.todo
    } else {
      failObj.message = fail.diag.message || formatDiag(fail.diag)
    }
    failObj.type = fail.diag.severity || 'fail'
  }

  return failObj
}

module.exports = (testCases, output, { name = 'Tap-Junit', pretty = false, classname = 'Tap-Junit-Suite' }) => {
  const cases = testCases.map(t => {
    const children = []

    if (t.skip) {
      children.push(element('skipped'))
    } else if (!t.ok) {
      children.push(element('failure', buildFailureAttrs(t)))
    }

    if (t.comments) {
      children.push(element('system-out', {}, t.comments))
    }

    return element('testcase', { name: t.name, id: t.id }, children)
  })

  const root = element('testsuites', { tests: output.count, name, failures: output.fail }, [
    element('testsuite', {
      name: classname,
      tests: output.count,
      skipped: output.skip,
      failures: output.fail
    }, cases)
  ])

  return render(root, { pretty, newline: EOL })
}
