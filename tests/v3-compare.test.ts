// findDifference: A (memory) and B (database) responses count as the same within 1.5e-4.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { findDifference } from '@/lib/v3-compare';

describe('v3 응답 비교', () => {
  it('상대오차 1.5e-4 안의 숫자는 같다', () => {
    assert.equal(findDifference({ a: [1, 2.00001] }, { a: [1, 2.0002] }), null);
    assert.equal(findDifference(0, 1e-12), null);
  });

  it('넘으면 처음 다른 곳을 알려 준다', () => {
    assert.equal(findDifference({ a: [1, 2] }, { a: [1, 2.01] }), '$.a[1]: 2 ≠ 2.01');
    assert.equal(findDifference({ a: 1 }, { b: 1 }), '$.a: 한쪽에만 있음');
    assert.equal(findDifference([1], [1, 2]), '$: 길이 1 ≠ 2');
    assert.equal(findDifference({ s: '숲' }, { s: '굴' }), '$.s: "숲" ≠ "굴"');
  });
});
