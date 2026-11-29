import { z } from "zod";
import type { ReactNode } from "react";
import { Catalog } from "@a2ui/web_core";
import { CommonSchemas } from "@a2ui/web_core/v1_0";
import { createComponentImplementation } from "@a2ui/react";
import { Badge, Button, Card, CardDescription, CardTitle } from "@jieli/strata-ui";
import { CONDITION_VALUES, METRIC_ICON_VALUES, conditionClass, conditionGlyph, metricGlyph, pinGlyph, titleCase } from "./weatherGlyphs";

/**
 * The Strata design system as an A2UI v1.0 catalog, defined in code so the
 * renderer can both validate and render. The agent side (`catalog.json` at the
 * repo root) is the JSON-Schema mirror of this — component names, props and the
 * catalog id must stay in lockstep.
 *
 * Component schemas are props-only: the `component`/`id` envelope is added by
 * the MessageProcessor, and `createComponentImplementation`'s generic binder
 * resolves DynamicString → string, Action → () => void, ChildList → (id)[].
 */
export const CATALOG_ID =
  "https://jielimanyili.github.io/a2ui-strata-renderer/catalog.json";
const VERSION = "1.0";

// ---- Component APIs (Zod) ------------------------------------------------

const TextApi = {
  name: "Text",
  schema: z.object({ text: CommonSchemas.DynamicString }).strict(),
};

const HeadingApi = {
  name: "Heading",
  schema: z.object({ text: CommonSchemas.DynamicString }).strict(),
};

const CardTitleApi = {
  name: "CardTitle",
  schema: z.object({ text: CommonSchemas.DynamicString }).strict(),
};

const CardDescriptionApi = {
  name: "CardDescription",
  schema: z.object({ text: CommonSchemas.DynamicString }).strict(),
};

const BadgeApi = {
  name: "Badge",
  schema: z
    .object({
      text: CommonSchemas.DynamicString,
      variant: z
        .enum(["primary", "default", "outline", "destructive"])
        .default("default")
        .describe("Badge style.")
        .optional(),
    })
    .strict(),
};

const CardApi = {
  name: "Card",
  schema: z
    .object({
      child: CommonSchemas.Child.describe(
        "The ID of the single child component. To show several elements, wrap them in a Column or Row and pass that container's ID here.",
      ),
    })
    .strict(),
};

const justifyContent = z
  .enum(["start", "center", "end", "spaceBetween", "spaceAround", "spaceEvenly", "stretch"])
  .default("start")
  .describe("Arrangement of children along the main axis.")
  .optional();
const alignItems = z
  .enum(["start", "center", "end", "stretch"])
  .default("stretch")
  .describe("Alignment of children along the cross axis.")
  .optional();

const ColumnApi = {
  name: "Column",
  schema: z
    .object({
      children: CommonSchemas.ChildList.describe("The children, as an array of component IDs."),
      justify: justifyContent,
      align: alignItems,
    })
    .strict(),
};

const RowApi = {
  name: "Row",
  schema: z
    .object({
      children: CommonSchemas.ChildList.describe("The children, as an array of component IDs."),
      justify: justifyContent,
      align: alignItems,
    })
    .strict(),
};

const ButtonApi = {
  name: "Button",
  schema: z
    .object({
      child: CommonSchemas.Child.describe(
        "The ID of the child component. Use a Text component for a labeled button.",
      ),
      variant: z
        .enum(["primary", "secondary", "ghost"])
        .default("primary")
        .describe("Button style.")
        .optional(),
      action: CommonSchemas.Action,
    })
    .strict(),
};


const CONDITION_ENUM = z.enum(CONDITION_VALUES);
const METRIC_ICON_ENUM = z.enum(METRIC_ICON_VALUES);

const WeatherCardApi = {
  name: "WeatherCard",
  schema: z
    .object({
      condition: CONDITION_ENUM.describe("The current sky condition (drives the gradient + glyph)."),
      location: CommonSchemas.DynamicString,
      temperature: CommonSchemas.DynamicString,
      hilo: CommonSchemas.DynamicString,
      image: CommonSchemas.DynamicString.optional(),
      child: CommonSchemas.Child.describe("The ID of a container (Column/Row) holding Metric tiles."),
      action: CommonSchemas.Action.optional(),
    })
    .strict(),
};

const MetricApi = {
  name: "Metric",
  schema: z
    .object({
      icon: METRIC_ICON_ENUM.describe("Which weather metric glyph to show."),
      label: CommonSchemas.DynamicString,
      value: CommonSchemas.DynamicString,
    })
    .strict(),
};

