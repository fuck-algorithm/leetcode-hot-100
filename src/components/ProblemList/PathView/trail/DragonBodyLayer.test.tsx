import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DragonBodyLayer } from './DragonBodyLayer';
import { DragonClaw } from './DragonClaw';
import { buildDorsalRibbon } from './spine';

describe('DragonBodyLayer integration', () => {
  test.each([false, true])('renders scales, continuous fin and belly plates (completed=%s)', completed => {
    const view = renderToStaticMarkup(<svg><DragonBodyLayer
      d="M 50 20 C 130 60 10 180 80 240"
      bodyWidth={30}
      segmentIndex={0}
      completed={completed}
    /></svg>);
    expect(view).toContain('dragon-fin');
    expect(view).toContain('dragon-scale');
    expect(view).toContain('dragon-belly-seg');
    expect(view).not.toMatch(/NaN|Infinity|undefined/);
  });

  test('accepts an empty path without rendering broken geometry', () => {
    expect(renderToStaticMarkup(<DragonBodyLayer d="" bodyWidth={30} segmentIndex={0} completed={false} />)).toBe('');
  });
});

// Every SVG path, including the narrow toe highlight lines, must start with moveto.
test('dragon claw paths include a valid initial move command', () => {
  const view = renderToStaticMarkup(<svg><DragonClaw x={0} y={0} dir={1} completed={false} /></svg>);
  const paths = Array.from(view.matchAll(/ d="([^"]*)"/g));
  expect(paths.length).toBeGreaterThan(20);
  paths.forEach(([, d]) => expect(d).toMatch(/^[Mm] /));
});

test('fallback fin quadratic segments contain both complete coordinate pairs', () => {
  const ribbon = buildDorsalRibbon('M 20 20 C 160 80 20 220 140 340', {
    bodyWidth: 30, step: 4, normalSide: 1,
  })!;
  for (const path of [ribbon.d, ribbon.edge]) {
    const commands = path.match(/[MLQZ][^MLQZ]*/g)!;
    commands.forEach(command => {
      const numbers = command.slice(1).trim().split(/\s+/).filter(Boolean).map(Number);
      expect(numbers.every(Number.isFinite)).toBe(true);
      expect(numbers.length).toBe(command[0] === 'Q' ? 4 : command[0] === 'Z' ? 0 : 2);
    });
  }
});
