import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Svg, {
  Circle,
  G,
  Line,
  Path,
  Polyline,
  Rect,
  Text as SvgText,
} from "react-native-svg";
import { DirectorReceivablesPanel, DirectorStatementCoverage, ReceivablesSnapshot } from "./director-receivables";

import {
  loadDirectorDashboard,
  loadDirectorMonthlySales,
  loadDirectorPayrollReport,
} from "../services/data";
import type {
  DirectorDashboard,
  DirectorDashboardBreakdown,
  DirectorDashboardClient,
  DirectorDashboardDailyPoint,
  DirectorMonthlySale,
  DirectorPayrollReport,
  DirectorPayrollRow,
} from "../types";

type DashboardPage = "executive" | "operations" | "clients" | "payroll" | "receivables";
type ClientSortKey = keyof Pick<
  DirectorDashboardClient,
  | "name"
  | "saleTotal"
  | "costTotal"
  | "marginTotal"
  | "marginPercent"
  | "operations"
  | "workedShifts"
  | "coveragePercent"
>;
type PayrollSortKey = keyof Pick<
  DirectorPayrollRow,
  | "documentType"
  | "documentNumber"
  | "fullName"
  | "clientNames"
  | "contractTypeNames"
  | "dayShifts"
  | "nightShifts"
  | "halfShifts"
  | "holidayShifts"
  | "otherShifts"
  | "totalShifts"
  | "extraHours"
  | "dischargedUnits"
  | "shiftPay"
  | "extraHourPay"
  | "otherPayrollPay"
  | "monthlySalaryPay"
  | "totalPeriod"
>;

const NAVY = "#062B55";
const BLUE = "#0E4386";
const CYAN = "#08A7D5";
const GREEN = "#0A9B42";
const ORANGE = "#F3A712";
const RED = "#CF3E4F";
const INK = "#092653";
const MUTED = "#66758D";
const BORDER = "#DFE6EF";
const BG = "#F5F8FC";
const PALETTE = [BLUE, CYAN, GREEN, ORANGE, "#6D55D9", "#9AA4B2", RED];

const money = (value: number) =>
  new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(value);
const number = (value: number, digits = 0) =>
  new Intl.NumberFormat("es-CO", { maximumFractionDigits: digits }).format(
    value,
  );
const percent = (value: number) => `${number(value, 1)}%`;
const dateLabel = (value: string) =>
  value
    ? new Intl.DateTimeFormat("es-CO", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(`${value}T00:00:00Z`))
    : "";
