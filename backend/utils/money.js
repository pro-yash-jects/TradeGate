/**
 * Financial rounding helpers to prevent IEEE-754 floating-point drift.
 */

export const INITIAL_PAPER_CAPITAL = 100000;

export function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function round4(value) {
  return Math.round((Number(value) + Number.EPSILON) * 10000) / 10000;
}

export function formatUsd(value) {
  return `$${round2(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
