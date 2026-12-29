import { expect, it } from "vitest";

import { amountOf, amountText, countOf, isChoosableCrewmates, isCrewmates } from "./limits.ts";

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

it.each([
  ["1", 1],
  [" 7 ", 7],
  ["012", 12],
  ["999", 999],
])("reads %j as a number of agents", (typed, count) => expect(countOf(typed)).toBe(count));

it.each(["", " ", "0", "00", "-1", "+3", "1.5", "2.0", "1,5", "1 0", "5e3", "0x5", "ten", "1000", "Infinity"])("takes %j for no number of agents", (typed) => expect(countOf(typed)).toBeUndefined());

it("lets a file say more agents than can be chosen", () => {
  expect([999, 1000].map(isChoosableCrewmates)).toEqual([true, false]);
  expect([1000, 1.5, 0].map(isCrewmates)).toEqual([true, false, false]);
});
