// Sentinel - a Tableau workbook (.twb) written from the same table list as the Power BI kit. Each fact table is its own data
// source, a text-file connection to its CSV in the kit's data folder, so no join or relationship has to be guessed. The ratio
// measures of the Power BI kit are written again as Tableau calculated fields, and a few starter sheets are laid out.
//
// The XML follows Tableau's published workbook schema (github.com/tableau/tableau-document-schemas, twb_2026.1.0.xsd), and
// the tests check every workbook against it. Passing the schema does not prove the workbook opens in Tableau: the schema does
// not check connection attributes or formulas. Plain ASCII.

import type { ColType, ColumnSpec, TableSpec } from "../powerbi/starSchema";

/** TWB version 26.1 goes with twb_2026.1.0.xsd: Tableau 2026.1 or later opens it. */
export const TWB_VERSION = "26.1";

/** A Tableau calculated field on one table's data source. Formulas use Tableau's own calculation language. */
export type TableauCalc = { table: string; name: string; formula: string; percent?: boolean; integer?: boolean; description: string };

/** A starter sheet: one measure against one dimension or month, on one data source. */
export type SheetSpec = {
  name: string;
  table: string;
  mark: "Bar" | "Line";
  /** "month:<date column>" for a continuous month axis, otherwise a dimension column. */
  dimension: string;
  /** "sum:<column>" or "calc:<calculation name>". */
  measure: string;
  /** Put the dimension on rows (horizontal bars). */
  horizontal?: boolean;
};

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/'/g, "&apos;").replace(/"/g, "&quot;").replace(/\r?\n/g, "&#10;");

const DATATYPE: Record<ColType, string> = { text: "string", date: "date", decimal: "real", int: "integer", bool: "boolean" };
/** Tableau's remote types for a text file: string, date, real, integer, boolean. */
const REMOTE_TYPE: Record<ColType, number> = { text: 129, date: 133, decimal: 5, int: 20, bool: 11 };
const AGGREGATION: Record<ColType, string> = { text: "Count", date: "Year", decimal: "Sum", int: "Sum", bool: "Count" };

export const dsName = (table: string) => `federated.${table.toLowerCase()}`;
export const calcId = (name: string) => `Calculation_${name.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "")}`;

const isDimension = (c: ColumnSpec) => c.type === "text" || c.type === "date" || c.type === "bool" || c.name === "Rank";

function fieldColumn(c: ColumnSpec): string {
  const role = isDimension(c) ? "dimension" : "measure";
  const type = c.type === "date" || c.name === "Rank" ? "ordinal" : role === "dimension" ? "nominal" : "quantitative";
  const attrs = [`datatype='${DATATYPE[c.type]}'`, `name='[${esc(c.name)}]'`, `role='${role}'`, `type='${type}'`];
  // A rate or ratio column should not be added up across rows.
  if (c.noSum) attrs.push("aggregation='Avg'");
  // Power BI hides MonthStart behind its date table; Tableau has no date table, so the date stays visible.
  if (c.hidden && c.type !== "date") attrs.push("hidden='true'");
  return `      <column ${attrs.join(" ")} />`;
}

const calcType = (k: TableauCalc) => (k.integer ? "integer" : "real");

function calcColumn(k: TableauCalc): string {
  const attrs = [`caption='${esc(k.name)}'`, `datatype='${calcType(k)}'`];
  if (k.percent) attrs.push("default-format='p0.0%'");
  attrs.push(`name='[${calcId(k.name)}]'`, "role='measure'", "type='quantitative'");
  return [
    `      <column ${attrs.join(" ")}>`,
    `        <calculation class='tableau' formula='${esc(k.formula)}' />`,
    "        <desc>",
    "          <formatted-text>",
    `            <run>${esc(k.description)}</run>`,
    "          </formatted-text>",
    "        </desc>",
    "      </column>",
  ].join("\n");
}

