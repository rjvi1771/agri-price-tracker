import { describe, it, expect } from "vitest";
import { getIstDateString } from "../../src/services/weatherClient";

describe("Weather IST Day Grouping (getIstDateString)", () => {
  // Helper to convert ISO string (UTC) to epoch seconds
  const toUtcSeconds = (isoUtc: string) => Math.floor(new Date(isoUtc).getTime() / 1000);

  describe("Midnight IST Boundary on the same UTC calendar day", () => {
    it("maps 18:29Z to the same UTC day (23:59 IST)", () => {
      const utcSeconds = toUtcSeconds("2026-10-15T18:29:59Z");
      expect(getIstDateString(utcSeconds)).toBe("2026-10-15");
    });

    it("maps 18:30Z to the NEXT calendar day (00:00 IST)", () => {
      const utcSeconds = toUtcSeconds("2026-10-15T18:30:00Z");
      expect(getIstDateString(utcSeconds)).toBe("2026-10-16");
    });
  });

  describe("Day extremes (00:00Z and 23:59Z)", () => {
    it("maps 00:00:00 UTC to 05:30 IST on the same calendar day", () => {
      const utcSeconds = toUtcSeconds("2026-06-10T00:00:00Z");
      expect(getIstDateString(utcSeconds)).toBe("2026-06-10");
    });

    it("maps 23:59:59 UTC to 05:29:59 IST on the next calendar day", () => {
      const utcSeconds = toUtcSeconds("2026-06-10T23:59:59Z");
      expect(getIstDateString(utcSeconds)).toBe("2026-06-11");
    });
  });

  describe("Month-end transitions", () => {
    it("keeps 18:29Z on the final day of January in January", () => {
      const utcSeconds = toUtcSeconds("2026-01-31T18:29:00Z");
      expect(getIstDateString(utcSeconds)).toBe("2026-01-31");
    });

    it("rolls 18:30Z on the final day of January into February 1st", () => {
      const utcSeconds = toUtcSeconds("2026-01-31T18:30:00Z");
      expect(getIstDateString(utcSeconds)).toBe("2026-02-01");
    });

    it("handles non-leap February transition (Feb 28 to Mar 01)", () => {
      const utcSeconds = toUtcSeconds("2026-02-28T18:30:00Z");
      expect(getIstDateString(utcSeconds)).toBe("2026-03-01");
    });

    it("handles leap year February transition (Feb 28 to Feb 29)", () => {
      const utcSeconds = toUtcSeconds("2024-02-28T18:30:00Z");
      expect(getIstDateString(utcSeconds)).toBe("2024-02-29");
    });
  });

  describe("Year-end transition", () => {
    it("keeps 18:29Z on Dec 31 in the same year", () => {
      const utcSeconds = toUtcSeconds("2026-12-31T18:29:59Z");
      expect(getIstDateString(utcSeconds)).toBe("2026-12-31");
    });

    it("rolls 18:30Z on Dec 31 into Jan 1 of the new year", () => {
      const utcSeconds = toUtcSeconds("2026-12-31T18:30:00Z");
      expect(getIstDateString(utcSeconds)).toBe("2027-01-01");
    });
  });
});

