// Dependency-free shared TSL expression: callers supply the typed RGB zero node.
export function absorptionExpression(lost, metres, zero) {
  return lost.max(zero).mul(metres.max(0)).negate().exp();
}
