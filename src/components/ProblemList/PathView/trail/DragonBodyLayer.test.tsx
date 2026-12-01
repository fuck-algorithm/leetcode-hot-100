import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DragonBodyLayer } from './DragonBodyLayer';

describe('DragonBodyLayer integration', () => {
  test.each([false, true])('renders scales, continuous fin and belly plates (completed=%s)', completed => {
    const html = renderToStaticMarkup(<svg><DragonBodyLayer
      d="M 50 20 C 130 60 10 180 80 240"
      bodyWidth={30}
      segmentIndex={0}
      completed={completed}
    /></svg>);
    expect(html).toContain('dragon-fin');
    expect(html).toContain('dragon-scale');
    expect(html).toContain('dragon-belly-seg');
    expect(html).not.toMatch(/NaN|Infinity|undefined/);
  });

  test('accepts an empty path without rendering broken geometry', () => {
    expect(renderToStaticMarkup(<DragonBodyLayer d="" bodyWidth={30} segmentIndex={0} completed={false} />)).toBe('');
  });
});
