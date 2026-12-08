import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEDUCTION_KINDS,
  emptySalaryForm,
  formFromRecord,
  grossSatang,
  isSalary,
  legsFromForm,
  netSatang,
  paySegments,
  salaryError,
} from "../../src/lib/salary.ts";

const payslip = {
  kind: "income",
  amountSatang: 4465000,
  legs: [
    { kind: "tax-withheld", categoryId: null, label: null, amountSatang: 210000 },
    { kind: "social-security", categoryId: null, label: null, amountSatang: 75000 },
    { kind: "provident-fund", categoryId: null, label: null, amountSatang: 250000 },
    { kind: "other-deduction", categoryId: null, label: "Union", amountSatang: 30000 },
  ],
};

test("a record is a salary when it is income with only deduction legs", () => {
  assert.deepEqual(DEDUCTION_KINDS, ["tax-withheld", "social-security", "provident-fund", "other-deduction"]);
  assert.equal(isSalary(payslip), true);
  assert.equal(isSalary({ kind: "income", amountSatang: 100, legs: [] }), false);
  assert.equal(isSalary({ kind: "income", amountSatang: 100 }), false);
  assert.equal(isSalary({ kind: "spending", amountSatang: 100, legs: payslip.legs }), false);
  assert.equal(
    isSalary({ kind: "income", amountSatang: 100, legs: [{ kind: "category", amountSatang: 10 }] }),
    false,
  );
});

test("the gross pay is the net pay plus every deduction", () => {
  assert.equal(grossSatang(payslip), 5030000);
  assert.equal(grossSatang({ kind: "income", amountSatang: 100 }), 100);
});

test("a form comes from a record and carries its deductions and labels", () => {
  const form = formFromRecord(payslip);
  assert.deepEqual(form, {
    grossSatang: 5030000,
    tax: 210000,
    social: 75000,
    provident: 250000,
    others: [{ label: "Union", satang: 30000 }],
  });
  assert.equal(netSatang(form), 4465000);
});

test("the net pay is the gross pay less the deductions", () => {
  const form = { ...emptySalaryForm(), grossSatang: 5000000, tax: 210000, social: 75000, provident: 250000 };
  assert.equal(netSatang(form), 4465000);
  assert.equal(netSatang(emptySalaryForm()), 0);
});

test("legs come out in payslip order, with zero amounts dropped and labels trimmed", () => {
  const form = {
    grossSatang: 5000000,
    tax: 0,
    social: 75000,
    provident: 250000,
    others: [
      { label: "  Gym  ", satang: 20000 },
      { label: "   ", satang: 0 },
      { label: "", satang: 10000 },
    ],
  };
  assert.deepEqual(
    legsFromForm(form).map((leg) => [leg.kind, leg.label, leg.amountSatang]),
    [
      ["social-security", null, 75000],
      ["provident-fund", null, 250000],
      ["other-deduction", "Gym", 20000],
      ["other-deduction", null, 10000],
    ],
  );
});

test("a salary with no gross pay, or deductions that reach it, says why it cannot save", () => {
  assert.equal(salaryError(emptySalaryForm()), "noGross");
  assert.equal(salaryError({ ...emptySalaryForm(), grossSatang: 1000, tax: 1000 }), "deductionsTooBig");
  assert.equal(salaryError({ ...emptySalaryForm(), grossSatang: 1000, tax: 1500 }), "deductionsTooBig");
  assert.equal(salaryError({ ...emptySalaryForm(), grossSatang: 1000, tax: 999 }), null);
});

test("the pay bar is the net pay then each deduction, as fractions that sum to one", () => {
  const form = formFromRecord(payslip);
  const segments = paySegments(form);
  assert.deepEqual(
    segments.map((segment) => segment.kind),
    ["net", "tax-withheld", "social-security", "provident-fund", "other-deduction"],
  );
  const total = segments.reduce((sum, segment) => sum + segment.fraction, 0);
  assert.ok(Math.abs(total - 1) < 1e-9, `fractions sum to ${total}`);
  assert.ok(Math.abs(segments[0].fraction - 4465000 / 5030000) < 1e-12);
});

test("a bar drops zero deductions, and has no bar while the deductions reach the gross", () => {
  const form = { ...emptySalaryForm(), grossSatang: 1000, tax: 100 };
  assert.deepEqual(
    paySegments(form).map((segment) => [segment.kind, segment.satang]),
    [
      ["net", 900],
      ["tax-withheld", 100],
    ],
  );
  assert.deepEqual(paySegments(emptySalaryForm()), []);
  assert.deepEqual(paySegments({ ...emptySalaryForm(), grossSatang: 1000, tax: 1000 }), []);
});
