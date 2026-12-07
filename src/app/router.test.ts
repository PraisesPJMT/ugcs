import { parseRoute } from './router';

describe('parseRoute', () => {
  it.each([
    ['', { kind: 'main', section: 'operate' }],
    ['#/', { kind: 'main', section: 'operate' }],
    ['#/plan', { kind: 'main', section: 'plan' }],
    ['#/plan/library', { kind: 'main', section: 'plan', sub: 'library' }],
    ['#/payload', { kind: 'payload' }],
    ['#/video/eo%201', { kind: 'video', feedId: 'eo 1' }],
    ['#/kitchen-sink', { kind: 'kitchen-sink' }],
  ])('%s', (hash, expected) => {
    expect(parseRoute(hash)).toEqual(expected);
  });
});
