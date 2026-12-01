import { describe, expect, it } from "vitest";
import {
  aggregate,
  bucketRange,
  delta,
  formatMetricValue,
  levelFromXp,
  localDate,
  MetricInput,
  normalizeValue,
  startOfWeek,
  TagName,
} from "../shared.js";

const pts = (...nums: (number | null)[]) => nums.map((num, i) => ({ recordedAt: `2026-11-0${i + 1}T10:00:00Z`, num, text: null }));

describe("agregaciones", () => {
  it("distingue 'sin datos' (null) de cero", () => {
    expect(aggregate([], "SUM")).toBeNull();
    expect(aggregate(pts(0), "SUM")).toBe(0);
  });

  it("calcula cada agregación", () => {
    const p = pts(4, 1, 3, 2);
    expect(aggregate(p, "SUM")).toBe(10);
    expect(aggregate(p, "AVG")).toBe(2.5);
    expect(aggregate(p, "MEDIAN")).toBe(2.5);
    expect(aggregate(pts(5, 1, 3), "MEDIAN")).toBe(3);
    expect(aggregate(p, "MAX")).toBe(4);
    expect(aggregate(p, "MIN")).toBe(1);
    expect(aggregate(p, "LAST")).toBe(2);
    expect(aggregate(p, "COUNT")).toBe(4);
  });

  it("ordena por instante para LAST aunque lleguen desordenados", () => {
    const p = [
      { recordedAt: "2026-11-02T10:00:00Z", num: 9, text: null },
      { recordedAt: "2026-11-01T10:00:00Z", num: 1, text: null },
    ];
    expect(aggregate(p, "LAST")).toBe(9);
  });

  it("calcula la diferencia absoluta y porcentual", () => {
    expect(delta(150, 120)).toEqual({ abs: 30, pct: 25 });
    expect(delta(5, 0)).toEqual({ abs: 5, pct: null });
    expect(delta(null, 3)).toBeNull();
  });
});

describe("valores según el tipo", () => {
  it("normaliza y valida", () => {
    expect(normalizeValue({ valueType: "NUMBER", aggregation: "SUM" }, "7.5")).toEqual({ num: 7.5, text: null });
    expect(normalizeValue({ valueType: "BOOLEAN", aggregation: "SUM" }, false)).toEqual({ num: 0, text: null });
    expect(normalizeValue({ valueType: "TEXT", aggregation: "COUNT" }, "  hola ")).toEqual({ num: null, text: "hola" });
    expect(() => normalizeValue({ valueType: "PERCENT", aggregation: "AVG" }, 120)).toThrow(/0 a 100/);
    expect(() => normalizeValue({ valueType: "DURATION", aggregation: "SUM" }, -1)).toThrow();
    expect(() => normalizeValue({ valueType: "SCALE", aggregation: "MEDIAN", scaleMin: 1, scaleMax: 5 }, 0)).toThrow(/1 a 5/);
  });

  it("formatea con unidad", () => {
    expect(formatMetricValue({ valueType: "DURATION" }, 135)).toBe("135 min");
    expect(formatMetricValue({ valueType: "NUMBER", unit: "km" }, 5.25)).toBe("5.25 km");
    expect(formatMetricValue({ valueType: "BOOLEAN", aggregation: "AVG" }, 0.5)).toBe("50 %");
    expect(formatMetricValue({ valueType: "NUMBER" }, null)).toBe("—");
  });

  it("valida la definición de una métrica", () => {
    const base = { name: "X", description: "Para algo", valueType: "NUMBER", aggregation: "SUM", frequency: "ADHOC" };
    expect(MetricInput.safeParse(base).success).toBe(true);
    expect(MetricInput.safeParse({ ...base, periodTarget: 10 }).success).toBe(false);
    expect(MetricInput.safeParse({ ...base, valueType: "SCALE", aggregation: "MEDIAN", scaleMin: 5, scaleMax: 3 }).success).toBe(false);
    expect(TagName.parse("#Mi Etiqueta")).toBe("mi-etiqueta");
  });
});

describe("fechas locales y periodos", () => {
  it("usa la zona horaria del usuario", () => {
    const at = new Date("2026-11-30T05:30:00Z");
    expect(localDate(at, "America/Mexico_City")).toBe("2026-11-29");
    expect(localDate(at, "Europe/Madrid")).toBe("2026-11-30");
  });

  it("calcula el inicio de semana (lunes o domingo)", () => {
    expect(startOfWeek("2026-12-03", 1)).toBe("2026-11-30"); // jueves → lunes
    expect(startOfWeek("2026-12-06", 1)).toBe("2026-11-30"); // domingo → lunes anterior
    expect(startOfWeek("2026-12-06", 0)).toBe("2026-12-06"); // domingo → mismo día
  });

  it("genera rangos de periodos", () => {
    expect(bucketRange("2026-10-15", "2027-01-02", "month")).toEqual(["2026-10-01", "2026-11-01", "2026-12-01", "2027-01-01"]);
    expect(bucketRange("2026-11-29", "2026-12-01", "day")).toEqual(["2026-11-29", "2026-11-30", "2026-12-01"]);
  });
});

describe("niveles", () => {
  it("la XP sube de nivel cada 500", () => {
    expect(levelFromXp(0)).toEqual({ level: 1, inLevel: 0, span: 500, toNext: 500 });
    expect(levelFromXp(1260)).toEqual({ level: 3, inLevel: 260, span: 500, toNext: 240 });
  });
});
