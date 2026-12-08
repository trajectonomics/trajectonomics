// A salary is one income record whose legs are its deductions (ADR 0022). The record's amount
// is the net pay; the gross pay is the net pay plus the deductions. This module is the pure
// arithmetic the Salary form and the Home badge share.
import type { DeductionKind, RecordItem, RecordLeg } from "./types";

/** The four kinds a salary leg can have, in payslip order. */
export const DEDUCTION_KINDS: readonly DeductionKind[] = [
  "tax-withheld",
  "social-security",
  "provident-fund",
  "other-deduction",
];

/** The net pay's segment colour; the deductions take muted colours, each paired with a word. */
export const NET_COLOR = "#10b981";
/** Each deduction's segment colour, always shown beside its word. */
export const DEDUCTION_COLOR: Record<DeductionKind, string> = {
  "tax-withheld": "#b45309",
  "social-security": "#64748b",
  "provident-fund": "#8b7e74",
  "other-deduction": "#a8a29e",
};

/** At most 20 legs (ADR 0022): tax, social security and provident fund leave 17 others. */
export const MAX_OTHER_DEDUCTIONS = 17;

/** What the Salary form edits: the gross pay and each deduction, in satang. */
export interface SalaryForm {
  grossSatang: number;
  tax: number;
  social: number;
  provident: number;
  others: { label: string; satang: number }[];
}

/** One segment of the pay bar: the net pay or one deduction, as a share of the gross. */
export interface PaySegment {
  kind: "net" | DeductionKind;
  satang: number;
  fraction: number;
}

/** An income record whose legs are all deductions (ADR 0022 decision 4). */
export function isSalary(record: Pick<RecordItem, "kind" | "legs">): boolean {
  const legs = record.legs ?? [];
  return (
    record.kind === "income" &&
    legs.length > 0 &&
    legs.every((leg) => leg.kind !== "category" && DEDUCTION_KINDS.includes(leg.kind))
  );
}

/** The gross pay: the net pay (the record's amount) plus its deductions. */
export function grossSatang(record: Pick<RecordItem, "amountSatang" | "legs">): number {
  return record.amountSatang + (record.legs ?? []).reduce((sum, leg) => sum + leg.amountSatang, 0);
}

/** A form with no gross pay and no deductions. */
export function emptySalaryForm(): SalaryForm {
  return { grossSatang: 0, tax: 0, social: 0, provident: 0, others: [] };
}

/** The Salary form's values for a saved salary. */
export function formFromRecord(record: RecordItem): SalaryForm {
  const legs = record.legs ?? [];
  const amountOf = (kind: DeductionKind) =>
    legs.filter((leg) => leg.kind === kind).reduce((sum, leg) => sum + leg.amountSatang, 0);
  return {
    grossSatang: grossSatang(record),
    tax: amountOf("tax-withheld"),
    social: amountOf("social-security"),
    provident: amountOf("provident-fund"),
    others: legs
      .filter((leg) => leg.kind === "other-deduction")
      .map((leg) => ({ label: leg.label ?? "", satang: leg.amountSatang })),
  };
}

/** The net pay: the gross pay minus every deduction. */
export function netSatang(form: SalaryForm): number {
  return (
    form.grossSatang -
    form.tax -
    form.social -
    form.provident -
    form.others.reduce((sum, other) => sum + other.satang, 0)
  );
}

/** The deductions as legs, in payslip order, with zero amounts and empty labels dropped. */
export function legsFromForm(form: SalaryForm): RecordLeg[] {
  const legs: RecordLeg[] = [];
  const fixed: [DeductionKind, number][] = [
    ["tax-withheld", form.tax],
    ["social-security", form.social],
    ["provident-fund", form.provident],
  ];
  for (const [kind, satang] of fixed) {
    if (satang > 0) legs.push({ kind, categoryId: null, label: null, amountSatang: satang });
  }
  for (const other of form.others) {
    if (other.satang > 0) {
      legs.push({
        kind: "other-deduction",
        categoryId: null,
        label: other.label.trim() || null,
        amountSatang: other.satang,
      });
    }
  }
  return legs;
}

/** Why the form cannot be saved yet, or null when it can. */
export function salaryError(form: SalaryForm): "noGross" | "deductionsTooBig" | null {
  if (form.grossSatang <= 0) return "noGross";
  if (netSatang(form) <= 0) return "deductionsTooBig";
  return null;
}

/** The gross pay as one bar: the net pay first, then each deduction, as fractions of the gross. */
export function paySegments(form: SalaryForm): PaySegment[] {
  if (salaryError(form) !== null) return [];
  const parts: { kind: "net" | DeductionKind; satang: number }[] = [
    { kind: "net", satang: netSatang(form) },
    { kind: "tax-withheld", satang: form.tax },
    { kind: "social-security", satang: form.social },
    { kind: "provident-fund", satang: form.provident },
    ...form.others.map((other) => ({ kind: "other-deduction" as const, satang: other.satang })),
  ];
  return parts
    .filter((part) => part.satang > 0)
    .map((part) => ({ ...part, fraction: part.satang / form.grossSatang }));
}
