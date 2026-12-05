import { describe, expect, it } from "vitest";
import {
  needsReapprovalNotice,
  reapprovalNotice,
  reapprovalAckKey,
} from "../reapproval";

describe("reapproval notice", () => {
  it("is shown for any quiz in or through review, once", () => {
    for (const status of ["approved", "pending", "rejected"] as const) {
      expect(needsReapprovalNotice(status, false)).toBe(true);
      expect(needsReapprovalNotice(status, true)).toBe(false);
    }
  });

  it("is never shown for a private quiz", () => {
    expect(needsReapprovalNotice("none", false)).toBe(false);
    expect(reapprovalNotice("none")).toBeNull();
  });

  it("warns a live quiz that it leaves Explore and that deletes are exempt", () => {
    const body = reapprovalNotice("approved")!.body;
    expect(body).toMatch(/hidden from Explore/);
    expect(body).toMatch(/Deleting questions doesn't need review/);
  });

  it("keys the acknowledgement by status, so approval re-arms the warning", () => {
    expect(reapprovalAckKey("q1", "pending")).not.toBe(
      reapprovalAckKey("q1", "approved"),
    );
  });
});
