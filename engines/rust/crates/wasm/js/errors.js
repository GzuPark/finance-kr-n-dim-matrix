// The two errors the engine throws, as classes a caller tests with
// `instanceof`, as the TypeScript engine exports them. RUST_ENGINE.md "오류".

/** Gives `error` its problems and a message of every problem's message. */
function hold(error, problems) {
  // Defined, not assigned, so an inherited `problems` setter is not called.
  Object.defineProperty(error, 'problems', { value: problems, enumerable: true, writable: true, configurable: true });
}

const messageOf = (problems) => problems.map((problem) => problem.message).join('\n');

export class DataError extends Error {
  constructor(problems) {
    super(messageOf(problems));
    this.name = 'DataError';
    hold(this, problems);
  }
}

export class QueryError extends Error {
  constructor(problems) {
    super(messageOf(problems));
    this.name = 'QueryError';
    hold(this, problems);
  }
}
