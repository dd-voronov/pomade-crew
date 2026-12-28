import { expect, it } from "vitest";

import { amountOf, amountText } from "./limits.ts";

it.each([
  ["75", 75],
  [" 12.50 ", 12.5],
  ["12,5", 12.5],
  ["$40", 40],
  ["1,000", 1000],
  ["1,250.75", 1250.75],
  ["0.01", 0.01],
])("reads %j as an amount", (typed, amount) => expect(amountOf(typed)).toBe(amount));

it.each(["", " ", "0", "0.00", "-5", "12.345", "1,00,0", "ten", "5e3", "12.", "$", "99999999", "NaN"])("takes %j for no amount", (typed) => expect(amountOf(typed)).toBeUndefined());

it("says whole dollars plainly, and cents with two digits", () => {
  expect([75, 12.5, 0.01, 1000].map(amountText)).toEqual(["75", "12.50", "0.01", "1000"]);
});