const monthStart = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01`;
const isoToday = () => {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(new Date());
};
const change = (current: number, previous: number) =>
  previous === 0
    ? current === 0
      ? 0
      : 100
    : ((current - previous) * 100) / Math.abs(previous);

function NativeWebControl({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  ariaLabel: string;
}) {
  return React.createElement(
    "select",
    {
      value,
      "aria-label": ariaLabel,
      onChange: (event: any) => onChange(event.target.value),
      style: {
        border: 0,
        outline: "none",
        width: "100%",
        color: INK,
        background: "transparent",
        fontSize: 14,
        fontWeight: 600,
        cursor: "pointer",
      },
    },
    options.map((option) =>
      React.createElement(
        "option",
        { key: option.value, value: option.value },
        option.label,
      ),
    ),
  );
}

function DateControl({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return React.createElement("input", {
    type: "date",
    value,
    "aria-label": label,
    onChange: (event: any) => onChange(event.target.value),
    style: {
      border: 0,
      outline: "none",
      width: "100%",
      color: INK,
      background: "transparent",
      fontSize: 14,
      fontWeight: 600,
    },
  });
}

function SearchControl({
  value,
  onChange,
  label,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
}) {
  return React.createElement("input", {
    type: "search",
    value,
    placeholder,
    "aria-label": label,
    onChange: (event: any) => onChange(event.target.value),
    style: {
      border: 0,
      outline: "none",
      width: "100%",
      color: INK,
      background: "transparent",
      fontSize: 14,
      fontWeight: 600,
    },
  });
}

function FilterBox({
  icon,
  label,
  children,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.filterBox}>
      <Ionicons name={icon} size={20} color={BLUE} />
      <View style={styles.flex}>
        <Text style={styles.filterLabel}>{label}</Text>
        {children}
      </View>
    </View>
  );
}

function Delta({ value, suffix = "%" }: { value: number; suffix?: string }) {
  const positive = value >= 0;
  return (
    <View style={styles.deltaRow}>
      <Ionicons
        name={positive ? "arrow-up" : "arrow-down"}
        size={15}
        color={positive ? GREEN : RED}
      />
      <Text style={[styles.delta, { color: positive ? GREEN : RED }]}>
        {number(Math.abs(value), 1)}
        {suffix}
      </Text>
      <Text style={styles.deltaCaption}>vs. período anterior</Text>
    </View>
  );
}

function Sparkline({ values, color }: { values: number[]; color: string }) {
  const width = 180;
  const height = 38;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = max - min || 1;
  const points = values
    .map(
      (value, index) =>
        `${(index * width) / Math.max(values.length - 1, 1)},${height - 4 - ((value - min) / span) * (height - 8)}`,
    )
    .join(" ");
  return (
    <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
      <Polyline points={points} fill="none" stroke={color} strokeWidth={2.2} />
    </Svg>
  );
}

function KpiCard({
  title,
  value,
  icon,
  color,
  delta,
  series,
}: {
  title: string;
  value: string;
  icon: string;
  color: string;
  delta: number;
  series: number[];
}) {
  return (
    <View style={styles.kpiCard}>
      <View style={styles.kpiHeader}>
        <View style={[styles.iconCircle, { backgroundColor: `${color}18` }]}>
          <Ionicons name={icon as any} size={23} color={color} />
        </View>
        <Text style={styles.kpiTitle}>{title}</Text>
      </View>
      <Text style={styles.kpiValue}>{value}</Text>
      <Delta value={delta} />
      <Sparkline values={series} color={color} />
    </View>
  );
}

function SummaryCard({
  title,
  value,
  detail,
  icon,
  color,
}: {
  title: string;
  value: string;
  detail: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  color: string;
}) {
  return (
    <View style={styles.kpiCard}>
      <View style={styles.kpiHeader}>
        <View style={[styles.iconCircle, { backgroundColor: `${color}18` }]}>
          <Ionicons name={icon} size={23} color={color} />
        </View>
        <Text style={styles.kpiTitle}>{title}</Text>
      </View>
      <Text style={styles.kpiValue}>{value}</Text>
      <Text style={styles.summaryCardDetail}>{detail}</Text>
    </View>
  );
}

function Card({
  title,
  subtitle,
  children,
  style,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  style?: any;
}) {
  return (
    <View style={[styles.card, style]}>
      <Text style={styles.cardTitle}>{title}</Text>
      {subtitle ? <Text style={styles.cardSubtitle}>{subtitle}</Text> : null}
      {children}
    </View>
  );
}

function LineChart({
  data,
  series,
}: {
  data: DirectorDashboardDailyPoint[];
  series: {
    key: keyof DirectorDashboardDailyPoint;
    label: string;
    color: string;
  }[];
}) {
  const width = 760;
  const height = 235;
  const left = 55;
  const top = 20;
  const bottom = 36;
  const chartW = width - left - 16;
  const chartH = height - top - bottom;
  const values = data.flatMap((row) =>
    series.map((item) => Number(row[item.key]) || 0),
  );
  const max = Math.max(...values, 1);
  const x = (index: number) =>
    left + (index * chartW) / Math.max(data.length - 1, 1);
  const y = (value: number) => top + chartH - (value / max) * chartH;
  return (
    <View>
      <View style={styles.legend}>
        {series.map((item) => (
          <View key={String(item.key)} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: item.color }]} />
            <Text style={styles.legendText}>{item.label}</Text>
          </View>
        ))}
      </View>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => (
          <G key={tick}>
            <Line
              x1={left}
              x2={width - 16}
              y1={top + chartH * tick}
              y2={top + chartH * tick}
              stroke="#DDE5EF"
              strokeDasharray="4 4"
            />
            <SvgText
              x={left - 8}
              y={top + chartH * tick + 4}
              textAnchor="end"
              fontSize="10"
              fill={MUTED}
            >
              {number(max * (1 - tick))}
            </SvgText>
          </G>
        ))}
        {series.map((item) => (
          <Polyline
            key={String(item.key)}
            points={data
              .map(
                (row, index) => `${x(index)},${y(Number(row[item.key]) || 0)}`,
              )
              .join(" ")}
            fill="none"
            stroke={item.color}
            strokeWidth={2.7}
          />
        ))}
        {data
          .filter(
            (_, index) =>
              index % Math.max(1, Math.ceil(data.length / 7)) === 0 ||
              index === data.length - 1,
          )
          .map((row) => {
            const index = data.indexOf(row);
            return (
              <SvgText
                key={row.date}
                x={x(index)}
                y={height - 8}
                textAnchor="middle"
                fontSize="10"
                fill={MUTED}
              >
                {row.date.slice(5).split("-").reverse().join("/")}
              </SvgText>
            );
          })}
      </Svg>
    </View>
  );
}

const compactMoney = (value: number) =>
  `$${new Intl.NumberFormat("es-CO", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value)}`;

function MonthlySalesChart({ data }: { data: DirectorMonthlySale[] }) {
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const width = 960;
  const height = 246;
  const top = 20;
  const plotHeight = 180;
  const bottom = top + plotHeight;
  const peak = Math.max(...data.map((row) => row.saleTotal), 0);
  const power = peak > 0 ? 10 ** Math.floor(Math.log10(peak)) : 1;
  const scale = [1, 2, 5, 10].find((factor) => factor * power >= peak) ?? 10;
  const max = scale * power;
  const selected = data.find((row) => row.monthStart === selectedMonth) ?? data[data.length - 1];
  const monthName = (value: string, format: "short" | "long" = "short") =>
    new Intl.DateTimeFormat("es-CO", { month: format, year: format === "long" ? "numeric" : undefined, timeZone: "UTC" })
      .format(new Date(`${value}T00:00:00Z`));

  return (
    <View>
      <View style={styles.monthlyChartRow}>
        <View style={styles.monthlyAxis}>
          {[1, 0.75, 0.5, 0.25, 0].map((fraction) => (
            <Text key={fraction} style={styles.monthlyAxisText}>
              {peak === 0 && fraction !== 0 ? "" : compactMoney(max * fraction)}
            </Text>
          ))}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator style={styles.monthlyScroll}>
          <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
            {[0, 0.25, 0.5, 0.75, 1].map((fraction) => (
              <Line
                key={fraction}
                x1={0}
                x2={width}
                y1={top + plotHeight * fraction}
                y2={top + plotHeight * fraction}
                stroke="#DDE5EF"
                strokeDasharray={fraction === 1 ? undefined : "4 4"}
              />
            ))}
            {data.map((row, index) => {
              const x = index * 80 + 20;
              const barHeight = row.saleTotal > 0 ? Math.max(3, (row.saleTotal / max) * plotHeight) : 2;
              const active = selected?.monthStart === row.monthStart;
              const partial = index === data.length - 1;
              const label = monthName(row.monthStart);
              return (
                <G key={row.monthStart}>
                  <Rect
                    x={x}
                    y={bottom - barHeight}
                    width={40}
                    height={barHeight}
                    rx={4}
                    fill={row.saleTotal === 0 ? "#B8C7D8" : active ? NAVY : partial ? CYAN : BLUE}
                  />
                  <SvgText x={x + 20} y={Math.max(13, bottom - barHeight - 7)} textAnchor="middle" fontSize="10" fontWeight="700" fill={INK}>
                    {compactMoney(row.saleTotal)}
                  </SvgText>
                  <SvgText x={x + 20} y={226} textAnchor="middle" fontSize="12" fontWeight={active ? "700" : "500"} fill={active ? INK : MUTED}>
                    {label.charAt(0).toUpperCase() + label.slice(1).replace(".", "")}{partial ? "*" : ""}
                  </SvgText>
                  <Rect
                    x={index * 80}
                    y={0}
                    width={80}
                    height={height}
                    fill="transparent"
                    onPress={() => setSelectedMonth(row.monthStart)}
                    accessibilityLabel={`${monthName(row.monthStart, "long")}: ${money(row.saleTotal)}${partial ? ", parcial" : ""}`}
                  />
                </G>
              );
            })}
          </Svg>
        </ScrollView>
      </View>
      {selected ? (
        <Text style={styles.monthlySelection}>
          {monthName(selected.monthStart, "long")}: <Text style={styles.monthlySelectionValue}>{money(selected.saleTotal)}</Text>
          {selected.monthStart === data[data.length - 1]?.monthStart ? " · parcial" : ""}
        </Text>
      ) : null}
      <Text style={styles.monthlyNote}>* Mes en curso: parcial. Selecciona una barra para ver el importe exacto.</Text>
    </View>
  );
}

function DonutChart({
  data,
  valueLabel = money,
}: {
  data: DirectorDashboardBreakdown[];
  valueLabel?: (value: number) => string;
}) {
  const total = data.reduce((sum, item) => sum + item.value, 0);
  const r = 58;
  const circumference = 2 * Math.PI * r;
  let offset = 0;
  return (
    <View style={styles.donutRow}>
      <Svg width={190} height={190} viewBox="0 0 190 190">
        <G rotation="-90" origin="95,95">
          {data.map((item, index) => {
            const length = total ? (item.value / total) * circumference : 0;
            const node = (
              <Circle
                key={item.name}
                cx={95}
                cy={95}
                r={r}
                fill="none"
                stroke={PALETTE[index % PALETTE.length]}
                strokeWidth={24}
                strokeDasharray={`${length} ${circumference - length}`}
                strokeDashoffset={-offset}
              />
            );
            offset += length;
            return node;
          })}
        </G>
        <SvgText x={95} y={89} textAnchor="middle" fontSize="12" fill={MUTED}>
          Total
        </SvgText>
        <SvgText
          x={95}
          y={110}
          textAnchor="middle"
          fontSize="16"
          fontWeight="700"
          fill={INK}
        >
          {valueLabel(total)}
        </SvgText>
      </Svg>
      <View style={styles.donutLegend}>
        {data.map((item, index) => (
          <View key={item.name} style={styles.breakdownRow}>
            <View
              style={[
                styles.legendDot,
                { backgroundColor: PALETTE[index % PALETTE.length] },
              ]}
            />
            <Text style={styles.breakdownName}>{item.name}</Text>
            <Text style={styles.breakdownValue}>{valueLabel(item.value)}</Text>
            <Text style={styles.breakdownPercent}>
              {total ? percent((item.value * 100) / total) : "0%"}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function HorizontalBars({
  data,
  valueLabel = number,
  color = GREEN,
}: {
  data: DirectorDashboardBreakdown[];
  valueLabel?: (value: number) => string;
  color?: string;
}) {
  const max = Math.max(...data.map((item) => item.value), 1);
  return (
    <View style={styles.barList}>
      {data.map((item) => (
        <View key={item.name} style={styles.barRow}>
          <Text style={styles.barName} numberOfLines={1}>
            {item.name}
          </Text>
          <View style={styles.barTrack}>
            <View
              style={[
                styles.barFill,
                {
                  backgroundColor: color,
                  width: `${Math.max(2, (item.value / max) * 100)}%`,
                },
              ]}
            />
          </View>
          <Text style={styles.barValue}>{valueLabel(item.value)}</Text>
        </View>
      ))}
    </View>
  );
}

function StatusTile({
  title,
  value,
  icon,
  color,
  detail,
}: {
  title: string;
  value: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  color: string;
  detail: string;
}) {
  return (
    <View style={styles.statusTile}>
      <Text style={styles.statusTitle}>{title}</Text>
      <View style={styles.statusValueRow}>
        <View style={[styles.iconCircle, { backgroundColor: `${color}18` }]}>
          <Ionicons name={icon} size={24} color={color} />
        </View>
        <Text style={styles.statusValue}>{value}</Text>
      </View>
      <Text style={styles.statusDetail}>{detail}</Text>
    </View>
  );
}

function ScatterPlot({ clients }: { clients: DirectorDashboardClient[] }) {
  const width = 650;
  const height = 260;
  const left = 55;
  const bottom = 36;
  const chartW = width - left - 20;
  const chartH = height - 24 - bottom;
  const maxX = Math.max(...clients.map((item) => item.operations), 1);
  const maxY = Math.max(...clients.map((item) => item.marginPercent), 1);
  const minY = Math.min(...clients.map((item) => item.marginPercent), 0);
  const spanY = maxY - minY || 1;
  return (
    <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
      <Line x1={left} x2={left} y1={15} y2={height - bottom} stroke={BORDER} />
      <Line
        x1={left}
        x2={width - 10}
        y1={height - bottom}
        y2={height - bottom}
        stroke={BORDER}
      />
      {clients.map((item, index) => {
        const x = left + (item.operations / maxX) * chartW;
        const y = 15 + ((maxY - item.marginPercent) / spanY) * chartH;
        return (
          <G key={item.id}>
            <Circle
              cx={x}
              cy={y}
              r={Math.min(16, 6 + Math.sqrt(Math.max(item.saleTotal, 0)) / 900)}
              fill={`${PALETTE[index % PALETTE.length]}BB`}
            />
            <SvgText
              x={x}
              y={y - 12}
              textAnchor="middle"
              fontSize="9"
              fill={INK}
            >
              {item.name}
            </SvgText>
          </G>
        );
      })}
      <SvgText
        x={width / 2}
        y={height - 8}
        textAnchor="middle"
        fontSize="11"
        fill={MUTED}
      >
        Operaciones cerradas
      </SvgText>
      <SvgText
        x={12}
        y={height / 2}
        rotation="-90"
        origin={`12,${height / 2}`}
        textAnchor="middle"
        fontSize="11"
        fill={MUTED}
      >
        Margen %
      </SvgText>
    </Svg>
  );
}

async function exportClientWorkbook(report: DirectorDashboard) {
  const ExcelJS = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Clientes y finanzas");
  sheet.addRow(["Support Colombia — Clientes y finanzas"]);
  sheet.addRow([
    `Período: ${report.period.startDate} a ${report.period.endDate}`,
  ]);
  sheet.addRow([]);
  const headers = [
    "Cliente",
    "Venta",
    "Costo",
    "Nómina",
    "Margen",
    "Margen %",
    "Operaciones",
    "Turnos",
    "Horas extra",
    "Descargues",
    "Unidades",
    "Cobertura %",
    "Variación venta %",
    "Variación margen %",
  ];
  sheet.addRow(headers);
  report.clients.forEach((client) =>
    sheet.addRow([
      client.name,
      client.saleTotal,
      client.costTotal,
      client.payrollTotal,
      client.marginTotal,
      client.marginPercent,
      client.operations,
      client.workedShifts,
      client.extraHours,
      client.dischargeOperations,
      client.dischargedUnits,
      client.coveragePercent,
      client.saleChangePercent,
      client.marginChangePercent,
    ]),
  );
  sheet.addRow([
    "TOTAL",
    report.current.saleTotal,
    report.current.costTotal,
    report.current.payrollTotal,
    report.current.marginTotal,
    report.current.marginPercent,
    report.current.operationsClosed,
    report.current.workedShifts,
    report.current.extraHours,
    report.current.dischargeOperations,
    report.current.dischargedUnits,
    report.current.coveragePercent,
  ]);
  sheet.getRow(1).font = { bold: true, size: 16, color: { argb: "FF092653" } };
  sheet.getRow(4).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(4).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0E4386" },
  };
  sheet.columns.forEach((column, index) => {
    column.width = index === 0 ? 28 : 16;
  });
  [2, 3, 4, 5].forEach((column) => {
    sheet.getColumn(column).numFmt = '"$"#,##0';
  });
  [6, 12, 13, 14].forEach((column) => {
    sheet.getColumn(column).numFmt = '0.0"%"';
  });
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `opera360-clientes-${report.period.startDate}-${report.period.endDate}.xlsx`;
  anchor.click();
  URL.revokeObjectURL(url);
}

async function exportPayrollWorkbook(
  report: DirectorPayrollReport,
  rows: DirectorPayrollRow[],
  clientLabel: string,
  documentQuery: string,
) {
  const ExcelJS = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Nómina");
  sheet.addRow(["Support Colombia — Nómina"]);
  sheet.addRow([
    `Período: ${report.period.startDate} a ${report.period.endDate} · Cliente: ${clientLabel} · Documento: ${documentQuery.trim() || "Todos"}`,
  ]);
  sheet.addRow([]);
  sheet.addRow([
    "Tipo documento",
    "Número de documento",
    "Nombre completo",
    "Cliente(s)",
    "Tipo(s) de contrato",
    "Diurnos",
    "Nocturnos",
    "Medios turnos",
    "Festivos",
    "Otros turnos",
    "Total turnos",
    "Horas extra",
    "Unidades descargadas",
    "Pago turnos",
    "Pago horas extra",
    "Otros nómina",
    "Salario mensual",
    "Total período",
  ]);
  rows.forEach((row) =>
    sheet.addRow([
      row.documentType,
      row.documentNumber,
      row.fullName,
      row.clientNames.join(", "),
      row.contractTypeNames.join(", "),
      row.dayShifts,
      row.nightShifts,
      row.halfShifts,
      row.holidayShifts,
      row.otherShifts,
      row.totalShifts,
      row.extraHours,
      row.dischargedUnits,
      row.shiftPay,
      row.extraHourPay,
      row.otherPayrollPay,
      row.monthlySalaryPay,
      row.totalPeriod,
    ]),
  );
  const totalRow = sheet.addRow([
    "TOTAL",
    "",
    "",
    "",
    "",
    rows.reduce((sum, row) => sum + row.dayShifts, 0),
    rows.reduce((sum, row) => sum + row.nightShifts, 0),
    rows.reduce((sum, row) => sum + row.halfShifts, 0),
    rows.reduce((sum, row) => sum + row.holidayShifts, 0),
    rows.reduce((sum, row) => sum + row.otherShifts, 0),
    rows.reduce((sum, row) => sum + row.totalShifts, 0),
    rows.reduce((sum, row) => sum + row.extraHours, 0),
    rows.reduce((sum, row) => sum + row.dischargedUnits, 0),
    rows.reduce((sum, row) => sum + row.shiftPay, 0),
    rows.reduce((sum, row) => sum + row.extraHourPay, 0),
    rows.reduce((sum, row) => sum + row.otherPayrollPay, 0),
    rows.reduce((sum, row) => sum + row.monthlySalaryPay, 0),
    rows.reduce((sum, row) => sum + row.totalPeriod, 0),
  ]);
  sheet.getRow(1).font = { bold: true, size: 16, color: { argb: "FF092653" } };
  sheet.getRow(4).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(4).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0E4386" },
  };
  totalRow.font = { bold: true, color: { argb: "FF092653" } };
  totalRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFEAF2FA" },
  };
  sheet.views = [{ state: "frozen", xSplit: 3, ySplit: 4 }];
  sheet.autoFilter = { from: "A4", to: "R4" };
  sheet.columns.forEach((column, index) => {
    column.width = index === 0
      ? 24
      : index === 1
        ? 22
        : index === 2
          ? 32
          : index === 3
            ? 30
            : index === 4
              ? 24
              : 16;
  });
  sheet.getColumn(2).numFmt = "@";
  [6, 7, 8, 9, 10, 11, 12, 13].forEach((column) => {
    sheet.getColumn(column).numFmt = "#,##0.##";
  });
  [14, 15, 16, 17, 18].forEach((column) => {
    sheet.getColumn(column).numFmt = '"$"#,##0';
  });
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `support-colombia-nomina-${report.period.startDate}-${report.period.endDate}.xlsx`;
  anchor.click();
  URL.revokeObjectURL(url);
}

const payrollMoneyKeys = new Set<PayrollSortKey>([
  "shiftPay",
  "extraHourPay",
  "otherPayrollPay",
  "monthlySalaryPay",
  "totalPeriod",
]);
const payrollNumericKeys = new Set<PayrollSortKey>([
  "dayShifts",
  "nightShifts",
  "halfShifts",
  "holidayShifts",
  "otherShifts",
  "totalShifts",
  "extraHours",
  "dischargedUnits",
  ...payrollMoneyKeys,
]);

const payrollColumns: { key: PayrollSortKey; label: string; wide?: boolean }[] = [
  { key: "documentType", label: "Tipo documento", wide: true },
  { key: "documentNumber", label: "Documento", wide: true },
  { key: "fullName", label: "Nombre completo", wide: true },
  { key: "clientNames", label: "Cliente(s)", wide: true },
  { key: "contractTypeNames", label: "Contrato", wide: true },
  { key: "dayShifts", label: "Diurnos" },
  { key: "nightShifts", label: "Nocturnos" },
  { key: "halfShifts", label: "Medios" },
  { key: "holidayShifts", label: "Festivos" },
  { key: "otherShifts", label: "Otros" },
  { key: "totalShifts", label: "Total turnos" },
  { key: "extraHours", label: "Horas extra" },
  { key: "dischargedUnits", label: "Unid. descargadas" },
  { key: "shiftPay", label: "Pago turnos", wide: true },
  { key: "extraHourPay", label: "Pago extras", wide: true },
  { key: "otherPayrollPay", label: "Otros nómina", wide: true },
  { key: "monthlySalaryPay", label: "Salario mensual", wide: true },
  { key: "totalPeriod", label: "Total período", wide: true },
];

function payrollRawValue(row: DirectorPayrollRow, key: PayrollSortKey) {
  const value = row[key];
  return Array.isArray(value) ? value.join(", ") : value;
}

function payrollDisplayValue(row: DirectorPayrollRow, key: PayrollSortKey) {
  const value = payrollRawValue(row, key);
  if (typeof value === "number") {
    return payrollMoneyKeys.has(key) ? money(value) : number(value, 2);
  }
  return value || "—";
}

function PayrollPrintTable({
  report,
  rows,
  clientLabel,
  documentQuery,
}: {
  report: DirectorPayrollReport;
  rows: DirectorPayrollRow[];
  clientLabel: string;
  documentQuery: string;
}) {
  const headerStyle = {
    background: BLUE,
    color: "#fff",
    padding: "5px",
    fontSize: "8px",
    textAlign: "left" as const,
  };
  const cellStyle = {
    borderBottom: `1px solid ${BORDER}`,
    padding: "4px 5px",
    fontSize: "7px",
    color: INK,
    verticalAlign: "top" as const,
  };
  return React.createElement(
    "div",
    { "data-payroll-print": "true", style: { display: "none" } },
    React.createElement("h1", { style: { color: INK, margin: 0 } }, "Nómina"),
    React.createElement(
      "p",
      { style: { color: MUTED, fontSize: "10px" } },
      `Período: ${dateLabel(report.period.startDate)} – ${dateLabel(report.period.endDate)} · Cliente: ${clientLabel} · Documento: ${documentQuery.trim() || "Todos"}`,
    ),
    React.createElement(
      "table",
      { style: { borderCollapse: "collapse", width: "100%" } },
      React.createElement(
        "thead",
        null,
        React.createElement(
          "tr",
          null,
          ...payrollColumns.map((column) =>
            React.createElement("th", { key: column.key, style: headerStyle }, column.label),
          ),
        ),
      ),
      React.createElement(
        "tbody",
        null,
        ...rows.map((row) =>
          React.createElement(
            "tr",
            { key: row.id },
            ...payrollColumns.map((column) =>
              React.createElement(
                "td",
                { key: column.key, style: cellStyle },
                payrollDisplayValue(row, column.key),
              ),
            ),
          ),
        ),
        React.createElement(
          "tr",
          { key: "total", style: { background: "#EAF2FA", fontWeight: 700 } },
          ...payrollColumns.map((column, index) => {
            const total = rows.reduce((sum, row) => {
              const value = payrollRawValue(row, column.key);
              return sum + (typeof value === "number" ? value : 0);
            }, 0);
            return React.createElement(
              "td",
              { key: column.key, style: cellStyle },
              index === 0
                ? "TOTAL"
                : payrollMoneyKeys.has(column.key)
                  ? money(total)
                  : payrollNumericKeys.has(column.key)
                    ? number(total, 2)
                    : "",
            );
          }),
        ),
      ),
    ),
  );
}

export default function DirectorWebDashboard() {
  const today = isoToday();
  const [startDate, setStartDate] = useState(
    monthStart(new Date(`${today}T12:00:00`)),
  );
  const [endDate, setEndDate] = useState(today);
  const [clientId, setClientId] = useState("0");
  const [areaId, setAreaId] = useState("0");
  const [operationType, setOperationType] = useState("");
  const [page, setPage] = useState<DashboardPage>("executive");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [report, setReport] = useState<DirectorDashboard | null>(null);
  const [monthlySales, setMonthlySales] = useState<DirectorMonthlySale[] | null>(null);
  const [monthlyLoading, setMonthlyLoading] = useState(true);
  const [monthlyError, setMonthlyError] = useState("");
  const [monthlyRetry, setMonthlyRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sortKey, setSortKey] = useState<ClientSortKey>("saleTotal");
  const [ascending, setAscending] = useState(false);
  const [tablePage, setTablePage] = useState(0);
  const [payrollReport, setPayrollReport] =
    useState<DirectorPayrollReport | null>(null);
  const [payrollLoading, setPayrollLoading] = useState(false);
  const [payrollError, setPayrollError] = useState("");
  const [documentQuery, setDocumentQuery] = useState("");
  const [payrollSortKey, setPayrollSortKey] =
    useState<PayrollSortKey>("fullName");
  const [payrollAscending, setPayrollAscending] = useState(true);
  const [payrollTablePage, setPayrollTablePage] = useState(0);
  useEffect(() => {
    const style = document.createElement("style");
    style.setAttribute("data-opera360-print", "true");
    style.textContent = `@media print {
      @page { size: landscape; margin: 8mm; }
      body * { visibility: hidden !important; }
      [data-dashboard-print-root="true"], [data-dashboard-print-root="true"] * { visibility: visible !important; }
      [data-dashboard-print-root="true"] { position: absolute !important; inset: 0 !important; width: 100% !important; min-height: auto !important; background: white !important; }
      [data-dashboard-print-root="true"] > div:first-child { display: none !important; }
      [data-dashboard-print-root="true"] > div:last-child { overflow: visible !important; }
      [data-dashboard-print-root="true"] button { display: none !important; }
      [data-dashboard-print-root="true"] svg { break-inside: avoid; }
      [data-payroll-print-active="true"] [data-dashboard-screen="true"] { display: none !important; }
      [data-payroll-print-active="true"] [data-payroll-print="true"] { display: block !important; }
      [data-payroll-print="true"] thead { display: table-header-group; }
      [data-payroll-print="true"] tr { break-inside: avoid; }
    }`;
    document.head.appendChild(style);
    return () => style.remove();
  }, []);
  const refresh = useCallback(async () => {
    if (!startDate || !endDate || startDate > endDate) {
      setError("La fecha inicial no puede ser posterior a la fecha final.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      setReport(
        await loadDirectorDashboard({
          startDate,
          endDate,
          clientId: Number(clientId) || null,
          areaId: Number(areaId) || null,
          operationType: operationType || null,
        }),
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No fue posible cargar el dashboard.",
      );
    } finally {
      setLoading(false);
    }
  }, [areaId, clientId, endDate, operationType, startDate]);
  useEffect(() => {
    refresh();
  }, [refresh]);
  useEffect(() => {
    if (page !== "executive") return;
    let cancelled = false;
    setMonthlyLoading(true);
    setMonthlyError("");
    setMonthlySales(null);
    loadDirectorMonthlySales({
      clientId: Number(clientId) || null,
      areaId: Number(areaId) || null,
      operationType: operationType || null,
    })
      .then((rows) => { if (!cancelled) setMonthlySales(rows); })
      .catch((cause) => {
        if (!cancelled) setMonthlyError(cause instanceof Error ? cause.message : "No fue posible cargar las ventas mensuales.");
      })
      .finally(() => { if (!cancelled) setMonthlyLoading(false); });
    return () => { cancelled = true; };
  }, [areaId, clientId, monthlyRetry, operationType, page]);
  const refreshPayroll = useCallback(async () => {
    if (!startDate || !endDate || startDate > endDate) {
      setPayrollError("La fecha inicial no puede ser posterior a la fecha final.");
      return;
    }
    setPayrollLoading(true);
    setPayrollError("");
    try {
      setPayrollReport(
        await loadDirectorPayrollReport({
          startDate,
          endDate,
          clientId: Number(clientId) || null,
        }),
      );
    } catch (cause) {
      setPayrollError(
        cause instanceof Error
          ? cause.message
          : "No fue posible cargar la nómina.",
      );
    } finally {
      setPayrollLoading(false);
    }
  }, [clientId, endDate, startDate]);
  useEffect(() => {
    if (page === "payroll") refreshPayroll();
  }, [page, refreshPayroll]);
  useEffect(() => {
    setAreaId("0");
  }, [clientId]);
  const sortedClients = useMemo(
    () =>
      [...(report?.clients ?? [])].sort((a, b) => {
        const av = a[sortKey];
        const bv = b[sortKey];
        const result =
          typeof av === "string"
            ? av.localeCompare(String(bv), "es")
            : Number(av) - Number(bv);
        return ascending ? result : -result;
      }),
    [ascending, report?.clients, sortKey],
  );
  const rows = sortedClients.slice(tablePage * 8, tablePage * 8 + 8);
  const totalPages = Math.max(1, Math.ceil(sortedClients.length / 8));
  const normalizedDocumentQuery = documentQuery
    .normalize("NFKD")
    .replace(/[\s.\-]/g, "")
    .toLocaleLowerCase("es");
  const sortedPayrollRows = useMemo(() => {
    const filtered = (payrollReport?.rows ?? []).filter((row) =>
      row.documentNumber
        .normalize("NFKD")
        .replace(/[\s.\-]/g, "")
        .toLocaleLowerCase("es")
        .includes(normalizedDocumentQuery),
    );
    return filtered.sort((a, b) => {
      const aValue = payrollRawValue(a, payrollSortKey);
      const bValue = payrollRawValue(b, payrollSortKey);
      const result =
        typeof aValue === "number" && typeof bValue === "number"
          ? aValue - bValue
          : String(aValue).localeCompare(String(bValue), "es", {
              sensitivity: "base",
            });
      if (result !== 0) return payrollAscending ? result : -result;
      return a.fullName.localeCompare(b.fullName, "es", {
        sensitivity: "base",
      });
    });
  }, [normalizedDocumentQuery, payrollAscending, payrollReport, payrollSortKey]);
  const payrollRows = sortedPayrollRows.slice(
    payrollTablePage * 20,
    payrollTablePage * 20 + 20,
  );
  const payrollTotalPages = Math.max(
    1,
    Math.ceil(sortedPayrollRows.length / 20),
  );
  const filteredPayrollSummary = useMemo(
    () => ({
      contractors: sortedPayrollRows.filter((row) => row.totalPeriod > 0).length,
      totalShifts: sortedPayrollRows.reduce(
        (sum, row) => sum + row.totalShifts,
        0,
      ),
      extraHours: sortedPayrollRows.reduce(
        (sum, row) => sum + row.extraHours,
        0,
      ),
      dischargedUnits: sortedPayrollRows.reduce(
        (sum, row) => sum + row.dischargedUnits,
        0,
      ),
      totalPayable: sortedPayrollRows.reduce(
        (sum, row) => sum + row.totalPeriod,
        0,
      ),
    }),
    [sortedPayrollRows],
  );
  useEffect(() => {
    setPayrollTablePage(0);
  }, [
    clientId,
    documentQuery,
    endDate,
    payrollAscending,
    payrollSortKey,
    startDate,
  ]);
  const financeDelta = (
    key:
      | "saleTotal"
      | "costTotal"
      | "payrollTotal"
      | "marginTotal"
      | "marginPercent",
  ) => (report ? change(report.current[key], report.previous[key]) : 0);
  const series = report?.dailySeries ?? [];
  const nav = [
    {
      id: "executive" as const,
      label: "Resumen ejecutivo",
      icon: "home-outline" as const,
    },
    {
      id: "operations" as const,
      label: "Operación y personal",
      icon: "people-outline" as const,
    },
    {
      id: "clients" as const,
      label: "Clientes y finanzas",
      icon: "business-outline" as const,
    },
    {
      id: "payroll" as const,
      label: "Nómina",
      icon: "wallet-outline" as const,
    },
    { id: "receivables" as const, label: "Cartera", icon: "receipt-outline" as const },
  ];
  const filters = report?.filters;
  const selectedClientLabel =
    filters?.clients.find((item) => String(item.id) === clientId)?.name ??
    "Todos";
  const activeLoading =
    page === "payroll"
      ? payrollLoading || (!payrollReport && !payrollError)
      : page === "receivables" ? false : loading;
  const activeError = page === "payroll" ? payrollError : page === "receivables" ? "" : error;
  const activeRefresh = page === "payroll" ? refreshPayroll : refresh;
  const activeGeneratedAt =
    page === "payroll" ? payrollReport?.generatedAt : report?.generatedAt;
  const DashboardRoot = View as any;
  const ScreenContent = View as any;

  return (
    <DashboardRoot
      style={styles.shell}
      dataSet={{
        dashboardPrintRoot: "true",
        payrollPrintActive: page === "payroll" ? "true" : "false",
      }}
    >
      <View
        style={[styles.sidebar, sidebarCollapsed && styles.sidebarCollapsed]}
      >
        <View style={styles.navList}>
          {nav.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => setPage(item.id)}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: page === item.id }}
              style={[
                styles.navItem,
                sidebarCollapsed && styles.navItemCollapsed,
                page === item.id && styles.navItemActive,
              ]}
            >
              <Ionicons
                name={item.icon}
                size={20}
                color={page === item.id ? "#fff" : "#BFD7F2"}
              />
              {!sidebarCollapsed ? (
                <Text
                  style={[
                    styles.navText,
                    page === item.id && styles.navTextActive,
                  ]}
                >
                  {item.label}
                </Text>
              ) : null}
            </Pressable>
          ))}
        </View>
        <View style={styles.sidebarBottom}>
          {!sidebarCollapsed ? (
            <View style={styles.sidebarNotice}>
              <Ionicons
                name="shield-checkmark-outline"
                size={17}
                color="#8FC7EE"
              />
              <Text style={styles.sidebarFooterText}>
                Información exclusiva del Director
              </Text>
            </View>
          ) : null}
          <Pressable
            onPress={() => setSidebarCollapsed((current) => !current)}
            accessibilityRole="button"
            accessibilityLabel={
              sidebarCollapsed
                ? "Mostrar panel lateral"
                : "Ocultar panel lateral"
            }
            accessibilityState={{ expanded: !sidebarCollapsed }}
            style={[
              styles.sidebarToggle,
              sidebarCollapsed && styles.sidebarToggleCollapsed,
            ]}
          >
            <Ionicons
              name={sidebarCollapsed ? "chevron-forward" : "chevron-back"}
              size={19}
              color="#D7E9F8"
            />
            {!sidebarCollapsed ? (
              <Text style={styles.sidebarToggleText}>Ocultar panel</Text>
            ) : null}
          </Pressable>
        </View>
      </View>
      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.contentInner}
      >
        <ScreenContent
          dataSet={{ dashboardScreen: "true" }}
          style={styles.screenContent}
        >
        <View style={styles.topRow}>
          <View>
            <Text style={styles.pageTitle}>
              {page === "executive"
                ? "Resumen ejecutivo"
                : page === "operations"
                  ? "Operación y personal"
                  : page === "clients"
                    ? "Clientes y finanzas"
                    : page === "receivables" ? "Cartera" : "Nómina"}
            </Text>
            <Text style={styles.periodText}>
              {page === "receivables" ? "Saldo actual · fechas solo para cobertura de actas" : "Período actual:"}{" "}
              <Text style={styles.linkText}>
                {page === "receivables" ? "" : `${dateLabel(startDate)} – ${dateLabel(endDate)}`}
              </Text>
              {report && page !== "payroll" && page !== "receivables"
                ? `  ·  Comparado con ${dateLabel(report.period.previousStartDate)} – ${dateLabel(report.period.previousEndDate)}`
                : ""}
            </Text>
          </View>
          <View style={styles.actionRow}>
            {page !== "receivables" && <Pressable
              style={styles.actionButton}
              disabled={page === "payroll" && !payrollReport}
              onPress={() => window.print()}
            >
              <Ionicons name="document-text-outline" size={17} color={BLUE} />
              <Text style={styles.actionText}>PDF</Text>
            </Pressable>}
            {page !== "receivables" && <Pressable
              style={styles.actionButton}
              disabled={page === "payroll" ? !payrollReport : !report}
              onPress={() => {
                if (page === "payroll" && payrollReport) {
                  exportPayrollWorkbook(
                    payrollReport,
                    sortedPayrollRows,
                    selectedClientLabel,
                    documentQuery,
                  );
                } else if (report) {
                  exportClientWorkbook(report);
                }
              }}
            >
              <Ionicons name="grid-outline" size={17} color={GREEN} />
              <Text style={styles.actionText}>Excel</Text>
            </Pressable>}
            {activeGeneratedAt ? (
              <View style={styles.updated}>
                <Ionicons name="refresh-outline" size={17} color={BLUE} />
                <Text style={styles.updatedText}>
                  Actualizado{`\n`}
                  {activeGeneratedAt.replace("T", " ")}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
        <View style={styles.filters}>
          <FilterBox icon="calendar-outline" label="Desde">
            <DateControl
              value={startDate}
              onChange={setStartDate}
              label="Fecha inicial"
            />
          </FilterBox>
          <FilterBox icon="calendar-outline" label="Hasta">
            <DateControl
              value={endDate}
              onChange={setEndDate}
              label="Fecha final"
            />
          </FilterBox>
          <FilterBox icon="people-outline" label="Cliente">
            <NativeWebControl
              ariaLabel="Cliente"
              value={clientId}
              onChange={setClientId}
              options={[
                { value: "0", label: "Todos" },
                ...(filters?.clients ?? []).map((item) => ({
                  value: String(item.id),
                  label: item.name,
                })),
              ]}
            />
          </FilterBox>
          {page === "payroll" ? (
            <FilterBox icon="card-outline" label="Documento">
              <SearchControl
                value={documentQuery}
                onChange={setDocumentQuery}
                label="Buscar por número de documento"
                placeholder="Número de documento"
              />
            </FilterBox>
          ) : (
            <>
              <FilterBox icon="business-outline" label="Área">
                <NativeWebControl
                  ariaLabel="Área"
                  value={areaId}
                  onChange={setAreaId}
                  options={[
                    { value: "0", label: "Todas" },
                    ...(filters?.areas ?? []).map((item) => ({
                      value: String(item.id),
                      label: item.name,
                    })),
                  ]}
                />
              </FilterBox>
              {page !== "receivables" && <FilterBox icon="briefcase-outline" label="Tipo de operación">
                <NativeWebControl
                  ariaLabel="Tipo de operación"
                  value={operationType}
                  onChange={setOperationType}
                  options={[
                    { value: "", label: "Todos" },
                    ...(filters?.operationTypes ?? []).map((item) => ({
                      value: item.code,
                      label: item.name,
                    })),
                  ]}
                />
              </FilterBox>}
            </>
          )}
        </View>
        {activeLoading ? (
          <View style={styles.state}>
            <ActivityIndicator size="large" color={BLUE} />
            <Text style={styles.stateText}>
              Preparando indicadores gerenciales…
            </Text>
          </View>
        ) : activeError ? (
          <View style={styles.state}>
            <Ionicons name="cloud-offline-outline" size={38} color={RED} />
            <Text style={styles.errorText}>{activeError}</Text>
            <Pressable style={styles.retry} onPress={activeRefresh}>
              <Text style={styles.retryText}>Reintentar</Text>
            </Pressable>
          </View>
        ) : page === "receivables" ? (
          <>
            <DirectorReceivablesPanel clientId={Number(clientId) || null} areaId={Number(areaId) || null} />
            <DirectorStatementCoverage startDate={startDate} endDate={endDate} clientId={Number(clientId) || null}
              areaId={Number(areaId) || null} operationType={null} />
          </>
        ) : page === "payroll" ? (
          payrollReport ? (
            <>
              <View style={styles.kpiGrid}>
                <SummaryCard
                  title="Total a pagar"
                  value={money(filteredPayrollSummary.totalPayable)}
                  detail="Valores aprobados del período"
                  icon="cash-outline"
                  color={GREEN}
                />
                <SummaryCard
                  title="Contratistas liquidados"
                  value={number(filteredPayrollSummary.contractors)}
                  detail={`${number(sortedPayrollRows.length)} registros visibles`}
                  icon="people-outline"
                  color={BLUE}
                />
                <SummaryCard
                  title="Turnos realizados"
                  value={number(filteredPayrollSummary.totalShifts, 2)}
                  detail="Diurnos, nocturnos, medios y festivos"
                  icon="calendar-outline"
                  color={CYAN}
                />
                <SummaryCard
                  title="Horas extra"
                  value={number(filteredPayrollSummary.extraHours, 2)}
                  detail={`${number(filteredPayrollSummary.dischargedUnits, 2)} unidades descargadas`}
                  icon="time-outline"
                  color={ORANGE}
                />
              </View>
              <Card
                title="Detalle de nómina"
                subtitle="Selecciona un encabezado para ordenar. Los descargues son informativos y no forman parte del total de nómina."
              >
                {sortedPayrollRows.length ? (
                  <>
                    <ScrollView horizontal style={styles.payrollTableScroll}>
                      <View style={styles.payrollTable}>
                        <View style={[styles.tableRow, styles.tableHeader]}>
                          {payrollColumns.map((column) => (
                            <Pressable
                              key={column.key}
                              accessibilityRole="button"
                              accessibilityLabel={`Ordenar por ${column.label}`}
                              style={[
                                styles.payrollTableCell,
                                column.wide && styles.payrollWideCell,
                              ]}
                              onPress={() => {
                                if (payrollSortKey === column.key) {
                                  setPayrollAscending(!payrollAscending);
                                } else {
                                  setPayrollSortKey(column.key);
                                  setPayrollAscending(true);
                                }
                              }}
                            >
                              <Text style={styles.tableHeaderText}>
                                {column.label}
                                {payrollSortKey === column.key
                                  ? payrollAscending
                                    ? " ↑"
                                    : " ↓"
                                  : ""}
                              </Text>
                            </Pressable>
                          ))}
                        </View>
                        {payrollRows.map((row) => (
                          <View key={row.id} style={styles.tableRow}>
                            {payrollColumns.map((column) => (
                              <Text
                                key={column.key}
                                numberOfLines={2}
                                style={[
                                  styles.payrollTableCellText,
                                  column.wide && styles.payrollWideCell,
                                  column.key === "totalPeriod" &&
                                    styles.payrollTotalCell,
                                ]}
                              >
                                {payrollDisplayValue(row, column.key)}
                              </Text>
                            ))}
                          </View>
                        ))}
                      </View>
                    </ScrollView>
                    <View style={styles.pagination}>
                      <Text style={styles.payrollResultCount}>
                        {number(sortedPayrollRows.length)} contratistas
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Página anterior"
                        disabled={payrollTablePage === 0}
                        onPress={() =>
                          setPayrollTablePage(Math.max(0, payrollTablePage - 1))
                        }
                        style={styles.pageButton}
                      >
                        <Ionicons name="chevron-back" size={17} color={INK} />
                      </Pressable>
                      <Text style={styles.pageText}>
                        Página {payrollTablePage + 1} de {payrollTotalPages}
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Página siguiente"
                        disabled={payrollTablePage + 1 >= payrollTotalPages}
                        onPress={() =>
                          setPayrollTablePage(
                            Math.min(
                              payrollTotalPages - 1,
                              payrollTablePage + 1,
                            ),
                          )
                        }
                        style={styles.pageButton}
                      >
                        <Ionicons name="chevron-forward" size={17} color={INK} />
                      </Pressable>
                    </View>
                  </>
                ) : (
                  <Text style={styles.empty}>
                    No hay contratistas que coincidan con los filtros.
                  </Text>
                )}
              </Card>
            </>
          ) : null
        ) : !report ? null : page === "executive" ? (
          <>
            <View style={styles.kpiGrid}>
              <KpiCard
                title="Venta"
                value={money(report.current.saleTotal)}
                icon="cash-outline"
                color={BLUE}
                delta={financeDelta("saleTotal")}
                series={series.map((item) => item.saleTotal)}
              />
              <KpiCard
                title="Costo"
                value={money(report.current.costTotal)}
                icon="pricetag-outline"
                color={CYAN}
                delta={financeDelta("costTotal")}
                series={series.map((item) => item.costTotal)}
              />
              <KpiCard
                title="Margen bruto"
                value={money(report.current.marginTotal)}
                icon="trending-up-outline"
                color={GREEN}
                delta={financeDelta("marginTotal")}
                series={series.map((item) => item.marginTotal)}
              />
              <KpiCard
                title="Margen"
                value={percent(report.current.marginPercent)}
                icon="percent-outline"
                color={CYAN}
                delta={
                  report.current.marginPercent - report.previous.marginPercent
                }
                series={series.map((item) =>
                  item.saleTotal
                    ? (item.marginTotal * 100) / item.saleTotal
                    : 0,
                )}
              />
              <KpiCard
                title="Nómina"
                value={money(report.current.payrollTotal)}
                icon="people-outline"
                color={BLUE}
                delta={financeDelta("payrollTotal")}
                series={series.map((item) => item.payrollTotal)}
              />
            </View>
            <Card
              title="Ventas totales por mes"
              subtitle={`Últimos 12 meses hasta ${dateLabel(today)}. Se aplican cliente, área y tipo de operación; las fechas Desde/Hasta no aplican.`}
            >
              {monthlyLoading ? (
                <View style={styles.monthlyState}><ActivityIndicator color={BLUE} /><Text style={styles.stateText}>Cargando ventas mensuales…</Text></View>
              ) : monthlyError ? (
                <View style={styles.monthlyState}>
                  <Text style={styles.errorText}>No fue posible cargar las ventas mensuales: {monthlyError}</Text>
                  <Pressable accessibilityRole="button" onPress={() => setMonthlyRetry((value) => value + 1)} style={styles.retry}>
                    <Text style={styles.retryText}>Reintentar</Text>
                  </Pressable>
                </View>
              ) : monthlySales?.length ? (
                <MonthlySalesChart data={monthlySales} />
              ) : (
                <Text style={styles.empty}>No hay datos mensuales disponibles.</Text>
              )}
            </Card>
            <View style={styles.twoColumns}>
              <Card
                title="Venta, costo y margen por día"
                style={styles.wideCard}
              >
                <LineChart
                  data={series}
                  series={[
                    { key: "saleTotal", label: "Venta", color: BLUE },
                    { key: "costTotal", label: "Costo", color: CYAN },
                    { key: "marginTotal", label: "Margen", color: GREEN },
                  ]}
                />
              </Card>
              <Card title="Composición del costo" style={styles.mediumCard}>
                {report.costComposition.length ? (
                  <DonutChart data={report.costComposition} />
                ) : (
                  <Text style={styles.empty}>Sin costos en el período.</Text>
                )}
              </Card>
            </View>
            <View style={styles.bottomGrid}>
              <Card title="Margen por cliente" style={styles.wideCard}>
                <HorizontalBars
                  data={report.clients.slice(0, 8).map((item) => ({
                    name: item.name,
                    value: item.marginTotal,
                  }))}
                  valueLabel={money}
                />
              </Card>
              <StatusTile
                title="Operaciones cerradas"
                value={number(report.current.operationsClosed)}
                icon="checkmark-circle-outline"
                color={CYAN}
                detail={`Promedio ${money(report.current.operationsClosed ? report.current.saleTotal / report.current.operationsClosed : 0)}`}
              />
              <StatusTile
                title="Operaciones pendientes"
                value={number(report.current.operationsPending)}
                icon="hourglass-outline"
                color={ORANGE}
                detail={`Venta actual ${money(report.current.saleTotal)}`}
              />
              <StatusTile
                title="Cobertura de personal"
                value={percent(report.current.coveragePercent)}
                icon="people-circle-outline"
                color={CYAN}
                detail={`${number(report.current.workedShifts)} de ${number(report.current.plannedShifts)} turnos`}
              />
            </View>
            <ReceivablesSnapshot clientId={Number(clientId) || null} areaId={Number(areaId) || null} />
          </>
        ) : page === "operations" ? (
          <>
            <View style={styles.kpiGrid}>
              <KpiCard
                title="Turnos planeados"
                value={number(report.current.plannedShifts)}
                icon="calendar-outline"
                color={BLUE}
                delta={change(
                  report.current.plannedShifts,
                  report.previous.plannedShifts,
                )}
                series={series.map((item) => item.plannedShifts)}
              />
              <KpiCard
                title="Turnos trabajados"
                value={number(report.current.workedShifts)}
                icon="checkmark-done-outline"
                color={GREEN}
                delta={change(
                  report.current.workedShifts,
                  report.previous.workedShifts,
                )}
                series={series.map((item) => item.workedShifts)}
              />
              <KpiCard
                title="Cobertura"
                value={percent(report.current.coveragePercent)}
                icon="people-outline"
                color={CYAN}
                delta={
                  report.current.coveragePercent -
                  report.previous.coveragePercent
                }
                series={series.map((item) =>
                  item.plannedShifts
                    ? (item.workedShifts * 100) / item.plannedShifts
                    : 0,
                )}
              />
              <KpiCard
                title="Ausencias"
                value={number(report.current.absences)}
                icon="person-remove-outline"
                color={RED}
                delta={change(
                  report.current.absences,
                  report.previous.absences,
                )}
                series={series.map((item) => item.absences)}
              />
              <KpiCard
                title="Horas extra"
                value={number(report.current.extraHours, 1)}
                icon="time-outline"
                color={ORANGE}
                delta={change(
                  report.current.extraHours,
                  report.previous.extraHours,
                )}
                series={series.map((item) => item.extraHours)}
              />
              <KpiCard
                title="Unidades descargadas"
                value={number(report.current.dischargedUnits)}
                icon="cube-outline"
                color="#6D55D9"
                delta={change(
                  report.current.dischargedUnits,
                  report.previous.dischargedUnits,
                )}
                series={series.map((item) => item.dischargedUnits)}
              />
            </View>
            <View style={styles.twoColumns}>
              <Card
                title="Turnos planeados vs. trabajados"
                style={styles.wideCard}
              >
                <LineChart
                  data={series}
                  series={[
                    { key: "plannedShifts", label: "Planeados", color: BLUE },
                    { key: "workedShifts", label: "Trabajados", color: GREEN },
                  ]}
                />
              </Card>
              <Card title="Cobertura por cliente" style={styles.mediumCard}>
                <HorizontalBars
                  data={report.clients.slice(0, 8).map((item) => ({
                    name: item.name,
                    value: item.coveragePercent,
                  }))}
                  valueLabel={percent}
                  color={CYAN}
                />
              </Card>
            </View>
            <View style={styles.threeColumns}>
              <Card title="Estado contractual">
                <DonutChart data={report.contractStatus} valueLabel={number} />
              </Card>
              <Card title="Antigüedad del contrato">
                <HorizontalBars data={report.tenure} />
              </Card>
              <Card title="Tipo de contrato (activos)">
                <HorizontalBars data={report.contractTypes} color={BLUE} />
              </Card>
            </View>
            <View style={styles.twoColumns}>
              <Card title="Carga por tipo de operación" style={styles.wideCard}>
                <HorizontalBars
                  data={report.operationTypes.map((item) => ({
                    name: item.operationTypeName,
                    value:
                      item.operationType === "TURNO"
                        ? item.workedShifts
                        : item.dischargedUnits,
                  }))}
                />
              </Card>
              <Card title="Resumen operacional" style={styles.mediumCard}>
                <View style={styles.summaryList}>
                  {report.operationTypes.map((item) => (
                    <View key={item.operationType} style={styles.summaryRow}>
                      <Text style={styles.summaryName}>
                        {item.operationTypeName}
                      </Text>
                      <Text style={styles.summaryValue}>
                        {number(item.operations)} operaciones
                      </Text>
                    </View>
                  ))}
                </View>
              </Card>
            </View>
          </>
        ) : (
          <>
            <View style={styles.kpiGrid}>
              <KpiCard
                title="Venta"
                value={money(report.current.saleTotal)}
                icon="cash-outline"
                color={BLUE}
                delta={financeDelta("saleTotal")}
                series={series.map((item) => item.saleTotal)}
              />
              <KpiCard
                title="Costo"
                value={money(report.current.costTotal)}
                icon="pricetag-outline"
                color={CYAN}
                delta={financeDelta("costTotal")}
                series={series.map((item) => item.costTotal)}
              />
              <KpiCard
                title="Nómina"
                value={money(report.current.payrollTotal)}
                icon="people-outline"
                color={ORANGE}
                delta={financeDelta("payrollTotal")}
                series={series.map((item) => item.payrollTotal)}
              />
              <KpiCard
                title="Margen bruto"
                value={money(report.current.marginTotal)}
                icon="trending-up-outline"
                color={GREEN}
                delta={financeDelta("marginTotal")}
                series={series.map((item) => item.marginTotal)}
              />
              <KpiCard
                title="Margen"
                value={percent(report.current.marginPercent)}
                icon="percent-outline"
                color={CYAN}
                delta={
                  report.current.marginPercent - report.previous.marginPercent
                }
                series={series.map((item) =>
                  item.saleTotal
                    ? (item.marginTotal * 100) / item.saleTotal
                    : 0,
                )}
              />
            </View>
            <ReceivablesSnapshot clientId={Number(clientId) || null} areaId={Number(areaId) || null} />
            <View style={styles.twoColumns}>
              <Card title="Tendencia financiera" style={styles.wideCard}>
                <LineChart
                  data={series}
                  series={[
                    { key: "saleTotal", label: "Venta", color: BLUE },
                    { key: "costTotal", label: "Costo", color: CYAN },
                    { key: "marginTotal", label: "Margen", color: GREEN },
                  ]}
                />
              </Card>
              <Card title="Rentabilidad vs. volumen" style={styles.mediumCard}>
                <ScatterPlot clients={report.clients} />
              </Card>
            </View>
            <View style={styles.twoColumns}>
              <Card title="Venta por cliente" style={styles.wideCard}>
                <HorizontalBars
                  data={report.clients.slice(0, 10).map((item) => ({
                    name: item.name,
                    value: item.saleTotal,
                  }))}
                  valueLabel={money}
                  color={BLUE}
                />
              </Card>
              <Card title="Margen por cliente" style={styles.mediumCard}>
                <HorizontalBars
                  data={report.clients.slice(0, 10).map((item) => ({
                    name: item.name,
                    value: item.marginTotal,
                  }))}
                  valueLabel={money}
                  color={GREEN}
                />
              </Card>
            </View>
            <Card
              title="Detalle por cliente"
              subtitle="Selecciona un encabezado para ordenar la tabla."
            >
              <View style={styles.table}>
                <View style={[styles.tableRow, styles.tableHeader]}>
                  {(
                    [
                      ["name", "Cliente"],
                      ["saleTotal", "Venta"],
                      ["costTotal", "Costo"],
                      ["marginTotal", "Margen"],
                      ["marginPercent", "Margen %"],
                      ["operations", "Operaciones"],
                      ["workedShifts", "Turnos"],
                      ["coveragePercent", "Cobertura"],
                    ] as [ClientSortKey, string][]
                  ).map(([key, label]) => (
                    <Pressable
                      key={key}
                      style={[
                        styles.tableCell,
                        key === "name" && styles.clientCell,
                      ]}
                      onPress={() => {
                        if (sortKey === key) setAscending(!ascending);
                        else {
                          setSortKey(key);
                          setAscending(false);
                        }
                      }}
                    >
                      <Text style={styles.tableHeaderText}>
                        {label}
                        {sortKey === key ? (ascending ? " ↑" : " ↓") : ""}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {rows.map((client) => (
                  <View key={client.id} style={styles.tableRow}>
                    <Text style={[styles.tableCellText, styles.clientCell]}>
                      {client.name}
                    </Text>
                    <Text style={styles.tableCellText}>
                      {money(client.saleTotal)}
                    </Text>
                    <Text style={styles.tableCellText}>
                      {money(client.costTotal)}
                    </Text>
                    <Text
                      style={[
                        styles.tableCellText,
                        { color: client.marginTotal >= 0 ? GREEN : RED },
                      ]}
                    >
                      {money(client.marginTotal)}
                    </Text>
                    <Text style={styles.tableCellText}>
                      {percent(client.marginPercent)}
                    </Text>
                    <Text style={styles.tableCellText}>
                      {number(client.operations)}
                    </Text>
                    <Text style={styles.tableCellText}>
                      {number(client.workedShifts)}
                    </Text>
                    <Text style={styles.tableCellText}>
                      {percent(client.coveragePercent)}
                    </Text>
                  </View>
                ))}
              </View>
              <View style={styles.pagination}>
                <Pressable
                  disabled={tablePage === 0}
                  onPress={() => setTablePage(Math.max(0, tablePage - 1))}
                  style={styles.pageButton}
                >
                  <Ionicons name="chevron-back" size={17} color={INK} />
                </Pressable>
                <Text style={styles.pageText}>
                  Página {tablePage + 1} de {totalPages}
                </Text>
                <Pressable
                  disabled={tablePage + 1 >= totalPages}
                  onPress={() =>
                    setTablePage(Math.min(totalPages - 1, tablePage + 1))
                  }
                  style={styles.pageButton}
                >
                  <Ionicons name="chevron-forward" size={17} color={INK} />
                </Pressable>
              </View>
            </Card>
          </>
        )}
        <Text style={styles.footerNote}>
          Valores en COP. Las cifras pueden variar por redondeo. Información
          gerencial de acceso restringido.
        </Text>
        </ScreenContent>
        {page === "payroll" && payrollReport ? (
          <PayrollPrintTable
            report={payrollReport}
            rows={sortedPayrollRows}
            clientLabel={selectedClientLabel}
            documentQuery={documentQuery}
          />
        ) : null}
      </ScrollView>
    </DashboardRoot>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, flexDirection: "row", backgroundColor: BG },
  sidebar: {
    width: 225,
    backgroundColor: NAVY,
    paddingHorizontal: 16,
    paddingVertical: 24,
    alignSelf: "stretch",
  },
  sidebarCollapsed: { width: 68, paddingHorizontal: 8 },
  navList: { gap: 9 },
  navItem: {
    minHeight: 50,
    borderRadius: 11,
    paddingHorizontal: 13,
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },
  navItemCollapsed: {
    paddingHorizontal: 0,
    justifyContent: "center",
  },
  navItemActive: { backgroundColor: "#0D4D91" },
  navText: { color: "#BFD7F2", fontSize: 14, fontWeight: "600" },
  navTextActive: { color: "#fff" },
  sidebarBottom: {
    marginTop: "auto",
    borderTopWidth: 1,
    borderTopColor: "#416182",
    paddingTop: 16,
    gap: 14,
  },
  sidebarNotice: {
    flexDirection: "row",
    gap: 8,
  },
  sidebarFooterText: { color: "#AFC9E1", fontSize: 11, flex: 1 },
  sidebarToggle: {
    minHeight: 42,
    borderRadius: 9,
    backgroundColor: "#0B467F",
    paddingHorizontal: 11,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  sidebarToggleCollapsed: { paddingHorizontal: 0 },
  sidebarToggleText: { color: "#D7E9F8", fontSize: 12, fontWeight: "700" },
  content: { flex: 1 },
  contentInner: {
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 110,
    gap: 16,
    maxWidth: 1600,
    width: "100%",
    alignSelf: "center",
  },
  screenContent: { gap: 16 },
  flex: { flex: 1 },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 18,
  },
  pageTitle: { color: INK, fontSize: 30, fontWeight: "800" },
  periodText: { color: MUTED, fontSize: 13, marginTop: 5 },
  linkText: { color: CYAN, fontWeight: "700" },
  actionRow: { flexDirection: "row", alignItems: "center", gap: 9 },
  actionButton: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 9,
    paddingHorizontal: 12,
    height: 42,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  actionText: { color: INK, fontSize: 13, fontWeight: "700" },
  updated: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  updatedText: { color: INK, fontSize: 11 },
  filters: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
  filterBox: {
    flex: 1,
    minWidth: 170,
    maxWidth: 280,
    minHeight: 58,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 10,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  filterLabel: {
    color: MUTED,
    fontSize: 10,
    textTransform: "uppercase",
    fontWeight: "700",
    marginBottom: 2,
  },
  state: {
    minHeight: 420,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  stateText: { color: MUTED },
  errorText: { color: RED, fontWeight: "600" },
  retry: {
    backgroundColor: BLUE,
    borderRadius: 8,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  retryText: { color: "#fff", fontWeight: "700" },
  kpiGrid: { flexDirection: "row", gap: 12, flexWrap: "wrap" },
  monthlyChartRow: { flexDirection: "row", alignItems: "flex-start", width: "100%" },
  monthlyAxis: { width: 73, height: 184, marginTop: 13, justifyContent: "space-between", alignItems: "flex-end", paddingRight: 8 },
  monthlyAxisText: { color: MUTED, fontSize: 10 },
  monthlyScroll: { flex: 1 },
  monthlySelection: { color: INK, fontSize: 13, marginTop: 6, textTransform: "capitalize" },
  monthlySelectionValue: { fontWeight: "800" },
  monthlyNote: { color: MUTED, fontSize: 11, marginTop: 5 },
  monthlyState: { minHeight: 200, alignItems: "center", justifyContent: "center", gap: 12 },
  kpiCard: {
    flex: 1,
    minWidth: 205,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    padding: 15,
  },
  kpiHeader: { flexDirection: "row", alignItems: "center", gap: 9 },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  kpiTitle: { color: INK, fontWeight: "700", fontSize: 13 },
  kpiValue: { color: INK, fontWeight: "800", fontSize: 23, marginTop: 8 },
  summaryCardDetail: { color: MUTED, fontSize: 11, marginTop: 9 },
  deltaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    marginTop: 7,
  },
  delta: { fontWeight: "700", fontSize: 12 },
  deltaCaption: { color: MUTED, fontSize: 10, marginLeft: 3 },
  twoColumns: { flexDirection: "row", gap: 14, flexWrap: "wrap" },
  threeColumns: { flexDirection: "row", gap: 14, flexWrap: "wrap" },
  card: {
    flex: 1,
    minWidth: 300,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    padding: 16,
  },
  wideCard: { flex: 1.5, minWidth: 520 },
  mediumCard: { flex: 1, minWidth: 390 },
  cardTitle: { color: INK, fontSize: 16, fontWeight: "800", marginBottom: 3 },
  cardSubtitle: { color: MUTED, fontSize: 11, marginBottom: 9 },
  legend: { flexDirection: "row", gap: 16, marginVertical: 10 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  legendDot: { width: 9, height: 9, borderRadius: 5 },
  legendText: { fontSize: 11, color: INK },
  donutRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap" },
  donutLegend: { flex: 1, minWidth: 220 },
  breakdownRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: "#EEF2F7",
  },
  breakdownName: { color: INK, fontSize: 11, flex: 1 },
  breakdownValue: { color: INK, fontSize: 11, fontWeight: "600" },
  breakdownPercent: {
    color: MUTED,
    fontSize: 10,
    width: 42,
    textAlign: "right",
  },
  empty: { color: MUTED, paddingVertical: 45, textAlign: "center" },
  barList: { gap: 11, paddingTop: 14 },
  barRow: { flexDirection: "row", alignItems: "center", gap: 9 },
  barName: { width: 115, color: INK, fontSize: 11 },
  barTrack: {
    flex: 1,
    height: 16,
    backgroundColor: "#EDF1F6",
    borderRadius: 3,
    overflow: "hidden",
  },
  barFill: { height: "100%", borderRadius: 3 },
  barValue: {
    width: 90,
    textAlign: "right",
    color: INK,
    fontWeight: "700",
    fontSize: 10,
  },
  bottomGrid: { flexDirection: "row", gap: 14, flexWrap: "wrap" },
  statusTile: {
    minWidth: 205,
    flex: 0.5,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    padding: 16,
  },
  statusTitle: { color: INK, fontWeight: "800", fontSize: 13 },
  statusValueRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginVertical: 14,
  },
  statusValue: { color: INK, fontWeight: "800", fontSize: 28 },
  statusDetail: {
    borderTopWidth: 1,
    borderTopColor: "#E8EDF4",
    paddingTop: 10,
    color: MUTED,
    fontSize: 11,
  },
  summaryList: { marginTop: 12 },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: "#EDF1F5",
    paddingVertical: 13,
  },
  summaryName: { color: INK, fontWeight: "700" },
  summaryValue: { color: MUTED },
  table: { minWidth: 920, marginTop: 12 },
  tableRow: {
    flexDirection: "row",
    minHeight: 46,
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#E8EDF3",
  },
  tableHeader: { backgroundColor: "#EEF4FB", borderRadius: 6 },
  tableCell: { flex: 1, paddingHorizontal: 8 },
  tableCellText: { flex: 1, paddingHorizontal: 8, color: INK, fontSize: 11 },
  clientCell: { flex: 1.5 },
  tableHeaderText: { color: INK, fontWeight: "800", fontSize: 11 },
  payrollTableScroll: { width: "100%", marginTop: 12 },
  payrollTable: { minWidth: 2520 },
  payrollTableCell: {
    width: 112,
    flexShrink: 0,
    paddingHorizontal: 8,
  },
  payrollWideCell: { width: 180 },
  payrollTableCellText: {
    width: 112,
    flexShrink: 0,
    paddingHorizontal: 8,
    color: INK,
    fontSize: 11,
  },
  payrollTotalCell: { color: GREEN, fontWeight: "800" },
  pagination: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 10,
    marginTop: 12,
  },
  pageButton: {
    width: 34,
    height: 34,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: "center",
    justifyContent: "center",
  },
  pageText: { color: MUTED, fontSize: 11 },
  payrollResultCount: { color: MUTED, fontSize: 11, marginRight: "auto" },
  footerNote: { color: MUTED, fontSize: 10, marginTop: 2, marginBottom: 16 },
});