export function dataSourceXml(spec: TableSpec, calcs: TableauCalc[], fyStartMonth: number, caption: string): string {
  const ds = dsName(spec.name);
  const file = `${spec.name}.csv`;
  const rel = `[${spec.name}#csv]`;
  const relationColumns = spec.columns.map((c, i) => `            <column datatype='${DATATYPE[c.type]}' name='${esc(c.name)}' ordinal='${i}' />`);
  const records = spec.columns.map((c, i) =>
    [
      "          <metadata-record class='column'>",
      `            <remote-name>${esc(c.name)}</remote-name>`,
      `            <remote-type>${REMOTE_TYPE[c.type]}</remote-type>`,
      `            <local-name>[${esc(c.name)}]</local-name>`,
      `            <parent-name>[${esc(file)}]</parent-name>`,
      `            <remote-alias>${esc(c.name)}</remote-alias>`,
      `            <ordinal>${i}</ordinal>`,
      `            <local-type>${DATATYPE[c.type]}</local-type>`,
      `            <aggregation>${AGGREGATION[c.type]}</aggregation>`,
      "            <contains-null>true</contains-null>",
      "          </metadata-record>",
    ].join("\n"),
  );
  const fy = MONTHS[(fyStartMonth - 1 + 12) % 12] ?? "april";
  return [
    `    <datasource caption='${esc(caption)}' inline='true' name='${ds}' version='18.1'>`,
    "      <connection class='federated'>",
    "        <named-connections>",
    `          <named-connection caption='data' name='textscan.${spec.name.toLowerCase()}'>`,
    `            <connection class='textscan' directory='data' filename='${esc(file)}' password='' server='' />`,
    "          </named-connection>",
    "        </named-connections>",
    `        <relation connection='textscan.${spec.name.toLowerCase()}' name='${esc(file)}' table='${esc(rel)}' type='table'>`,
    "          <columns character-set='UTF-8' header='yes' locale='en_US' separator=','>",
    ...relationColumns,
    "          </columns>",
    "        </relation>",
    "        <metadata-records>",
    ...records,
    "        </metadata-records>",
    "      </connection>",
    ...calcs.filter((k) => k.table === spec.name).map(calcColumn),
    ...spec.columns.map(fieldColumn),
    "      <layout dim-ordering='alphabetic' measure-ordering='alphabetic' show-structure='true' />",
    `      <date-options fiscal-year-start='${fy}' />`,
    "    </datasource>",
  ].join("\n");
}

type FieldRef = { column: string; datatype: string; role: string; type: string; instance: string; derivation: string; instanceType: string };

function dimensionRef(spec: TableSpec, dimension: string): FieldRef {
  if (dimension.startsWith("month:")) {
    const col = dimension.slice(6);
    return { column: col, datatype: "date", role: "dimension", type: "ordinal", instance: `tmn:${col}:qk`, derivation: "Month-Trunc", instanceType: "quantitative" };
  }
  const c = spec.columns.find((x) => x.name === dimension);
  if (!c) throw new Error(`No column ${dimension} in ${spec.name}`);
  return { column: c.name, datatype: DATATYPE[c.type], role: "dimension", type: "nominal", instance: `none:${c.name}:nk`, derivation: "None", instanceType: "nominal" };
}

function measureRef(spec: TableSpec, measure: string, calcs: TableauCalc[]): FieldRef & { calc?: TableauCalc } {
  if (measure.startsWith("calc:")) {
    const k = calcs.find((x) => x.table === spec.name && x.name === measure.slice(5));
    if (!k) throw new Error(`No calculation ${measure} on ${spec.name}`);
    const id = calcId(k.name);
    return { column: id, datatype: calcType(k), role: "measure", type: "quantitative", instance: `usr:${id}:qk`, derivation: "User", instanceType: "quantitative", calc: k };
  }
  const col = measure.slice(4);
  const c = spec.columns.find((x) => x.name === col);
  if (!c) throw new Error(`No column ${col} in ${spec.name}`);
  return { column: c.name, datatype: DATATYPE[c.type], role: "measure", type: "quantitative", instance: `sum:${c.name}:qk`, derivation: "Sum", instanceType: "quantitative" };
}

const uuid = (n: number, k: number) => `{${String(k).padStart(8, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}}`;

