import { jest } from '@jest/globals';

/**
 * Stands in for a Prisma delegate or service method in unit tests. Prisma's
 * real signatures are too generic to restate per test, so a mock accepts any
 * arguments and returns whatever the test sets. `unknown` does not work here:
 * jest-mock then types mockResolvedValue and toHaveBeenCalledWith as `never`.
 */
// oxlint-disable-next-line typescript/no-explicit-any
export type LooseFunction = (...args: any[]) => any;

export function mockFn() {
  return jest.fn<LooseFunction>();
}
