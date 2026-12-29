// Checks for the refund form, run on each keystroke (D-039). Each message names the fault first,
// then what to type.
export const refundReasons = ["Damaged on the way", "Wrong item sent", "Changed their mind", "Something else"] as const;
export type RefundReason = (typeof refundReasons)[number];

export interface RefundDraft {
  reason: RefundReason | "";
  note: string;
}

export function refundProblems(draft: RefundDraft): { reason?: string; note?: string } {
  const problems: { reason?: string; note?: string } = {};
  if (!draft.reason) problems.reason = "Reason needed: choose why the order is refunded.";
  if (draft.reason === "Something else" && draft.note.trim().length < 5) {
    problems.note = "Too short: say in a few words why, such as \"Arrived a week late\".";
  }
  if (draft.note.length > 200) problems.note = "Too long: at most 200 letters. Keep it to one sentence.";
  return problems;
}
