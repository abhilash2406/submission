/**
 * Deeply compares JSON-compatible values regardless of object key ordering (JSONB safe).
 * @param {unknown} left
 * @param {unknown} right
 * @returns {boolean}
 */
export const isJsonDeepEqual = (left, right) => {
  if (Object.is(left, right)) {
    return true;
  }

  if (left === null || right === null || typeof left !== typeof right) {
    return false;
  }

  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
      return false;
    }
    return left.every((item, index) => isJsonDeepEqual(item, right[index]));
  }

  if (typeof left === 'object') {
    const leftKeys = Object.keys(left);
    const rightKeys = Object.keys(right);
    if (leftKeys.length !== rightKeys.length) {
      return false;
    }
    return leftKeys.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(right, key) &&
        isJsonDeepEqual(left[key], right[key])
    );
  }

  return false;
};
