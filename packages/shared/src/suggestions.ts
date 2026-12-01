/**
 * Sugerencias iniciales. El sistema las PROPONE; nunca las crea a la fuerza (DISENO.md §3.3).
 * Cada métrica sugerida lleva escrito su propósito para evitar métricas arbitrarias.
 */
import type { MetricInput } from "./schemas.js";

export interface AreaSuggestion {
  name: string;
  attribute: string;
  icon: string;
}

export const AREA_SUGGESTIONS: AreaSuggestion[] = [
  { name: "Aprendizaje", attribute: "Intelecto", icon: "book-open" },
  { name: "Salud física", attribute: "Vigor", icon: "dumbbell" },
  { name: "Mente", attribute: "Sabiduría", icon: "brain" },
  { name: "Carrera", attribute: "Oficio", icon: "briefcase" },
  { name: "Finanzas", attribute: "Fortuna", icon: "wallet" },
  { name: "Relaciones", attribute: "Carisma", icon: "users" },
];

export interface MetricTemplate extends Omit<MetricInput, "areaId" | "direction"> {
  key: string;
  /** Nombre del área sugerida con la que encaja (si existe en tu cuenta) */
  areaName: string;
  direction: MetricInput["direction"];
}

export const METRIC_TEMPLATES: MetricTemplate[] = [
  {
    key: "sleep-hours",
    name: "Horas de sueño",
    description: "Saber si duermo lo suficiente y relacionarlo con mi energía.",
    areaName: "Salud física",
    valueType: "NUMBER",
    unit: "h",
    aggregation: "AVG",
    frequency: "DAILY",
    direction: "HIGHER_BETTER",
    periodTarget: 7.5,
  },
  {
    key: "energy",
    name: "Energía",
    description: "Detectar qué días y hábitos me dejan con más o menos energía.",
    areaName: "Mente",
    valueType: "SCALE",
    scaleMin: 1,
    scaleMax: 5,
    scaleLabels: { "1": "Muy baja", "3": "Normal", "5": "Muy alta" },
    aggregation: "MEDIAN",
    frequency: "DAILY",
    direction: "HIGHER_BETTER",
  },
  {
    key: "reading-minutes",
    name: "Minutos de lectura",
    description: "Ver si mantengo el hábito de leer cada semana.",
    areaName: "Aprendizaje",
    valueType: "DURATION",
    aggregation: "SUM",
    frequency: "WEEKLY",
    direction: "HIGHER_BETTER",
    periodTarget: 150,
  },
  {
    key: "deep-work",
    name: "Trabajo profundo",
    description: "Medir cuánto tiempo de concentración real le dedico a lo importante.",
    areaName: "Carrera",
    valueType: "DURATION",
    aggregation: "SUM",
    frequency: "WEEKLY",
    direction: "HIGHER_BETTER",
    periodTarget: 600,
  },
  {
    key: "weight",
    name: "Peso corporal",
    description: "Seguir la tendencia de mi peso, no el número de un día.",
    areaName: "Salud física",
    valueType: "NUMBER",
    unit: "kg",
    aggregation: "AVG",
    frequency: "WEEKLY",
    direction: "NEUTRAL",
  },
  {
    key: "savings",
    name: "Ahorro",
    description: "Saber cuánto consigo apartar cada mes.",
    areaName: "Finanzas",
    valueType: "NUMBER",
    unit: "$",
    aggregation: "SUM",
    frequency: "MONTHLY",
    direction: "HIGHER_BETTER",
  },
];