// ---- React implementations ----------------------------------------------

const A2uiText = createComponentImplementation(TextApi, ({ props }) => (
  <span className="strata-text">{props.text}</span>
));

const A2uiHeading = createComponentImplementation(HeadingApi, ({ props }) => (
  <h3 className="strata-heading">{props.text}</h3>
));

const A2uiCardTitle = createComponentImplementation(CardTitleApi, ({ props }) => (
  <CardTitle>{props.text}</CardTitle>
));

const A2uiCardDescription = createComponentImplementation(
  CardDescriptionApi,
  ({ props }) => <CardDescription>{props.text}</CardDescription>,
);

const A2uiBadge = createComponentImplementation(BadgeApi, ({ props }) => (
  <Badge variant={props.variant}>{props.text}</Badge>
));

const A2uiCard = createComponentImplementation(CardApi, ({ props, buildChild }) => (
  <Card>{buildChild(props.child)}</Card>
));

const JUSTIFY_CSS: Record<string, string> = {
  start: "flex-start",
  center: "center",
  end: "flex-end",
  spaceBetween: "space-between",
  spaceAround: "space-around",
  spaceEvenly: "space-evenly",
  stretch: "stretch",
};
const ALIGN_CSS: Record<string, string> = {
  start: "flex-start",
  center: "center",
  end: "flex-end",
  stretch: "stretch",
};

type ChildRef = string | { id: string; basePath?: string };

function renderChildren(
  children: ChildRef[] | undefined,
  buildChild: (id: string, basePath?: string) => ReactNode,
) {
  return (children ?? []).map((child) =>
    typeof child === "string" ? buildChild(child) : buildChild(child.id, child.basePath),
  );
}

const A2uiColumn = createComponentImplementation(ColumnApi, ({ props, buildChild }) => (
  <div
    style={{
      display: "flex",
      flexDirection: "column",
      gap: 12,
      justifyContent: JUSTIFY_CSS[props.justify ?? "start"],
      alignItems: ALIGN_CSS[props.align ?? "stretch"],
    }}
  >
    {renderChildren(props.children, buildChild)}
  </div>
));

const A2uiRow = createComponentImplementation(RowApi, ({ props, buildChild }) => (
  <div
    style={{
      display: "flex",
      gap: 8,
      justifyContent: JUSTIFY_CSS[props.justify ?? "start"],
      alignItems: ALIGN_CSS[props.align ?? "stretch"],
    }}
  >
    {renderChildren(props.children, buildChild)}
  </div>
));

const A2uiButton = createComponentImplementation(ButtonApi, ({ props, buildChild }) => (
  <Button variant={props.variant} onClick={() => props.action?.()}>
    {buildChild(props.child)}
  </Button>
));

const A2uiWeatherCard = createComponentImplementation(WeatherCardApi, ({ props, buildChild }) => (
  <div className={`strata-weather ${conditionClass(props.condition)}`}>
    {props.image ? (
      <>
        <div className="strata-weather-image" style={{ backgroundImage: `url(${props.image})` }} aria-hidden="true" />
        <div className="strata-weather-scrim" aria-hidden="true" />
      </>
    ) : null}
    <div className="strata-weather-body">
      <div className="strata-weather-hero">
        <div className="strata-weather-location">{props.location}</div>
        <div className="strata-weather-temp">{props.temperature}</div>
        <div className="strata-weather-cond">
          {conditionGlyph(props.condition)}
          <span>{titleCase(props.condition)}</span>
        </div>
        <div className="strata-weather-hilo">{props.hilo}</div>
      </div>
      <div className="strata-weather-divider" />
      {buildChild(props.child)}
      {props.action ? (
        <button type="button" className="strata-weather-change" onClick={() => props.action?.()}>
          {pinGlyph()}
          <span>Change location</span>
        </button>
      ) : null}
    </div>
  </div>
));

const A2uiMetric = createComponentImplementation(MetricApi, ({ props }) => (
  <div className="strata-metric">
    <div className="strata-metric-head">
      {metricGlyph(props.icon)}
      <span className="strata-metric-label">{props.label}</span>
    </div>
    <div className="strata-metric-value">{props.value}</div>
  </div>
));

// ---- Catalog -------------------------------------------------------------

export const strataCatalog = new Catalog(CATALOG_ID, VERSION, [
  A2uiText,
  A2uiHeading,
  A2uiCardTitle,
  A2uiCardDescription,
  A2uiBadge,
  A2uiCard,
  A2uiColumn,
  A2uiRow,
  A2uiButton,
  A2uiWeatherCard,
  A2uiMetric,
]);