export function worksheetXml(sheet: SheetSpec, spec: TableSpec, caption: string, calcs: TableauCalc[], n: number): string {
  const ds = dsName(spec.name);
  const dim = dimensionRef(spec, sheet.dimension);
  const mea = measureRef(spec, sheet.measure, calcs);
  const deps = [
    `            <column datatype='${dim.datatype}' name='[${esc(dim.column)}]' role='${dim.role}' type='${dim.type}' />`,
    mea.calc
      ? [
          `            <column caption='${esc(mea.calc.name)}' datatype='${calcType(mea.calc)}' name='[${mea.column}]' role='measure' type='quantitative'>`,
          `              <calculation class='tableau' formula='${esc(mea.calc.formula)}' />`,
          "            </column>",
        ].join("\n")
      : `            <column datatype='${mea.datatype}' name='[${esc(mea.column)}]' role='measure' type='quantitative' />`,
    `            <column-instance column='[${esc(dim.column)}]' derivation='${dim.derivation}' name='[${esc(dim.instance)}]' pivot='key' type='${dim.instanceType}' />`,
    `            <column-instance column='[${esc(mea.column)}]' derivation='${mea.derivation}' name='[${esc(mea.instance)}]' pivot='key' type='quantitative' />`,
  ];
  const dimShelf = `[${ds}].[${esc(dim.instance)}]`;
  const meaShelf = `[${ds}].[${esc(mea.instance)}]`;
  return [
    `    <worksheet name='${esc(sheet.name)}'>`,
    "      <table>",
    "        <view>",
    "          <datasources>",
    `            <datasource caption='${esc(caption)}' name='${ds}' />`,
    "          </datasources>",
    `          <datasource-dependencies datasource='${ds}'>`,
    ...deps,
    "          </datasource-dependencies>",
    "          <aggregation value='true' />",
    "        </view>",
    "        <style />",
    "        <panes>",
    "          <pane selection-relaxation-option='selection-relaxation-allow'>",
    "            <view>",
    "              <breakdown value='auto' />",
    "            </view>",
    `            <mark class='${sheet.mark}' />`,
    "          </pane>",
    "        </panes>",
    `        <rows>${sheet.horizontal ? dimShelf : meaShelf}</rows>`,
    `        <cols>${sheet.horizontal ? meaShelf : dimShelf}</cols>`,
    "      </table>",
    `      <simple-id uuid='${uuid(n, 1)}' />`,
    "    </worksheet>",
  ].join("\n");
}

function windowXml(sheet: SheetSpec, n: number, first: boolean): string {
  return [
    `    <window class='worksheet'${first ? " maximized='true'" : ""} name='${esc(sheet.name)}'>`,
    "      <cards>",
    "        <edge name='left'>",
    "          <strip size='160'>",
    "            <card type='pages' />",
    "            <card type='filters' />",
    "            <card type='marks' />",
    "          </strip>",
    "        </edge>",
    "        <edge name='top'>",
    "          <strip size='2147483647'>",
    "            <card type='columns' />",
    "          </strip>",
    "          <strip size='2147483647'>",
    "            <card type='rows' />",
    "          </strip>",
    "          <strip size='31'>",
    "            <card type='title' />",
    "          </strip>",
    "        </edge>",
    "      </cards>",
    `      <simple-id uuid='${uuid(n, 2)}' />`,
    "    </window>",
  ].join("\n");
}

export type WorkbookInput = { tables: TableSpec[]; captions: Record<string, string>; calcs: TableauCalc[]; sheets: SheetSpec[]; fyStartMonth: number };

export function buildTwb(input: WorkbookInput): string {
  const byName = new Map(input.tables.map((t) => [t.name, t]));
  const caption = (t: string) => input.captions[t] ?? t;
  const sheets = input.sheets.map((s, i) => {
    const spec = byName.get(s.table);
    if (!spec) throw new Error(`No table ${s.table}`);
    return worksheetXml(s, spec, caption(s.table), input.calcs, i + 1);
  });
  return [
    "<?xml version='1.0' encoding='utf-8' ?>",
    `<workbook original-version='${TWB_VERSION}' source-build='0.0.0 (0000.0.0.0)' source-platform='win' version='${TWB_VERSION}' xmlns:user='http://www.tableausoftware.com/xml/user'>`,
    "  <document-format-change-manifest>",
    "    <ManifestByVersion />",
    "  </document-format-change-manifest>",
    "  <datasources>",
    ...input.tables.map((t) => dataSourceXml(t, input.calcs, input.fyStartMonth, caption(t.name))),
    "  </datasources>",
    "  <worksheets>",
    ...sheets,
    "  </worksheets>",
    "  <windows source-height='30'>",
    ...input.sheets.map((s, i) => windowXml(s, i + 1, i === 0)),
    "  </windows>",
    "</workbook>",
    "",
  ].join("\n");
}
