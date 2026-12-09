# Contributing

I am open to, and grateful for, any contributions made to this project.

## Commit Messages

Please write and use meaningful and helpful commit messages for your contributions and changes.

## Testing

All changes are expected to continue to pass the tests in place.

If you are adding new functionality to the library you are expected to also unit test and create appropriate testing for your additions

If you are editing existing functionality please ensure all unit tests remain passing

Tests use the built in `node:test` runner and live in `tests/*.spec.js`:

- `npm test` runs the suite, `npm run test:cov` runs it with a coverage report
- Every TAP file in `tests/fixtures` is converted and compared against the matching file in `tests/expected`
- To add a fixture, drop the TAP file into `tests/fixtures`, run `UPDATE_EXPECTED=1 npm test` to generate its expected XML, and review the generated file before committing it
- If you change the output on purpose, regenerate the expected files the same way and check the diff

## Developing

- Please stick to the [neostandard](https://github.com/neostandard/neostandard) style, `npm run lint` will check it for you
- This lib is written in modern JavaScript (ES modules) for Node.js 22.12 and newer, please use `.js` extensions on relative imports
- Make sure all current and new units tests are fully passing
- Please try to keep the flow consistent to what is already present

## Releasing

Currently the CHANGELOG is updated manually before each release. You can document your changes here, or I will document them using your provided commit messages.

Releases follow standard [semantic versioning](https://semver.org/).

I will handle publishing to npm for now after your PR is merged in
