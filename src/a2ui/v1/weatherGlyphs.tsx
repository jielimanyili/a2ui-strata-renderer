import type { ReactNode } from "react";

// Weather glyphs — SF-Symbol-style line icons (stroke = currentColor) plus the
// shared condition/metric enums used by the catalog (code + JSON schema).

export const CONDITION_VALUES = [
  "Clear",
  "Mostly clear",
  "Partly cloudy",
  "Overcast",
  "Fog",
  "Drizzle",
  "Rain",
  "Snow",
  "Rain showers",
  "Thunderstorm",
] as const;
export type Condition = (typeof CONDITION_VALUES)[number];

export const METRIC_ICON_VALUES = ["feelsLike", "humidity", "wind", "precipitation"] as const;
export type MetricIcon = (typeof METRIC_ICON_VALUES)[number];

export function conditionClass(condition: string): string {
  return `strata-weather--${condition.toLowerCase().replace(/\s+/g, "-")}`;
}

export function titleCase(s: string): string {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

type GlyphProps = { size?: number };

const strokeProps = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

function Svg({ size = 24, children }: GlyphProps & { children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" {...strokeProps}>
      {children}
    </svg>
  );
}

const CLOUD =
  "M7.5 17.5a4.5 4.5 0 1 1 .87-8.92A5.5 5.5 0 0 1 18.6 10a3.75 3.75 0 0 1-.6 7.5H7.5Z";

function SunGlyph({ size = 24 }: GlyphProps) {
  return (
    <Svg size={size}>
      <circle cx="12" cy="12" r="4.2" />
      <path d="M12 2.8v2.2M12 19v2.2M2.8 12H5M19 12h2.2M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6" />
    </Svg>
  );
}

function CloudGlyph({ size = 24 }: GlyphProps) {
  return (
    <Svg size={size}>
      <path d={CLOUD} />
    </Svg>
  );
}

function PartlyCloudyGlyph({ size = 24 }: GlyphProps) {
  return (
    <Svg size={size}>
      <circle cx="16.4" cy="5.6" r="2.6" />
      <path d="M16.4 2.1v.8M16.4 8.3v.8M12.9 5.6h.8M19.1 5.6h.8M14 3.2l.6.6M18.2 8l.6.6M18.8 3.2l-.6.6M14.6 8l-.6.6" />
      <path d={CLOUD} />
    </Svg>
  );
}

function FogGlyph({ size = 24 }: GlyphProps) {
  return (
    <Svg size={size}>
      <path d="M8.5 8.5a3 3 0 0 1 3.2-3.3A3.8 3.8 0 0 1 17.5 6a2.5 2.5 0 0 1-.3 5H8.5Z" />
      <path d="M4 13.5h16M6.5 16.5h13" />
    </Svg>
  );
}

function RainGlyph({ size = 24 }: GlyphProps) {
  return (
    <Svg size={size}>
      <path d={CLOUD} />
      <path d="M8.5 19.5l-1.1 2.1M12.5 19.5l-1.1 2.1M16.5 19.5l-1.1 2.1" />
    </Svg>
  );
}

function DrizzleGlyph({ size = 24 }: GlyphProps) {
  return (
    <Svg size={size}>
      <path d={CLOUD} />
      <path d="M9 19.8h.01M12.5 19.8h.01M16 19.8h.01" />
    </Svg>
  );
}

function SnowGlyph({ size = 24 }: GlyphProps) {
  return (
    <Svg size={size}>
      <path d={CLOUD} />
      <path d="M9 18.8v2.6M7.7 20.1h2.6M12.5 18.8v2.6M11.2 20.1h2.6M16 18.8v2.6M14.7 20.1h2.6" />
    </Svg>
  );
}

function ThunderGlyph({ size = 24 }: GlyphProps) {
  return (
    <Svg size={size}>
      <path d={CLOUD} />
      <path d="M13.2 15.5 10.8 19h1.9l-1.2 3 3.7-4.5h-1.9l1.5-2Z" fill="currentColor" stroke="none" />
    </Svg>
  );
}

function ThermometerGlyph({ size = 24 }: GlyphProps) {
  return (
    <Svg size={size}>
      <path d="M10 13.5V5a2 2 0 1 1 4 0v8.5a4 4 0 1 1-4 0Z" />
      <path d="M12 8v5" />
    </Svg>
  );
}

function DropletGlyph({ size = 24 }: GlyphProps) {
  return (
    <Svg size={size}>
      <path d="M12 3.5c3.6 4.1 6 6.9 6 9.6a6 6 0 1 1-12 0c0-2.7 2.4-5.5 6-9.6Z" />
    </Svg>
  );
}

function WindGlyph({ size = 24 }: GlyphProps) {
  return (
    <Svg size={size}>
      <path d="M3 8h9.5a2.8 2.8 0 1 0-2.8-2.8M3 12h14a2.6 2.6 0 1 1-2.6 2.6M3 16h8a2.2 2.2 0 1 1-2.2 2.2" />
    </Svg>
  );
}

function UmbrellaGlyph({ size = 24 }: GlyphProps) {
  return (
    <Svg size={size}>
      <path d="M12 4a7.5 7.5 0 0 1 7.5 7.5h-15A7.5 7.5 0 0 1 12 4Z" />
      <path d="M12 11.5v4a2.5 2.5 0 0 0 5 0" />
    </Svg>
  );
}

export function conditionGlyph(condition: string, size = 26) {
  switch (condition) {
    case "Clear":
    case "Mostly clear":
      return <SunGlyph size={size} />;
    case "Partly cloudy":
      return <PartlyCloudyGlyph size={size} />;
    case "Overcast":
      return <CloudGlyph size={size} />;
    case "Fog":
      return <FogGlyph size={size} />;
    case "Drizzle":
      return <DrizzleGlyph size={size} />;
    case "Rain":
    case "Rain showers":
      return <RainGlyph size={size} />;
    case "Snow":
      return <SnowGlyph size={size} />;
    case "Thunderstorm":
      return <ThunderGlyph size={size} />;
    default:
      return <CloudGlyph size={size} />;
  }
}

export function metricGlyph(icon: string, size = 16) {
  switch (icon) {
    case "feelsLike":
      return <ThermometerGlyph size={size} />;
    case "humidity":
      return <DropletGlyph size={size} />;
    case "wind":
      return <WindGlyph size={size} />;
    case "precipitation":
      return <UmbrellaGlyph size={size} />;
    default:
      return null;
  }
}

export function pinGlyph(size = 16) {
  return (
    <Svg size={size}>
      <path d="M12 21s7-5.1 7-11a7 7 0 1 0-14 0c0 5.9 7 11 7 11Z" />
      <circle cx="12" cy="10" r="2.6" />
    </Svg>
  );
}
