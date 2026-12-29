import { test, expect } from "vitest";
import { allowedDomain, peak, permits } from "../src/domain/access";
test("domínio institucional exato", () => {
  expect(allowedDomain("a@outraescola.br", [{ domain: "escola.br" }])).toBe(
    false,
  );
  expect(allowedDomain("a@ESCOLA.br", [{ domain: "escola.br" }])).toBe(true);
});
test("permissões administrativas", () => {
  expect(
    permits({ role: "TEACHER", permissions: ["bookings.own"] }, "pessoas"),
  ).toBe(false);
  expect(
    permits(
      { role: "IT_OPERATOR", permissions: ["inventory.read"] },
      "auditoria",
    ),
  ).toBe(false);
  expect(
    permits({ role: "ADMIN", permissions: ["audit.read"] }, "auditoria"),
  ).toBe(true);
});
test("pico simultâneo exclui intervalos adjacentes", () => {
  const rows = [
    { start: 1, end: 3, quantity: 4 },
    { start: 3, end: 6, quantity: 5 },
    { start: 2, end: 5, quantity: 2 },
  ];
  expect(peak(rows, 1, 6)).toBe(7);
  expect(peak(rows, 1, 2)).toBe(4);
  expect(peak(rows, 6, 8)).toBe(0);
});
