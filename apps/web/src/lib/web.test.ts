import type { MetricDTO } from "@jacr/shared";
import { describe, expect, it } from "vitest";
import { draftToValue } from "../components/MetricValueInput";
import { fmtRelative, plural } from "./format";

const metric = (valueType: MetricDTO["valueType"]) => ({ valueType }) as MetricDTO;

describe("valor del formulario de captura", () => {
  it("convierte el borrador según el tipo", () => {
    expect(draftToValue(metric("NUMBER"), "7,5")).toBe(7.5);
    expect(draftToValue(metric("NUMBER"), "")).toBeNull();
    expect(draftToValue(metric("NUMBER"), "abc")).toBeNull();
    expect(draftToValue(metric("BOOLEAN"), false)).toBe(false);
    expect(draftToValue(metric("BOOLEAN"), null)).toBeNull();
    expect(draftToValue(metric("TEXT"), "   ")).toBeNull();
    expect(draftToValue(metric("SCALE"), 4)).toBe(4);
  });
});

describe("formato", () => {
  it("muestra fechas relativas cortas", () => {
    const tz = "America/Mexico_City";
    expect(fmtRelative("2026-11-30T15:05:00Z", "2026-11-30", "2026-11-30", tz)).toBe("Hoy 09:05");
    expect(fmtRelative("2026-11-29T15:05:00Z", "2026-11-30", "2026-11-29", tz)).toBe("Ayer 09:05");
    expect(fmtRelative("2026-11-20T15:05:00Z", "2026-11-30", "2026-11-20", tz)).toMatch(/^20 nov/);
  });
  it("pluraliza", () => {
    expect(plural(1, "día", "días")).toBe("1 día");
    expect(plural(3, "día", "días")).toBe("3 días");
  });
});
