import { describe, expect, it } from 'vitest';
import { nodeName, nodeNameOr } from '@lumenair/core/core/names';

const nodes = [{ id: 'a', name: 'Alpha' }];

describe('node names', () => {
  it('uses the chart name, the raw id, or a placeholder when there is no id', () => {
    expect(nodeName(nodes, 'a')).toBe('Alpha');
    expect(nodeName(nodes, 'missing')).toBe('missing');
    expect(nodeNameOr(nodes, null, 'n/a')).toBe('n/a');
    expect(nodeNameOr(nodes, 'a', 'n/a')).toBe('Alpha');
  });
});
