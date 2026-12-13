import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Image,
  InteractionManager,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  useWindowDimensions,
  View,
} from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as ImagePicker from "expo-image-picker";
import * as Linking from "expo-linking";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Line, Polyline, Rect, Text as SvgText } from "react-native-svg";
import type { Session } from "@supabase/supabase-js";

import PdfViewer from "./components/pdf-viewer";
import ServiceStatements, { StatementAdminSettings } from "./components/service-statements";
import DirectorWebDashboard from "./components/director-web-dashboard";
import { DirectorReceivablesPanel, DirectorStatementCoverage, ReceivablesSnapshot } from "./components/director-receivables";
import { COLOMBIA_DEPARTMENTS, COLOMBIA_MUNICIPALITIES_BY_DEPARTMENT } from "./data/colombia-locations";
import { buildCedulaPdfFromPhotos, buildPdfFromPhotos } from "./lib/cedula-pdf";
import { exportContractors } from "./lib/contractor-export";
import { downloadContractorProfile } from "./lib/contractor-profile-export";
import { supabase } from "./lib/supabase";
import {
  cancelPersonnelRequest,
  changeContractorContract,
  checkContractorShiftAssignment,
  calculateAdminDirectPayroll,
  closeAdminDirectPayroll,
  createAdminUser,
  createContractorDraft,
  updateContractorInformation,
  createContractorNovelty,
  createContractorDocumentSignedUrl,
  createContractorProfilePhotoSignedUrl,
  createOperation,
  createDischargeOperation,
  createPersonnelRequest,
  finalizeOperation,
  finalizeDischargeOperation,
  activatePendingContractorIfReady,
  loadAdminData,
  loadAdminPayroll,
  loadAppData,
  loadContractorLastOperations,
  loadTodayContractorAssignments,
  loadContractorOnboardingStatuses,
  loadClientContractorProfile,
  loadClientContractorHistory,
  loadContractorDocuments,
  loadContractorActivationDocuments,
  loadContractorCurrentStatus,
  loadContractorHistory,
  loadContractorNovelties,
  loadContractorProfile,
  loadContractorWorkwearMovements,
  loadContractorWorkwearSummary,
  loadWorkwearStock,
  loadPendingWorkwearReturns,
  loadWorkwearStockMovements,
  loadWorkwearCoordinators,
  registerWorkwearStockEntry,
  confirmWorkwearWarehouseReceipt,
  loadAvailableContractorIds,
  loadAvailableDischargeContractorIds,
  loadAvailableContractorsForOperationEdit,
  loadAvailableServiceUnits,
  loadOperationChangeHistory,
  loadClosedOperationEditBlock,
  loadOperationAssignments,
  loadOperationAlerts,
  loadOperationById,
  loadOperationsByDate,
  loadOlderOperations,
  loadInitialOperations,
  loadDirectorReports,
  loadStatisticsSummary,
  loadUserContext,
  loadContractorOnboardingForm,
  loadContractorOnboardingContract,
  registerContractorWorkwearMovement,
  reviewOperation,
  reviewDischargeOperation,
  saveAdminArea,
  saveAdminClient,
  setAdminClientActive,
  saveAdminContract,
  saveAdminCostConcept,
  saveAdminCostRule,
  saveAdminPayrollRule,
  saveAdminExtraHourRate,
  saveAdminDirectExtraHourRate,
  saveAdminServiceUnitRate,
  saveAdminServiceUnitType,
  saveAdminServiceRate,
  saveAdminShift,
  saveAdminWorkwearType,
  sendContractorOnboardingEmail,
  selectContractorContractType,
  setUserActive,
  setUserRole,
  signContractorOnboardingContract,
  submitContractorOnboardingForm,
  terminateContractor,
  toggleUserClient,
  updateInProgressOperation,
  updateClosedOperation,
  updateAdminContractor,
  updateContractorNovelty,
  updateAdminDirectPayrollPeriod,
  updateAdminUserProfile,
  uploadContractorActivationDocument,
  uploadContractorDocument,
} from "./services/data";
import type { ContractorActivationDocumentType, ContractorDocumentTypeOption, ContractorPdfFile } from "./services/data";
import {
  createPerformanceTrace,
  finishPerformanceStage,
  finishPerformanceTrace,
  measurePerformanceStage,
  performanceNow,
  setPerformanceTraceRole,
  type PerformanceTrace,
} from "./services/performance";
import type {
  AdminData,
  AdminPayrollData,
  AppData,
  Assignment,
  ClientContractor,
  Contractor,
  ContractorOnboardingStatus,
  ContractorDocument,
  ContractorHistory,
  ContractorNovelty,
  ContractorNoveltyInput,
  ContractorNoveltySubtype,
  ContractorNoveltyType,
  ContractorOnboardingContract,
  ContractorOnboardingForm,
  ContractorOnboardingSubmission,
  ContractorContractSignatureEvidence,
  DirectorReportRankingItem,
  DirectorReportSeries,
  DirectorReportsSummary,
  Operation,
  OperationChangeHistoryItem,
  OperationStatus,
  PersonnelRequest,
  Role,
  RoleCode,
  ShiftAssignmentCheck,
  StatisticsSummary,
  TodayAssignmentSnapshot,
  UserContext,
  WorkwearMovement,
  WorkwearMovementType,
  WorkwearSummary,
} from "./types";

type Screen =
  | "admin-home"
  | "admin-contractors"
  | "admin-catalogs"
  | "operations"
  | "operation-detail"
  | "operation-edit"
  | "operation-closed-edit"
  | "initial"
  | "final"
  | "requests"
  | "new-request"
  | "staff"
  | "warehouse"
  | "create-contractor"
  | "contractor"
  | "document-preview"
  | "history-detail"
  | "statistics"
  | "statements"
  | "users";
type IconName = React.ComponentProps<typeof Ionicons>["name"];
type TabIconName = IconName | "hard-hat";

function showMessage(title: string, message: string) {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    window.alert(`${title}\n\n${message}`);
    return;
  }
  Alert.alert(title, message);
}

function confirmAction(title: string, message: string, confirmLabel: string, onConfirm: () => void) {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    if (window.confirm(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: "Cancelar", style: "cancel" },
    { text: confirmLabel, onPress: onConfirm },
  ]);
}

function shiftAssignmentLabel(assignment: ShiftAssignmentCheck["assignments"][number]) {
  return `${assignment.client} / ${assignment.area} / ${assignment.shift}`;
}

function handleShiftAssignmentCheck(
  contractor: Contractor,
  date: string,
  check: ShiftAssignmentCheck,
  onAdd: (confirmedSecondShift: boolean) => void,
) {
  if (check.status === "AVAILABLE") {
    onAdd(false);
    return;
  }
  if (check.status === "CONFIRM_REQUIRED") {
    confirmAction(
      "Confirmar segundo turno",
      `${contractor.fullName} ya está asignado a ${shiftAssignmentLabel(check.assignments[0])} el ${formatDate(date)}. ¿Deseas confirmar la asignación a este segundo turno?`,
      "Confirmar asignación",
      () => onAdd(true),
    );
    return;
  }
  if (check.status === "SAME_OPERATION") {
    showMessage(
      "Contratista ya asignado",
      "El contratista ya está asignado a esta Empresa / Área / Turno.",
    );
    return;
  }
  if (check.status === "LIMIT_REACHED") {
    showMessage(
      "Límite diario alcanzado",
      `${contractor.fullName} ya tiene dos turnos el ${formatDate(date)}:\n\n${check.assignments.map((item) => `• ${shiftAssignmentLabel(item)}`).join("\n")}`,
    );
    return;
  }
  showMessage(
    "Contratista no disponible",
    `${contractor.fullName} ya está asignado a un descargue el ${formatDate(date)}${check.assignments[0] ? ` en ${shiftAssignmentLabel(check.assignments[0])}` : ""}.`,
  );
}

const C = {
  navy: "#15285A",
  navy2: "#203A78",
  orange: "#F0441E",
  ink: "#17213A",
  muted: "#677187",
  bg: "#F4F6FA",
  line: "#E4E8F0",
  white: "#FFFFFF",
  green: "#148A5B",
  greenBg: "#E8F7F0",
  yellow: "#9A6B00",
  yellowBg: "#FFF5D6",
  orangeBg: "#FFF0E8",
  red: "#C93636",
  redBg: "#FDECEC",
  blueBg: "#EAF0FF",
};

const MAX_CEDULA_PDF_BYTES = 1_048_576;

type CedulaSide = "front" | "back";

async function normalizeSelfieUri(uri: string, width: number, height: number) {
  const squareSize = Math.min(width, height);
  const originX = Math.max(0, Math.round((width - squareSize) / 2));
  const originY = Math.max(0, Math.round((height - squareSize) / 2));
  const normalized = await manipulateAsync(uri, [
    { crop: { originX, originY, width: squareSize, height: squareSize } },
    { resize: { width: 1024, height: 1024 } },
  ], {
    compress: 0.72,
    format: SaveFormat.JPEG,
  });
  return normalized.uri;
}

async function imageUriToBase64(uri: string) {
  if (Platform.OS !== "web") {
    return FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
  }
  const response = await fetch(uri);
  const blob = await response.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("No fue posible leer la selfie."));
    reader.onloadend = () => {
      const value = String(reader.result ?? "");
      resolve(value.includes(",") ? value.split(",").pop() ?? "" : value);
    };
    reader.readAsDataURL(blob);
  });
}

const EMPTY_DATA: AppData = {
  clients: [],
  documentTypes: [],
  operations: [],
  operationHistoryIds: [],
  operationHistoryCursor: null,
  hasMoreOperations: false,
  operationHistoryExpanded: false,
  requests: [],
  contractors: [],
  todayAssignments: null,
  clientContractors: [],
  areas: [],
  shifts: [],
  serviceUnitTypes: [],
  attendanceStatuses: [],
  workwearTypes: [],
  terminationReasons: [],
  contractorDocumentTypes: [],
  contractTypes: [],
  users: [],
};

function mergeOperationCache(current: Operation[], incoming: Operation[]) {
  const byId = new Map(current.map((operation) => [operation.id, operation]));
  for (const operation of incoming) byId.set(operation.id, operation);
  return [...byId.values()].sort(
    (left, right) => right.date.localeCompare(left.date) || right.id - left.id,
  );
}

const tabsByRole: Record<Role, { label: string; icon: TabIconName; screen: Screen }[]> = {
  Coordinador: [
    { label: "Operación", icon: "briefcase-outline", screen: "operations" },
    { label: "Solicitudes", icon: "document-text-outline", screen: "requests" },
    { label: "Personal", icon: "people-outline", screen: "staff" },
    { label: "Informes", icon: "bar-chart-outline", screen: "statistics" },
  ],
  Cliente: [
    { label: "Operación", icon: "briefcase-outline", screen: "operations" },
    { label: "Solicitudes", icon: "document-text-outline", screen: "requests" },
    { label: "Personal", icon: "people-outline", screen: "staff" },
    { label: "Informes", icon: "bar-chart-outline", screen: "statistics" },
  ],
  Director: [
    { label: "Operación", icon: "briefcase-outline", screen: "operations" },
    { label: "Personal", icon: "people-outline", screen: "staff" },
    { label: "Actas y pagos", icon: "receipt-outline", screen: "statements" },
    { label: "Dotación", icon: "hard-hat", screen: "warehouse" },
    { label: "Informes", icon: "bar-chart-outline", screen: "statistics" },
  ],
  Administrador: [
    { label: "Inicio", icon: "grid-outline", screen: "admin-home" },
    { label: "Usuarios", icon: "people-outline", screen: "users" },
    { label: "Contratistas", icon: "id-card-outline", screen: "admin-contractors" },
    { label: "Catálogos", icon: "albums-outline", screen: "admin-catalogs" },
  ],
};

const detailScreens: Screen[] = [
  "operation-detail",
  "operation-edit",
  "operation-closed-edit",
  "initial",
  "final",
  "new-request",
  "contractor",
  "create-contractor",
  "document-preview",
  "history-detail",
];

function formatDate(value: string | null | undefined) {
  if (!value) return "Sin registro";
  const [year, month, day] = value.slice(0, 10).split("-");
  return `${day}/${month}/${year}`;
}

function formatDateRange(startDate: string, endDate: string) {
  return startDate === endDate
    ? formatDate(startDate)
    : `${formatDate(startDate)} – ${formatDate(endDate)}`;
}

function formatColombiaDateTime(value: string) {
  const [date, time = ""] = value.replace("T", " ").split(" ");
  return `${formatDate(date)}${time ? ` ⋅ ${time.slice(0, 5)}` : ""}`;
}

function formatBogotaTimestamp(value: string) {
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function todayIso() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function dateToIso(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isoToDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function addDays(value: Date, days: number) {
  const result = new Date(value);
  result.setDate(result.getDate() + days);
  return result;
}

function addDaysIso(value: string, days: number) {
  return dateToIso(addDays(isoToDate(value), days));
}

function addCalendarMonthsIso(value: string, months: number) {
  const date = isoToDate(value);
  const targetMonthStart = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const targetMonthEnd = new Date(targetMonthStart.getFullYear(), targetMonthStart.getMonth() + 1, 0);
  return dateToIso(new Date(
    targetMonthStart.getFullYear(),
    targetMonthStart.getMonth(),
    Math.min(date.getDate(), targetMonthEnd.getDate()),
  ));
}

function monthStartIso(value: string) {
  const date = isoToDate(value);
  return dateToIso(new Date(date.getFullYear(), date.getMonth(), 1));
}

function previousInclusiveDateRange(startDate: string, endDate: string) {
  const [startYear, startMonth, startDay] = startDate.split("-").map(Number);
  const [endYear, endMonth, endDay] = endDate.split("-").map(Number);
  const startDayIndex = Date.UTC(startYear, startMonth - 1, startDay) / 86_400_000;
  const endDayIndex = Date.UTC(endYear, endMonth - 1, endDay) / 86_400_000;
  const inclusiveDays = Math.max(1, Math.round(endDayIndex - startDayIndex) + 1);
  const previousEndDate = addDaysIso(startDate, -1);
  return {
    startDate: addDaysIso(previousEndDate, -(inclusiveDays - 1)),
    endDate: previousEndDate,
  };
}

function formatMonth(value: string) {
  const label = new Intl.DateTimeFormat("es-CO", {
    month: "long",
    year: "numeric",
  }).format(isoToDate(value));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(value);
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("es-CO", {
    maximumFractionDigits: value % 1 === 0 ? 0 : 1,
  }).format(value);
}

function formatShortNumber(value: number) {
  if (Math.abs(value) >= 1_000_000) return `${formatNumber(value / 1_000_000)} M`;
  if (Math.abs(value) >= 1_000) return `${formatNumber(value / 1_000)} mil`;
  return formatNumber(value);
}

function formatShortCurrency(value: number) {
  return `$${formatShortNumber(value)}`;
}

function showPdfError(cause: unknown) {
  const message = errorMessage(cause);
  if (Platform.OS === "web") window.alert(`No fue posible generar el PDF\n${message}`);
  else Alert.alert("No fue posible generar el PDF", message);
}

function errorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : "Ocurrió un error inesperado.";
  const postgresMessage = message.match(/P0001:\s*([^\n]+)/);
  if (postgresMessage?.[1]) return postgresMessage[1].trim();
  return message
    .replace(/^Failed to run sql query:\s*/i, "")
    .replace(/^ERROR:\s*/i, "")
    .trim();
}

function withTimeout<T>(promise: Promise<T>, milliseconds: number, message: string) {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error(message)), milliseconds);
    }),
  ]);
}

function onboardingTokenFromUrl() {
  if (Platform.OS !== "web") return "";
  const location = (globalThis as any).location;
  if (!location) return "";
  const search = new URLSearchParams(location.search ?? "");
  const directToken = search.get("token");
  if (directToken && String(location.pathname ?? "").includes("onboarding")) return directToken;
  const hash = String(location.hash ?? "");
  const hashQuery = hash.includes("?") ? hash.slice(hash.indexOf("?")) : "";
  return new URLSearchParams(hashQuery).get("token") ?? "";
}

function resetPasswordParamsFromUrl() {
  if (Platform.OS !== "web") return { active: false, code: "", accessToken: "", refreshToken: "", error: "" };
  const location = (globalThis as any).location;
  if (!location) return { active: false, code: "", accessToken: "", refreshToken: "", error: "" };
  const pathname = String(location.pathname ?? "");
  const hash = String(location.hash ?? "");
  const search = new URLSearchParams(location.search ?? "");
  const hashParams = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
  const hashType = hashParams.get("type") ?? "";
  const active = pathname.includes("reset-password")
    || hash.includes("reset-password")
    || (!!hashParams.get("access_token") && ["recovery", "invite"].includes(hashType));
  if (!active) return { active: false, code: "", accessToken: "", refreshToken: "", error: "" };
  return {
    active: true,
    code: search.get("code") ?? hashParams.get("code") ?? "",
    accessToken: hashParams.get("access_token") ?? "",
    refreshToken: hashParams.get("refresh_token") ?? "",
    error: search.get("error_description") ?? hashParams.get("error_description") ?? search.get("error") ?? hashParams.get("error") ?? "",
  };
}

function resetPasswordRedirectUrl() {
  const configured = process.env.EXPO_PUBLIC_WEB_URL;
  if (configured) return `${configured.replace(/\/$/, "")}/reset-password`;
  if (Platform.OS === "web" && typeof window !== "undefined") {
    return `${window.location.origin}/reset-password`;
  }
  return Linking.createURL("/reset-password");
}

function detectBrowser(userAgent: string) {
  if (/Edg\//i.test(userAgent)) return "Microsoft Edge";
  if (/Chrome\//i.test(userAgent)) return "Chrome";
  if (/Safari\//i.test(userAgent) && !/Chrome\//i.test(userAgent)) return "Safari";
  if (/Firefox\//i.test(userAgent)) return "Firefox";
  return "Desconocido";
}

function detectOperatingSystem(userAgent: string) {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "iOS";
  if (/Android/i.test(userAgent)) return "Android";
  if (/Windows/i.test(userAgent)) return "Windows";
  if (/Mac OS/i.test(userAgent)) return "macOS";
  if (/Linux/i.test(userAgent)) return "Linux";
  return "Desconocido";
}

async function sha256Text(value: string) {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.subtle) return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const digest = await cryptoApi.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

class LocationRequiredError extends Error {}

async function collectSignatureEvidence(): Promise<ContractorContractSignatureEvidence> {
  if (Platform.OS !== "web" || typeof navigator === "undefined") {
    throw new Error("La firma del contrato debe realizarse desde el enlace web.");
  }
  const location = await new Promise<GeolocationPosition>((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new LocationRequiredError("Debes activar la ubicación en tu dispositivo y permitirla en este navegador para firmar el contrato."));
      return;
    }
    try {
      navigator.geolocation.getCurrentPosition(resolve, (error) => {
        const message = error.code === 1
          ? "Debes permitir el acceso a tu ubicación para firmar el contrato. Activa el permiso de ubicación para este sitio en tu navegador y vuelve a intentarlo."
          : "No pudimos obtener tu ubicación. Activa la ubicación de tu dispositivo, verifica el permiso de este sitio y vuelve a intentarlo.";
        reject(new LocationRequiredError(message));
      }, { enableHighAccuracy: true, timeout: 15000 });
    } catch {
      reject(new LocationRequiredError("Debes activar la ubicación y permitir el acceso a este sitio para firmar el contrato."));
    }
  });
  if (!Number.isFinite(location.coords.latitude) || !Number.isFinite(location.coords.longitude)) {
    throw new LocationRequiredError("No pudimos obtener una ubicación válida. Verifica los permisos de ubicación y vuelve a intentarlo.");
  }
  const userAgent = navigator.userAgent || "";
  const fingerprint = await sha256Text([
    userAgent,
    navigator.language,
    `${screen.width}x${screen.height}`,
    String(new Date().getTimezoneOffset()),
  ].join("|"));
  return {
    browser: detectBrowser(userAgent),
    operatingSystem: detectOperatingSystem(userAgent),
    userAgent,
    deviceFingerprint: fingerprint,
    location: {
      latitude: location.coords.latitude,
      longitude: location.coords.longitude,
      accuracy: Number.isFinite(location.coords.accuracy) ? location.coords.accuracy : null,
    },
  };
}

export default function SupportApp() {
  const onboardingToken = onboardingTokenFromUrl();
  const resetPasswordParams = resetPasswordParamsFromUrl();
  const [booting, setBooting] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [context, setContext] = useState<UserContext | null>(null);
  const [data, setData] = useState<AppData>(EMPTY_DATA);
  const dataRef = useRef<AppData>(EMPTY_DATA);
  const [operationFeedLoading, setOperationFeedLoading] = useState(false);
  const [todayAssignmentsLoading, setTodayAssignmentsLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [screen, setScreen] = useState<Screen>("operations");
  const [activeTab, setActiveTab] = useState<Screen>("operations");
  const [selectedOperationId, setSelectedOperationId] = useState<number | null>(null);
  const [selectedContractorId, setSelectedContractorId] = useState<number | null>(null);
  const [selectedDocument, setSelectedDocument] = useState<ContractorDocument | null>(null);
  const [selectedHistory, setSelectedHistory] = useState<ContractorHistory | null>(null);
  const mountedRef = useRef(true);
  const hydrationIdRef = useRef(0);
  const hydratedUserIdRef = useRef<string | null>(null);
  const activePerformanceTraceRef = useRef<PerformanceTrace | null>(null);
  const pendingRenderRef = useRef<{ trace: PerformanceTrace; startedAt: number } | null>(null);
  const todayAssignmentsRequestRef = useRef<Promise<void> | null>(null);
  const initialPerformanceTraceRef = useRef<PerformanceTrace | null>(null);
  if (!initialPerformanceTraceRef.current) {
    initialPerformanceTraceRef.current = createPerformanceTrace("session_restore", Platform.OS);
    activePerformanceTraceRef.current = initialPerformanceTraceRef.current;
  }

  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  const hydrate = useCallback(async (nextSession: Session | null) => {
    const hydrationId = ++hydrationIdRef.current;
    hydratedUserIdRef.current = nextSession?.user.id ?? null;
    setSession(nextSession);
    if (!nextSession) {
      setContext(null);
      setData(EMPTY_DATA);
      setLoading(false);
      setBooting(false);
      return;
    }
    setLoading(true);
    setError("");
    let nextContext: UserContext | null = null;
    const performanceTrace = activePerformanceTraceRef.current
      ?? createPerformanceTrace("session_restore", Platform.OS);
    activePerformanceTraceRef.current = performanceTrace;
    try {
      nextContext = await measurePerformanceStage(
        performanceTrace,
        "context",
        () => withTimeout(
          loadUserContext(nextSession.user.id),
          12_000,
          "No fue posible validar la sesión. Revisa tu conexión e inténtalo nuevamente.",
        ),
      );
      setPerformanceTraceRole(performanceTrace, nextContext.roleCode);
      if (!mountedRef.current || hydrationId !== hydrationIdRef.current) return;
      setContext(nextContext);
      const home: Screen = nextContext.roleCode === "ADMIN" ? "admin-home" : "operations";
      setScreen(home);
      setActiveTab(home);
      const nextData = await measurePerformanceStage(
        performanceTrace,
        "data_total",
        () => withTimeout(
          loadAppData(nextContext!, performanceTrace),
          15_000,
          "La carga inicial tardó demasiado. Puedes reintentar desde la aplicación.",
        ),
      );
      if (!mountedRef.current || hydrationId !== hydrationIdRef.current) return;
      pendingRenderRef.current = { trace: performanceTrace, startedAt: performanceNow() };
      setData(nextData);
    } catch (cause) {
      if (!mountedRef.current || hydrationId !== hydrationIdRef.current) return;
      if (!performanceTrace.role) setPerformanceTraceRole(performanceTrace, "UNKNOWN");
      finishPerformanceTrace(performanceTrace);
      if (activePerformanceTraceRef.current?.id === performanceTrace.id) {
        activePerformanceTraceRef.current = null;
      }
      const message = errorMessage(cause);
      setError(message);
      hydratedUserIdRef.current = null;
      setData(EMPTY_DATA);
      if (!nextContext) {
        setSession(null);
        setContext(null);
      }
    } finally {
      if (mountedRef.current && hydrationId === hydrationIdRef.current) {
        setLoading(false);
        setBooting(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    let initialSessionHandled = false;
    const fallbackTimer = setTimeout(() => {
      if (!initialSessionHandled && mountedRef.current) {
        setError("No fue posible restaurar la sesión guardada. Intenta iniciar sesión nuevamente.");
        setBooting(false);
      }
    }, 8_000);

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mountedRef.current) return;

      const scheduleHydration = () => {
        // Reserve the user immediately so repeated SIGNED_IN events cannot
        // enqueue duplicate initial loads before the first one starts.
        hydratedUserIdRef.current = nextSession?.user.id ?? null;
        setTimeout(() => {
          if (mountedRef.current) void hydrate(nextSession);
        }, 0);
      };

      if (event === "INITIAL_SESSION") {
        initialSessionHandled = true;
        clearTimeout(fallbackTimer);
        const trace = initialPerformanceTraceRef.current;
        if (trace) {
          finishPerformanceStage(trace, "authentication", trace.startedAt, {
            sessionFound: Boolean(nextSession),
          });
          if (!nextSession) {
            setPerformanceTraceRole(trace, "ANONYMOUS");
            finishPerformanceTrace(trace);
          }
        }
        scheduleHydration();
        return;
      }

      if (event === "SIGNED_OUT") {
        scheduleHydration();
        return;
      }

      if (event === "SIGNED_IN") {
        if (nextSession && hydratedUserIdRef.current !== nextSession.user.id) {
          scheduleHydration();
        } else {
          setSession(nextSession);
        }
        return;
      }

      // Token refreshes and user metadata updates must not reload application
      // data or reset the current screen. A different user is still hydrated
      // defensively if an unexpected cross-tab event arrives.
      if (
        nextSession
        && hydratedUserIdRef.current
        && hydratedUserIdRef.current !== nextSession.user.id
      ) {
        scheduleHydration();
      } else {
        setSession(nextSession);
      }
    });

    return () => {
      mountedRef.current = false;
      clearTimeout(fallbackTimer);
      listener.subscription.unsubscribe();
    };
  }, [hydrate]);

  useEffect(() => {
    if (loading || booting || !context || !pendingRenderRef.current) return;
    const pending = pendingRenderRef.current;
    pendingRenderRef.current = null;
    const task = InteractionManager.runAfterInteractions(() => {
      finishPerformanceStage(pending.trace, "render", pending.startedAt);
      finishPerformanceTrace(pending.trace);
      if (activePerformanceTraceRef.current?.id === pending.trace.id) {
        activePerformanceTraceRef.current = null;
      }
    });
    return () => task.cancel();
  }, [booting, context, data, loading]);

  const refresh = useCallback(async () => {
    if (!context) return;
    const performanceTrace = createPerformanceTrace("refresh", Platform.OS);
    setPerformanceTraceRole(performanceTrace, context.roleCode);
    activePerformanceTraceRef.current = performanceTrace;
    setLoading(true);
    setError("");
    try {
      const nextData = await measurePerformanceStage(
        performanceTrace,
        "data_total",
        () => loadAppData(context, performanceTrace),
      );
      pendingRenderRef.current = { trace: performanceTrace, startedAt: performanceNow() };
      setData(nextData);
    } catch (cause) {
      finishPerformanceTrace(performanceTrace);
      if (activePerformanceTraceRef.current?.id === performanceTrace.id) {
        activePerformanceTraceRef.current = null;
      }
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, [context]);

  const commitData = useCallback((update: (current: AppData) => AppData) => {
    setData((current) => {
      const next = update(current);
      dataRef.current = next;
      return next;
    });
  }, []);

  const refreshTodayAssignments = useCallback(async () => {
    if (!context || (context.roleCode !== "DIRECTOR" && context.roleCode !== "COORDINATOR")) return;
    if (todayAssignmentsRequestRef.current) return todayAssignmentsRequestRef.current;
    setTodayAssignmentsLoading(true);
    const request = loadTodayContractorAssignments()
      .then((snapshot) => {
        if (mountedRef.current && hydratedUserIdRef.current === context.id) {
          commitData((current) => ({ ...current, todayAssignments: snapshot }));
        }
      })
      .catch((cause) => {
        if (mountedRef.current && hydratedUserIdRef.current === context.id) {
          commitData((current) => ({ ...current, todayAssignments: null }));
        }
        throw cause;
      })
      .finally(() => {
        todayAssignmentsRequestRef.current = null;
        if (mountedRef.current) setTodayAssignmentsLoading(false);
      });
    todayAssignmentsRequestRef.current = request;
    return request;
  }, [commitData, context?.id, context?.roleCode]);

  useEffect(() => {
    if (booting || loading || (screen !== "operations" && screen !== "staff")) return;
    void refreshTodayAssignments().catch(() => {});
  }, [booting, loading, screen, refreshTodayAssignments]);

  useEffect(() => {
    if (screen !== "operations" && screen !== "staff") return;
    const refreshOnResume = () => { void refreshTodayAssignments().catch(() => {}); };
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refreshOnResume();
    });
    const refreshOnVisible = () => {
      if (document.visibilityState === "visible") refreshOnResume();
    };
    if (Platform.OS === "web") document.addEventListener("visibilitychange", refreshOnVisible);
    const timer = setInterval(() => {
      if (dataRef.current.todayAssignments?.date !== todayIso()) refreshOnResume();
    }, 30_000);
    return () => {
      subscription.remove();
      if (Platform.OS === "web") document.removeEventListener("visibilitychange", refreshOnVisible);
      clearInterval(timer);
    };
  }, [screen, refreshTodayAssignments]);

  const refreshInitialOperationFeed = useCallback(async () => {
    setOperationFeedLoading(true);
    try {
      const initial = await loadInitialOperations();
      commitData((current) => ({
        ...current,
        operations: initial.items,
        operationHistoryIds: initial.historyIds,
        operationHistoryCursor: initial.nextCursor,
        hasMoreOperations: initial.hasMore,
        operationHistoryExpanded: false,
      }));
    } finally {
      setOperationFeedLoading(false);
    }
  }, [commitData]);

  const refreshOperationAlerts = useCallback(async () => {
    setOperationFeedLoading(true);
    try {
      const alerts = await loadOperationAlerts();
      commitData((current) => ({
        ...current,
        operations: mergeOperationCache(
          current.operations.filter(
            (operation) => operation.status !== "PENDIENTE" && operation.status !== "CAMBIOS_SOLICITADOS",
          ),
          alerts,
        ),
      }));
    } finally {
      setOperationFeedLoading(false);
    }
  }, [commitData]);

  const loadOperationDate = useCallback(async (date: string) => {
    setOperationFeedLoading(true);
    try {
      const operations = await loadOperationsByDate(date);
      commitData((current) => ({
        ...current,
        operations: mergeOperationCache(current.operations, operations),
      }));
      return operations;
    } finally {
      setOperationFeedLoading(false);
    }
  }, [commitData]);

  const loadMoreOperationHistory = useCallback(async () => {
    const cursor = dataRef.current.operationHistoryCursor;
    if (!cursor || operationFeedLoading) return;
    setOperationFeedLoading(true);
    try {
      const page = await loadOlderOperations(cursor);
      commitData((current) => ({
        ...current,
        operations: mergeOperationCache(current.operations, page.items),
        operationHistoryIds: [
          ...current.operationHistoryIds,
          ...page.items
            .map((operation) => operation.id)
            .filter((id) => !current.operationHistoryIds.includes(id)),
        ],
        operationHistoryCursor: page.nextCursor,
        hasMoreOperations: page.hasMore,
        operationHistoryExpanded: true,
      }));
    } finally {
      setOperationFeedLoading(false);
    }
  }, [commitData, operationFeedLoading]);

  const refreshSingleOperation = useCallback(async (
    operationId: number,
    refreshContractors = true,
  ) => {
    const previous = dataRef.current.operations.find((operation) => operation.id === operationId);
    const updated = await loadOperationById(operationId);
    const affectedContractorIds = [...new Set([
      ...(previous?.contractorIds ?? []),
      ...updated.contractorIds,
    ])];
    const [lastOperations, todayAssignments] = await Promise.all([
      context?.roleCode !== "CLIENT" && refreshContractors
        ? loadContractorLastOperations(affectedContractorIds)
        : Promise.resolve([]),
      context?.roleCode === "DIRECTOR" || context?.roleCode === "COORDINATOR"
        ? loadTodayContractorAssignments().catch(() => null)
        : Promise.resolve(null),
    ]);
    const lastByContractor = new Map(lastOperations.map((item) => [item.contractorId, item]));
    const today = todayIso();
    const recentStart = dateToIso(addDays(isoToDate(today), -2));

    commitData((current) => {
      const mergedOperations = mergeOperationCache(current.operations, [updated]);
      const historyIdSet = new Set(current.operationHistoryIds);
      if (
        (updated.date >= recentStart && updated.date <= today)
        || updated.status === "EN_CURSO"
      ) historyIdSet.add(updated.id);
      const historyIds = mergedOperations
        .filter((operation) => historyIdSet.has(operation.id))
        .map((operation) => operation.id);
      return {
        ...current,
        operations: mergedOperations,
        todayAssignments,
        operationHistoryIds: historyIds,
        contractors: refreshContractors
          ? current.contractors.map((contractor) => {
            if (!affectedContractorIds.includes(contractor.id)) return contractor;
            const latest = lastByContractor.get(contractor.id);
            return {
              ...contractor,
              lastClient: latest?.lastClient ?? "Sin operación",
              lastArea: latest?.lastArea ?? "Sin área",
              lastDate: latest?.lastDate ?? null,
            };
          })
          : current.contractors,
      };
    });
    return updated;
  }, [commitData, context?.roleCode]);

  const navigate = (next: Screen) => {
    setScreen(next);
    if (context && tabsByRole[context.role].some((tab) => tab.screen === next)) {
      setActiveTab(next);
    }
  };

  const openOperation = (id: number) => {
    setSelectedOperationId(id);
    navigate("operation-detail");
  };
  const openContractor = (id: number) => {
    setSelectedContractorId(id);
    navigate("contractor");
  };
  const openDocument = (document: ContractorDocument) => {
    setSelectedDocument(document);
    navigate("document-preview");
  };

  if (onboardingToken) return <PublicContractorOnboarding token={onboardingToken} />;
  if (resetPasswordParams.active) return <ResetPassword params={resetPasswordParams} />;
  if (booting) return <CenteredState label="Cargando Support Colombia..." />;
  if (!session || !context) {
    return (
      <Login
        initialError={error}
        busy={loading}
        onAuthenticationStart={() => {
          const trace = createPerformanceTrace("login", Platform.OS);
          activePerformanceTraceRef.current = trace;
          return trace;
        }}
      />
    );
  }

  const showTabs = !detailScreens.includes(screen);
  const selectedOperation = data.operations.find((item) => item.id === selectedOperationId) ?? null;
  const selectedContractor =
    data.contractors.find((item) => item.id === selectedContractorId) ?? null;
  const selectedClientContractor =
    data.clientContractors.find((item) => item.id === selectedContractorId) ?? null;

  if (context.roleCode === "ADMIN" && Platform.OS === "web") {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.safe} edges={["top"]}>
          <StatusBar barStyle="dark-content" backgroundColor={C.bg} />
          <AdminWebPortal
            context={context}
            data={data}
            loading={loading}
            error={error}
            onLogout={() => supabase.auth.signOut()}
            onRefresh={refresh}
          />
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView
        style={styles.safe}
        edges={showTabs && Platform.OS === "android"
          ? ["top", "left", "right"]
          : ["top", "left", "right", "bottom"]}
      >
        <StatusBar barStyle="dark-content" backgroundColor={C.bg} />
        <Header
          context={context}
          screen={screen}
          canGoBack={!showTabs}
          onBack={() => navigate(
            screen === "document-preview"
              ? "contractor"
              : screen === "operation-edit"
                ? "operation-detail"
                : activeTab,
          )}
          onLogout={() => supabase.auth.signOut()}
        />
        {error ? (
          <ErrorState message={error} onRetry={refresh} />
        ) : (
          <View style={styles.body}>
            {screen === "admin-home" && (
              <AdminMobileHome
                data={data}
                onNavigate={navigate}
              />
            )}
            {screen === "admin-contractors" && (
              <AdminContractorsMobile
                contractors={data.contractors}
                onRefresh={refresh}
              />
            )}
            {screen === "admin-catalogs" && (
              <AdminCatalogsMobile
                onRefresh={refresh}
              />
            )}
            {screen === "operations" && (
              <Operations
                context={context}
                operations={data.operations}
                contractors={data.contractors}
                todayAssignments={data.todayAssignments}
                historyIds={data.operationHistoryIds}
                hasMore={data.hasMoreOperations}
                historyExpanded={data.operationHistoryExpanded}
                loading={loading || operationFeedLoading}
                onRefreshInitial={refreshInitialOperationFeed}
                onRefreshAlerts={refreshOperationAlerts}
                onRefreshAssignments={refreshTodayAssignments}
                onLoadDate={loadOperationDate}
                onLoadMore={loadMoreOperationHistory}
                onOpen={openOperation}
                onInitial={() => navigate("initial")}
              />
            )}
            {screen === "operation-detail" && selectedOperation && (
              <OperationDetail
                context={context}
                operation={selectedOperation}
                onFinal={() => navigate("final")}
                onEdit={() => navigate("operation-edit")}
                onClosedEdit={() => navigate("operation-closed-edit")}
                onChanged={async () => {
                  await refreshSingleOperation(selectedOperation.id, false);
                  navigate("operations");
                }}
              />
            )}
            {screen === "operation-edit" && selectedOperation && (
              <EditOperation
                context={context}
                data={data}
                operation={selectedOperation}
                onSaved={async () => {
                  await refreshSingleOperation(selectedOperation.id);
                  navigate("operation-detail");
                }}
              />
            )}
            {screen === "operation-closed-edit" && selectedOperation && context.roleCode === "DIRECTOR" && (
              <ClosedOperationEditor
                data={data}
                operation={selectedOperation}
                onSaved={async () => {
                  await refreshSingleOperation(selectedOperation.id);
                  navigate("operation-detail");
                }}
              />
            )}
            {screen === "initial" && (
              <InitialOperation
                context={context}
                data={data}
                onSaved={async (operationId) => {
                  await refreshSingleOperation(operationId);
                  navigate("operations");
                }}
              />
            )}
            {screen === "final" && selectedOperation && (
              <FinalOperation
                operation={selectedOperation}
                contractors={data.contractors}
                onSaved={async () => {
                  await refreshSingleOperation(selectedOperation.id);
                  navigate("operations");
                }}
              />
            )}
            {screen === "requests" && (
              <Requests
                context={context}
                requests={data.requests}
                loading={loading}
                onRefresh={refresh}
                onNew={() => navigate("new-request")}
                onCancelled={refresh}
              />
            )}
            {screen === "new-request" && (
              <NewRequest
                context={context}
                data={data}
                onSaved={async () => {
                  await refresh();
                  navigate("requests");
                }}
              />
            )}
            {screen === "staff" && (
              context.role === "Cliente" ? (
                <ClientStaff contractors={data.clientContractors} onOpen={openContractor} />
              ) : (
                <Staff
                  context={context}
                  contractors={data.contractors}
                  todayAssignments={data.todayAssignments}
                  assignmentsLoading={todayAssignmentsLoading}
                  onRefreshAssignments={refreshTodayAssignments}
                  onOpen={openContractor}
                  onCreate={() => navigate("create-contractor")}
                />
              )
            )}
            {screen === "warehouse" && context.roleCode === "DIRECTOR" && (
              <WorkwearWarehouseScreen workwearTypes={data.workwearTypes} />
            )}
            {screen === "create-contractor" && (
              <CreateContractor
                documentTypes={data.documentTypes}
                onSaved={async (contractorId) => {
                  setSelectedContractorId(contractorId);
                  await refresh();
                  navigate("contractor");
                }}
              />
            )}
            {screen === "contractor" && context.role === "Cliente" && selectedClientContractor && (
              <ClientContractorProfile
                contractor={selectedClientContractor}
                onContractorRefreshed={(updatedContractor) => {
                  setData((current) => ({
                    ...current,
                    clientContractors: current.clientContractors.map((item) =>
                      item.id === updatedContractor.id ? updatedContractor : item,
                    ),
                  }));
                }}
                onDocument={openDocument}
                onHistory={(history) => {
                  setSelectedHistory(history);
                  navigate("history-detail");
                }}
              />
            )}
            {screen === "contractor" && context.role !== "Cliente" && selectedContractor && (
              <ContractorProfile
                context={context}
                contractor={selectedContractor}
                terminationReasons={data.terminationReasons}
                documentTypes={data.contractorDocumentTypes as ContractorDocumentTypeOption[]}
                contractTypes={data.contractTypes}
                workwearTypes={data.workwearTypes}
                onDocument={openDocument}
                onChanged={refresh}
                onContractorRefreshed={(updatedContractor) => {
                  setData((current) => ({
                    ...current,
                    contractors: current.contractors.map((item) =>
                      item.id === updatedContractor.id ? updatedContractor : item,
                    ),
                  }));
                }}
                onHistory={(history) => {
                  setSelectedHistory(history);
                  navigate("history-detail");
                }}
              />
            )}
            {screen === "document-preview" && selectedDocument && (
              <DocumentPreview document={selectedDocument} />
            )}
            {screen === "history-detail" && selectedHistory && (
              context.role === "Cliente" ? (
                <ClientHistoryDetail history={selectedHistory} />
              ) : (
                <HistoryDetail history={selectedHistory} />
              )
            )}
            {screen === "statistics" && (
              <Statistics context={context} data={data} />
            )}
            {screen === "statements" && context.roleCode === "DIRECTOR" && (
              <ServiceStatements Calendar={CalendarModal} />
            )}
            {screen === "users" && (
              <Users currentUserId={context.id} data={data} onChanged={refresh} />
            )}
          </View>
        )}
        {showTabs && (
          <BottomNav
            tabs={tabsByRole[context.role]}
            active={activeTab}
            onPress={navigate}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function PublicContractorOnboarding({ token }: { token: string }) {
  const [policyOpen, setPolicyOpen] = useState(false);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const sync = () => setPolicyOpen(window.history.state?.supportPolicyViewer === true);
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  const openPolicy = () => {
    if (Platform.OS === "web" && !window.history.state?.supportPolicyViewer) {
      window.history.pushState({ ...window.history.state, supportPolicyViewer: true }, "");
    }
    setPolicyOpen(true);
  };
  const closePolicy = () => {
    if (Platform.OS === "web" && window.history.state?.supportPolicyViewer) window.history.back();
    else setPolicyOpen(false);
  };
  const [form, setForm] = useState<ContractorOnboardingForm | null>(null);
  const [contract, setContract] = useState<ContractorOnboardingContract | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [contractReady, setContractReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dataSubmitted, setDataSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [signing, setSigning] = useState(false);
  const [signatureOpen, setSignatureOpen] = useState(false);
  const [onboardingProgress, setOnboardingProgress] = useState(0);
  const [onboardingStepLabel, setOnboardingStepLabel] = useState("");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [picker, setPicker] = useState<
    null | "blood" | "civil" | "transport" | "education" | "shirt" | "pant" | "shoe"
  >(null);
  const [selfieOpen, setSelfieOpen] = useState(false);
  const [selfieUri, setSelfieUri] = useState("");
  const [fields, setFields] = useState({
    bloodType: "",
    birthDate: "",
    birthPlace: "",
    civilStateId: 0,
    transportTypeId: 0,
    educationLevelId: 0,
    shirtSize: "",
    pantSize: "",
    shoeSize: "",
    emergencyContactName: "",
    emergencyContactRelationship: "",
    emergencyContactPhone: "",
    acceptsDataPolicy: false,
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const nextForm = await loadContractorOnboardingForm(token);
      setForm(nextForm);
      if (nextForm.status === "DATA_SUBMITTED") {
        const nextContract = await loadContractorOnboardingContract(token);
        setContract(nextContract);
        setContractReady(true);
        return;
      }
      setFields((current) => ({
        ...current,
        bloodType: current.bloodType || nextForm.catalogs.bloodTypes[0] || "",
        civilStateId: current.civilStateId || nextForm.catalogs.civilStates[0]?.id || 0,
        transportTypeId: current.transportTypeId || nextForm.catalogs.transportTypes[0]?.id || 0,
        educationLevelId: current.educationLevelId || nextForm.catalogs.educationLevels[0]?.id || 0,
        shirtSize: current.shirtSize || nextForm.catalogs.shirtSizes[0] || "",
        pantSize: current.pantSize || nextForm.catalogs.pantSizes[0] || "",
        shoeSize: current.shoeSize || nextForm.catalogs.shoeSizes[0] || "",
      }));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const stringOptions = (values: string[]) => values.map((name, index) => ({ id: index + 1, name }));
  const currentStringId = (values: string[], value: string) => Math.max(1, values.indexOf(value) + 1);
  const selectedName = (options: { id: number; name: string }[], id: number) =>
    options.find((option) => option.id === id)?.name ?? "Selecciona";
  const update = (key: keyof typeof fields, value: string | number | boolean) => {
    setFields((current) => ({ ...current, [key]: value }));
  };
  const setProgress = (progress: number, label: string) => {
    setOnboardingProgress(progress);
    setOnboardingStepLabel(label);
  };
  const loadContract = useCallback(async () => {
    const nextContract = await loadContractorOnboardingContract(token);
    setContract(nextContract);
    setContractReady(true);
  }, [token]);

  async function submit() {
    if (!form || saving) return;
    if (dataSubmitted) {
      setSaving(true);
      setSubmitError("");
      setProgress(88, "Abriendo contrato");
      try {
        await loadContract();
        setProgress(100, "Contrato listo");
      } catch (cause) {
        const message = errorMessage(cause);
        setSubmitError(message);
        showMessage("No fue posible abrir el contrato", message);
      } finally {
        setSaving(false);
      }
      return;
    }
    const requiredText = [
      fields.bloodType,
      fields.birthDate,
      fields.birthPlace,
      fields.shirtSize,
      fields.pantSize,
      fields.shoeSize,
      fields.emergencyContactName,
      fields.emergencyContactRelationship,
      fields.emergencyContactPhone,
    ];
    if (requiredText.some((value) => !String(value).trim()) || !fields.civilStateId || !fields.transportTypeId || !fields.educationLevelId) {
      showMessage("Completa el formulario", "Todos los campos son obligatorios.");
      return;
    }
    if (!/^3[0-9]{9}$/.test(fields.emergencyContactPhone.trim())) {
      const message = "Telefono de emergencia: ingresa 10 digitos comenzando por 3. Ejemplo: 3001234567.";
      setSubmitError(message);
      showMessage("Telefono de emergencia no valido", message);
      return;
    }
    if (!selfieUri) {
      showMessage("Falta selfie", "Toma una foto frontal antes de enviar.");
      return;
    }
    if (!fields.acceptsDataPolicy) {
      showMessage("Acepta la política", "Debes aceptar la política de tratamiento de datos personales.");
      return;
    }
    setSaving(true);
    setSubmitError("");
    setProgress(0, "Validando formulario");
    let saved = false;
    try {
      setProgress(20, "Preparando selfie");
      const selfieBase64 = await imageUriToBase64(selfieUri);
      setProgress(55, "Enviando información");
      const payload: ContractorOnboardingSubmission = {
        ...fields,
        selfieBase64,
        acceptsDataPolicy: fields.acceptsDataPolicy,
      };
      setProgress(70, "Procesando datos");
      await submitContractorOnboardingForm(token, payload);
      saved = true;
      setDataSubmitted(true);
      setProgress(88, "Generando contrato");
      await loadContract();
      setProgress(100, "Contrato listo");
    } catch (cause) {
      setProgress(0, "");
      const message = saved
        ? `Tus datos se guardaron, pero no pudimos abrir el contrato. Pulsa Abrir contrato para reintentar. ${errorMessage(cause)}`
        : errorMessage(cause);
      setSubmitError(message);
      showMessage("No fue posible enviar", message);
    } finally {
      setSaving(false);
    }
  }

  async function signContract(signatureBase64: string) {
    setSigning(true);
    setProgress(0, "Preparando firma");
    try {
      setProgress(25, "Consultando ubicación");
      const evidence = await collectSignatureEvidence();
      setProgress(55, "Firmando contrato");
      await signContractorOnboardingContract(token, signatureBase64, evidence);
      setProgress(100, "Contrato firmado");
      setSignatureOpen(false);
      setSubmitted(true);
    } catch (cause) {
      setProgress(0, "");
      showMessage(cause instanceof LocationRequiredError ? "Ubicación obligatoria" : "No fue posible firmar", errorMessage(cause));
    } finally {
      setSigning(false);
    }
  }

  if (loading) return <CenteredState label="Cargando formulario..." />;
  if (submitted) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.center}>
          <Ionicons name="checkmark-circle-outline" size={54} color={C.green} />
          <Text style={styles.errorTitle}>Contrato firmado</Text>
          <Text style={styles.subtitle}>Gracias. Support Colombia recibió tu información y contrato firmado correctamente.</Text>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }
  if (error || !form) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.center}>
          <Ionicons name="alert-circle-outline" size={48} color={C.red} />
          <Text style={styles.errorTitle}>No pudimos abrir el formulario</Text>
          <Text style={styles.subtitle}>{error || "El enlace no está disponible."}</Text>
          <PrimaryButton label="Reintentar" icon="refresh-outline" onPress={load} />
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }
  if (contractReady && contract) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.safe}>
          <StatusBar barStyle="dark-content" backgroundColor={C.bg} />
          <ContractReviewScreen
            contractorName={form.contractor.name}
            contract={contract}
            saving={signing}
            progress={onboardingProgress}
            progressLabel={onboardingStepLabel}
            onRefresh={loadContract}
            onSign={() => setSignatureOpen(true)}
          />
          <SignatureModal
            visible={signatureOpen}
            saving={signing}
            acceptanceText={contract.acceptanceText}
            onClose={() => setSignatureOpen(false)}
            onConfirm={signContract}
          />
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  const pickerConfig = {
    blood: {
      title: "Tipo de sangre",
      options: stringOptions(form.catalogs.bloodTypes),
      selectedId: currentStringId(form.catalogs.bloodTypes, fields.bloodType),
      onSelect: (id: number) => update("bloodType", form.catalogs.bloodTypes[id - 1] ?? ""),
    },
    civil: {
      title: "Estado civil",
      options: form.catalogs.civilStates,
      selectedId: fields.civilStateId,
      onSelect: (id: number) => update("civilStateId", id),
    },
    transport: {
      title: "Medio de transporte",
      options: form.catalogs.transportTypes,
      selectedId: fields.transportTypeId,
      onSelect: (id: number) => update("transportTypeId", id),
    },
    education: {
      title: "Grado de escolaridad",
      options: form.catalogs.educationLevels,
      selectedId: fields.educationLevelId,
      onSelect: (id: number) => update("educationLevelId", id),
    },
    shirt: {
      title: "Talla de camisa",
      options: stringOptions(form.catalogs.shirtSizes),
      selectedId: currentStringId(form.catalogs.shirtSizes, fields.shirtSize),
      onSelect: (id: number) => update("shirtSize", form.catalogs.shirtSizes[id - 1] ?? ""),
    },
    pant: {
      title: "Talla de pantalón",
      options: stringOptions(form.catalogs.pantSizes),
      selectedId: currentStringId(form.catalogs.pantSizes, fields.pantSize),
      onSelect: (id: number) => update("pantSize", form.catalogs.pantSizes[id - 1] ?? ""),
    },
    shoe: {
      title: "Talla de zapatos",
      options: stringOptions(form.catalogs.shoeSizes),
      selectedId: currentStringId(form.catalogs.shoeSizes, fields.shoeSize),
      onSelect: (id: number) => update("shoeSize", form.catalogs.shoeSizes[id - 1] ?? ""),
    },
  } as const;
  const activePicker = picker ? pickerConfig[picker] : null;

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="dark-content" backgroundColor={C.bg} />
        <ScrollView contentContainerStyle={styles.pageContent} keyboardShouldPersistTaps="handled">
          <View style={styles.publicHero}>
            <Image source={require("../assets/support-icon.png")} style={styles.headerLogo} resizeMode="contain" />
            <View style={styles.flex}>
              <Text style={styles.eyebrow}>REGISTRO DE CONTRATISTA</Text>
              <Text style={styles.greeting}>Completa tus datos</Text>
              <Text style={styles.subtitle}>{form.contractor.name} ⋅ CC {form.contractor.document}</Text>
            </View>
          </View>
          <FormCard title="Información personal">
            <Choice label="Tipo de sangre *" value={fields.bloodType} icon="water-outline" onPress={() => setPicker("blood")} />
            <Choice label="Fecha de nacimiento *" value={fields.birthDate || "Selecciona fecha"} icon="calendar-outline" onPress={() => setCalendarOpen(true)} />
            <Label text="Lugar de nacimiento *" />
            <Input icon="location-outline" value={fields.birthPlace} onChangeText={(value) => update("birthPlace", value.toUpperCase())} autoCapitalize="characters" />
            <Choice label="Estado civil *" value={selectedName(form.catalogs.civilStates, fields.civilStateId)} icon="heart-outline" onPress={() => setPicker("civil")} />
          </FormCard>
          <FormCard title="Información laboral y logística">
            <Choice label="Medio de transporte *" value={selectedName(form.catalogs.transportTypes, fields.transportTypeId)} icon="car-outline" onPress={() => setPicker("transport")} />
            <Choice label="Grado de escolaridad *" value={selectedName(form.catalogs.educationLevels, fields.educationLevelId)} icon="school-outline" onPress={() => setPicker("education")} />
            <Choice label="Talla de camisa *" value={fields.shirtSize} icon="shirt-outline" onPress={() => setPicker("shirt")} />
            <Choice label="Talla de pantalón *" value={fields.pantSize} icon="resize-outline" onPress={() => setPicker("pant")} />
            <Choice label="Talla de zapatos *" value={fields.shoeSize} icon="footsteps-outline" onPress={() => setPicker("shoe")} />
          </FormCard>
          <FormCard title="Contacto de emergencia">
            <Label text="Nombre *" />
            <Input icon="person-outline" value={fields.emergencyContactName} onChangeText={(value) => update("emergencyContactName", value.toUpperCase())} autoCapitalize="characters" />
            <Label text="Parentesco *" />
            <Input icon="people-outline" value={fields.emergencyContactRelationship} onChangeText={(value) => update("emergencyContactRelationship", value.toUpperCase())} autoCapitalize="characters" />
            <Label text="Teléfono *" />
            <Input icon="call-outline" value={fields.emergencyContactPhone} onChangeText={(value) => update("emergencyContactPhone", value)} keyboardType="phone-pad" />
            {!!fields.emergencyContactPhone && !/^3[0-9]{9}$/.test(fields.emergencyContactPhone.trim()) && <Text style={{ color: C.red }}>Ingresa 10 digitos comenzando por 3. Ejemplo: 3001234567.</Text>}
          </FormCard>
          <FormCard title="Foto de perfil">
            <Notice icon="camera-outline" text="Tómate una foto frontal, con buena luz y el rostro centrado. Esta será tu foto de perfil." />
            <Pressable style={styles.uploadCard} onPress={() => setSelfieOpen(true)}>
              <View style={styles.pdfIcon}>
                <Ionicons name={selfieUri ? "checkmark-circle-outline" : "camera-outline"} size={23} color={selfieUri ? C.green : C.orange} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.cardTitle}>{selfieUri ? "Selfie lista" : "Tomar selfie"}</Text>
                <Text style={styles.cardMeta}>{selfieUri ? "Puedes repetir la foto si lo necesitas." : "Foto frontal obligatoria."}</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={C.muted} />
            </Pressable>
            {selfieUri ? <Image source={{ uri: selfieUri }} style={styles.selfiePreview} resizeMode="cover" /> : null}
          </FormCard>
          <FormCard title="Tratamiento de datos personales">
            <Notice icon="document-text-outline" text="Lee la política antes de enviar. El check quedará guardado como evidencia de aceptación." />
            <SecondaryButton label="Ver política PDF" icon="document-text-outline" onPress={openPolicy} />
            <Pressable style={styles.policyCheckRow} onPress={() => update("acceptsDataPolicy", !fields.acceptsDataPolicy)}>
              <View style={[styles.checkbox, fields.acceptsDataPolicy && styles.checkboxOn]}>
                {fields.acceptsDataPolicy ? <Ionicons name="checkmark" size={14} color={C.white} /> : null}
              </View>
              <Text style={styles.noticeText}>{form.policy.acceptanceText}</Text>
            </Pressable>
          </FormCard>
          <PrimaryButton
            label={saving ? `${onboardingStepLabel || "Enviando"}... ${onboardingProgress}%` : dataSubmitted ? "Abrir contrato" : "Enviar información"}
            icon="send-outline"
            disabled={saving}
            onPress={submit}
          />
          {submitError ? <Notice icon="alert-circle-outline" text={submitError} tone="error" /> : null}
          {saving ? (
            <View style={styles.activationProgressWrap}>
              <View style={[styles.activationProgressFill, { width: `${onboardingProgress}%` }]} />
            </View>
          ) : null}
        </ScrollView>
        {policyOpen && (
          <Modal visible onRequestClose={closePolicy}>
            <View style={{ flex: 1, padding: 12, gap: 8, backgroundColor: C.white }}>
              <SecondaryButton label="Volver al formulario" icon="arrow-back-outline" onPress={closePolicy} />
              {Platform.OS === "web" ? React.createElement("iframe", {
                title: "Política de tratamiento de datos personales",
                src: "/policy-reader.html",
                "data-pdf": form.policy.url,
                style: { flex: 1, width: "100%", border: 0 },
              }) : <PdfViewer uri={form.policy.url} onError={(message) => Alert.alert("PDF", message)} />}
            </View>
          </Modal>
        )}
        <CalendarModal
          visible={calendarOpen}
          selectedDate={fields.birthDate || null}
          defaultDate="2000-01-01"
          title="Fecha de nacimiento"
          onClose={() => setCalendarOpen(false)}
          onSelect={(date) => {
            update("birthDate", date);
            setCalendarOpen(false);
          }}
        />
        <DropdownModal
          visible={Boolean(activePicker)}
          title={activePicker?.title ?? ""}
          options={activePicker?.options ?? []}
          selectedId={activePicker?.selectedId ?? 0}
          onClose={() => setPicker(null)}
          onSelect={(id) => {
            activePicker?.onSelect(id);
            setPicker(null);
          }}
        />
        <SelfieCaptureModal
          visible={selfieOpen}
          currentUri={selfieUri}
          onClose={() => setSelfieOpen(false)}
          onReady={(uri) => {
            setSelfieUri(uri);
            setSelfieOpen(false);
          }}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function ContractReviewScreen({
  contractorName,
  contract,
  saving,
  progress,
  progressLabel,
  onRefresh,
  onSign,
}: {
  contractorName: string;
  contract: ContractorOnboardingContract;
  saving: boolean;
  progress: number;
  progressLabel: string;
  onRefresh: () => void;
  onSign: () => void;
}) {
  const pdfUri = `${contract.contractUrl}#toolbar=0&navpanes=0&scrollbar=1`;
  const openFullContract = async () => {
    try {
      await Linking.openURL(pdfUri);
    } catch (cause) {
      Alert.alert("No fue posible abrir el contrato", errorMessage(cause));
    }
  };
  return (
    <View style={styles.contractPage}>
      <View style={styles.publicHero}>
        <Image source={require("../assets/support-icon.png")} style={styles.headerLogo} resizeMode="contain" />
        <View style={styles.flex}>
          <Text style={styles.eyebrow}>CONTRATO DIGITAL</Text>
          <Text style={styles.greeting}>Revisa tu contrato</Text>
          <Text style={styles.subtitle}>{contractorName}</Text>
        </View>
      </View>
      <View style={styles.contractViewerCard}>
        {Platform.OS === "web" ? (
          <View style={styles.contractWebViewer}>
            <Ionicons name="document-text-outline" size={42} color={C.orange} />
            <Text style={styles.errorTitle}>Contrato completo listo para revisar</Text>
            <Text style={styles.subtitle}>
              Ábrelo en una pestaña segura para leer todas las páginas antes de firmar.
            </Text>
            <Pressable style={styles.contractOpenButton} onPress={openFullContract}>
              <Ionicons name="open-outline" size={18} color={C.white} />
              <Text style={styles.primaryButtonText}>Abrir contrato completo</Text>
            </Pressable>
          </View>
        ) : (
          <PdfViewer uri={contract.contractUrl} onError={(message) => Alert.alert("PDF", message)} />
        )}
      </View>
      <Notice icon="information-circle-outline" text="Lee todo el contrato antes de firmar. La URL del documento es temporal y privada." />
      <View style={styles.rowActions}>
        <SecondaryButton label="Recargar contrato" icon="refresh-outline" onPress={onRefresh} />
        <PrimaryButton label={saving ? `${progressLabel || "Firmando"}... ${progress}%` : "Firmar contrato"} icon="create-outline" disabled={saving} onPress={onSign} />
      </View>
      {saving ? (
        <View style={styles.activationProgressWrap}>
          <View style={[styles.activationProgressFill, { width: `${progress}%` }]} />
        </View>
      ) : null}
    </View>
  );
}

function SignatureModal({
  visible,
  saving,
  acceptanceText,
  onClose,
  onConfirm,
}: {
  visible: boolean;
  saving: boolean;
  acceptanceText: string;
  onClose: () => void;
  onConfirm: (signatureBase64: string) => void;
}) {
  const canvasRef = useRef<any>(null);
  const drawingRef = useRef(false);
  const hasSignatureRef = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);
  const [hasSignature, setHasSignature] = useState(false);

  const prepareCanvas = () => {
    const canvas = canvasRef.current;
    const rect = canvas?.getBoundingClientRect?.();
    const context = canvas?.getContext?.("2d");
    if (!canvas || !rect || !context) return null;
    const pixelRatio = Math.max(1, Math.min(3, Number((globalThis as any).devicePixelRatio ?? 1)));
    const nextWidth = Math.max(1, Math.round(rect.width * pixelRatio));
    const nextHeight = Math.max(1, Math.round(rect.height * pixelRatio));
    if (canvas.width !== nextWidth || canvas.height !== nextHeight) {
      canvas.width = nextWidth;
      canvas.height = nextHeight;
    }
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    return { canvas, context, rect };
  };
  const pointFromEvent = (event: any) => {
    const canvas = canvasRef.current;
    const rect = canvas?.getBoundingClientRect?.();
    if (!rect) return { x: 0, y: 0 };
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const canvasContext = () => canvasRef.current?.getContext?.("2d");
  const clear = () => {
    const prepared = prepareCanvas();
    if (!prepared) return;
    const { context, rect } = prepared;
    context.clearRect(0, 0, rect.width, rect.height);
    context.fillStyle = "#FFFFFF";
    context.fillRect(0, 0, rect.width, rect.height);
    hasSignatureRef.current = false;
    setHasSignature(false);
  };
  const begin = (event: any) => {
    if (Platform.OS !== "web") return;
    event.preventDefault?.();
    const prepared = prepareCanvas();
    const context = canvasContext();
    if (!context || !prepared) return;
    const point = pointFromEvent(event);
    activePointerIdRef.current = typeof event.pointerId === "number" ? event.pointerId : null;
    prepared.canvas.setPointerCapture?.(event.pointerId);
    drawingRef.current = true;
    context.beginPath();
    context.moveTo(point.x, point.y);
  };
  const move = (event: any) => {
    if (!drawingRef.current || Platform.OS !== "web") return;
    if (activePointerIdRef.current !== null && event.pointerId !== activePointerIdRef.current) return;
    event.preventDefault?.();
    const context = canvasContext();
    if (!context) return;
    const point = pointFromEvent(event);
    context.lineTo(point.x, point.y);
    context.strokeStyle = "#15285A";
    context.lineWidth = 3;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.stroke();
    hasSignatureRef.current = true;
    setHasSignature(true);
  };
  const end = (event?: any) => {
    if (activePointerIdRef.current !== null && event?.pointerId !== activePointerIdRef.current) return;
    canvasRef.current?.releasePointerCapture?.(event?.pointerId);
    activePointerIdRef.current = null;
    drawingRef.current = false;
  };
  const confirm = () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasSignatureRef.current) {
      Alert.alert("Firma requerida", "Dibuja tu firma antes de confirmar.");
      return;
    }
    onConfirm(canvas.toDataURL("image/png"));
  };

  useEffect(() => {
    if (!visible || Platform.OS !== "web") return;
    const timer = setTimeout(clear, 80);
    return () => clearTimeout(timer);
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.signatureCard}>
          <View style={styles.modalHeader}>
            <View>
              <Text style={styles.modalTitle}>Firma del contrato</Text>
              <Text style={styles.cardMeta}>Firma dentro del recuadro con tu dedo o mouse.</Text>
            </View>
            <Pressable style={styles.closeButton} onPress={onClose} disabled={saving}>
              <Ionicons name="close" size={24} color={C.navy} />
            </Pressable>
          </View>
          {Platform.OS === "web" ? (
            React.createElement("canvas", {
              ref: canvasRef,
              width: 760,
              height: 230,
              onPointerDown: begin,
              onPointerMove: move,
              onPointerUp: end,
              onPointerCancel: end,
              style: {
                width: "100%",
                height: 230,
                border: "1px solid #DDE3EF",
                borderRadius: 18,
                background: "#FFFFFF",
                touchAction: "none",
              },
            } as any)
          ) : (
            <Notice icon="desktop-outline" text="La firma digital del contrato debe realizarse desde el formulario web." />
          )}
          <Notice icon="shield-checkmark-outline" text={acceptanceText} />
          <Text style={styles.cardMeta}>Para firmar debes activar la ubicación de tu dispositivo y permitir el acceso a este sitio. Al confirmar se solicitará el permiso.</Text>
          <View style={styles.rowActions}>
            <SecondaryButton label="Limpiar firma" icon="trash-outline" onPress={clear} disabled={saving || Platform.OS !== "web"} />
            <SecondaryButton label="Cancelar" icon="close-outline" onPress={onClose} disabled={saving} />
            <PrimaryButton label={saving ? "Firmando..." : "Confirmar firma"} icon="checkmark-circle-outline" disabled={saving || !hasSignature || Platform.OS !== "web"} onPress={confirm} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function Login({
  initialError,
  busy,
  onAuthenticationStart,
}: {
  initialError: string;
  busy: boolean;
  onAuthenticationStart: () => PerformanceTrace;
}) {
  const [email, setEmail] = useState("coordinador.demo@supportcolombia.com");
  const [password, setPassword] = useState("");
  const [secure, setSecure] = useState(true);
  const [remember, setRemember] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState(initialError);

  useEffect(() => {
    setMessage(initialError);
  }, [initialError]);

  const signIn = async () => {
    if (!email.trim() || !password) {
      setMessage("Ingresa tu correo y contraseña.");
      return;
    }
    setSubmitting(true);
    setMessage("");
    const performanceTrace = onAuthenticationStart();
    const authenticationStartedAt = performanceNow();
    try {
      const result = await withTimeout(
        supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        }),
        15_000,
        "El inicio de sesión tardó demasiado. Revisa tu conexión e inténtalo nuevamente.",
      );
      finishPerformanceStage(performanceTrace, "authentication", authenticationStartedAt, {
        success: !result.error,
      });
      if (result.error) {
        setPerformanceTraceRole(performanceTrace, "UNAUTHENTICATED");
        finishPerformanceTrace(performanceTrace);
        setMessage("Correo o contraseña incorrectos.");
      }
    } catch (cause) {
      finishPerformanceStage(performanceTrace, "authentication", authenticationStartedAt, {
        success: false,
      });
      setPerformanceTraceRole(performanceTrace, "UNAUTHENTICATED");
      finishPerformanceTrace(performanceTrace);
      setMessage(errorMessage(cause));
    } finally {
      setSubmitting(false);
    }
  };

  const recover = async () => {
    if (!email.trim()) {
      setMessage("Ingresa tu correo para recuperar el acceso.");
      return;
    }
    setSubmitting(true);
    setMessage("");
    const result = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: resetPasswordRedirectUrl(),
    });
    setSubmitting(false);
    if (result.error) {
      setMessage("No fue posible enviar el correo de recuperación. Intenta nuevamente.");
    } else {
      Alert.alert("Correo enviado", "Te enviamos un correo para restablecer tu contraseña.");
    }
  };

  return (
    <SafeAreaProvider>
      <LinearGradient colors={["#F8FAFF", "#EEF2FA"]} style={styles.loginPage}>
        <StatusBar barStyle="dark-content" backgroundColor="#F8FAFF" />
        <ScrollView contentContainerStyle={styles.loginScroll} keyboardShouldPersistTaps="handled">
          <Image
            source={require("../assets/login-logo.png")}
            style={styles.loginLogo}
            resizeMode="contain"
          />
          <View style={styles.loginCard}>
            <Text style={styles.loginTitle}>Bienvenido</Text>
            <Text style={styles.subtitle}>Ingresa a tu cuenta para continuar</Text>
            <Label text="Correo electrónico" />
            <Input icon="mail-outline" value={email} onChangeText={setEmail} autoCapitalize="none" />
            <Label text="Contraseña" />
            <View style={styles.inputWrap}>
              <Ionicons name="lock-closed-outline" size={20} color={C.muted} />
              <TextInput
                value={password}
                onChangeText={setPassword}
                secureTextEntry={secure}
                style={styles.input}
              />
              <Pressable onPress={() => setSecure((value) => !value)}>
                <Ionicons name={secure ? "eye-outline" : "eye-off-outline"} size={20} color={C.muted} />
              </Pressable>
            </View>
            <View style={styles.loginOptions}>
              <Pressable style={styles.row} onPress={() => setRemember((value) => !value)}>
                <View style={[styles.checkbox, remember && styles.checkboxOn]}>
                  {remember && <Ionicons name="checkmark" color={C.white} size={14} />}
                </View>
                <Text style={styles.smallText}>Recordarme</Text>
              </Pressable>
              <Pressable onPress={recover}>
                <Text style={styles.link}>¿Olvidaste tu contraseña?</Text>
              </Pressable>
            </View>
            {message ? <Text style={styles.errorText}>{message}</Text> : null}
            <PrimaryButton
              label={submitting || busy ? "Ingresando..." : "Iniciar sesión"}
              icon="arrow-forward"
              disabled={submitting || busy}
              onPress={signIn}
            />
          </View>
          <Text style={styles.loginFooter}>Acceso seguro ⋅ Support Colombia 2026</Text>
        </ScrollView>
      </LinearGradient>
    </SafeAreaProvider>
  );
}

function ResetPassword({
  params,
}: {
  params: ReturnType<typeof resetPasswordParamsFromUrl>;
}) {
  const [ready, setReady] = useState(false);
  const [recoverySessionReady, setRecoverySessionReady] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [message, setMessage] = useState(params.error ? decodeURIComponent(params.error) : "");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [secure, setSecure] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    const establishRecoverySession = async () => {
      if (params.error) {
        setRecoverySessionReady(false);
        setReady(true);
        return;
      }
      try {
        if (params.code) {
          const { error } = await supabase.auth.exchangeCodeForSession(params.code);
          if (error) throw error;
        } else if (params.accessToken && params.refreshToken) {
          const { error } = await supabase.auth.setSession({
            access_token: params.accessToken,
            refresh_token: params.refreshToken,
          });
          if (error) throw error;
        } else {
          throw new Error("El enlace de recuperación no contiene un código válido.");
        }
        if (active) {
          setMessage("");
          setRecoverySessionReady(true);
          setReady(true);
        }
      } catch (cause) {
        if (active) {
          setMessage(errorMessage(cause));
          setRecoverySessionReady(false);
          setReady(true);
        }
      }
    };
    void establishRecoverySession();
    return () => {
      active = false;
    };
  }, [params.accessToken, params.code, params.error, params.refreshToken]);

  const goToLogin = async () => {
    await supabase.auth.signOut();
    if (Platform.OS === "web" && typeof window !== "undefined") {
      window.history.replaceState({}, "", "/");
      window.location.reload();
    }
  };

  const savePassword = async () => {
    if (newPassword.length < 8) {
      setMessage("La nueva contraseña debe tener al menos 8 caracteres.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setMessage("Las contraseñas no coinciden.");
      return;
    }
    setSaving(true);
    setMessage("");
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      setMessage("No fue posible actualizar la contraseña. Solicita un nuevo enlace e intenta nuevamente.");
      setSaving(false);
      return;
    }
    await supabase.auth.signOut();
    setSaving(false);
    setCompleted(true);
  };

  return (
    <SafeAreaProvider>
      <LinearGradient colors={["#F8FAFF", "#EEF2FA"]} style={styles.loginPage}>
        <StatusBar barStyle="dark-content" backgroundColor="#F8FAFF" />
        <ScrollView contentContainerStyle={styles.loginScroll} keyboardShouldPersistTaps="handled">
          <Image source={require("../assets/login-logo.png")} style={styles.loginLogo} resizeMode="contain" />
          <View style={styles.loginCard}>
            <Text style={styles.loginTitle}>{completed ? "Contraseña actualizada" : "Restablecer contraseña"}</Text>
            <Text style={styles.subtitle}>
              {completed
                ? "Ya puedes iniciar sesión con tu nueva contraseña."
                : "Crea una nueva contraseña para recuperar tu acceso a Support Colombia."}
            </Text>
            {!ready ? (
              <View style={styles.centerCard}>
                <ActivityIndicator color={C.navy} />
                <Text style={styles.subtitle}>Validando enlace seguro...</Text>
              </View>
            ) : completed ? (
              <PrimaryButton label="Ir al login" icon="arrow-forward" onPress={goToLogin} />
            ) : !recoverySessionReady ? (
              <>
                <Notice icon="alert-circle-outline" tone="error" text={message || "El enlace de recuperación no es válido o ya expiró."} />
                <PrimaryButton label="Volver al login" icon="arrow-back-outline" onPress={goToLogin} />
              </>
            ) : (
              <>
                <Label text="Nueva contraseña" />
                <View style={styles.inputWrap}>
                  <Ionicons name="lock-closed-outline" size={20} color={C.muted} />
                  <TextInput
                    value={newPassword}
                    onChangeText={setNewPassword}
                    secureTextEntry={secure}
                    style={styles.input}
                    autoCapitalize="none"
                  />
                  <Pressable onPress={() => setSecure((value) => !value)}>
                    <Ionicons name={secure ? "eye-outline" : "eye-off-outline"} size={20} color={C.muted} />
                  </Pressable>
                </View>
                <Label text="Confirmar contraseña" />
                <View style={styles.inputWrap}>
                  <Ionicons name="lock-closed-outline" size={20} color={C.muted} />
                  <TextInput
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    secureTextEntry={secure}
                    style={styles.input}
                    autoCapitalize="none"
                  />
                </View>
                {message ? <Text style={styles.errorText}>{message}</Text> : null}
                <PrimaryButton
                  label={saving ? "Actualizando..." : "Actualizar contraseña"}
                  icon="shield-checkmark-outline"
                  disabled={saving}
                  onPress={savePassword}
                />
              </>
            )}
          </View>
          <Text style={styles.loginFooter}>Acceso seguro ⋅ Support Colombia 2026</Text>
        </ScrollView>
      </LinearGradient>
    </SafeAreaProvider>
  );
}

function Header({
  context,
  screen,
  canGoBack,
  onBack,
  onLogout,
}: {
  context: UserContext;
  screen: Screen;
  canGoBack: boolean;
  onBack: () => void;
  onLogout: () => void;
}) {
  const titles: Record<Screen, string> = {
    "admin-home": "Administración",
    "admin-contractors": "Contratistas",
    "admin-catalogs": "Catálogos",
    operations: "Operaciones",
    "operation-detail": context.role === "Director" ? "Revisión de operación" : "Detalle de operación",
    "operation-edit": "Editar operación",
    "operation-closed-edit": "Editar operación cerrada",
    initial: "Registro inicial",
    final: "Registro final",
    requests: "Solicitudes",
    "new-request": "Nueva solicitud",
    staff: "Personal",
    warehouse: "Dotación",
    "create-contractor": "Crear contratista",
    contractor: "Perfil del contratista",
    "document-preview": "Documento del contratista",
    "history-detail": "Detalle del turno",
    statistics: "Informes",
    statements: "Actas y pagos",
    users: "Administración de usuarios",
  };
  const initials = `${context.name[0] ?? ""}${context.lastName[0] ?? ""}`.toUpperCase();
  return (
    <View style={styles.header}>
      <View style={styles.headerLeft}>
        {canGoBack ? (
          <Pressable onPress={onBack} style={styles.iconButton}>
            <Ionicons name="arrow-back" size={22} color={C.ink} />
          </Pressable>
        ) : (
          <Image source={require("../assets/support-logo.png")} style={styles.headerLogo} resizeMode="contain" />
        )}
        <View style={styles.flex}>
          <Text style={styles.headerTitle}>{titles[screen]}</Text>
          {!canGoBack && <Text style={styles.caption}>{context.role}</Text>}
        </View>
      </View>
      <Pressable style={styles.avatar} onPress={onLogout}>
        <Text style={styles.avatarText}>{initials}</Text>
      </Pressable>
    </View>
  );
}

function Operations({
  context,
  operations,
  contractors,
  todayAssignments,
  historyIds,
  hasMore,
  historyExpanded,
  loading,
  onRefreshInitial,
  onRefreshAlerts,
  onRefreshAssignments,
  onLoadDate,
  onLoadMore,
  onOpen,
  onInitial,
}: {
  context: UserContext;
  operations: Operation[];
  contractors: Contractor[];
  todayAssignments: TodayAssignmentSnapshot | null;
  historyIds: number[];
  hasMore: boolean;
  historyExpanded: boolean;
  loading: boolean;
  onRefreshInitial: () => Promise<void>;
  onRefreshAlerts: () => Promise<void>;
  onRefreshAssignments: () => Promise<void>;
  onLoadDate: (date: string) => Promise<Operation[]>;
  onLoadMore: () => Promise<void>;
  onOpen: (id: number) => void;
  onInitial: () => void;
}) {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedDateIds, setSelectedDateIds] = useState<number[]>([]);
  const [calendarVisible, setCalendarVisible] = useState(false);
  const [changesRequestedOnly, setChangesRequestedOnly] = useState(false);
  const pending = operations.filter((item) => item.status === "PENDIENTE");
  const changesRequested = operations.filter((item) => item.status === "CAMBIOS_SOLICITADOS");
  const today = todayIso();
  const todayOperations = operations.filter((item) => item.date === today);
  const uniqueContractorsToday = new Set(
    todayOperations.flatMap((item) => item.contractorIds),
  ).size;
  const inProgressToday = todayOperations.filter((item) => item.status === "EN_CURSO").length;
  const historyOperations = historyIds
    .map((id) => operations.find((operation) => operation.id === id))
    .filter(Boolean) as Operation[];
  const dateOperations = selectedDateIds
    .map((id) => operations.find((operation) => operation.id === id))
    .filter(Boolean) as Operation[];
  const visibleOperations = changesRequestedOnly
    ? (selectedDate ? dateOperations : changesRequested)
      .filter((operation) => operation.status === "CAMBIOS_SOLICITADOS")
    : selectedDate
      ? dateOperations
      : historyOperations;
  const totalToday = todayOperations.reduce((total, item) => total + item.people, 0);
  const activeContractorIds = new Set(contractors.filter((item) => item.contractStatus === "ACTIVO").map((item) => item.id));
  const currentAssignments = todayAssignments?.date === today ? todayAssignments : null;
  const assignedActive = currentAssignments?.contractorIds.filter((id) => activeContractorIds.has(id)).length ?? 0;
  const assignmentPercent = activeContractorIds.size > 0
    ? Math.round(assignedActive * 100 / activeContractorIds.size)
    : 0;
  const refreshVisibleOperations = async () => {
    try {
      await Promise.all([
        (async () => {
          if (selectedDate) {
            const rows = await onLoadDate(selectedDate);
            setSelectedDateIds(rows.map((operation) => operation.id));
          } else if (changesRequestedOnly) {
            await onRefreshAlerts();
          } else {
            await onRefreshInitial();
          }
        })(),
        onRefreshAssignments(),
      ]);
    } catch (cause) {
      showMessage("No fue posible actualizar", errorMessage(cause));
    }
  };
  return (
    <Page loading={loading} onRefresh={refreshVisibleOperations}>
      <View>
        <Text style={styles.eyebrow}>OPERACIÓN EN TIEMPO REAL</Text>
        <Text style={styles.greeting}>
          {context.role === "Cliente"
            ? "Tu operación"
            : context.role === "Director"
              ? "Control operativo"
              : `Buenos días, ${context.name}`}
        </Text>
        <Text style={styles.subtitle}>Información protegida según tu perfil y clientes asignados.</Text>
      </View>
      {context.role === "Cliente" && (
        <View style={styles.clientKpiGrid}>
          <View style={styles.clientKpiCell}>
            <Kpi value={String(uniqueContractorsToday)} label="Contratistas hoy" icon="people" />
          </View>
          <View style={styles.clientKpiCell}>
            <Kpi value={String(todayOperations.length)} label="Operaciones hoy" icon="briefcase" />
          </View>
          <View style={styles.clientKpiCell}>
            <Kpi value={String(inProgressToday)} label="En curso hoy" icon="time" />
          </View>
          <View style={styles.clientKpiCell}>
            <Kpi value={String(pending.length)} label="Pendientes de revisión" icon="alert-circle" />
          </View>
        </View>
      )}
      {context.role !== "Cliente" && (
        <View style={styles.kpiRow}>
          <Kpi
            value={String(operations.filter((item) => item.status === "EN_CURSO").length)}
            label="Operaciones En curso"
            icon="time"
          />
          <Kpi value={String(pending.length)} label="Operaciones Pendientes" icon="alert-circle" />
          <Kpi value={String(totalToday)} label="Personal hoy" icon="people" />
          <Kpi
            value={activeContractorIds.size === 0 ? "0 %" : currentAssignments ? `${assignmentPercent} %` : "—"}
            label="Asignación hoy"
            icon="pie-chart-outline"
            detail={activeContractorIds.size === 0 ? "0 de 0 activos" : currentAssignments ? `${assignedActive} de ${activeContractorIds.size} activos` : "Dato no disponible"}
          />
        </View>
      )}
      {context.role === "Director" && pending.length > 0 && (
        <Pressable style={styles.alertCard} onPress={() => onOpen(pending[0].id)}>
          <Ionicons name="alert-circle" size={23} color={C.red} />
          <View style={styles.flex}>
            <Text style={styles.alertTitle}>{pending.length} operaciones esperan aprobación</Text>
            <Text style={styles.caption}>Toca para revisar la primera operación pendiente.</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={C.red} />
        </Pressable>
      )}
      {context.role === "Coordinador" && changesRequested.length > 0 && (
        <Pressable
          style={styles.changesRequestedAlertCard}
          onPress={() => {
            setSelectedDate(null);
            setChangesRequestedOnly(true);
          }}
        >
          <Ionicons name="refresh-circle" size={23} color={C.orange} />
          <View style={styles.flex}>
            <Text style={styles.changesRequestedAlertTitle}>
              Hay {changesRequested.length} {changesRequested.length === 1 ? "operación" : "operaciones"} con cambios solicitados
            </Text>
            <Text style={styles.caption}>Toca para verlas y realizar las correcciones.</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={C.orange} />
        </Pressable>
      )}
      {context.role === "Coordinador" && (
        <SecondaryButton label="Registro inicial" icon="add-circle-outline" onPress={onInitial} />
      )}
      <View style={styles.historyHeader}>
        <View style={styles.flex}>
          <Text style={styles.sectionTitle}>Historial de operaciones</Text>
          <Text style={styles.caption}>{visibleOperations.length} registros</Text>
        </View>
        <Pressable style={styles.dateFilterButton} onPress={() => setCalendarVisible(true)}>
          <Ionicons name="calendar-outline" size={17} color={C.navy} />
          <Text style={styles.dateFilterText}>
            {selectedDate ? formatDate(selectedDate) : historyExpanded ? "Historial cargado" : "Recientes y activas"}
          </Text>
          <Ionicons name="chevron-down" size={15} color={C.navy} />
        </Pressable>
      </View>
      {changesRequestedOnly && (
        <View style={styles.operationFilterRow}>
          <Pressable style={styles.operationFilterChip} onPress={() => setChangesRequestedOnly(false)}>
            <Ionicons name="refresh-outline" size={14} color={C.orange} />
            <Text style={styles.operationFilterChipText}>Cambios solicitados</Text>
            <Ionicons name="close-circle" size={15} color={C.orange} />
          </Pressable>
        </View>
      )}
      {visibleOperations.length === 0 ? (
        <EmptyState
          icon="calendar-outline"
          text={
            changesRequestedOnly && selectedDate
              ? `No hay operaciones con cambios solicitados para el ${formatDate(selectedDate)}.`
              : changesRequestedOnly
                ? "No hay operaciones con cambios solicitados."
                : selectedDate
              ? `No hay operaciones para el ${formatDate(selectedDate)}.`
              : "No hay operaciones recientes ni activas."
          }
        />
      ) : (
        <>
          {visibleOperations.map((operation) => (
            <OperationCard
              key={operation.id}
              operation={operation}
              hideStatus={context.role === "Cliente"}
              onPress={() => onOpen(operation.id)}
            />
          ))}
          {!selectedDate && !changesRequestedOnly && hasMore && (
            <SecondaryButton
              label={loading ? "Cargando..." : "Cargar operaciones anteriores"}
              icon="chevron-down-outline"
              disabled={loading}
              onPress={() => void onLoadMore().catch((cause) => {
                showMessage("No fue posible cargar el historial", errorMessage(cause));
              })}
            />
          )}
        </>
      )}
      <CalendarModal
        visible={calendarVisible}
        selectedDate={selectedDate}
        onClose={() => setCalendarVisible(false)}
        onSelect={(date) => {
          setCalendarVisible(false);
          void onLoadDate(date)
            .then((rows) => {
              setSelectedDate(date);
              setSelectedDateIds(rows.map((operation) => operation.id));
            })
            .catch((cause) => showMessage("No fue posible cargar la fecha", errorMessage(cause)));
        }}
        onReset={() => {
          setSelectedDate(null);
          setSelectedDateIds([]);
          setCalendarVisible(false);
        }}
      />
    </Page>
  );
}

function CalendarModal({
  visible,
  selectedDate,
  defaultDate,
  title = "Filtrar por fecha",
  subtitle = "Selecciona el día que quieres visualizar.",
  resetLabel = "Mostrar últimos 3 días",
  minimumDate,
  maximumDate,
  onClose,
  onSelect,
  onReset,
}: {
  visible: boolean;
  selectedDate: string | null;
  defaultDate?: string;
  title?: string;
  subtitle?: string;
  resetLabel?: string;
  minimumDate?: string;
  maximumDate?: string;
  onClose: () => void;
  onSelect: (date: string) => void;
  onReset?: () => void;
}) {
  const initialDate = isoToDate(selectedDate ?? defaultDate ?? todayIso());
  const [visibleMonth, setVisibleMonth] = useState(
    new Date(initialDate.getFullYear(), initialDate.getMonth(), 1),
  );
  const [selectingYear, setSelectingYear] = useState(false);

  useEffect(() => {
    if (visible) {
      const date = isoToDate(selectedDate ?? defaultDate ?? todayIso());
      setVisibleMonth(new Date(date.getFullYear(), date.getMonth(), 1));
      setSelectingYear(false);
    }
  }, [defaultDate, selectedDate, visible]);

  const selectedYear = selectedDate ? isoToDate(selectedDate).getFullYear() : null;
  const currentYear = isoToDate(todayIso()).getFullYear();
  const yearBlockStart = Math.floor(visibleMonth.getFullYear() / 12) * 12;
  const yearOptions = Array.from({ length: 12 }, (_, index) => yearBlockStart + index);
  const monthLabel = new Intl.DateTimeFormat("es-CO", {
    month: "long",
    year: "numeric",
  }).format(visibleMonth);
  const firstWeekday = visibleMonth.getDay();
  const daysInMonth = new Date(
    visibleMonth.getFullYear(),
    visibleMonth.getMonth() + 1,
    0,
  ).getDate();
  const cells = Array.from({ length: firstWeekday + daysInMonth }, (_, index) =>
    index < firstWeekday ? null : index - firstWeekday + 1,
  );

  const moveMonth = (offset: number) => {
    setVisibleMonth(
      new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + offset, 1),
    );
  };
  const moveYear = (offset: number) => {
    setVisibleMonth(
      new Date(visibleMonth.getFullYear() + offset, visibleMonth.getMonth(), 1),
    );
  };
  const moveYearBlock = (offset: number) => {
    setVisibleMonth(
      new Date(visibleMonth.getFullYear() + offset * 12, visibleMonth.getMonth(), 1),
    );
  };
  const selectYear = (year: number) => {
    setVisibleMonth(new Date(year, visibleMonth.getMonth(), 1));
    setSelectingYear(false);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.calendarCard}>
          <View style={styles.between}>
            <View>
              <Text style={styles.formTitle}>{title}</Text>
              <Text style={styles.caption}>{subtitle}</Text>
            </View>
            <Pressable style={styles.iconButton} onPress={onClose}>
              <Ionicons name="close" size={20} color={C.ink} />
            </Pressable>
          </View>
          {selectingYear ? (
            <>
              <View style={styles.calendarNavigation}>
                <Pressable style={styles.calendarArrow} onPress={() => moveYearBlock(-1)}>
                  <Ionicons name="chevron-back" size={20} color={C.navy} />
                </Pressable>
                <View style={styles.calendarMonthButton}>
                  <Text style={styles.calendarMonth}>Selecciona el año</Text>
                  <Text style={styles.caption}>{yearBlockStart} - {yearBlockStart + 11}</Text>
                </View>
                <Pressable style={styles.calendarArrow} onPress={() => moveYearBlock(1)}>
                  <Ionicons name="chevron-forward" size={20} color={C.navy} />
                </Pressable>
              </View>
              <View style={styles.yearGrid}>
                {yearOptions.map((year) => {
                  const selected = year === selectedYear;
                  const isCurrent = year === currentYear;
                  return (
                    <Pressable
                      key={year}
                      style={[
                        styles.yearOption,
                        isCurrent && styles.calendarToday,
                        selected && styles.calendarDaySelected,
                      ]}
                      onPress={() => selectYear(year)}
                    >
                      <Text
                        style={[
                          styles.yearOptionText,
                          isCurrent && styles.calendarTodayText,
                          selected && styles.calendarDayTextSelected,
                        ]}
                      >
                        {year}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <SecondaryButton
                label="Volver al calendario"
                icon="calendar-outline"
                onPress={() => setSelectingYear(false)}
              />
            </>
          ) : (
            <>
              <View style={styles.calendarNavigation}>
                <Pressable style={styles.calendarArrowSmall} onPress={() => moveYear(-1)}>
                  <Ionicons name="play-back" size={17} color={C.navy} />
                </Pressable>
                <Pressable style={styles.calendarArrow} onPress={() => moveMonth(-1)}>
                  <Ionicons name="chevron-back" size={20} color={C.navy} />
                </Pressable>
                <Pressable style={styles.calendarMonthButton} onPress={() => setSelectingYear(true)}>
                  <Text style={styles.calendarMonth}>
                    {monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1)}
                  </Text>
                  <Text style={styles.caption}>Cambiar año</Text>
                </Pressable>
                <Pressable style={styles.calendarArrow} onPress={() => moveMonth(1)}>
                  <Ionicons name="chevron-forward" size={20} color={C.navy} />
                </Pressable>
                <Pressable style={styles.calendarArrowSmall} onPress={() => moveYear(1)}>
                  <Ionicons name="play-forward" size={17} color={C.navy} />
                </Pressable>
              </View>
              <View style={styles.calendarGrid}>
                {["D", "L", "M", "M", "J", "V", "S"].map((day, index) => (
                  <Text key={`${day}-${index}`} style={styles.calendarWeekday}>
                    {day}
                  </Text>
                ))}
                {cells.map((day, index) => {
                  if (!day) {
                    return <View key={`empty-${index}`} style={styles.calendarDay} />;
                  }
                  const isoDate = dateToIso(
                    new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), day),
                  );
                  const selected = isoDate === selectedDate;
                  const isToday = isoDate === todayIso();
                  const disabled = Boolean((minimumDate && isoDate < minimumDate) || (maximumDate && isoDate > maximumDate));
                  return (
                    <Pressable
                      key={isoDate}
                      style={[
                        styles.calendarDay,
                        isToday && styles.calendarToday,
                        selected && styles.calendarDaySelected,
                        disabled && styles.calendarDayDisabled,
                      ]}
                      disabled={disabled}
                      accessibilityState={{ disabled, selected }}
                      onPress={() => onSelect(isoDate)}
                    >
                      <Text
                        style={[
                          styles.calendarDayText,
                          isToday && styles.calendarTodayText,
                          selected && styles.calendarDayTextSelected,
                        ]}
                      >
                        {day}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          )}
          {onReset && (
            <SecondaryButton
              label={resetLabel}
              icon="refresh-outline"
              onPress={onReset}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

function DateRangeCalendarModal({
  visible,
  startDate,
  endDate,
  minimumDate,
  onClose,
  onApply,
}: {
  visible: boolean;
  startDate: string;
  endDate: string;
  minimumDate: string;
  onClose: () => void;
  onApply: (startDate: string, endDate: string) => void;
}) {
  const initialDate = isoToDate(startDate);
  const [visibleMonth, setVisibleMonth] = useState(
    new Date(initialDate.getFullYear(), initialDate.getMonth(), 1),
  );
  const [draftStartDate, setDraftStartDate] = useState(startDate);
  const [draftEndDate, setDraftEndDate] = useState(endDate);
  const [selectingEndDate, setSelectingEndDate] = useState(false);

  useEffect(() => {
    if (!visible) return;
    const date = isoToDate(startDate);
    setVisibleMonth(new Date(date.getFullYear(), date.getMonth(), 1));
    setDraftStartDate(startDate);
    setDraftEndDate(endDate);
    setSelectingEndDate(false);
  }, [endDate, startDate, visible]);

  const monthLabel = new Intl.DateTimeFormat("es-CO", {
    month: "long",
    year: "numeric",
  }).format(visibleMonth);
  const firstWeekday = visibleMonth.getDay();
  const daysInMonth = new Date(
    visibleMonth.getFullYear(),
    visibleMonth.getMonth() + 1,
    0,
  ).getDate();
  const cells = Array.from({ length: firstWeekday + daysInMonth }, (_, index) =>
    index < firstWeekday ? null : index - firstWeekday + 1,
  );

  const moveMonth = (offset: number) => {
    setVisibleMonth(
      new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + offset, 1),
    );
  };
  const moveYear = (offset: number) => {
    setVisibleMonth(
      new Date(visibleMonth.getFullYear() + offset, visibleMonth.getMonth(), 1),
    );
  };
  const selectDate = (date: string) => {
    if (date < minimumDate) return;
    if (!selectingEndDate) {
      setDraftStartDate(date);
      setDraftEndDate(date);
      setSelectingEndDate(true);
      return;
    }
    if (date < draftStartDate) {
      setDraftStartDate(date);
      setDraftEndDate(date);
      return;
    }
    setDraftEndDate(date);
    setSelectingEndDate(false);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.calendarCard}>
          <View style={styles.between}>
            <View style={styles.flex}>
              <Text style={styles.formTitle}>Selecciona las fechas requeridas</Text>
              <Text style={styles.caption}>
                {selectingEndDate
                  ? `Inicio: ${formatDate(draftStartDate)} · Selecciona la fecha final.`
                  : `Rango: ${formatDateRange(draftStartDate, draftEndDate)}`}
              </Text>
            </View>
            <Pressable style={styles.iconButton} onPress={onClose}>
              <Ionicons name="close" size={20} color={C.ink} />
            </Pressable>
          </View>
          <View style={styles.calendarNavigation}>
            <Pressable style={styles.calendarArrowSmall} onPress={() => moveYear(-1)}>
              <Ionicons name="play-back" size={17} color={C.navy} />
            </Pressable>
            <Pressable style={styles.calendarArrow} onPress={() => moveMonth(-1)}>
              <Ionicons name="chevron-back" size={20} color={C.navy} />
            </Pressable>
            <View style={styles.calendarMonthButton}>
              <Text style={styles.calendarMonth}>
                {monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1)}
              </Text>
              <Text style={styles.caption}>Primero inicio, luego fin</Text>
            </View>
            <Pressable style={styles.calendarArrow} onPress={() => moveMonth(1)}>
              <Ionicons name="chevron-forward" size={20} color={C.navy} />
            </Pressable>
            <Pressable style={styles.calendarArrowSmall} onPress={() => moveYear(1)}>
              <Ionicons name="play-forward" size={17} color={C.navy} />
            </Pressable>
          </View>
          <View style={styles.calendarGrid}>
            {["D", "L", "M", "M", "J", "V", "S"].map((day, index) => (
              <Text key={`${day}-${index}`} style={styles.calendarWeekday}>
                {day}
              </Text>
            ))}
            {cells.map((day, index) => {
              if (!day) {
                return <View key={`empty-${index}`} style={styles.calendarDay} />;
              }
              const isoDate = dateToIso(
                new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), day),
              );
              const disabled = isoDate < minimumDate;
              const isToday = isoDate === todayIso();
              const isEndpoint = isoDate === draftStartDate
                || (!selectingEndDate && isoDate === draftEndDate);
              const isInRange = !selectingEndDate
                && isoDate >= draftStartDate
                && isoDate <= draftEndDate;
              return (
                <Pressable
                  key={isoDate}
                  accessibilityLabel={`Fecha ${formatDate(isoDate)}${disabled ? ", no disponible" : ""}`}
                  accessibilityState={{ disabled, selected: isEndpoint }}
                  style={[
                    styles.calendarDay,
                    isToday && styles.calendarToday,
                    isInRange && styles.calendarDayInRange,
                    isEndpoint && styles.calendarDaySelected,
                    disabled && styles.calendarDayDisabled,
                  ]}
                  disabled={disabled}
                  onPress={() => selectDate(isoDate)}
                >
                  <Text
                    style={[
                      styles.calendarDayText,
                      isToday && styles.calendarTodayText,
                      isEndpoint && styles.calendarDayTextSelected,
                      disabled && styles.calendarDayTextDisabled,
                    ]}
                  >
                    {day}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <PrimaryButton
            label={selectingEndDate ? "Usar solo este día" : "Aplicar rango"}
            icon="checkmark-circle-outline"
            onPress={() => onApply(draftStartDate, draftEndDate)}
          />
        </View>
      </View>
    </Modal>
  );
}

function OperationCard({
  operation,
  hideStatus,
  onPress,
}: {
  operation: Operation;
  hideStatus: boolean;
  onPress: () => void;
}) {
  const operationContext = operation.operationType === "DESCARGUE"
    ? `${operation.area} ⋅ ${operation.serviceUnitType ?? "Descargue"} ⋅ ${operation.actualUnits ?? operation.plannedUnits ?? 0} unidades`
    : `${operation.area} ⋅ ${operation.shift ?? "Sin turno"} ⋅ ${operation.people} personas`;
  return (
    <Pressable style={styles.card} onPress={onPress}>
      <View style={styles.cardTop}>
        <View style={styles.dateBadge}>
          <Text style={styles.dateDay}>{formatDate(operation.date).slice(0, 2)}</Text>
          <Ionicons name="calendar-outline" size={14} color={C.navy} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.cardTitle}>{operation.client}</Text>
          <Text style={styles.cardMeta}>{operationContext}</Text>
          <Text style={styles.caption}>{formatDate(operation.date)}</Text>
        </View>
        <StatusPill good={operation.operationType === "TURNO"} text={operation.operationType} />
        {!hideStatus && <StatusBadge status={operation.status} />}
        <Ionicons name="chevron-forward" size={18} color={C.muted} />
      </View>
    </Pressable>
  );
}

function OperationDetail({
  context,
  operation,
  onFinal,
  onEdit,
  onClosedEdit,
  onChanged,
}: {
  context: UserContext;
  operation: Operation;
  onFinal: () => void;
  onEdit: () => void;
  onClosedEdit: () => void;
  onChanged: () => void;
}) {
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [changeHistory, setChangeHistory] = useState<OperationChangeHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(context.roleCode === "DIRECTOR");
  const [reviewing, setReviewing] = useState(false);
  const [reviewText, setReviewText] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadOperationAssignments(operation.id)
      .then(setAssignments)
      .catch((cause) => showMessage("No fue posible cargar", errorMessage(cause)))
      .finally(() => setLoading(false));
  }, [operation.id]);

  useEffect(() => {
    if (context.roleCode !== "DIRECTOR") {
      setChangeHistory([]);
      setHistoryLoading(false);
      return;
    }
    setHistoryLoading(true);
    loadOperationChangeHistory(operation.id)
      .then(setChangeHistory)
      .catch((cause) => showMessage("No fue posible cargar el historial", errorMessage(cause)))
      .finally(() => setHistoryLoading(false));
  }, [context.roleCode, operation.id]);

  const changeGroups = changeHistory.reduce<{
    id: string;
    changedByName: string;
    changedAt: string;
    entries: OperationChangeHistoryItem[];
  }[]>((groups, entry) => {
    const existing = groups.find((group) => group.id === entry.changeGroupId);
    if (existing) existing.entries.push(entry);
    else groups.push({
      id: entry.changeGroupId,
      changedByName: entry.changedByName,
      changedAt: entry.changedAt,
      entries: [entry],
    });
    return groups;
  }, []);

  const historyValue = (value: unknown) => {
    if (value === null || value === undefined) return "Sin registrar";
    if (typeof value !== "object") return String(value);
    const row = value as Record<string, unknown>;
    if ("attendance_status" in row) {
      return `${row.attendance_status ?? "Sin asistencia"}, ${row.extra_hours ?? 0} h extra, ${row.discharged_units ?? 0} unidades${row.observations ? `, ${row.observations}` : ""}`;
    }
    if ("venta" in row && "costo" in row) return `Venta ${row.venta} · Costo ${row.costo}`;
    return JSON.stringify(value);
  };

  const decide = async (decision: "CERRADO" | "CAMBIOS_SOLICITADOS") => {
    if (decision === "CAMBIOS_SOLICITADOS" && !reviewText.trim()) {
      showMessage("Observación requerida", "Describe el cambio que debe realizar el coordinador.");
      return;
    }
    setSaving(true);
    try {
      if (operation.operationType === "DESCARGUE") {
        await reviewDischargeOperation(operation.id, decision, reviewText);
      } else {
        await reviewOperation(operation.id, decision, reviewText);
      }
      setReviewing(false);
      await onChanged();
    } catch (cause) {
      showMessage("No fue posible guardar", errorMessage(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Page>
      <View style={styles.heroCard}>
        <View style={styles.between}>
          <View>
            <Text style={styles.eyebrow}>OPERACIÓN #{operation.id}</Text>
            <Text style={styles.detailTitle}>{operation.client}</Text>
            <Text style={styles.subtitle}>
              {operation.area} ⋅ {operation.operationType === "DESCARGUE" ? operation.serviceUnitType : operation.shift} ⋅ {formatDate(operation.date)}
            </Text>
          </View>
          {context.role !== "Cliente" && <StatusBadge status={operation.status} />}
        </View>
        <View style={styles.summaryRow}>
          <MiniStat label="Planeados" value={String(operation.people)} />
          <MiniStat label="Trabajaron" value={String(operation.worked)} />
          <MiniStat
            label={operation.operationType === "DESCARGUE" ? "Unidades" : "Extras"}
            value={operation.operationType === "DESCARGUE" ? String(operation.actualUnits ?? operation.plannedUnits ?? 0) : `${operation.extraHours} h`}
          />
        </View>
      </View>
      {operation.reviewObservations ? (
        <Notice icon="refresh-circle-outline" text={operation.reviewObservations} tone="error" />
      ) : null}
      <SectionTitle title="Personal de la operación" action={`${assignments.length} registros`} />
      {loading ? (
        <ActivityIndicator color={C.navy} />
      ) : assignments.length === 0 ? (
        <EmptyState icon="people-outline" text="No hay personal asignado." />
      ) : (
        assignments.map((assignment) => (
          <View key={assignment.assignmentId} style={styles.personRow}>
            <Initials name={assignment.contractorName} />
            <View style={styles.flex}>
              <Text style={styles.personName}>{assignment.contractorName}</Text>
              <Text style={styles.caption}>
                {assignment.attendanceStatus ?? "Planeado"} ⋅ {operation.operationType === "DESCARGUE"
                  ? `${assignment.dischargedUnits} unidades`
                  : `${assignment.extraHours} horas extra`}
              </Text>
            </View>
            <Ionicons
              name={assignment.attendanceStatus === "AUSENTE" ? "close-circle" : "checkmark-circle"}
              color={assignment.attendanceStatus === "AUSENTE" ? C.red : C.green}
              size={21}
            />
          </View>
        ))
      )}
      <SectionTitle title="Observaciones" />
      <Notice icon="chatbubble-ellipses-outline" text={operation.observations || "Sin observaciones."} />
      {context.role === "Coordinador" &&
        (operation.status === "EN_CURSO" || operation.status === "CAMBIOS_SOLICITADOS") && (
          operation.status === "EN_CURSO" ? (
            <View style={styles.actionRow}>
              <SecondaryButton label="Editar operación" icon="create-outline" onPress={onEdit} />
              <PrimaryButton
                label="Registro final"
                icon="checkmark-circle-outline"
                onPress={onFinal}
              />
            </View>
          ) : (
            <PrimaryButton
              label="Registro final"
              icon="checkmark-circle-outline"
              onPress={onFinal}
            />
          )
        )}
      {context.role === "Director" && operation.status === "PENDIENTE" && (
        <View style={styles.actionRow}>
          <SecondaryButton label="Solicitar cambios" icon="refresh-outline" onPress={() => setReviewing(true)} destructive />
          <PrimaryButton
            label="Aprobar"
            icon="checkmark"
            disabled={saving}
            onPress={() =>
              confirmAction(
                "Aprobar operación",
                "¿Confirmas que la información es correcta?",
                "Aprobar",
                () => void decide("CERRADO"),
              )
            }
          />
        </View>
      )}
      {context.roleCode === "DIRECTOR" && operation.status === "CERRADO" && (
        <SecondaryButton label="Editar operación" icon="create-outline" onPress={onClosedEdit} />
      )}
      {context.roleCode === "DIRECTOR" && (
        <>
          <SectionTitle title="Historial de cambios" action={`${changeHistory.length} cambios`} />
          {historyLoading ? (
            <ActivityIndicator color={C.navy} />
          ) : changeGroups.length === 0 ? (
            <EmptyState icon="time-outline" text="No se han realizado ediciones en esta operación." />
          ) : (
            changeGroups.map((group) => (
              <View key={group.id} style={styles.card}>
                <View style={styles.between}>
                  <View style={styles.flex}>
                    <Text style={styles.cardTitle}>{group.changedByName}</Text>
                    <Text style={styles.caption}>{formatColombiaDateTime(group.changedAt)}</Text>
                  </View>
                  <Ionicons name="time-outline" size={20} color={C.navy} />
                </View>
                {group.entries.map((entry) => (
                  <View key={entry.id} style={styles.auditEntry}>
                    <View style={styles.auditDot} />
                    <View style={styles.flex}>
                      <Text style={styles.description}>{entry.description}</Text>
                      {entry.changeType.startsWith("CLOSED_") && (
                        <Text style={styles.caption}>
                          {historyValue(entry.oldValue)} → {historyValue(entry.newValue)}
                        </Text>
                      )}
                    </View>
                  </View>
                ))}
              </View>
            ))
          )}
        </>
      )}
      <Modal visible={reviewing} transparent animationType="fade" onRequestClose={() => setReviewing(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.formTitle}>Solicitar cambios</Text>
            <Text style={styles.subtitle}>La observación será visible para el coordinador.</Text>
            <TextInput
              value={reviewText}
              onChangeText={setReviewText}
              multiline
              placeholder="Describe la corrección requerida..."
              placeholderTextColor="#929BAD"
              style={styles.textArea}
            />
            <View style={styles.actionRow}>
              <SecondaryButton label="Cancelar" onPress={() => setReviewing(false)} />
              <PrimaryButton
                label="Enviar"
                icon="send"
                disabled={saving}
                onPress={() => decide("CAMBIOS_SOLICITADOS")}
              />
            </View>
          </View>
        </View>
      </Modal>
    </Page>
  );
}

function InitialOperation({
  context,
  data,
  onSaved,
}: {
  context: UserContext;
  data: AppData;
  onSaved: (operationId: number) => void;
}) {
  const firstClient = context.clients[0];
  const activeContractors = data.contractors.filter((contractor) => contractor.active);
  const [operationDate, setOperationDate] = useState(todayIso());
  const [calendarVisible, setCalendarVisible] = useState(false);
  const [operationType, setOperationType] = useState<"TURNO" | "DESCARGUE">("TURNO");
  const [clientId, setClientId] = useState(firstClient?.id ?? 0);
  const availableAreas = data.areas.filter((area) => area.clientId === clientId);
  const [areaId, setAreaId] = useState(availableAreas[0]?.id ?? 0);
  const availableShifts = data.shifts.filter((shift) => shift.areaId === areaId);
  const [shiftId, setShiftId] = useState(availableShifts[0]?.id ?? 0);
  const [serviceUnitTypes, setServiceUnitTypes] = useState(data.serviceUnitTypes);
  const [serviceUnitTypeId, setServiceUnitTypeId] = useState(0);
  const [plannedUnits, setPlannedUnits] = useState("");
  const [contractorId, setContractorId] = useState(activeContractors[0]?.id ?? 0);
  const [openSelector, setOpenSelector] = useState<"operationType" | "client" | "area" | "shift" | "serviceUnitType" | "contractor" | null>(null);
  const [added, setAdded] = useState<Contractor[]>([]);
  const [confirmedSecondShiftContractorIds, setConfirmedSecondShiftContractorIds] = useState<number[]>([]);
  const [checkingContractor, setCheckingContractor] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setConfirmedSecondShiftContractorIds([]);
  }, [operationDate, operationType, clientId, areaId, shiftId]);

  useEffect(() => {
    const nextArea = data.areas.find((area) => area.clientId === clientId);
    setAreaId(nextArea?.id ?? 0);
  }, [clientId, data.areas]);

  useEffect(() => {
    const nextShift = data.shifts.find((shift) => shift.areaId === areaId);
    setShiftId(nextShift?.id ?? 0);
  }, [areaId, data.shifts]);

  useEffect(() => {
    if (operationType !== "DESCARGUE" || !areaId) return;
    loadAvailableServiceUnits(areaId, operationDate)
      .then((rows) => {
        setServiceUnitTypes(rows);
        setServiceUnitTypeId((current) => rows.some((item) => item.id === current) ? current : rows[0]?.id ?? 0);
      })
      .catch((cause) => {
        setServiceUnitTypes([]);
        setServiceUnitTypeId(0);
        showMessage("No fue posible cargar las unidades", errorMessage(cause));
      });
  }, [areaId, operationDate, operationType]);

  useEffect(() => {
    if (!activeContractors.some((contractor) => contractor.id === contractorId)) {
      setContractorId(activeContractors[0]?.id ?? 0);
    }
  }, [activeContractors, contractorId]);

  const selectedContractor = data.contractors.find((item) => item.id === contractorId);

  const save = async () => {
    const unitCount = Number(plannedUnits);
    if (!clientId || !areaId || added.length === 0) {
      showMessage("Completa el registro", "Selecciona cliente, área y al menos un contratista.");
      return;
    }
    if (operationType === "TURNO" && !shiftId) {
      showMessage("Completa el registro", "Selecciona el turno.");
      return;
    }
    if (operationType === "DESCARGUE" && (!serviceUnitTypeId || !/^\d+(\.\d{1,2})?$/.test(plannedUnits) || unitCount <= 0)) {
      showMessage("Unidades inválidas", "Selecciona el tipo de unidad e ingresa una cantidad positiva con máximo dos decimales.");
      return;
    }
    setSaving(true);
    try {
      let operationId: number;
      if (operationType === "DESCARGUE") {
        operationId = await createDischargeOperation({
          date: operationDate, clientId, areaId, serviceUnitTypeId,
          plannedUnits: unitCount, contractorIds: added.map((item) => item.id),
        });
      } else {
        operationId = await createOperation({
          date: operationDate, clientId, areaId, shiftId,
          contractorIds: added.map((item) => item.id),
          confirmedSecondShiftContractorIds,
        });
      }
      showMessage("Registro guardado", "La operación quedó EN CURSO.");
      await onSaved(operationId);
    } catch (cause) {
      showMessage("No fue posible guardar", errorMessage(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Page>
      <FormCard title="Información de la operación">
        <Choice
          label="Fecha"
          value={formatDate(operationDate)}
          icon="calendar-outline"
          onPress={() => setCalendarVisible(true)}
        />
        <Choice
          label="Tipo de operación *"
          value={operationType === "TURNO" ? "Turno" : "Descargue"}
          icon="swap-horizontal-outline"
          onPress={() => setOpenSelector("operationType")}
        />
        <Choice
          label="Cliente *"
          value={context.clients.find((item) => item.id === clientId)?.name ?? "Selecciona un cliente"}
          icon="business-outline"
          onPress={() => setOpenSelector("client")}
        />
        <Choice
          label="Área *"
          value={availableAreas.find((item) => item.id === areaId)?.name ?? "Selecciona un área"}
          icon="location-outline"
          disabled={!clientId || availableAreas.length === 0}
          onPress={() => setOpenSelector("area")}
        />
        {operationType === "TURNO" ? (
          <Choice
            label="Turno *"
            value={availableShifts.find((item) => item.id === shiftId)?.name ?? "Selecciona un turno"}
            icon="time-outline"
            disabled={!areaId || availableShifts.length === 0}
            onPress={() => setOpenSelector("shift")}
          />
        ) : (
          <>
            <Choice
              label="Tipo de unidad *"
              value={serviceUnitTypes.find((item) => item.id === serviceUnitTypeId)?.name ?? "Selecciona una unidad"}
              icon="cube-outline"
              disabled={!areaId || serviceUnitTypes.length === 0}
              onPress={() => setOpenSelector("serviceUnitType")}
            />
            <Text style={styles.fieldLabel}>Unidades planeadas *</Text>
            <TextInput
              value={plannedUnits}
              onChangeText={(value) => /^\d*(\.\d{0,2})?$/.test(value) && setPlannedUnits(value)}
              keyboardType="decimal-pad"
              placeholder="0.00"
              placeholderTextColor="#929BAD"
              style={styles.input}
            />
          </>
        )}
        <Choice
          label="Contratista *"
          value={selectedContractor?.fullName ?? "Selecciona un contratista"}
          icon="person-outline"
          disabled={activeContractors.length === 0}
          onPress={() => setOpenSelector("contractor")}
        />
        <SecondaryButton
          label={checkingContractor ? "Validando contratista..." : "Agregar contratista"}
          icon="person-add-outline"
          disabled={checkingContractor}
          onPress={() => void (async () => {
            if (!selectedContractor) return;
            if (added.some((item) => item.id === selectedContractor.id)) {
              showMessage("Contratista ya asignado", "El contratista ya está agregado a esta operación.");
              return;
            }
            if (operationType === "DESCARGUE") {
              setAdded((rows) => [...rows, selectedContractor]);
              return;
            }
            if (!clientId || !areaId || !shiftId) {
              showMessage("Completa la operación", "Selecciona cliente, área y turno antes de agregar personal.");
              return;
            }
            setCheckingContractor(true);
            try {
              const check = await checkContractorShiftAssignment({
                date: operationDate,
                contractorId: selectedContractor.id,
                clientId,
                areaId,
                shiftId,
              });
              handleShiftAssignmentCheck(selectedContractor, operationDate, check, (confirmed) => {
                setAdded((rows) => [...rows, selectedContractor]);
                if (confirmed) {
                  setConfirmedSecondShiftContractorIds((ids) => [...new Set([...ids, selectedContractor.id])]);
                }
              });
            } catch (cause) {
              showMessage("No fue posible validar el contratista", errorMessage(cause));
            } finally {
              setCheckingContractor(false);
            }
          })()}
        />
      </FormCard>
      <SectionTitle title={`Personal agregado (${added.length})`} />
      <View style={styles.boundedList}>
        <ScrollView nestedScrollEnabled>
          {added.map((contractor) => (
            <View key={contractor.id} style={styles.personRow}>
              <Initials name={contractor.fullName} />
              <View style={styles.flex}>
                <Text style={styles.personName}>{contractor.fullName}</Text>
                <Text style={styles.caption}>
                  {context.clients.find((item) => item.id === clientId)?.name} ⋅ {availableAreas.find((item) => item.id === areaId)?.name} ⋅ {operationType === "TURNO"
                    ? availableShifts.find((item) => item.id === shiftId)?.name
                    : serviceUnitTypes.find((item) => item.id === serviceUnitTypeId)?.name}
                </Text>
              </View>
              <Pressable onPress={() => {
                setAdded(added.filter((item) => item.id !== contractor.id));
                setConfirmedSecondShiftContractorIds((ids) => ids.filter((id) => id !== contractor.id));
              }}>
                <Ionicons name="trash-outline" size={20} color={C.red} />
              </Pressable>
            </View>
          ))}
        </ScrollView>
      </View>
      <PrimaryButton label={saving ? "Guardando..." : "Guardar registro inicial"} icon="save-outline" disabled={saving} onPress={save} />
      <CalendarModal
        visible={calendarVisible}
        selectedDate={operationDate}
        title="Fecha de la operación"
        subtitle="Selecciona la fecha en la que se realizará la operación."
        onClose={() => setCalendarVisible(false)}
        onSelect={(date) => {
          setOperationDate(date);
          setCalendarVisible(false);
        }}
      />
      <DropdownModal
        visible={openSelector === "operationType"}
        title="Tipo de operación"
        options={[{ id: 1, name: "Turno" }, { id: 2, name: "Descargue" }]}
        selectedId={operationType === "TURNO" ? 1 : 2}
        onClose={() => setOpenSelector(null)}
        onSelect={(id) => {
          setOperationType(id === 1 ? "TURNO" : "DESCARGUE");
          setAdded([]);
          setOpenSelector(null);
        }}
      />
      <DropdownModal
        visible={openSelector === "client"}
        title="Seleccionar cliente"
        options={context.clients}
        selectedId={clientId}
        onClose={() => setOpenSelector(null)}
        onSelect={(id) => {
          setClientId(id);
          setOpenSelector(null);
        }}
      />
      <DropdownModal
        visible={openSelector === "area"}
        title="Seleccionar Área"
        options={availableAreas}
        selectedId={areaId}
        onClose={() => setOpenSelector(null)}
        onSelect={(id) => {
          setAreaId(id);
          setOpenSelector(null);
        }}
      />
      <DropdownModal
        visible={openSelector === "shift"}
        title="Seleccionar turno"
        options={availableShifts}
        selectedId={shiftId}
        onClose={() => setOpenSelector(null)}
        onSelect={(id) => {
          setShiftId(id);
          setOpenSelector(null);
        }}
      />
      <DropdownModal
        visible={openSelector === "serviceUnitType"}
        title="Seleccionar tipo de unidad"
        options={serviceUnitTypes}
        selectedId={serviceUnitTypeId}
        onClose={() => setOpenSelector(null)}
        onSelect={(id) => {
          setServiceUnitTypeId(id);
          setOpenSelector(null);
        }}
      />
      <DropdownModal
        visible={openSelector === "contractor"}
        title="Seleccionar contratista"
        options={activeContractors.map((contractor) => ({
          id: contractor.id,
          name: contractor.fullName,
          detail: contractor.document,
        }))}
        selectedId={contractorId}
        searchable
        searchPlaceholder="Buscar contratista por nombre"
        onClose={() => setOpenSelector(null)}
        onSelect={(id) => {
          setContractorId(id);
          setOpenSelector(null);
        }}
      />
    </Page>
  );
}

function EditOperation({
  context,
  data,
  operation,
  onSaved,
}: {
  context: UserContext;
  data: AppData;
  operation: Operation;
  onSaved: () => void;
}) {
  const [operationDate, setOperationDate] = useState(operation.date);
  const [calendarVisible, setCalendarVisible] = useState(false);
  const [operationType, setOperationType] = useState<"TURNO" | "DESCARGUE">(operation.operationType);
  const [clientId, setClientId] = useState(operation.clientId);
  const [areaId, setAreaId] = useState(operation.areaId);
  const [shiftId, setShiftId] = useState(operation.shiftId ?? 0);
  const [serviceUnitTypes, setServiceUnitTypes] = useState(data.serviceUnitTypes);
  const [serviceUnitTypeId, setServiceUnitTypeId] = useState(operation.serviceUnitTypeId ?? 0);
  const [plannedUnits, setPlannedUnits] = useState(
    operation.plannedUnits === null ? "" : String(operation.plannedUnits),
  );
  const [selectedContractorIds, setSelectedContractorIds] = useState<number[]>([]);
  const [originalContractorIds, setOriginalContractorIds] = useState<number[]>([]);
  const [availableContractorIds, setAvailableContractorIds] = useState<number[]>([]);
  const [selectedContractorId, setSelectedContractorId] = useState(0);
  const [confirmedSecondShiftContractorIds, setConfirmedSecondShiftContractorIds] = useState<number[]>([]);
  const [checkingContractor, setCheckingContractor] = useState(false);
  const [openSelector, setOpenSelector] = useState<
    "operationType" | "client" | "area" | "shift" | "serviceUnitType" | "contractor" | null
  >(null);
  const [loading, setLoading] = useState(true);
  const [loadingAvailability, setLoadingAvailability] = useState(true);
  const [saving, setSaving] = useState(false);

  const availableAreas = data.areas.filter((area) => area.clientId === clientId);
  const availableShifts = data.shifts.filter((shift) => shift.areaId === areaId);
  const activeContractors = data.contractors.filter((contractor) => contractor.active);

  useEffect(() => {
    setConfirmedSecondShiftContractorIds([]);
  }, [operationDate, operationType, clientId, areaId, shiftId]);

  useEffect(() => {
    loadOperationAssignments(operation.id)
      .then((rows) => {
        const ids = rows.map((row) => row.contractorId).sort((a, b) => a - b);
        setSelectedContractorIds(ids);
        setOriginalContractorIds(ids);
      })
      .catch((cause) => showMessage("No fue posible cargar la operación", errorMessage(cause)))
      .finally(() => setLoading(false));
  }, [operation.id]);

  useEffect(() => {
    if (!availableAreas.some((area) => area.id === areaId)) {
      setAreaId(availableAreas[0]?.id ?? 0);
    }
  }, [areaId, availableAreas]);

  useEffect(() => {
    if (!availableShifts.some((shift) => shift.id === shiftId)) {
      setShiftId(availableShifts[0]?.id ?? 0);
    }
  }, [availableShifts, shiftId]);

  useEffect(() => {
    if (operationType !== "DESCARGUE" || !areaId) return;
    loadAvailableServiceUnits(areaId, operationDate)
      .then((rows) => {
        setServiceUnitTypes(rows);
        setServiceUnitTypeId((current) => (
          rows.some((item) => item.id === current) ? current : rows[0]?.id ?? 0
        ));
      })
      .catch((cause) => {
        setServiceUnitTypes([]);
        setServiceUnitTypeId(0);
        showMessage("No fue posible cargar las unidades", errorMessage(cause));
      });
  }, [areaId, operationDate, operationType]);

  useEffect(() => {
    setLoadingAvailability(true);
    loadAvailableContractorsForOperationEdit(operation.id, operationDate, operationType)
      .then((ids) => {
        setAvailableContractorIds(ids);
        setSelectedContractorId((current) => {
          const selectable = activeContractors.find(
            (contractor) => ids.includes(contractor.id) && !selectedContractorIds.includes(contractor.id),
          );
          return ids.includes(current) && !selectedContractorIds.includes(current)
            ? current
            : selectable?.id ?? 0;
        });
      })
      .catch((cause) => {
        setAvailableContractorIds([]);
        showMessage("No fue posible validar el personal", errorMessage(cause));
      })
      .finally(() => setLoadingAvailability(false));
  }, [data.contractors, operation.id, operationDate, operationType, selectedContractorIds]);

  const conflictingContractors = selectedContractorIds
    .filter((id) => !availableContractorIds.includes(id))
    .map((id) => data.contractors.find((contractor) => contractor.id === id))
    .filter(Boolean) as Contractor[];

  const selectableContractors = activeContractors.filter(
    (contractor) =>
      availableContractorIds.includes(contractor.id)
      && !selectedContractorIds.includes(contractor.id),
  );

  const buildChangeSummary = () => {
    const changes: string[] = [];
    if (operation.date !== operationDate) changes.push(`Fecha: ${formatDate(operation.date)} → ${formatDate(operationDate)}`);
    if (operation.clientId !== clientId) {
      changes.push(`Cliente: ${operation.client} → ${context.clients.find((item) => item.id === clientId)?.name ?? "Nuevo cliente"}`);
    }
    if (operation.areaId !== areaId) {
      changes.push(`Área: ${operation.area} → ${availableAreas.find((item) => item.id === areaId)?.name ?? "Nueva área"}`);
    }
    if (operation.operationType !== operationType) {
      changes.push(`Tipo: ${operation.operationType === "TURNO" ? "Turno" : "Descargue"} → ${operationType === "TURNO" ? "Turno" : "Descargue"}`);
    }
    if (operationType === "TURNO" && operation.shiftId !== shiftId) {
      changes.push(`Turno: ${operation.shift} → ${availableShifts.find((item) => item.id === shiftId)?.name ?? "Nuevo turno"}`);
    }
    if (operationType === "DESCARGUE" && operation.serviceUnitTypeId !== serviceUnitTypeId) {
      changes.push(`Tipo de unidad: ${operation.serviceUnitType ?? "Sin unidad"} → ${serviceUnitTypes.find((item) => item.id === serviceUnitTypeId)?.name ?? "Nueva unidad"}`);
    }
    if (operationType === "DESCARGUE" && Number(operation.plannedUnits ?? 0) !== Number(plannedUnits)) {
      changes.push(`Unidades planeadas: ${operation.plannedUnits ?? 0} → ${plannedUnits}`);
    }
    const addedIds = selectedContractorIds.filter((id) => !originalContractorIds.includes(id));
    const removedIds = originalContractorIds.filter((id) => !selectedContractorIds.includes(id));
    if (addedIds.length) changes.push(`${addedIds.length} contratista(s) añadido(s)`);
    if (removedIds.length) changes.push(`${removedIds.length} contratista(s) retirado(s)`);
    return changes;
  };

  const save = () => {
    const unitCount = Number(plannedUnits);
    if (!clientId || !areaId || selectedContractorIds.length === 0) {
      showMessage("Completa la operación", "Selecciona cliente, área y al menos un contratista.");
      return;
    }
    if (operationType === "TURNO" && !shiftId) {
      showMessage("Completa la operación", "Selecciona el turno.");
      return;
    }
    if (
      operationType === "DESCARGUE"
      && (!serviceUnitTypeId || !/^\d+(\.\d{1,2})?$/.test(plannedUnits) || unitCount <= 0)
    ) {
      showMessage("Unidades inválidas", "Selecciona el tipo de unidad e ingresa una cantidad positiva con máximo dos decimales.");
      return;
    }
    if (conflictingContractors.length > 0) {
      showMessage(
        "Personal no disponible",
        "Retira los contratistas marcados como no disponibles antes de guardar.",
      );
      return;
    }

    const changes = buildChangeSummary();
    if (changes.length === 0) {
      showMessage("Sin cambios", "No realizaste cambios en la operación.");
      return;
    }

    confirmAction(
      "Guardar cambios",
      `Se registrarán los siguientes cambios:\n\n${changes.map((item) => `• ${item}`).join("\n")}`,
      "Guardar",
      () => void (async () => {
        setSaving(true);
        try {
          const changedItems = await updateInProgressOperation({
            operationId: operation.id,
            date: operationDate,
            clientId,
            areaId,
            operationType,
            shiftId: operationType === "TURNO" ? shiftId : null,
            serviceUnitTypeId: operationType === "DESCARGUE" ? serviceUnitTypeId : null,
            plannedUnits: operationType === "DESCARGUE" ? unitCount : null,
            contractorIds: [...selectedContractorIds].sort((a, b) => a - b),
            confirmedSecondShiftContractorIds,
          });
          if (changedItems === 0) {
            showMessage("Sin cambios", "La operación ya tenía estos valores.");
            return;
          }
          showMessage("Operación actualizada", `Se registraron ${changedItems} cambios en el historial.`);
          await onSaved();
        } catch (cause) {
          showMessage("No fue posible guardar", errorMessage(cause));
        } finally {
          setSaving(false);
        }
      })(),
    );
  };

  return (
    <Page>
      <FormCard title="Información de la operación">
        <Choice
          label="Fecha *"
          value={formatDate(operationDate)}
          icon="calendar-outline"
          onPress={() => setCalendarVisible(true)}
        />
        <Choice
          label="Tipo de operación *"
          value={operationType === "TURNO" ? "Turno" : "Descargue"}
          icon="swap-horizontal-outline"
          onPress={() => setOpenSelector("operationType")}
        />
        <Choice
          label="Cliente *"
          value={context.clients.find((item) => item.id === clientId)?.name ?? "Selecciona un cliente"}
          icon="business-outline"
          onPress={() => setOpenSelector("client")}
        />
        <Choice
          label="Área *"
          value={availableAreas.find((item) => item.id === areaId)?.name ?? "Selecciona un área"}
          icon="location-outline"
          disabled={!clientId || availableAreas.length === 0}
          onPress={() => setOpenSelector("area")}
        />
        {operationType === "TURNO" ? (
          <Choice
            label="Turno *"
            value={availableShifts.find((item) => item.id === shiftId)?.name ?? "Selecciona un turno"}
            icon="time-outline"
            disabled={!areaId || availableShifts.length === 0}
            onPress={() => setOpenSelector("shift")}
          />
        ) : (
          <>
            <Choice
              label="Tipo de unidad *"
              value={serviceUnitTypes.find((item) => item.id === serviceUnitTypeId)?.name ?? "Selecciona una unidad"}
              icon="cube-outline"
              disabled={!areaId || serviceUnitTypes.length === 0}
              onPress={() => setOpenSelector("serviceUnitType")}
            />
            <Text style={styles.fieldLabel}>Unidades planeadas *</Text>
            <TextInput
              value={plannedUnits}
              onChangeText={(value) => /^\d*(\.\d{0,2})?$/.test(value) && setPlannedUnits(value)}
              keyboardType="decimal-pad"
              placeholder="0.00"
              placeholderTextColor="#929BAD"
              style={styles.input}
            />
          </>
        )}
      </FormCard>

      <SectionTitle title={`Personal asignado (${selectedContractorIds.length})`} />
      {loading ? (
        <ActivityIndicator color={C.navy} />
      ) : (
        <View style={styles.boundedList}>
          <ScrollView nestedScrollEnabled>
            {selectedContractorIds.map((id) => {
              const contractor = data.contractors.find((item) => item.id === id);
              if (!contractor) return null;
              const hasConflict = !availableContractorIds.includes(id);
              return (
                <View key={id} style={styles.personRow}>
                  <Initials name={contractor.fullName} />
                  <View style={styles.flex}>
                    <Text style={styles.personName}>{contractor.fullName}</Text>
                    <Text style={[styles.caption, hasConflict && { color: C.red }]}>
                      {hasConflict ? "No disponible para la fecha o tipo seleccionado" : contractor.document}
                    </Text>
                  </View>
                  <Pressable onPress={() => {
                    setSelectedContractorIds((ids) => ids.filter((item) => item !== id));
                    setConfirmedSecondShiftContractorIds((ids) => ids.filter((item) => item !== id));
                  }}>
                    <Ionicons name="trash-outline" size={20} color={C.red} />
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
        </View>
      )}

      {conflictingContractors.length > 0 && (
        <Notice
          icon="alert-circle-outline"
          tone="error"
          text={`Retira antes de guardar: ${conflictingContractors.map((item) => item.fullName).join(", ")}.`}
        />
      )}

      <SecondaryButton
        label={loadingAvailability || checkingContractor ? "Validando disponibilidad..." : "Añadir contratista"}
        icon="person-add-outline"
        disabled={loadingAvailability || checkingContractor || selectableContractors.length === 0}
        onPress={() => setOpenSelector("contractor")}
      />
      <PrimaryButton
        label={saving ? "Guardando..." : "Guardar cambios"}
        icon="save-outline"
        disabled={saving || loading || loadingAvailability || conflictingContractors.length > 0}
        onPress={save}
      />

      <CalendarModal
        visible={calendarVisible}
        selectedDate={operationDate}
        title="Fecha de la operación"
        subtitle="Selecciona la nueva fecha de la operación."
        onClose={() => setCalendarVisible(false)}
        onSelect={(date) => {
          setOperationDate(date);
          setCalendarVisible(false);
        }}
      />
      <DropdownModal
        visible={openSelector === "operationType"}
        title="Tipo de operación"
        options={[{ id: 1, name: "Turno" }, { id: 2, name: "Descargue" }]}
        selectedId={operationType === "TURNO" ? 1 : 2}
        onClose={() => setOpenSelector(null)}
        onSelect={(id) => {
          setOperationType(id === 1 ? "TURNO" : "DESCARGUE");
          setOpenSelector(null);
        }}
      />
      <DropdownModal
        visible={openSelector === "client"}
        title="Seleccionar cliente"
        options={context.clients}
        selectedId={clientId}
        onClose={() => setOpenSelector(null)}
        onSelect={(id) => {
          setClientId(id);
          setOpenSelector(null);
        }}
      />
      <DropdownModal
        visible={openSelector === "area"}
        title="Seleccionar área"
        options={availableAreas}
        selectedId={areaId}
        onClose={() => setOpenSelector(null)}
        onSelect={(id) => {
          setAreaId(id);
          setOpenSelector(null);
        }}
      />
      <DropdownModal
        visible={openSelector === "shift"}
        title="Seleccionar turno"
        options={availableShifts}
        selectedId={shiftId}
        onClose={() => setOpenSelector(null)}
        onSelect={(id) => {
          setShiftId(id);
          setOpenSelector(null);
        }}
      />
      <DropdownModal
        visible={openSelector === "serviceUnitType"}
        title="Seleccionar tipo de unidad"
        options={serviceUnitTypes}
        selectedId={serviceUnitTypeId}
        onClose={() => setOpenSelector(null)}
        onSelect={(id) => {
          setServiceUnitTypeId(id);
          setOpenSelector(null);
        }}
      />
      <DropdownModal
        visible={openSelector === "contractor"}
        title="Añadir contratista"
        options={selectableContractors.map((contractor) => ({
          id: contractor.id,
          name: contractor.fullName,
          detail: contractor.document,
        }))}
        selectedId={selectedContractorId}
        searchable
        searchPlaceholder="Buscar contratista por nombre"
        onClose={() => setOpenSelector(null)}
        onSelect={(id) => {
          setOpenSelector(null);
          const contractor = data.contractors.find((item) => item.id === id);
          if (!contractor) return;
          if (selectedContractorIds.includes(id)) {
            showMessage("Contratista ya asignado", "El contratista ya está agregado a esta operación.");
            return;
          }
          if (operationType === "DESCARGUE") {
            setSelectedContractorIds((ids) => [...ids, id].sort((a, b) => a - b));
            setSelectedContractorId(0);
            return;
          }
          setCheckingContractor(true);
          void checkContractorShiftAssignment({
            date: operationDate,
            contractorId: id,
            clientId,
            areaId,
            shiftId,
            excludeOperationId: operation.id,
          }).then((check) => {
            handleShiftAssignmentCheck(contractor, operationDate, check, (confirmed) => {
              setSelectedContractorIds((ids) => [...ids, id].sort((a, b) => a - b));
              setSelectedContractorId(0);
              if (confirmed) {
                setConfirmedSecondShiftContractorIds((ids) => [...new Set([...ids, id])]);
              }
            });
          }).catch((cause) => {
            showMessage("No fue posible validar el contratista", errorMessage(cause));
          }).finally(() => setCheckingContractor(false));
        }}
      />
    </Page>
  );
}

function ClosedOperationEditor({
  data, operation, onSaved,
}: {
  data: AppData;
  operation: Operation;
  onSaved: () => void;
}) {
  const discharge = operation.operationType === "DESCARGUE";
  const [date, setDate] = useState(operation.date);
  const [clientId, setClientId] = useState(operation.clientId);
  const [areaId, setAreaId] = useState(operation.areaId);
  const [shiftId, setShiftId] = useState(operation.shiftId ?? 0);
  const [unitTypeId, setUnitTypeId] = useState(operation.serviceUnitTypeId ?? 0);
  const [plannedUnits, setPlannedUnits] = useState(String(operation.plannedUnits ?? ""));
  const [actualUnits, setActualUnits] = useState(String(operation.actualUnits ?? ""));
  const [observations, setObservations] = useState(operation.observations ?? "");
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [originalAssignments, setOriginalAssignments] = useState<Assignment[]>([]);
  const [serviceUnits, setServiceUnits] = useState(data.serviceUnitTypes);
  const [block, setBlock] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmSecondShift, setConfirmSecondShift] = useState(false);
  const [calendarVisible, setCalendarVisible] = useState(false);
  const [selector, setSelector] = useState<"client" | "area" | "shift" | "unit" | "contractor" | "attendance" | null>(null);
  const [attendanceFor, setAttendanceFor] = useState(0);
  const areas = data.areas.filter((area) => area.clientId === clientId);
  const shifts = data.shifts.filter((shift) => shift.areaId === areaId);

  useEffect(() => {
    Promise.all([loadOperationAssignments(operation.id), loadClosedOperationEditBlock(operation.id)])
      .then(([rows, reason]) => {
        const normalized = rows.map((row) => ({
          ...row,
          attendanceStatus: row.attendanceStatus ?? "ASISTIÓ",
          extraHours: Number(row.extraHours ?? 0),
          dischargedUnits: Number(row.dischargedUnits ?? 0),
        }));
        setAssignments(normalized);
        setOriginalAssignments(normalized);
        setBlock(reason);
      })
      .catch((cause) => showMessage("No fue posible cargar", errorMessage(cause)))
      .finally(() => setLoading(false));
  }, [operation.id]);

  useEffect(() => {
    if (discharge && areaId) {
      loadAvailableServiceUnits(areaId, date)
        .then(setServiceUnits)
        .catch((cause) => showMessage("No fue posible cargar las unidades", errorMessage(cause)));
    }
  }, [areaId, date, discharge]);

  const updatePerson = (contractorId: number, patch: Partial<Assignment>) => {
    setAssignments((rows) => rows.map((row) => row.contractorId === contractorId ? { ...row, ...patch } : row));
  };

  const save = () => {
    if (block) { showMessage("Edición bloqueada", block); return; }
    if (!clientId || !areaId || !date || (discharge ? !unitTypeId : !shiftId) || assignments.length === 0) {
      showMessage("Completa la operación", "Indica fecha, cliente, área, turno o unidad y al menos un contratista.");
      return;
    }
    if (discharge) {
      const planned = Number(plannedUnits);
      const actual = Number(actualUnits);
      const assigned = assignments.reduce((sum, item) => sum + item.dischargedUnits, 0);
      if (!/^\d+(\.\d{1,2})?$/.test(plannedUnits) || planned <= 0
        || !/^\d+(\.\d{1,2})?$/.test(actualUnits) || actual < 0
        || Math.round(assigned * 100) !== Math.round(actual * 100)) {
        showMessage("Unidades inválidas", "Verifica las unidades planeadas, descargadas y su distribución por contratista.");
        return;
      }
      if (actual === 0 && !observations.trim()) {
        showMessage("Observación requerida", "Explica por qué el descargue terminó con cero unidades.");
        return;
      }
    }
    const changes: string[] = [];
    if (date !== operation.date) changes.push(`Fecha: ${formatDate(operation.date)} → ${formatDate(date)}`);
    if (clientId !== operation.clientId) changes.push(`Cliente: ${operation.client} → ${data.clients.find((item) => item.id === clientId)?.name ?? clientId}`);
    if (areaId !== operation.areaId) changes.push(`Área: ${operation.area} → ${areas.find((item) => item.id === areaId)?.name ?? areaId}`);
    if (!discharge && shiftId !== operation.shiftId) changes.push(`Turno: ${operation.shift} → ${shifts.find((item) => item.id === shiftId)?.name ?? shiftId}`);
    if (discharge && unitTypeId !== operation.serviceUnitTypeId) changes.push(`Unidad: ${operation.serviceUnitType} → ${serviceUnits.find((item) => item.id === unitTypeId)?.name ?? unitTypeId}`);
    if (discharge && Number(plannedUnits) !== operation.plannedUnits) changes.push(`Unidades planeadas: ${operation.plannedUnits} → ${plannedUnits}`);
    if (discharge && Number(actualUnits) !== operation.actualUnits) changes.push(`Unidades descargadas: ${operation.actualUnits} → ${actualUnits}`);
    if (observations.trim() !== (operation.observations ?? "").trim()) changes.push("Observaciones generales");
    for (const person of assignments) {
      const before = originalAssignments.find((item) => item.contractorId === person.contractorId);
      if (!before) changes.push(`Se añadió ${person.contractorName}`);
      else if (before.attendanceStatus !== person.attendanceStatus
        || before.extraHours !== person.extraHours || before.dischargedUnits !== person.dischargedUnits
        || (before.observations ?? "").trim() !== (person.observations ?? "").trim()) {
        changes.push(`Se modificó ${person.contractorName}`);
      }
    }
    for (const person of originalAssignments) {
      if (!assignments.some((item) => item.contractorId === person.contractorId)) changes.push(`Se retiró ${person.contractorName}`);
    }
    if (!changes.length) { showMessage("Sin cambios", "No realizaste cambios en la operación."); return; }
    confirmAction(
      "Guardar operación cerrada",
      `Se recalcularán ventas y costos.\n\n${changes.map((item) => `• ${item}`).join("\n")}`,
      "Guardar",
      () => void (async () => {
        setSaving(true);
        try {
          const count = await updateClosedOperation({
            operationId: operation.id, date, clientId, areaId,
            shiftId: discharge ? null : shiftId,
            serviceUnitTypeId: discharge ? unitTypeId : null,
            plannedUnits: discharge ? Number(plannedUnits) : null,
            actualUnits: discharge ? Number(actualUnits) : null,
            observations,
            assignments,
            confirmedSecondShiftContractorIds: confirmSecondShift ? assignments.map((row) => row.contractorId) : [],
          });
          if (count === 0) { showMessage("Sin cambios", "La operación ya tenía estos valores."); return; }
          showMessage("Operación actualizada", "Los cambios y los nuevos importes quedaron registrados.");
          await onSaved();
        } catch (cause) {
          showMessage("No fue posible guardar", errorMessage(cause));
        } finally { setSaving(false); }
      })(),
    );
  };

  return (
    <Page>
      <Notice icon="create-outline" text="Solo el Director puede corregir una operación cerrada. Al guardar se recalculan sus ventas y costos." />
      {block && <Notice icon="alert-circle-outline" tone="error" text={block} />}
      {loading ? <ActivityIndicator color={C.navy} /> : !block && <>
        <FormCard title="Información de la operación">
          <Choice label="Fecha" value={formatDate(date)} icon="calendar-outline" onPress={() => setCalendarVisible(true)} />
          <Choice label="Tipo" value={discharge ? "Descargue" : "Turno"} icon="swap-horizontal-outline" disabled />
          <Choice label="Cliente" value={data.clients.find((item) => item.id === clientId)?.name ?? operation.client} icon="business-outline" onPress={() => setSelector("client")} />
          <Choice label="Área" value={areas.find((item) => item.id === areaId)?.name ?? operation.area} icon="location-outline" onPress={() => setSelector("area")} />
          {discharge ? <>
            <Choice label="Tipo de unidad" value={serviceUnits.find((item) => item.id === unitTypeId)?.name ?? operation.serviceUnitType ?? "Selecciona"} icon="cube-outline" onPress={() => setSelector("unit")} />
            <Text style={styles.fieldLabel}>Unidades planeadas</Text>
            <TextInput value={plannedUnits} onChangeText={(value) => /^\d*(\.\d{0,2})?$/.test(value) && setPlannedUnits(value)} keyboardType="decimal-pad" style={styles.input} />
            <Text style={styles.fieldLabel}>Unidades descargadas</Text>
            <TextInput value={actualUnits} onChangeText={(value) => /^\d*(\.\d{0,2})?$/.test(value) && setActualUnits(value)} keyboardType="decimal-pad" style={styles.input} />
          </> : <Choice label="Turno" value={shifts.find((item) => item.id === shiftId)?.name ?? operation.shift} icon="time-outline" onPress={() => setSelector("shift")} />}
        </FormCard>
        <SectionTitle title="Personal y registro final" action={`${assignments.length} personas`} />
        {assignments.map((person) => <View key={person.contractorId} style={styles.formCard}>
          <View style={styles.personRowPlain}>
            <Initials name={person.contractorName} />
            <Text style={[styles.personName, styles.flex]}>{person.contractorName}</Text>
            <Pressable onPress={() => setAssignments((rows) => rows.filter((row) => row.contractorId !== person.contractorId))}>
              <Ionicons name="trash-outline" size={20} color={C.red} />
            </Pressable>
          </View>
          <Choice label="Asistencia" value={person.attendanceStatus ?? "ASISTIÓ"} icon="checkmark-circle-outline" onPress={() => { setAttendanceFor(person.contractorId); setSelector("attendance"); }} />
          {discharge ? <>
            <Text style={styles.fieldLabel}>Unidades descargadas</Text>
            <TextInput value={String(person.dischargedUnits)} onChangeText={(value) => /^\d*(\.\d{0,2})?$/.test(value) && updatePerson(person.contractorId, { dischargedUnits: Number(value) || 0 })} editable={person.attendanceStatus === "ASISTIÓ"} keyboardType="decimal-pad" style={styles.input} />
          </> : <>
            <Text style={styles.fieldLabel}>Horas extra</Text>
            <TextInput value={String(person.extraHours)} onChangeText={(value) => /^\d*(\.\d{0,2})?$/.test(value) && updatePerson(person.contractorId, { extraHours: Number(value) || 0 })} editable={person.attendanceStatus === "ASISTIÓ"} keyboardType="decimal-pad" style={styles.input} />
          </>}
          <Text style={styles.fieldLabel}>Observaciones del contratista</Text>
          <TextInput value={person.observations ?? ""} onChangeText={(value) => updatePerson(person.contractorId, { observations: value })} multiline style={styles.textArea} />
        </View>)}
        <SecondaryButton label="Añadir contratista" icon="person-add-outline" onPress={() => setSelector("contractor")} />
        {!discharge && <Pressable style={styles.between} onPress={() => setConfirmSecondShift((current) => !current)}>
          <Text style={styles.fieldLabel}>Confirmo asignaciones a segundo turno cuando aplique</Text>
          <Switch value={confirmSecondShift} onValueChange={setConfirmSecondShift} />
        </Pressable>}
        <FormCard title="Observaciones generales">
          <TextInput value={observations} onChangeText={setObservations} multiline style={styles.textArea} />
        </FormCard>
        <PrimaryButton label={saving ? "Guardando..." : "Guardar cambios"} icon="save-outline" disabled={saving} onPress={save} />
      </>}
      <CalendarModal visible={calendarVisible} selectedDate={date} title="Fecha de la operación" subtitle="Selecciona la fecha corregida." onClose={() => setCalendarVisible(false)} onSelect={(value) => { setDate(value); setCalendarVisible(false); }} />
      <DropdownModal visible={selector === "client"} title="Cliente" options={data.clients} selectedId={clientId} onClose={() => setSelector(null)} onSelect={(id) => { setClientId(id); setAreaId(0); setShiftId(0); setUnitTypeId(0); setSelector(null); }} />
      <DropdownModal visible={selector === "area"} title="Área" options={areas} selectedId={areaId} onClose={() => setSelector(null)} onSelect={(id) => { setAreaId(id); setShiftId(0); setUnitTypeId(0); setSelector(null); }} />
      <DropdownModal visible={selector === "shift"} title="Turno" options={shifts} selectedId={shiftId} onClose={() => setSelector(null)} onSelect={(id) => { setShiftId(id); setSelector(null); }} />
      <DropdownModal visible={selector === "unit"} title="Tipo de unidad" options={serviceUnits} selectedId={unitTypeId} onClose={() => setSelector(null)} onSelect={(id) => { setUnitTypeId(id); setSelector(null); }} />
      <DropdownModal visible={selector === "contractor"} title="Añadir contratista" options={data.contractors.filter((item) => item.active && !assignments.some((row) => row.contractorId === item.id)).map((item) => ({ id: item.id, name: item.fullName, detail: item.document }))} selectedId={0} searchable searchPlaceholder="Buscar contratista" onClose={() => setSelector(null)} onSelect={(id) => {
        const contractor = data.contractors.find((item) => item.id === id);
        if (contractor) setAssignments((rows) => [...rows, { assignmentId: -id, contractorId: id, contractorName: contractor.fullName, areaName: operation.area, attendanceStatus: "ASISTIÓ", workedQuantity: 1, extraHours: 0, dischargedUnits: 0, observations: null }]);
        setSelector(null);
      }} />
      <DropdownModal visible={selector === "attendance"} title="Asistencia" options={data.attendanceStatuses} selectedId={data.attendanceStatuses.find((item) => item.name === assignments.find((row) => row.contractorId === attendanceFor)?.attendanceStatus)?.id ?? 1} onClose={() => setSelector(null)} onSelect={(id) => {
        const status = data.attendanceStatuses.find((item) => item.id === id)?.name ?? "ASISTIÓ";
        updatePerson(attendanceFor, { attendanceStatus: status, ...(status !== "ASISTIÓ" ? { extraHours: 0, dischargedUnits: 0 } : {}) });
        setSelector(null);
      }} />
    </Page>
  );
}

function FinalOperation({
  operation,
  contractors,
  onSaved,
}: {
  operation: Operation;
  contractors: Contractor[];
  onSaved: () => void;
}) {
  const isDischarge = operation.operationType === "DESCARGUE";
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [actualUnits, setActualUnits] = useState(String(operation.actualUnits ?? operation.plannedUnits ?? 0));
  const [observations, setObservations] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [availableContractorIds, setAvailableContractorIds] = useState<number[]>([]);
  const [contractorSelectorVisible, setContractorSelectorVisible] = useState(false);
  const [confirmedSecondShiftContractorIds, setConfirmedSecondShiftContractorIds] = useState<number[]>([]);
  const [checkingContractor, setCheckingContractor] = useState(false);

  const distributeUnits = useCallback((rows: Assignment[], totalText: string) => {
    const totalCents = Math.round((Number(totalText) || 0) * 100);
    const attending = rows.filter((row) => row.attendanceStatus !== "AUSENTE");
    if (attending.length === 0) return rows.map((row) => ({ ...row, dischargedUnits: 0 }));
    const base = Math.floor(totalCents / attending.length);
    let remainder = totalCents - base * attending.length;
    return rows.map((row) => {
      if (row.attendanceStatus === "AUSENTE") return { ...row, dischargedUnits: 0 };
      const cents = base + (remainder-- > 0 ? 1 : 0);
      return { ...row, dischargedUnits: cents / 100 };
    });
  }, []);

  const loadAssignments = useCallback(async () => {
    const rows = await loadOperationAssignments(operation.id);
    const normalized = rows.map((row) => ({
        ...row,
        attendanceStatus: row.attendanceStatus ?? "ASISTIÓ",
      }));
    setAssignments(isDischarge
      ? distributeUnits(normalized, String(operation.actualUnits ?? operation.plannedUnits ?? 0))
      : normalized);
  }, [distributeUnits, isDischarge, operation.actualUnits, operation.id, operation.plannedUnits]);

  useEffect(() => {
    Promise.all([
      loadAssignments(),
      (isDischarge ? loadAvailableDischargeContractorIds(operation.id) : loadAvailableContractorIds(operation.id))
        .then(setAvailableContractorIds),
    ])
      .catch((cause) => Alert.alert("No fue posible cargar", errorMessage(cause)))
      .finally(() => setLoading(false));
  }, [isDischarge, loadAssignments, operation.id]);

  useEffect(() => {
    if (isDischarge) setAssignments((rows) => distributeUnits(rows, actualUnits));
  }, [actualUnits, distributeUnits, isDischarge]);

  const updateAssignment = (id: number, patch: Partial<Assignment>) => {
    setAssignments((rows) => {
      const next = rows.map((row) => (row.assignmentId === id ? { ...row, ...patch } : row));
      return isDischarge && Object.prototype.hasOwnProperty.call(patch, "attendanceStatus")
        ? distributeUnits(next, actualUnits)
        : next;
    });
  };

  const save = () => {
    if (isDischarge) {
      const total = Number(actualUnits);
      const assignedCents = Math.round(assignments.reduce((sum, item) => sum + item.dischargedUnits, 0) * 100);
      if (!/^\d+(\.\d{1,2})?$/.test(actualUnits) || total < 0) {
        showMessage("Unidades inválidas", "Ingresa un valor positivo con máximo dos decimales.");
        return;
      }
      if (total === 0 && !observations.trim()) {
        showMessage("Observación requerida", "Explica por qué el descargue terminó con cero unidades.");
        return;
      }
      if (total > 0 && !assignments.some((item) => item.attendanceStatus !== "AUSENTE")) {
        showMessage("Asistencia requerida", "Debe existir al menos un contratista asistente.");
        return;
      }
      if (Math.round(total * 100) !== assignedCents) {
        showMessage("Distribución incompleta", "La suma de unidades por contratista debe coincidir con el total descargado.");
        return;
      }
    }
    confirmAction(
      "Enviar para aprobación",
      "La operación quedará PENDIENTE hasta la revisión del Director/Gerente.",
      "Enviar",
      () => void (async () => {
        setSaving(true);
        try {
          if (isDischarge) {
            await finalizeDischargeOperation(operation.id, Number(actualUnits), assignments, observations);
          } else {
            await finalizeOperation(
              operation.id,
              assignments,
              observations,
              confirmedSecondShiftContractorIds,
            );
          }
          await onSaved();
        } catch (cause) {
          showMessage("No fue posible enviar", errorMessage(cause));
        } finally {
          setSaving(false);
        }
      })(),
    );
  };

  return (
    <Page>
      <FormCard title="Cierre de la operación">
        <Choice label="Fecha" value={formatDate(operation.date)} icon="calendar-outline" disabled />
        <Choice label="Cliente" value={operation.client} icon="business-outline" disabled />
        <Choice label="Área" value={operation.area} icon="location-outline" disabled />
        {isDischarge ? (
          <>
            <Choice label="Tipo de unidad" value={operation.serviceUnitType ?? "Sin registrar"} icon="cube-outline" disabled />
            <Choice label="Unidades planeadas" value={String(operation.plannedUnits ?? 0)} icon="layers-outline" disabled />
            <Text style={styles.fieldLabel}>Unidades descargadas *</Text>
            <TextInput
              value={actualUnits}
              onChangeText={(value) => /^\d*(\.\d{0,2})?$/.test(value) && setActualUnits(value)}
              keyboardType="decimal-pad"
              placeholder="0.00"
              placeholderTextColor="#929BAD"
              style={styles.input}
            />
          </>
        ) : (
          <Choice label="Turno" value={operation.shift ?? "Sin turno"} icon="time-outline" disabled />
        )}
      </FormCard>
      <SectionTitle title="Asistencia y novedades" action={`${assignments.length} personas`} />
      {loading ? <ActivityIndicator color={C.navy} /> : assignments.map((assignment) => (
        <View key={assignment.assignmentId} style={styles.formCard}>
          <View style={styles.personRowPlain}>
            <Initials name={assignment.contractorName} />
            <View style={styles.flex}>
              <Text style={styles.personName}>{assignment.contractorName}</Text>
              <Text style={styles.caption}>
                {assignment.areaName}
                {assignment.assignmentId < 0 ? " ⋅ Añadido durante la jornada" : ""}
              </Text>
            </View>
            {assignment.assignmentId < 0 && (
              <Pressable
                onPress={() => setAssignments((rows) => {
                  const next = rows.filter((row) => row.assignmentId !== assignment.assignmentId);
                  setConfirmedSecondShiftContractorIds((ids) => ids.filter((id) => id !== assignment.contractorId));
                  return isDischarge ? distributeUnits(next, actualUnits) : next;
                })}
              >
                <Ionicons name="trash-outline" size={20} color={C.red} />
              </Pressable>
            )}
          </View>
          <Pressable
            style={styles.between}
            onPress={() =>
              updateAssignment(assignment.assignmentId, {
                attendanceStatus: assignment.attendanceStatus === "AUSENTE" ? "ASISTIÓ" : "AUSENTE",
              })
            }
          >
            <Text style={styles.fieldLabel}>Asistencia</Text>
            <StatusPill good={assignment.attendanceStatus !== "AUSENTE"} text={assignment.attendanceStatus ?? "ASISTIÓ"} />
          </Pressable>
          {isDischarge ? (
            <>
              <Text style={styles.fieldLabel}>Unidades descargadas</Text>
              <TextInput
                value={String(assignment.dischargedUnits)}
                onChangeText={(value) => {
                  if (/^\d*(\.\d{0,2})?$/.test(value)) {
                    updateAssignment(assignment.assignmentId, { dischargedUnits: Number(value) || 0 });
                  }
                }}
                editable={assignment.attendanceStatus !== "AUSENTE"}
                keyboardType="decimal-pad"
                style={styles.input}
              />
            </>
          ) : (
            <View style={styles.between}>
              <Text style={styles.fieldLabel}>Registró horas extra</Text>
              <Switch
                value={assignment.extraHours > 0}
                onValueChange={(value) => updateAssignment(assignment.assignmentId, { extraHours: value ? 1 : 0 })}
                trackColor={{ false: C.line, true: "#AAB8DB" }}
                thumbColor={assignment.extraHours > 0 ? C.navy : "#F4F4F4"}
              />
            </View>
          )}
          {!isDischarge && assignment.extraHours > 0 && (
            <View style={styles.counter}>
              <Pressable onPress={() => updateAssignment(assignment.assignmentId, { extraHours: Math.max(0, assignment.extraHours - 1) })}>
                <Ionicons name="remove-circle-outline" size={25} color={C.navy} />
              </Pressable>
              <Text style={styles.counterValue}>{assignment.extraHours} horas</Text>
              <Pressable onPress={() => updateAssignment(assignment.assignmentId, { extraHours: assignment.extraHours + 1 })}>
                <Ionicons name="add-circle-outline" size={25} color={C.navy} />
              </Pressable>
            </View>
          )}
        </View>
      ))}
      {!loading && (
        <SecondaryButton
          label={checkingContractor ? "Validando contratista..." : "Añadir contratista"}
          icon="person-add-outline"
          disabled={checkingContractor}
          onPress={() => setContractorSelectorVisible(true)}
        />
      )}
      <FormCard title="Observaciones generales">
        <TextInput
          value={observations}
          onChangeText={setObservations}
          multiline
          placeholder="Describe novedades relevantes..."
          placeholderTextColor="#929BAD"
          style={styles.textArea}
        />
      </FormCard>
      <PrimaryButton label={saving ? "Enviando..." : "Enviar para aprobación"} icon="send" disabled={saving || loading} onPress={save} />
      <DropdownModal
        visible={contractorSelectorVisible}
        title="Añadir contratista"
        options={contractors
          .filter(
            (contractor) =>
              contractor.active &&
              availableContractorIds.includes(contractor.id) &&
              !assignments.some((assignment) => assignment.contractorId === contractor.id),
          )
          .map((contractor) => ({
            id: contractor.id,
            name: contractor.fullName,
            detail: contractor.document,
          }))}
        selectedId={0}
        searchable
        searchPlaceholder="Buscar contratista por nombre"
        onClose={() => setContractorSelectorVisible(false)}
        onSelect={(contractorId) => {
          setContractorSelectorVisible(false);
          const contractor = contractors.find((item) => item.id === contractorId);
          if (!contractor) return;
          if (assignments.some((assignment) => assignment.contractorId === contractorId)) {
            showMessage("Contratista ya asignado", "El contratista ya está agregado a esta operación.");
            return;
          }
          const addContractor = (confirmedSecondShift: boolean) => setAssignments((rows) => {
            const next = [...rows, {
              assignmentId: -contractor.id,
              contractorId: contractor.id,
              contractorName: contractor.fullName,
              areaName: operation.area,
              attendanceStatus: "ASISTIÓ",
              workedQuantity: 1,
              extraHours: 0,
              dischargedUnits: 0,
              observations: null,
            }];
            if (confirmedSecondShift) {
              setConfirmedSecondShiftContractorIds((ids) => [...new Set([...ids, contractorId])]);
            }
            return isDischarge ? distributeUnits(next, actualUnits) : next;
          });
          if (isDischarge) {
            addContractor(false);
            return;
          }
          setCheckingContractor(true);
          void checkContractorShiftAssignment({
            date: operation.date,
            contractorId,
            clientId: operation.clientId,
            areaId: operation.areaId,
            shiftId: operation.shiftId ?? 0,
            excludeOperationId: operation.id,
          }).then((check) => {
            handleShiftAssignmentCheck(contractor, operation.date, check, addContractor);
          }).catch((cause) => {
            showMessage("No fue posible validar el contratista", errorMessage(cause));
          }).finally(() => setCheckingContractor(false));
        }}
      />
    </Page>
  );
}

function Requests({
  context,
  requests,
  loading,
  onRefresh,
  onNew,
  onCancelled,
}: {
  context: UserContext;
  requests: PersonnelRequest[];
  loading: boolean;
  onRefresh: () => void;
  onNew: () => void;
  onCancelled: () => void;
}) {
  return (
    <Page loading={loading} onRefresh={onRefresh}>
      <View style={styles.between}>
        <View style={styles.flex}>
          <Text style={styles.eyebrow}>{context.role === "Cliente" ? "MIS SOLICITUDES" : "GESTIÓN DE COBERTURA"}</Text>
          <Text style={styles.greeting}>Solicitudes de personal</Text>
          <Text style={styles.subtitle}>Requerimientos visibles según tus clientes asignados.</Text>
        </View>
        {context.role === "Cliente" && (
          <Pressable style={styles.fab} onPress={onNew}>
            <Ionicons name="add" color={C.white} size={26} />
          </Pressable>
        )}
      </View>
      {requests.length === 0 ? (
        <EmptyState icon="document-text-outline" text="No hay solicitudes para mostrar." />
      ) : requests.map((request) => (
        <View key={request.id} style={styles.card}>
          <View style={styles.between}>
            <View>
              <Text style={styles.cardTitle}>{request.client}</Text>
              <Text style={styles.cardMeta}>{request.area} ⋅ {request.shift ?? "Sin turno"}</Text>
            </View>
            <RequestBadge status={request.status} />
          </View>
          <Text style={styles.description}>{request.description}</Text>
          <View style={styles.between}>
            <Text style={styles.caption}>{request.quantity} personas ⋅ {formatDateRange(request.requiredDate, request.requiredEndDate)}</Text>
            {context.role === "Cliente" && request.status === "ABIERTA" && (
              <Pressable
                onPress={() =>
                  Alert.alert("Cancelar solicitud", "Esta acción solo aplica a solicitudes abiertas.", [
                    { text: "Volver", style: "cancel" },
                    {
                      text: "Cancelar solicitud",
                      style: "destructive",
                      onPress: async () => {
                        try {
                          await cancelPersonnelRequest(request.id);
                          await onCancelled();
                        } catch (cause) {
                          Alert.alert("No fue posible cancelar", errorMessage(cause));
                        }
                      },
                    },
                  ])
                }
              >
                <Text style={styles.destructiveLink}>Cancelar</Text>
              </Pressable>
            )}
          </View>
        </View>
      ))}
    </Page>
  );
}

function NewRequest({
  context,
  data,
  onSaved,
}: {
  context: UserContext;
  data: AppData;
  onSaved: () => void;
}) {
  const client = context.clients[0];
  const areas = data.areas.filter((area) => area.clientId === client?.id);
  const [areaIndex, setAreaIndex] = useState(0);
  const area = areas[areaIndex];
  const availableShifts = data.shifts.filter((shift) => shift.areaId === area?.id);
  const [shiftId, setShiftId] = useState(availableShifts[0]?.id ?? 0);
  const [shiftSelectorVisible, setShiftSelectorVisible] = useState(false);
  const [quantity, setQuantity] = useState("6");
  const [description, setDescription] = useState("Auxiliares con disponibilidad inmediata para apoyo operativo.");
  const [saving, setSaving] = useState(false);
  const [calendarVisible, setCalendarVisible] = useState(false);
  const [requiredDate, setRequiredDate] = useState(() => addDaysIso(todayIso(), 1));
  const [requiredEndDate, setRequiredEndDate] = useState(() => addDaysIso(todayIso(), 1));

  useEffect(() => {
    const nextShift = data.shifts.find((shift) => shift.areaId === area?.id);
    setShiftId(nextShift?.id ?? 0);
  }, [area?.id, data.shifts]);

  const save = async () => {
    const selectedShift = availableShifts.find((shift) => shift.id === shiftId);
    if (!client || !area || !selectedShift || Number(quantity) <= 0 || !description.trim()) {
      Alert.alert("Completa la solicitud", "Todos los campos son obligatorios.");
      return;
    }
    const minimumRequiredDate = addDaysIso(todayIso(), 1);
    if (requiredDate < minimumRequiredDate) {
      Alert.alert("Revisa las fechas", "La fecha inicial debe ser, como mínimo, mañana.");
      return;
    }
    if (requiredEndDate < requiredDate) {
      Alert.alert("Revisa las fechas", "La fecha final no puede ser anterior a la fecha inicial.");
      return;
    }
    setSaving(true);
    try {
      await createPersonnelRequest({
        clientId: client.id,
        areaId: area.id,
        shiftId: selectedShift.id,
        quantity: Number(quantity),
        description: description.trim(),
        requiredDate,
        requiredEndDate,
        userId: context.id,
      });
      Alert.alert("Solicitud enviada", "El coordinador ya puede visualizarla.");
      await onSaved();
    } catch (cause) {
      Alert.alert("No fue posible enviar", errorMessage(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Page>
      <Notice icon="information-circle-outline" text="Tu coordinador recibirá la solicitud y podrá gestionar su atención." />
      <FormCard title="Datos del requerimiento">
        <Choice label="Empresa" value={client?.name ?? "Sin empresa"} icon="business-outline" disabled />
        <Choice label="Área *" value={area?.name ?? "Sin área"} icon="location-outline" onPress={() => setAreaIndex((value) => (value + 1) % Math.max(areas.length, 1))} />
        <Choice
          label="Turno *"
          value={availableShifts.find((shift) => shift.id === shiftId)?.name ?? "Selecciona un turno"}
          icon="time-outline"
          disabled={!area || availableShifts.length === 0}
          onPress={() => setShiftSelectorVisible(true)}
        />
        <Label text="Cantidad de personal *" />
        <Input icon="people-outline" value={quantity} onChangeText={setQuantity} keyboardType="number-pad" />
        <Choice
          label="Fechas requeridas *"
          value={formatDateRange(requiredDate, requiredEndDate)}
          icon="calendar-outline"
          onPress={() => setCalendarVisible(true)}
        />
        <Label text="Descripción del perfil *" />
        <TextInput value={description} onChangeText={setDescription} multiline style={styles.textArea} />
      </FormCard>
      <PrimaryButton label={saving ? "Enviando..." : "Enviar solicitud"} icon="send" disabled={saving} onPress={save} />
      <DropdownModal
        visible={shiftSelectorVisible}
        title="Seleccionar turno"
        options={availableShifts}
        selectedId={shiftId}
        onClose={() => setShiftSelectorVisible(false)}
        onSelect={(id) => {
          setShiftId(id);
          setShiftSelectorVisible(false);
        }}
      />
      <DateRangeCalendarModal
        visible={calendarVisible}
        startDate={requiredDate}
        endDate={requiredEndDate}
        minimumDate={addDaysIso(todayIso(), 1)}
        onClose={() => setCalendarVisible(false)}
        onApply={(startDate, endDate) => {
          setRequiredDate(startDate);
          setRequiredEndDate(endDate);
          setCalendarVisible(false);
        }}
      />
    </Page>
  );
}

function ClientStaff({
  contractors,
  onOpen,
}: {
  contractors: ClientContractor[];
  onOpen: (id: number) => void;
}) {
  const [query, setQuery] = useState("");
  const visible = contractors.filter((contractor) =>
    `${contractor.fullName} ${contractor.document}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <Page>
      <View>
        <Text style={styles.eyebrow}>PERSONAL DE TU OPERACIÓN</Text>
        <Text style={styles.greeting}>Contratistas</Text>
        <Text style={styles.subtitle}>
          {contractors.length} contratistas con historial en tu empresa
        </Text>
      </View>
      <Input
        icon="search-outline"
        value={query}
        onChangeText={setQuery}
        placeholder="Nombre o cédula"
      />
      {visible.length === 0 ? (
        <EmptyState icon="people-outline" text="No encontramos contratistas relacionados con tu empresa." />
      ) : (
        visible.map((contractor) => (
          <Pressable key={contractor.id} style={styles.card} onPress={() => onOpen(contractor.id)}>
            <View style={styles.cardTop}>
              <Initials name={contractor.fullName} />
              <View style={styles.flex}>
                <Text style={styles.cardTitle}>{contractor.fullName}</Text>
                <Text style={styles.caption}>CC {contractor.document}</Text>
                <Text style={styles.cardMeta}>{contractor.lastArea}</Text>
                <Text style={styles.caption}>{formatDate(contractor.lastDate)}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={C.muted} />
            </View>
          </Pressable>
        ))
      )}
    </Page>
  );
}

type ContractorRegistrationDetails = {
  residenceDepartment: string;
  residenceCity: string;
  neighborhood: string;
  address: string;
  pensionFund: string;
  eps: string;
};

const emptyContractorRegistrationDetails = (): ContractorRegistrationDetails => ({
  residenceDepartment: "",
  residenceCity: "",
  neighborhood: "",
  address: "",
  pensionFund: "",
  eps: "",
});

const registrationDetailLabels: Record<keyof ContractorRegistrationDetails, string> = {
  residenceDepartment: "Departamento",
  residenceCity: "Ciudad",
  neighborhood: "Barrio",
  address: "Dirección",
  pensionFund: "Fondo de pensiones",
  eps: "EPS",
};

function missingRegistrationDetails(details: ContractorRegistrationDetails): string[] {
  const missing = (Object.keys(registrationDetailLabels) as (keyof ContractorRegistrationDetails)[])
    .filter((key) => !details[key].trim())
    .map((key) => registrationDetailLabels[key]);
  if (details.residenceDepartment && !COLOMBIA_DEPARTMENTS.includes(details.residenceDepartment as typeof COLOMBIA_DEPARTMENTS[number])) {
    missing.push("Departamento válido");
  } else if (details.residenceCity && !(COLOMBIA_MUNICIPALITIES_BY_DEPARTMENT[details.residenceDepartment] ?? []).includes(details.residenceCity)) {
    missing.push("Ciudad del departamento seleccionado");
  }
  return missing;
}

function validContractorPhone(value: string | null | undefined) {
  return /^3[0-9]{9}$/.test((value ?? "").trim());
}

function validContractorEmail(value: string | null | undefined) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((value ?? "").trim());
}

function ContractorRegistrationFields({
  details,
  onChange,
  onValidation,
}: {
  details: ContractorRegistrationDetails;
  onChange: (details: ContractorRegistrationDetails) => void;
  onValidation: (errors: string[]) => void;
}) {
  const [picker, setPicker] = useState<"department" | "city" | "pensionFund" | "eps" | null>(null);
  const [catalogs, setCatalogs] = useState<{ pensionFund: string[]; eps: string[] } | null>(null);
  const [catalogError, setCatalogError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setCatalogs(null);
    setCatalogError("");
    Promise.all([
      supabase.from("pension_funds").select("name").eq("is_active", true).order("id"),
      supabase.from("health_insurers").select("name").eq("is_active", true).order("id"),
    ]).then(([funds, insurers]) => {
      if (!active) return;
      if (funds.error || insurers.error || !funds.data?.length || !insurers.data?.length) {
        setCatalogError("No se pudieron cargar pensiones y EPS. Reintenta antes de guardar.");
        return;
      }
      setCatalogs({ pensionFund: funds.data.map((row) => row.name), eps: insurers.data.map((row) => row.name) });
    }).catch(() => { if (active) setCatalogError("No se pudieron cargar pensiones y EPS. Reintenta antes de guardar."); });
    return () => { active = false; };
  }, [retry]);
  const pensionError = catalogs && !catalogs.pensionFund.includes(details.pensionFund) ? "Fondo de pensiones: selecciona una opcion activa del catalogo." : "";
  const epsError = catalogs && !catalogs.eps.includes(details.eps) ? "EPS: selecciona una opcion activa del catalogo." : "";
  useEffect(() => {
    onValidation(!catalogs ? [catalogError || "Espera la carga de pensiones y EPS."] : [pensionError, epsError].filter(Boolean));
  }, [catalogs, catalogError, pensionError, epsError, onValidation]);
  const departments = Array.from(COLOMBIA_DEPARTMENTS);
  const cities = details.residenceDepartment
    ? COLOMBIA_MUNICIPALITIES_BY_DEPARTMENT[details.residenceDepartment] ?? []
    : [];
  const options = picker === "department" ? departments : picker === "pensionFund" || picker === "eps" ? catalogs?.[picker] ?? [] : cities;
  const selected = picker === "department" ? details.residenceDepartment : picker === "pensionFund" || picker === "eps" ? details[picker] : details.residenceCity;
  const update = (key: keyof ContractorRegistrationDetails, value: string) => onChange({ ...details, [key]: value });

  return (
    <>
      <Choice label="Departamento *" value={details.residenceDepartment || "Selecciona departamento"} icon="map-outline" onPress={() => setPicker("department")} />
      <Choice label="Ciudad *" value={details.residenceCity || (details.residenceDepartment ? "Selecciona ciudad" : "Selecciona departamento primero")}
        icon="business-outline" disabled={!details.residenceDepartment || !cities.length} onPress={() => setPicker("city")} />
      <Label text="Barrio *" />
      <Input icon="location-outline" value={details.neighborhood} onChangeText={(value) => update("neighborhood", value.toUpperCase())} autoCapitalize="characters" />
      <Label text="Dirección *" />
      <Input icon="home-outline" value={details.address} onChangeText={(value) => update("address", value)} />
      <Choice label="Fondo de pensiones *" value={details.pensionFund || "Selecciona una opcion"} icon="business-outline" disabled={!catalogs} onPress={() => setPicker("pensionFund")} />
      {!!pensionError && <Text style={{ color: "#b42318" }}>{pensionError}</Text>}
      <Choice label="EPS *" value={details.eps || "Selecciona una opcion"} icon="medkit-outline" disabled={!catalogs} onPress={() => setPicker("eps")} />
      {!!epsError && <Text style={{ color: "#b42318" }}>{epsError}</Text>}
      {!catalogs && <Text style={{ color: "#b42318" }}>{catalogError || "Cargando pensiones y EPS..."}</Text>}
      {!!catalogError && <Pressable onPress={() => setRetry((value) => value + 1)}><Text>Reintentar carga de catalogos</Text></Pressable>}
      <DropdownModal
        visible={picker !== null}
        title={picker === "department" ? "Departamento de residencia" : picker === "pensionFund" ? "Fondo de pensiones" : picker === "eps" ? "EPS" : "Ciudad de residencia"}
        options={options.map((name, index) => ({ id: index + 1, name }))}
        selectedId={Math.max(0, options.indexOf(selected) + 1)}
        searchable
        onClose={() => setPicker(null)}
        onSelect={(id) => {
          const value = options[id - 1] ?? "";
          if (picker === "department") onChange({ ...details, residenceDepartment: value, residenceCity: "" });
          else update(picker === "pensionFund" || picker === "eps" ? picker : "residenceCity", value);
          setPicker(null);
        }}
      />
    </>
  );
}

async function pickGalleryPhotoUri(): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: false,
    allowsMultipleSelection: false,
    quality: 1,
  });
  if (result.canceled) return null;
  const uri = result.assets?.[0]?.uri;
  if (!uri) throw new Error("No fue posible leer la foto seleccionada.");
  return uri;
}

async function pickGalleryPdf(name: string): Promise<ContractorPdfFile | null> {
  const uri = await pickGalleryPhotoUri();
  return uri ? buildPdfFromPhotos([uri], name) : null;
}

function PdfGallerySourceModal({
  visible,
  title,
  onClose,
  onPickPdf,
  onPickGallery,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  onPickPdf: () => void;
  onPickGallery: () => void;
}) {
  const choose = (callback: () => void) => {
    onClose();
    if (Platform.OS === "web") {
      callback();
    } else {
      InteractionManager.runAfterInteractions(() => setTimeout(callback, 350));
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalCard}>
          <View style={styles.between}>
            <View style={styles.flex}>
              <Text style={styles.formTitle}>{title}</Text>
              <Text style={styles.caption}>El archivo guardado siempre será un PDF máximo 1 MB.</Text>
            </View>
            <Pressable style={styles.iconButton} onPress={onClose}>
              <Ionicons name="close" size={20} color={C.ink} />
            </Pressable>
          </View>
          <Pressable style={styles.sourceOption} onPress={() => choose(onPickPdf)}>
            <View style={styles.pdfIcon}><Ionicons name="document-attach-outline" size={23} color={C.orange} /></View>
            <View style={styles.flex}>
              <Text style={styles.cardTitle}>Cargar PDF</Text>
              <Text style={styles.cardMeta}>Selecciona un archivo PDF.</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={C.muted} />
          </Pressable>
          <Pressable style={styles.sourceOption} onPress={() => choose(onPickGallery)}>
            <View style={styles.pdfIcon}><Ionicons name="images-outline" size={23} color={C.orange} /></View>
            <View style={styles.flex}>
              <Text style={styles.cardTitle}>Galería de fotos</Text>
              <Text style={styles.cardMeta}>Elige una foto para convertirla en PDF.</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={C.muted} />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function CreateContractor({
  documentTypes,
  onSaved,
}: {
  documentTypes: AppData["documentTypes"];
  onSaved: (contractorId: number) => void;
}) {
  const [documentTypeId, setDocumentTypeId] = useState(documentTypes[0]?.id ?? 0);
  const [documentNumber, setDocumentNumber] = useState("");
  const [name, setName] = useState("");
  const [lastName, setLastName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [registrationDetails, setRegistrationDetails] = useState(emptyContractorRegistrationDetails);
  const [catalogErrors, setCatalogErrors] = useState<string[]>(["Espera la carga de pensiones y EPS."]);
  const [attempted, setAttempted] = useState(false);
  const [saveError, setSaveError] = useState("");
  const nameError = !name.trim() ? "Nombres: campo obligatorio." : "";
  const lastNameError = !lastName.trim() ? "Apellidos: campo obligatorio." : "";
  const phoneError = !/^3[0-9]{9}$/.test(phone.trim()) ? "Telefono: ingresa 10 digitos comenzando por 3. Ejemplo: 3001234567." : "";
  const emailError = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? "Correo: ingresa una direccion como elcorreo@dominio.com." : "";
  const [cedulaPdf, setCedulaPdf] = useState<ContractorPdfFile | null>(null);
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [birthDateCalendarOpen, setBirthDateCalendarOpen] = useState(false);
  const [cedulaSourceOpen, setCedulaSourceOpen] = useState(false);
  const [cedulaCaptureOpen, setCedulaCaptureOpen] = useState(false);
  const [cedulaCaptureMode, setCedulaCaptureMode] = useState<"camera" | "gallery">("camera");
  const [pendingCedulaPick, setPendingCedulaPick] = useState(false);
  const [saving, setSaving] = useState(false);
  const pickingCedulaRef = useRef(false);

  useEffect(() => {
    if (!documentTypeId && documentTypes[0]) setDocumentTypeId(documentTypes[0].id);
  }, [documentTypeId, documentTypes]);

  const pickCedula = useCallback(async () => {
    if (pickingCedulaRef.current) return;
    pickingCedulaRef.current = true;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "application/pdf",
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset) return;
      if ((asset.size ?? 0) > 1_048_576) {
        Alert.alert("PDF demasiado grande", "La cédula debe pesar máximo 1 MB.");
        return;
      }
      const isPdf = asset.mimeType === "application/pdf" || asset.name.toLowerCase().endsWith(".pdf");
      if (!isPdf) {
        Alert.alert("Formato no válido", "Adjunta únicamente documentos PDF.");
        return;
      }
      setCedulaPdf({
        uri: asset.uri,
        name: asset.name,
        mimeType: asset.mimeType,
        size: asset.size,
      });
    } catch (cause) {
      Alert.alert("No fue posible adjuntar", errorMessage(cause));
    } finally {
      pickingCedulaRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!pendingCedulaPick || cedulaSourceOpen) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const task = InteractionManager.runAfterInteractions(() => {
      timer = setTimeout(() => {
        setPendingCedulaPick(false);
        void pickCedula();
      }, 700);
    });
    return () => {
      task.cancel();
      if (timer) clearTimeout(timer);
    };
  }, [cedulaSourceOpen, pendingCedulaPick, pickCedula]);

  const save = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    setAttempted(true);
    setSaveError("");
    const validation = [nameError, lastNameError, phoneError, emailError, ...catalogErrors,
      ...missingRegistrationDetails(registrationDetails).map((field) => `${field}: completa o corrige este campo.`),
      ...(!documentTypeId || !documentNumber.trim() ? ["Completa tipo y numero de documento."] : []),
      ...(!birthDate ? ["Selecciona fecha de nacimiento."] : []),
      ...(!cedulaPdf ? ["Adjunta la cedula en PDF."] : []),
    ].filter(Boolean);
    if (validation.length) { setSaveError(validation.join("\n")); return; }
    const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail);
    if (!documentTypeId || !documentNumber.trim() || !name.trim() || !lastName.trim() || !birthDate || !phone.trim() || !normalizedEmail) {
      Alert.alert("Completa el contratista", "Todos los campos son obligatorios en esta fase.");
      return;
    }
    if (!emailValid) {
      Alert.alert("Correo no válido", "Verifica el formato del correo electrónico.");
      return;
    }
    const missing = missingRegistrationDetails(registrationDetails);
    if (missing.length) {
      Alert.alert("Completa el contratista", `Faltan: ${missing.join(", ")}.`);
      return;
    }
    if (!cedulaPdf) {
      Alert.alert("Adjunta la cédula", "La cédula en PDF es obligatoria para crear el contratista.");
      return;
    }
    setSaving(true);
    try {
      const contractorId = await createContractorDraft({
        documentTypeId,
        documentNumber,
        name: name.trim().toUpperCase(),
        lastName: lastName.trim().toUpperCase(),
        birthDate,
        phone,
        email: normalizedEmail,
        ...registrationDetails,
        cedulaPdf,
      });
      Alert.alert("Contratista creado", "El contrato quedó PENDIENTE hasta que el Director adjunte el Certificado ARL.");
      await onSaved(contractorId);
    } catch (cause) {
      setSaveError(errorMessage(cause));
      Alert.alert("No fue posible crear", errorMessage(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Page>
      <Notice
        icon="information-circle-outline"
        text="Registra los datos personales, de residencia y seguridad social, y adjunta la cédula. El contrato quedará PENDIENTE."
      />
      <FormCard title="Datos básicos">
        <Choice
          label="Tipo de documento *"
          value={documentTypes.find((item) => item.id === documentTypeId)?.name ?? "Selecciona tipo"}
          icon="card-outline"
          disabled={documentTypes.length === 0}
          onPress={() => setSelectorOpen(true)}
        />
        <Label text="Documento *" />
        <Input icon="document-text-outline" value={documentNumber} onChangeText={setDocumentNumber} keyboardType="number-pad" />
        <Label text="Nombres *" />
        <Input icon="person-outline" value={name} onChangeText={(value) => setName(value.toUpperCase())} autoCapitalize="characters" />
        {attempted && !!nameError && <Text style={{ color: "#b42318" }}>{nameError}</Text>}
        <Label text="Apellidos *" />
        <Input icon="person-outline" value={lastName} onChangeText={(value) => setLastName(value.toUpperCase())} autoCapitalize="characters" />
        {attempted && !!lastNameError && <Text style={{ color: "#b42318" }}>{lastNameError}</Text>}
        <Choice
          label="Fecha de nacimiento *"
          value={birthDate || "Selecciona fecha"}
          icon="calendar-outline"
          onPress={() => setBirthDateCalendarOpen(true)}
        />
        <Label text="Teléfono *" />
        <Input icon="call-outline" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
        {attempted && !!phoneError && <Text style={{ color: "#b42318" }}>{phoneError}</Text>}
        <Label text="Correo *" />
        <Input icon="mail-outline" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
        {attempted && !!emailError && <Text style={{ color: "#b42318" }}>{emailError}</Text>}
      </FormCard>
      <FormCard title="Residencia y seguridad social">
        <ContractorRegistrationFields details={registrationDetails} onChange={setRegistrationDetails} onValidation={setCatalogErrors} />
        {attempted && !registrationDetails.neighborhood.trim() && <Text style={{ color: "#b42318" }}>Barrio: campo obligatorio.</Text>}
      </FormCard>
      <FormCard title="Documento obligatorio">
        <Pressable style={styles.uploadCard} onPress={() => setCedulaSourceOpen(true)}>
          <View style={styles.pdfIcon}>
            <Ionicons name="document-attach-outline" size={23} color={C.orange} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.cardTitle}>Cédula en PDF</Text>
            <Text style={styles.cardMeta}>
              {cedulaPdf
                ? cedulaPdf.name === "cedula-fotos.pdf"
                  ? "PDF generado desde fotos"
                  : cedulaPdf.name
                : "Cargar PDF, tomar foto o elegir de Galería"}
            </Text>
          </View>
          <Ionicons name="cloud-upload-outline" size={20} color={C.navy} />
        </Pressable>
      </FormCard>
      {!!saveError && <Text accessibilityRole="alert" style={{ color: "#b42318" }}>{saveError}</Text>}
      <PrimaryButton label={saving ? "Creando..." : "Guardar contratista"} icon="save-outline" disabled={saving} onPress={save} />
      <DropdownModal
        visible={selectorOpen}
        title="Tipo de documento"
        options={documentTypes}
        selectedId={documentTypeId}
        onClose={() => setSelectorOpen(false)}
        onSelect={(id) => {
          setDocumentTypeId(id);
          setSelectorOpen(false);
        }}
      />
      <CalendarModal
        visible={birthDateCalendarOpen}
        selectedDate={birthDate || null}
        defaultDate="2000-01-01"
        title="Fecha de nacimiento"
        subtitle="Selecciona la fecha de nacimiento del contratista."
        onClose={() => setBirthDateCalendarOpen(false)}
        onSelect={(date) => {
          setBirthDate(date);
          setBirthDateCalendarOpen(false);
        }}
      />
      <CedulaSourceModal
        visible={cedulaSourceOpen}
        onClose={() => setCedulaSourceOpen(false)}
        onPickPdf={() => {
          setCedulaSourceOpen(false);
          if (Platform.OS === "web") void pickCedula();
          else setPendingCedulaPick(true);
        }}
        onTakePhotos={() => {
          setCedulaSourceOpen(false);
          setCedulaCaptureMode("camera");
          setCedulaCaptureOpen(true);
        }}
        onPickGallery={() => {
          setCedulaSourceOpen(false);
          setCedulaCaptureMode("gallery");
          setCedulaCaptureOpen(true);
        }}
      />
      <CedulaCaptureFlow
        visible={cedulaCaptureOpen}
        mode={cedulaCaptureMode}
        onClose={() => setCedulaCaptureOpen(false)}
        onPdfReady={(file) => {
          setCedulaPdf(file);
          setCedulaCaptureOpen(false);
        }}
      />
    </Page>
  );
}

function CedulaSourceModal({
  visible,
  onClose,
  onPickPdf,
  onTakePhotos,
  onPickGallery,
}: {
  visible: boolean;
  onClose: () => void;
  onPickPdf: () => void;
  onTakePhotos: () => void;
  onPickGallery: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalCard}>
          <View style={styles.between}>
            <View style={styles.flex}>
              <Text style={styles.formTitle}>Adjuntar cédula</Text>
              <Text style={styles.caption}>Elige cómo quieres crear el PDF obligatorio.</Text>
            </View>
            <Pressable style={styles.iconButton} onPress={onClose}>
              <Ionicons name="close" size={20} color={C.ink} />
            </Pressable>
          </View>
          <Pressable style={styles.sourceOption} onPress={onPickPdf}>
            <View style={styles.pdfIcon}>
              <Ionicons name="document-attach-outline" size={23} color={C.orange} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.cardTitle}>Cargar PDF</Text>
              <Text style={styles.cardMeta}>Selecciona un archivo PDF máximo 1 MB.</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={C.muted} />
          </Pressable>
          <Pressable style={styles.sourceOption} onPress={onTakePhotos}>
            <View style={styles.pdfIcon}>
              <Ionicons name="camera-outline" size={23} color={C.orange} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.cardTitle}>Tomar foto</Text>
              <Text style={styles.cardMeta}>Captura frente y reverso para generar un PDF A4.</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={C.muted} />
          </Pressable>
          <Pressable style={styles.sourceOption} onPress={onPickGallery}>
            <View style={styles.pdfIcon}>
              <Ionicons name="images-outline" size={23} color={C.orange} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.cardTitle}>Galería de fotos</Text>
              <Text style={styles.cardMeta}>Selecciona frente y, si quieres, reverso.</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={C.muted} />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function CedulaCaptureFlow({
  visible,
  mode,
  onClose,
  onPdfReady,
}: {
  visible: boolean;
  mode: "camera" | "gallery";
  onClose: () => void;
  onPdfReady: (file: ContractorPdfFile) => void;
}) {
  const cameraRef = useRef<CameraView | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [frontUri, setFrontUri] = useState("");
  const [backUri, setBackUri] = useState("");
  const [activeSide, setActiveSide] = useState<CedulaSide>("front");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    if (visible) {
      setFrontUri("");
      setBackUri("");
      setActiveSide("front");
      setCameraOpen(mode === "camera");
      setGenerating(false);
    }
  }, [visible, mode]);

  const selectGalleryPhoto = async (side: CedulaSide) => {
    try {
      const uri = await pickGalleryPhotoUri();
      if (!uri) return;
      if (side === "front") setFrontUri(uri);
      else setBackUri(uri);
    } catch (cause) {
      Alert.alert("No fue posible seleccionar la foto", errorMessage(cause));
    }
  };

  const ensurePermission = async () => {
    if (permission?.granted) return true;
    const result = await requestPermission();
    if (!result.granted) {
      Alert.alert("Permiso de cámara", "Necesitamos acceso a la cámara para tomar la foto de la cédula.");
      return false;
    }
    return true;
  };

  const openCamera = async (side: CedulaSide) => {
    if (!(await ensurePermission())) return;
    setActiveSide(side);
    setCameraOpen(true);
  };

  const takePhoto = async () => {
    try {
      const photo = await cameraRef.current?.takePictureAsync({
        quality: 0.82,
        skipProcessing: false,
      });
      if (!photo?.uri) return;
      if (activeSide === "front") {
        setFrontUri(photo.uri);
        setActiveSide("back");
        setCameraOpen(true);
      } else {
        setBackUri(photo.uri);
        setCameraOpen(false);
      }
    } catch (cause) {
      Alert.alert("No fue posible tomar la foto", errorMessage(cause));
    }
  };

  const generatePdf = async () => {
    if (!frontUri || (mode === "camera" && !backUri)) {
      Alert.alert("Faltan fotos", mode === "camera"
        ? "Toma la foto del frente y del reverso antes de generar el PDF."
        : "Selecciona al menos la foto del frente para generar el PDF.");
      return;
    }
    setGenerating(true);
    try {
      const file = await buildCedulaPdfFromPhotos(frontUri, backUri || undefined);
      onPdfReady(file);
    } catch (cause) {
      showPdfError(cause);
    } finally {
      setGenerating(false);
    }
  };

  const activeLabel = activeSide === "front" ? "frente" : "reverso";

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.cameraShell}>
        <View style={styles.cameraHeader}>
          <View style={styles.flex}>
            <Text style={styles.formTitle}>Foto de cédula</Text>
            <Text style={styles.caption}>{mode === "camera" ? "Toma frente y reverso." : "Selecciona frente y reverso opcional."} Solo se guardará el PDF final.</Text>
          </View>
          <Pressable style={styles.iconButton} onPress={onClose}>
            <Ionicons name="close" size={20} color={C.ink} />
          </Pressable>
        </View>
        {cameraOpen ? (
          <View style={styles.cameraStage}>
            {permission?.granted ? (
              <CameraView ref={cameraRef} style={styles.cameraView} facing="back" mode="picture" />
            ) : (
              <View style={styles.cameraPermission}>
                <Ionicons name="camera-outline" size={42} color={C.navy} />
                <Text style={styles.cardTitle}>Permiso de cámara requerido</Text>
                <Text style={styles.caption}>Autoriza la cámara para capturar la cédula.</Text>
                <PrimaryButton label="Permitir cámara" icon="camera-outline" onPress={ensurePermission} />
              </View>
            )}
            {permission?.granted ? (
              <View style={styles.cameraControls}>
                <Text style={styles.cameraInstruction}>Captura el {activeLabel} del documento</Text>
                <PrimaryButton label="Tomar foto" icon="camera" onPress={takePhoto} />
                <SecondaryButton label="Ver previsualización" icon="images-outline" onPress={() => setCameraOpen(false)} />
              </View>
            ) : null}
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.capturePreviewContent}>
            <Notice icon="document-text-outline" text={mode === "camera"
              ? "Previsualiza ambas imágenes antes de generar el PDF."
              : "Selecciona y revisa el frente. Puedes añadir el reverso antes de generar el PDF."} />
            <CedulaPreviewSlot
              title="Frente del documento"
              uri={frontUri}
              actionLabel={mode === "gallery" ? (frontUri ? "Cambiar foto" : "Elegir foto") : undefined}
              actionIcon={mode === "gallery" ? "images-outline" : undefined}
              onTake={() => mode === "gallery" ? void selectGalleryPhoto("front") : void openCamera("front")}
            />
            <CedulaPreviewSlot
              title="Reverso del documento"
              uri={backUri}
              actionLabel={mode === "gallery" ? (backUri ? "Cambiar foto" : "Elegir foto") : undefined}
              actionIcon={mode === "gallery" ? "images-outline" : undefined}
              onTake={() => mode === "gallery" ? void selectGalleryPhoto("back") : void openCamera("back")}
            />
            <PrimaryButton
              label={generating ? "Generando PDF..." : "Generar PDF de cédula"}
              icon="document-outline"
              disabled={generating || !frontUri || (mode === "camera" && !backUri)}
              onPress={generatePdf}
            />
            <SecondaryButton label="Cancelar" icon="close-outline" onPress={onClose} />
          </ScrollView>
        )}
      </SafeAreaView>
    </Modal>
  );
}

function SelfieCaptureModal({
  visible,
  currentUri,
  onClose,
  onReady,
}: {
  visible: boolean;
  currentUri: string;
  onClose: () => void;
  onReady: (uri: string) => void;
}) {
  const cameraRef = useRef<CameraView | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [previewUri, setPreviewUri] = useState(currentUri);
  const [cameraOpen, setCameraOpen] = useState(!currentUri);

  useEffect(() => {
    if (visible) {
      setPreviewUri(currentUri);
      setCameraOpen(!currentUri);
    }
  }, [currentUri, visible]);

  const ensurePermission = async () => {
    if (permission?.granted) return true;
    const result = await requestPermission();
    if (!result.granted) {
      Alert.alert("Permiso de cámara", "Necesitamos acceso a la cámara para tomar tu foto de perfil.");
      return false;
    }
    return true;
  };

  const takePhoto = async () => {
    try {
      if (!(await ensurePermission())) return;
      const photo = await cameraRef.current?.takePictureAsync({
        quality: 0.82,
        skipProcessing: false,
      });
      if (!photo?.uri) return;
      const normalizedUri = await normalizeSelfieUri(photo.uri, photo.width, photo.height);
      setPreviewUri(normalizedUri);
      setCameraOpen(false);
    } catch (cause) {
      Alert.alert("No fue posible tomar la foto", errorMessage(cause));
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.cameraShell}>
        <View style={styles.cameraHeader}>
          <View style={styles.flex}>
            <Text style={styles.formTitle}>Selfie de perfil</Text>
            <Text style={styles.caption}>Foto frontal, rostro centrado y buena iluminación.</Text>
          </View>
          <Pressable style={styles.iconButton} onPress={onClose}>
            <Ionicons name="close" size={20} color={C.ink} />
          </Pressable>
        </View>
        {cameraOpen ? (
          <View style={styles.cameraStage}>
            {permission?.granted ? (
              <View style={styles.selfieCameraFrame}>
                <CameraView ref={cameraRef} style={styles.cameraView} facing="front" mode="picture" mirror />
                <View pointerEvents="none" style={styles.selfieMaskOverlay}>
                  <View style={styles.selfieFaceGuide} />
                  <View style={styles.selfieNeckGuide} />
                  <View style={styles.selfieShoulderGuide} />
                  <Text style={styles.selfieMaskText}>Ubica tu rostro dentro del óvalo. Deja visibles cuello y hombros.</Text>
                </View>
              </View>
            ) : (
              <View style={styles.cameraPermission}>
                <Ionicons name="camera-outline" size={42} color={C.navy} />
                <Text style={styles.cardTitle}>Permiso de cámara requerido</Text>
                <Text style={styles.caption}>Autoriza la cámara para tomar la selfie.</Text>
                <PrimaryButton label="Permitir cámara" icon="camera-outline" onPress={ensurePermission} />
              </View>
            )}
            {permission?.granted ? (
              <View style={styles.cameraControls}>
                <Text style={styles.cameraInstruction}>Rostro dentro del óvalo, cuello y hombros visibles</Text>
                <PrimaryButton label="Tomar foto" icon="camera" onPress={takePhoto} />
                {previewUri ? <SecondaryButton label="Ver previsualización" icon="image-outline" onPress={() => setCameraOpen(false)} /> : null}
              </View>
            ) : null}
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.capturePreviewContent}>
            <Notice icon="person-circle-outline" text="Revisa la foto antes de continuar. Puedes repetirla si quedó borrosa u oscura." />
            {previewUri ? (
              <Image source={{ uri: previewUri }} style={styles.selfieLargePreview} resizeMode="cover" />
            ) : (
              <EmptyState icon="camera-outline" text="Aún no hay selfie." />
            )}
            <PrimaryButton label="Usar esta foto" icon="checkmark-circle-outline" disabled={!previewUri} onPress={() => previewUri && onReady(previewUri)} />
            <SecondaryButton label="Repetir foto" icon="camera-outline" onPress={() => setCameraOpen(true)} />
            <SecondaryButton label="Cancelar" icon="close-outline" onPress={onClose} />
          </ScrollView>
        )}
      </SafeAreaView>
    </Modal>
  );
}

function CedulaPreviewSlot({ title, uri, onTake, actionLabel, actionIcon }: {
  title: string;
  uri: string;
  onTake: () => void;
  actionLabel?: string;
  actionIcon?: IconName;
}) {
  return (
    <View style={styles.previewCard}>
      <View style={styles.between}>
        <View style={styles.flex}>
          <Text style={styles.cardTitle}>{title}</Text>
          <Text style={styles.caption}>{uri ? "Foto lista para generar PDF." : "Foto pendiente."}</Text>
        </View>
        <SecondaryButton label={actionLabel ?? (uri ? "Repetir" : "Tomar")} icon={actionIcon ?? "camera-outline"} onPress={onTake} />
      </View>
      {uri ? (
        <Image source={{ uri }} style={styles.cedulaPreviewImage} resizeMode="contain" />
      ) : (
        <View style={styles.emptyPreview}>
          <Ionicons name="image-outline" size={36} color={C.muted} />
          <Text style={styles.caption}>Aún no hay imagen</Text>
        </View>
      )}
    </View>
  );
}

function Staff({
  context,
  contractors,
  todayAssignments,
  assignmentsLoading,
  onRefreshAssignments,
  onOpen,
  onCreate,
}: {
  context: UserContext;
  contractors: Contractor[];
  todayAssignments: TodayAssignmentSnapshot | null;
  assignmentsLoading: boolean;
  onRefreshAssignments: () => Promise<void>;
  onOpen: (id: number) => void;
  onCreate: () => void;
}) {
  type ContractStatusFilter = "TODOS" | "ACTIVO" | "INACTIVO";
  type ContractAgeFilter = 0 | 3 | 6 | 12;
  type OnboardingFilter = "TODOS" | ContractorOnboardingStatus;
  type AssignmentFilter = "TODOS" | "ASIGNADOS" | "SIN_ASIGNACION";
  type FilterMenu = "CONTRATO" | "ASIGNACION" | "ANTIGUEDAD" | "ONBOARDING";
  const contractOptions: ContractStatusFilter[] = ["TODOS", "ACTIVO", "INACTIVO"];
  const assignmentOptions: AssignmentFilter[] = ["TODOS", "ASIGNADOS", "SIN_ASIGNACION"];
  const ageOptions: ContractAgeFilter[] = [0, 3, 6, 12];
  const onboardingOptions: OnboardingFilter[] = ["TODOS", "NO_ENVIADO", "INVITADO", "DATOS_ENVIADOS", "FIRMADO", "VENCIDO", "REBOTADO"];
  const onboardingLabels: Record<ContractorOnboardingStatus, string> = {
    NO_ENVIADO: "No enviado", INVITADO: "Invitado", DATOS_ENVIADOS: "Datos enviados",
    FIRMADO: "Firmado", VENCIDO: "Vencido", REBOTADO: "Correo rebotado",
  };
  const [query, setQuery] = useState("");
  const [pendingOnly, setPendingOnly] = useState(false);
  const [statusFilter, setStatusFilter] = useState<ContractStatusFilter>("ACTIVO");
  const [ageFilter, setAgeFilter] = useState<ContractAgeFilter>(0);
  const [onboardingFilter, setOnboardingFilter] = useState<OnboardingFilter>("TODOS");
  const [assignmentFilter, setAssignmentFilter] = useState<AssignmentFilter>("TODOS");
  const [openFilter, setOpenFilter] = useState<FilterMenu | null>(null);
  const [onboardingStatuses, setOnboardingStatuses] = useState<Record<number, ContractorOnboardingStatus> | null>(null);
  const [onboardingLoading, setOnboardingLoading] = useState(false);
  const [onboardingError, setOnboardingError] = useState("");
  const [onboardingRetry, setOnboardingRetry] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const contractIdsKey = contractors.map((item) => item.onboardingContractId).filter((id) => id !== null).join(",");
  useEffect(() => {
    if (context.roleCode !== "DIRECTOR") return;
    let cancelled = false;
    setOnboardingLoading(true);
    setOnboardingError("");
    void loadContractorOnboardingStatuses(contractIdsKey ? contractIdsKey.split(",").map(Number) : [])
      .then((statuses) => { if (!cancelled) setOnboardingStatuses(statuses); })
      .catch((cause) => {
        if (cancelled) return;
        setOnboardingFilter("TODOS");
        setOnboardingStatuses(null);
        setOnboardingError(errorMessage(cause));
      })
      .finally(() => { if (!cancelled) setOnboardingLoading(false); });
    return () => { cancelled = true; };
  }, [context.roleCode, contractIdsKey, onboardingRetry]);
  const showQuickFilters = context.roleCode === "COORDINATOR" || context.roleCode === "DIRECTOR";
  const pendingCount = contractors.filter((contractor) => contractor.contractStatus === "PENDIENTE").length;
  const today = todayIso();
  const currentAssignments = todayAssignments?.date === today ? todayAssignments : null;
  const assignedIds = new Set(currentAssignments?.contractorIds ?? []);
  const normalizedQuery = query.trim().toLowerCase();
  const visible = contractors.filter((contractor) => {
    const matchesQuery = `${contractor.fullName} ${contractor.document} ${contractor.phone ?? ""} ${contractor.email ?? ""}`
      .toLowerCase()
      .includes(normalizedQuery);
    if (!matchesQuery) return false;
    if (pendingOnly) return contractor.contractStatus === "PENDIENTE";
    if (statusFilter !== "TODOS" && contractor.contractStatus !== statusFilter) return false;
    if (assignmentFilter !== "TODOS") {
      if (!currentAssignments) return false;
      if (contractor.contractStatus !== "ACTIVO") return false;
      if (assignedIds.has(contractor.id) !== (assignmentFilter === "ASIGNADOS")) return false;
    }
    if (ageFilter > 0 && !(contractor.contractStatus === "ACTIVO" &&
      contractor.contractStartDate && addCalendarMonthsIso(contractor.contractStartDate, ageFilter) <= today)) return false;
    return context.roleCode !== "DIRECTOR" || onboardingFilter === "TODOS" ||
      (onboardingStatuses?.[contractor.onboardingContractId ?? -1] ?? "NO_ENVIADO") === onboardingFilter;
  });

  const selectStatus = (status: ContractStatusFilter) => {
    setPendingOnly(false);
    setStatusFilter(status);
    if (status !== "ACTIVO") setAssignmentFilter("TODOS");
    if (status !== "ACTIVO") setAgeFilter(0);
  };

  const selectAge = (months: ContractAgeFilter) => {
    setPendingOnly(false);
    setAgeFilter(months);
    if (months > 0 || pendingOnly) setStatusFilter("ACTIVO");
  };

  const togglePending = () => {
    const next = !pendingOnly;
    setPendingOnly(next);
    setStatusFilter(next ? "TODOS" : "ACTIVO");
    setAgeFilter(0);
    setOnboardingFilter("TODOS");
    setAssignmentFilter("TODOS");
  };
  const selectAssignment = (filter: AssignmentFilter) => {
    setPendingOnly(false);
    setStatusFilter("ACTIVO");
    setAssignmentFilter(filter);
  };
  const selectOnboarding = (status: OnboardingFilter) => {
    if (pendingOnly) {
      setPendingOnly(false);
      setStatusFilter("ACTIVO");
    }
    setOnboardingFilter(status);
  };
  const downloadVisible = async () => {
    if (downloading || visible.length === 0) return;
    setDownloading(true);
    try {
      await exportContractors(visible, todayIso());
    } catch (cause) {
      showMessage("No fue posible descargar", errorMessage(cause));
    } finally {
      setDownloading(false);
    }
  };
  return (
    <Page onRefresh={() => { void onRefreshAssignments().catch((cause) => showMessage("No fue posible actualizar", errorMessage(cause))); }}>
      <View style={styles.between}>
        <View style={styles.flex}>
          <Text style={styles.eyebrow}>BASE DE TALENTO</Text>
          <Text style={styles.greeting}>Personal disponible</Text>
          <Text style={styles.subtitle}>{visible.length} {visible.length === 1 ? "Contratista" : "Contratistas"}</Text>
        </View>
        <Pressable style={styles.fab} onPress={onCreate}>
          <Ionicons name="add" color={C.white} size={26} />
        </Pressable>
      </View>
      {context.role === "Director" && pendingCount > 0 && (
        <Pressable style={styles.pendingContractorsCard} onPress={togglePending}>
          <Ionicons name="alert-circle-outline" size={22} color={C.orange} />
          <View style={styles.flex}>
            <Text style={styles.pendingContractorsTitle}>
              Hay {pendingCount} contratistas nuevos pendientes
            </Text>
            <Text style={styles.caption}>
              {pendingOnly ? "Mostrando pendientes. Toca para ver todos." : "Toca para revisarlos y adjuntar ARL."}
            </Text>
          </View>
          <Ionicons name={pendingOnly ? "close-circle-outline" : "chevron-forward"} size={19} color={C.orange} />
        </Pressable>
      )}
      <Input icon="search-outline" value={query} onChangeText={setQuery} placeholder="Nombre, cédula, teléfono o correo" />
      {showQuickFilters && (
        <View style={styles.staffFilters}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Estado del contrato: ${pendingOnly ? "Pendientes" : statusFilter === "TODOS" ? "Todos" : statusFilter === "ACTIVO" ? "Activos" : "Inactivos"}`}
            style={[styles.staffFilterButton, (statusFilter !== "TODOS" || pendingOnly) && styles.staffFilterButtonActive]}
            onPress={() => setOpenFilter("CONTRATO")}
          >
            <Ionicons name="shield-checkmark-outline" size={17} color={C.navy} />
            <View style={styles.flex}>
              <Text style={styles.staffFilterLabel}>Contrato</Text>
              <Text style={styles.staffFilterValue} numberOfLines={2}>
                {pendingOnly ? "Pendientes" : statusFilter === "TODOS" ? "Todos" : statusFilter === "ACTIVO" ? "Activos" : "Inactivos"}
              </Text>
            </View>
            <Ionicons name="chevron-down" size={15} color={C.muted} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Asignación de hoy: ${assignmentFilter === "TODOS" ? "Todas" : assignmentFilter === "ASIGNADOS" ? "Asignados hoy" : "Sin asignación hoy"}`}
            disabled={!currentAssignments && assignmentFilter === "TODOS"}
            style={[styles.staffFilterButton, assignmentFilter !== "TODOS" && styles.staffFilterButtonActive, !currentAssignments && assignmentFilter === "TODOS" && styles.staffFilterButtonDisabled]}
            onPress={() => setOpenFilter("ASIGNACION")}
          >
            <Ionicons name="today-outline" size={17} color={C.navy} />
            <View style={styles.flex}>
              <Text style={styles.staffFilterLabel}>Asignación hoy</Text>
              <Text style={styles.staffFilterValue} numberOfLines={2}>
                {assignmentFilter === "TODOS" ? "Todas" : assignmentFilter === "ASIGNADOS" ? "Asignados hoy" : "Sin asignación hoy"}
              </Text>
            </View>
            <Ionicons name="chevron-down" size={15} color={C.muted} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Antigüedad del contrato activo: ${ageFilter === 0 ? "Todas" : `Más de ${ageFilter} meses`}`}
            style={[styles.staffFilterButton, ageFilter > 0 && styles.staffFilterButtonActive]}
            onPress={() => setOpenFilter("ANTIGUEDAD")}
          >
            <Ionicons name="time-outline" size={17} color={C.navy} />
            <View style={styles.flex}>
              <Text style={styles.staffFilterLabel}>Antigüedad</Text>
              <Text style={styles.staffFilterValue} numberOfLines={2}>{ageFilter === 0 ? "Todas" : `+ ${ageFilter} meses`}</Text>
            </View>
            <Ionicons name="chevron-down" size={15} color={C.muted} />
          </Pressable>
          {context.roleCode === "DIRECTOR" && <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Estado del onboarding: ${onboardingFilter === "TODOS" ? "Todos" : onboardingLabels[onboardingFilter]}`}
            disabled={onboardingLoading || Boolean(onboardingError)}
            style={[styles.staffFilterButton, onboardingFilter !== "TODOS" && styles.staffFilterButtonActive, (onboardingLoading || Boolean(onboardingError)) && styles.staffFilterButtonDisabled]}
            onPress={() => setOpenFilter("ONBOARDING")}
          >
            <Ionicons name="mail-outline" size={17} color={C.navy} />
            <View style={styles.flex}>
              <Text style={styles.staffFilterLabel}>Onboarding</Text>
              <Text style={styles.staffFilterValue} numberOfLines={2}>
                {onboardingFilter === "TODOS" ? "Todos" : onboardingLabels[onboardingFilter]}
              </Text>
            </View>
            <Ionicons name="chevron-down" size={15} color={C.muted} />
          </Pressable>}
        </View>
      )}
      {showQuickFilters && !currentAssignments && <View style={styles.staffFilterNotice}>
        <Text style={styles.caption}>{assignmentsLoading ? "Consultando asignaciones de hoy..." : "No fue posible consultar las asignaciones de hoy."}</Text>
        {!assignmentsLoading && <Pressable onPress={() => { void onRefreshAssignments().catch(() => {}); }}><Text style={styles.staffFilterRetry}>Reintentar</Text></Pressable>}
      </View>}
      {context.roleCode === "DIRECTOR" && (onboardingLoading || Boolean(onboardingError)) && <View style={styles.staffFilterNotice}>
        <Text style={styles.caption}>{onboardingLoading ? "Cargando estados de onboarding..." : `No fue posible cargar los estados de onboarding: ${onboardingError}`}</Text>
        {!!onboardingError && <Pressable onPress={() => setOnboardingRetry((value) => value + 1)}><Text style={styles.staffFilterRetry}>Reintentar</Text></Pressable>}
      </View>}
      {showQuickFilters && <View style={styles.rowActions}>
        <SecondaryButton
          label={downloading ? "Preparando descarga..." : "Descargar"}
          icon="download-outline"
          onPress={() => { void downloadVisible(); }}
          disabled={downloading || visible.length === 0}
        />
      </View>}
      <DropdownModal
        visible={openFilter === "CONTRATO"}
        title="Estado del contrato"
        options={contractOptions.map((status, id) => ({ id, name: status === "TODOS" ? "Todos" : status === "ACTIVO" ? "Activos" : "Inactivos" }))}
        selectedId={pendingOnly ? -1 : contractOptions.indexOf(statusFilter)}
        onClose={() => setOpenFilter(null)}
        onSelect={(id) => { selectStatus(contractOptions[id]); setOpenFilter(null); }}
      />
      <DropdownModal
        visible={openFilter === "ASIGNACION"}
        title="Asignación de hoy"
        options={assignmentOptions.filter((filter) => filter === "TODOS" || currentAssignments).map((filter) => ({
          id: assignmentOptions.indexOf(filter),
          name: filter === "TODOS" ? "Todas" : filter === "ASIGNADOS" ? "Asignados hoy" : "Sin asignación hoy",
        }))}
        selectedId={assignmentOptions.indexOf(assignmentFilter)}
        onClose={() => setOpenFilter(null)}
        onSelect={(id) => { selectAssignment(assignmentOptions[id]); setOpenFilter(null); }}
      />
      <DropdownModal
        visible={openFilter === "ANTIGUEDAD"}
        title="Antigüedad del contrato activo"
        options={ageOptions.map((months, id) => ({ id, name: months === 0 ? "Todas" : `+ ${months} meses` }))}
        selectedId={ageOptions.indexOf(ageFilter)}
        onClose={() => setOpenFilter(null)}
        onSelect={(id) => { selectAge(ageOptions[id]); setOpenFilter(null); }}
      />
      {context.roleCode === "DIRECTOR" && <DropdownModal
        visible={openFilter === "ONBOARDING"}
        title="Estado del onboarding"
        options={onboardingOptions.map((status, id) => ({ id, name: status === "TODOS" ? "Todos" : onboardingLabels[status] }))}
        selectedId={onboardingOptions.indexOf(onboardingFilter)}
        onClose={() => setOpenFilter(null)}
        onSelect={(id) => { selectOnboarding(onboardingOptions[id]); setOpenFilter(null); }}
      />}
      {visible.length === 0 ? (
        <EmptyState
          icon="people-outline"
          text={assignmentFilter !== "TODOS" && !currentAssignments
            ? assignmentsLoading ? "Consultando asignaciones de hoy..." : "No fue posible consultar las asignaciones de hoy. Reintenta la carga."
            : pendingOnly || statusFilter !== "TODOS" || ageFilter > 0 || onboardingFilter !== "TODOS" || assignmentFilter !== "TODOS"
              ? "No hay contratistas que cumplan los filtros seleccionados."
              : "No encontramos contratistas."}
        />
      ) : visible.map((contractor) => (
        <Pressable key={contractor.id} style={styles.card} onPress={() => onOpen(contractor.id)}>
          <View style={styles.cardTop}>
            <Initials name={contractor.fullName} />
            <View style={styles.flex}>
              <Text style={styles.cardTitle}>{contractor.fullName}</Text>
              <Text style={styles.caption}>CC {contractor.document}</Text>
              <Text style={styles.cardMeta}>{contractor.lastClient} ⋅ {contractor.lastArea}</Text>
              <Text style={styles.caption}>{formatDate(contractor.lastDate)}</Text>
              {contractor.pendingWorkwearReturn && <Text style={styles.caption}>Pendiente Entrega Dotación</Text>}
              {context.roleCode === "DIRECTOR" && onboardingStatuses && (
                <Text style={styles.caption}>Onboarding: {onboardingLabels[onboardingStatuses[contractor.onboardingContractId ?? -1] ?? "NO_ENVIADO"]}</Text>
              )}
            </View>
            <ContractStatusPill status={contractor.contractStatus} />
            <Ionicons name="chevron-forward" size={18} color={C.muted} />
          </View>
        </Pressable>
      ))}
    </Page>
  );
}

type ContractorDocumentsSectionHandle = {
  replaceDocuments: (documents: ContractorDocument[]) => void;
};

type ContractorWorkwearSectionHandle = {
  replaceWorkwear: (summary: WorkwearSummary[], movements: WorkwearMovement[]) => void;
};

type ContractorActivationDocumentsCardHandle = {
  replaceDocuments: (documents: ContractorDocument[]) => void;
};

type ContractorNoveltiesSectionHandle = {
  replaceNovelties: (novelties: ContractorNovelty[]) => void;
};

function ClientContractorProfile({
  contractor,
  onContractorRefreshed,
  onDocument,
  onHistory,
}: {
  contractor: ClientContractor;
  onContractorRefreshed: (contractor: ClientContractor) => void;
  onDocument: (document: ContractorDocument) => void;
  onHistory: (history: ContractorHistory) => void;
}) {
  const [history, setHistory] = useState<ContractorHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const refreshingRef = useRef(false);
  const documentsRef = useRef<ContractorDocumentsSectionHandle>(null);

  useEffect(() => {
    loadClientContractorHistory(contractor.id)
      .then(setHistory)
      .catch((cause) => Alert.alert("No fue posible cargar", errorMessage(cause)))
      .finally(() => setLoading(false));
  }, [contractor.id]);

  const refreshProfile = useCallback(async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    try {
      const [updatedContractor, updatedHistory, updatedDocuments] = await Promise.all([
        loadClientContractorProfile(contractor.id),
        loadClientContractorHistory(contractor.id),
        loadContractorDocuments(contractor.id),
      ]);
      onContractorRefreshed(updatedContractor);
      setHistory(updatedHistory);
      documentsRef.current?.replaceDocuments(updatedDocuments);
    } catch (cause) {
      Alert.alert("No fue posible actualizar", errorMessage(cause));
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
    }
  }, [contractor.id, onContractorRefreshed]);

  return (
    <Page
      loading={refreshing}
      onRefresh={Platform.OS !== "web" ? refreshProfile : undefined}
    >
      <LinearGradient colors={[C.navy, C.navy2]} style={styles.profileHero}>
        <ContractorProfileAvatar fileId={contractor.profilePhotoFileId} initials={contractor.initials} />
        <Text style={styles.profileName}>{contractor.fullName}</Text>
        <Text style={styles.profileMeta}>CC {contractor.document}</Text>
      </LinearGradient>
      <InfoCard
        title="Información personal"
        rows={[
          ["Nombres", contractor.name],
          ["Apellidos", contractor.lastName],
          ["Cédula", contractor.document],
          ["Fecha de nacimiento", contractor.birthDate ?? "Sin registrar"],
          ["RH", contractor.rh ?? "Sin registrar"],
          ["Estado civil", contractor.civilState],
        ]}
      />
      <InfoCard title="Seguridad Social" rows={[
        ["EPS", contractor.eps ?? "Sin registrar"],
        ["ARL", contractor.arl ?? "Sin registrar"],
      ]} />
      <ContractorDocumentsSection ref={documentsRef} contractorId={contractor.id} onOpen={onDocument} />
      <SectionTitle title="Historial de operaciones" action={`${history.length} registros`} />
      {loading ? (
        <ActivityIndicator color={C.navy} />
      ) : history.length === 0 ? (
        <EmptyState icon="calendar-outline" text="No hay historial para este contratista." />
      ) : (
        history.map((item) => (
          <Pressable key={item.assignmentId} style={styles.card} onPress={() => onHistory(item)}>
            <View style={styles.between}>
              <View>
                <Text style={styles.cardTitle}>{item.areaName}</Text>
                <Text style={styles.cardMeta}>{item.shiftName} ⋅ {formatDate(item.operationDate)}</Text>
                <Text style={styles.caption}>{item.attendanceStatus ?? "Sin dato"}</Text>
              </View>
              <Text style={styles.extra}>{item.extraHours} h extras</Text>
            </View>
          </Pressable>
        ))
      )}
    </Page>
  );
}

function ContractorProfileDownload({ contractor }: { contractor: Contractor }) {
  const { height: screenHeight } = useWindowDimensions();
  const [visible, setVisible] = useState(false);
  const [documents, setDocuments] = useState<ContractorDocument[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");

  const loadDocuments = async () => {
    setLoading(true);
    setError("");
    try {
      setDocuments(await loadContractorDocuments(contractor.id));
    } catch (cause) {
      setDocuments([]);
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  };

  const open = () => {
    setVisible(true);
    setSelectedIds([]);
    void loadDocuments();
  };

  const download = async () => {
    if (downloading || loading || error) return;
    setDownloading(true);
    try {
      await downloadContractorProfile(contractor, documents.filter((item) => selectedIds.includes(item.id)));
      setVisible(false);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setDownloading(false);
    }
  };

  return <>
    <SecondaryButton label="Descargar" icon="download-outline" onPress={open} />
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => { if (!downloading) setVisible(false); }}>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalCard}>
          <View style={styles.between}>
            <View style={styles.flex}>
              <Text style={styles.formTitle}>Descargar perfil</Text>
              <Text style={styles.caption}>El PDF incluirá la foto, los datos personales y la seguridad social.</Text>
            </View>
            <Pressable accessibilityLabel="Cerrar" accessibilityRole="button" disabled={downloading} style={styles.iconButton} onPress={() => setVisible(false)}>
              <Ionicons name="close" size={20} color={C.ink} />
            </Pressable>
          </View>
          <Text style={styles.cardTitle}>Documentos para anexar</Text>
          <Text style={styles.caption}>Selecciona los documentos que deseas incluir después de la ficha. Puedes dejar todos sin marcar.</Text>
          {loading ? <ActivityIndicator color={C.navy} /> : error ? (
            <View style={styles.documentError}>
              <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text>
              {!downloading && <SecondaryButton label="Reintentar" icon="refresh-outline" onPress={() => void loadDocuments()} />}
            </View>
          ) : documents.length === 0 ? (
            <Text style={styles.caption}>No hay documentos cargados. Puedes descargar la ficha sin anexos.</Text>
          ) : (
            <ScrollView style={{ maxHeight: Math.min(320, screenHeight * 0.34) }} contentContainerStyle={{ gap: 8 }}>
              {documents.map((item) => {
                const selected = selectedIds.includes(item.id);
                return <Pressable
                  key={item.id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: selected, disabled: downloading }}
                  disabled={downloading}
                  style={[styles.documentRow, { minHeight: 62 }]}
                  onPress={() => setSelectedIds((current) => current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id])}
                >
                  <Ionicons name={selected ? "checkbox" : "square-outline"} size={23} color={C.navy} />
                  <View style={styles.flex}>
                    <Text style={styles.cardTitle}>{item.typeName}</Text>
                    <Text style={styles.cardMeta} numberOfLines={1}>{item.originalName}</Text>
                  </View>
                </Pressable>;
              })}
            </ScrollView>
          )}
          <View style={styles.actionRow}>
            <SecondaryButton label="Cancelar" onPress={() => setVisible(false)} disabled={downloading} />
            <PrimaryButton label={downloading ? "Preparando PDF..." : "Descargar PDF"} icon="download-outline" onPress={() => void download()} disabled={downloading || loading || Boolean(error)} />
          </View>
        </View>
      </View>
    </Modal>
  </>;
}

function ContractorProfile({
  context,
  contractor,
  terminationReasons,
  documentTypes,
  contractTypes,
  workwearTypes,
  onDocument,
  onChanged,
  onContractorRefreshed,
  onHistory,
}: {
  context: UserContext;
  contractor: Contractor;
  terminationReasons: AppData["terminationReasons"];
  documentTypes: ContractorDocumentTypeOption[];
  contractTypes: AppData["contractTypes"];
  workwearTypes: AppData["workwearTypes"];
  onDocument: (document: ContractorDocument) => void;
  onChanged: () => void;
  onContractorRefreshed: (contractor: Contractor) => void;
  onHistory: (history: ContractorHistory) => void;
}) {
  const [history, setHistory] = useState<ContractorHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const refreshingRef = useRef(false);
  const [terminationVisible, setTerminationVisible] = useState(false);
  const [changeContractVisible, setChangeContractVisible] = useState(false);
  const [statusActionsExpanded, setStatusActionsExpanded] = useState(false);
  const [registrationDetailsVisible, setRegistrationDetailsVisible] = useState(false);
  const documentsRef = useRef<ContractorDocumentsSectionHandle>(null);
  const workwearRef = useRef<ContractorWorkwearSectionHandle>(null);
  const activationRef = useRef<ContractorActivationDocumentsCardHandle>(null);
  const noveltiesRef = useRef<ContractorNoveltiesSectionHandle>(null);
  useEffect(() => {
    loadContractorHistory(contractor.id)
      .then(setHistory)
      .catch((cause) => Alert.alert("No fue posible cargar", errorMessage(cause)))
      .finally(() => setLoading(false));
  }, [contractor.id]);

  const refreshProfile = useCallback(async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    try {
      const [updatedContractor, updatedHistory, updatedDocuments, updatedSummary, updatedMovements, updatedNovelties] =
        await Promise.all([
          loadContractorProfile(contractor.id),
          loadContractorHistory(contractor.id),
          loadContractorDocuments(contractor.id),
          loadContractorWorkwearSummary(contractor.id),
          loadContractorWorkwearMovements(contractor.id),
          context.roleCode === "COORDINATOR" || context.roleCode === "DIRECTOR"
            ? loadContractorNovelties(contractor.id)
            : Promise.resolve([]),
        ]);
      onContractorRefreshed(updatedContractor);
      setHistory(updatedHistory);
      documentsRef.current?.replaceDocuments(updatedDocuments);
      workwearRef.current?.replaceWorkwear(updatedSummary, updatedMovements);
      activationRef.current?.replaceDocuments(updatedDocuments);
      noveltiesRef.current?.replaceNovelties(updatedNovelties);
    } catch (cause) {
      Alert.alert("No fue posible actualizar", errorMessage(cause));
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
    }
  }, [contractor.id, onContractorRefreshed]);

  return (
    <Page
      loading={refreshing}
      onRefresh={Platform.OS !== "web" ? refreshProfile : undefined}
    >
      <LinearGradient colors={[C.navy, C.navy2]} style={styles.profileHero}>
        <ContractorProfileAvatar fileId={contractor.profilePhotoFileId} initials={contractor.initials} />
        <Text style={styles.profileName}>{contractor.fullName}</Text>
        <Text style={styles.profileMeta}>CC {contractor.document}</Text>
        <ContractStatusPill status={contractor.contractStatus} />
        {contractor.pendingWorkwearReturn && <Text style={styles.profileMeta}>Pendiente Entrega Dotación</Text>}
      </LinearGradient>
      {(context.roleCode === "DIRECTOR" || context.roleCode === "COORDINATOR") && (
        <ContractorProfileDownload key={contractor.id} contractor={contractor} />
      )}
      <InfoCard title="Información personal" rows={[
        ["Nombres y apellidos", contractor.fullName],
        ["Fecha de nacimiento", contractor.birthDate ?? "Sin registrar"],
        ["Ciudad de nacimiento", contractor.birthPlace],
        ["RH", contractor.rh ?? "Sin registrar"],
        ["Estado civil", contractor.civilState],
      ]} />
      <InfoCard title="Seguridad Social" rows={[
        ["EPS", contractor.eps ?? "Sin registrar"],
        ["Fondo Pensiones", contractor.pensionFund ?? "Sin registrar"],
      ]} />
      <InfoCard title="Información laboral" rows={[
        ["Fecha de contratación", formatDate(contractor.hireDate)],
        ["Terminación", contractor.terminationDate ? formatDate(contractor.terminationDate) : "Contrato vigente"],
        ["Disponibilidad", contractor.available ? "Disponible" : "No disponible"],
      ]} />
      <InfoCard title="Contacto y logística" rows={[
        ["Teléfono", contractor.phone ?? "Sin registrar"],
        ["Correo", contractor.email ?? "Sin registrar"],
        ["Departamento", contractor.residenceDepartment || "Sin registrar"],
        ["Ciudad", contractor.city],
        ["Barrio", contractor.neighborhood || "Sin registrar"],
        ["Dirección", contractor.address || "Sin registrar"],
        ["Transporte", contractor.transport],
      ]} />
      {(context.roleCode === "COORDINATOR" || context.roleCode === "DIRECTOR") && (
        <>
          {(missingRegistrationDetails({
            residenceDepartment: contractor.residenceDepartment,
            residenceCity: contractor.city === "Sin registrar" ? "" : contractor.city,
            neighborhood: contractor.neighborhood,
            address: contractor.address,
            pensionFund: contractor.pensionFund ?? "",
            eps: contractor.eps ?? "",
          }).length > 0 || !validContractorPhone(contractor.phone) || !validContractorEmail(contractor.email)) && (
            <Notice icon="alert-circle-outline" text="Faltan datos de contacto, residencia o seguridad social. Complétalos antes de enviar el onboarding." />
          )}
          <SecondaryButton label="Completar información" icon="create-outline" onPress={() => setRegistrationDetailsVisible(true)} />
          <ContractorRegistrationDetailsModal
            contractor={contractor}
            visible={registrationDetailsVisible}
            onClose={() => setRegistrationDetailsVisible(false)}
            onSaved={async () => {
              onContractorRefreshed(await loadContractorProfile(contractor.id));
              setRegistrationDetailsVisible(false);
            }}
          />
        </>
      )}
      <InfoCard title="Contacto de emergencia" rows={[
        ["Nombre", contractor.emergencyContactName],
        ["Parentesco", contractor.emergencyContactRelationship],
        ["Teléfono", contractor.emergencyContactPhone],
      ]} />
      {(context.roleCode === "COORDINATOR" || context.roleCode === "DIRECTOR") && (
        <ContractorNoveltiesSection key={contractor.id} ref={noveltiesRef} contractorId={contractor.id} />
      )}
      <ContractorWorkwearSection ref={workwearRef} contractorId={contractor.id} workwearTypes={workwearTypes} roleCode={context.roleCode} onWorkwearChanged={async () => {
        try {
          onContractorRefreshed(await loadContractorProfile(contractor.id));
          await onChanged();
        } catch (cause) { showMessage("Actualización pendiente", `El movimiento se guardó, pero no fue posible actualizar el perfil: ${errorMessage(cause)}`); }
      }} />
      {(context.roleCode === "COORDINATOR" || context.roleCode === "DIRECTOR") && contractor.contractStatus !== "PENDIENTE" && (
        <View style={styles.formCard}>
          <Text style={styles.formTitle}>Cambiar estado</Text>
          {contractor.scheduledContractStartDate && (
            <Notice icon="time-outline" text={`Cambio a ${contractor.scheduledContractTypeName} programado para el ${formatDate(contractor.scheduledContractStartDate)}.`} />
          )}
          {contractor.contractStatus === "ACTIVO" ? (
            <>
              <SecondaryButton
                label={statusActionsExpanded ? "Ocultar opciones" : "Cambiar estado"}
                icon={statusActionsExpanded ? "chevron-up-outline" : "chevron-down-outline"}
                onPress={() => setStatusActionsExpanded((value) => !value)}
              />
              {statusActionsExpanded && (
                <>
                  <SecondaryButton label="Cambiar contrato" icon="swap-horizontal-outline" disabled={Boolean(contractor.scheduledContractStartDate)} onPress={() => setChangeContractVisible(true)} />
                  <SecondaryButton label="Desvincular contratista" icon="person-remove-outline" destructive onPress={() => setTerminationVisible(true)} />
                </>
              )}
            </>
          ) : (
            <RehireContractor contractor={contractor} onSaved={async () => { await onChanged(); onContractorRefreshed(await loadContractorProfile(contractor.id)); }} />
          )}
          {contractor.contractStatus === "INACTIVO" && contractor.terminationSummary && (
            <Text selectable style={styles.caption}>
              {`Desvinculación: ${contractor.terminationSummary.date ? formatDate(contractor.terminationSummary.date) : "Sin registrar"} · Causa: ${contractor.terminationSummary.reason} · Observación: ${contractor.terminationSummary.observations} · Duración: ${contractor.terminationSummary.durationDays === null ? "No disponible" : `${contractor.terminationSummary.durationDays} ${contractor.terminationSummary.durationDays === 1 ? "día" : "días"}`}`}
            </Text>
          )}
        </View>
      )}
      <ChangeContractorContractModal
        visible={changeContractVisible}
        contractor={contractor}
        contractTypes={contractTypes}
        onClose={() => setChangeContractVisible(false)}
        onSaved={async () => {
          setChangeContractVisible(false);
          await onChanged();
          onContractorRefreshed(await loadContractorProfile(contractor.id));
        }}
      />
      {context.role === "Director" && contractor.contractStatus === "PENDIENTE" && (
        <ContractorActivationDocumentsCard
          ref={activationRef}
          contractor={contractor}
          contractTypes={contractTypes}
          onChanged={onChanged}
        />
      )}
      {(context.roleCode === "COORDINATOR" || context.roleCode === "DIRECTOR") && contractor.contractStatus === "PENDIENTE" && (
        <SecondaryButton label="Desvincular contratista" icon="person-remove-outline" destructive onPress={() => setTerminationVisible(true)} />
      )}
      <TerminateContractorModal
        visible={terminationVisible}
        contractor={contractor}
        context={context}
        reasons={terminationReasons}
        onClose={() => setTerminationVisible(false)}
        onTerminated={async () => {
          setTerminationVisible(false);
          await onChanged();
        }}
      />
      {context.roleCode === "DIRECTOR" && contractor.contractStatus === "ACTIVO" && <ContractorOnboardingStatus contractorId={contractor.id} />}
      <ContractorDocumentsSection
        ref={documentsRef}
        contractorId={contractor.id}
        onOpen={onDocument}
        uploadEnabled={
          (context.role === "Director" || context.role === "Coordinador") &&
          contractor.contractStatus !== "PENDIENTE"
        }
        documentTypes={documentTypes}
      />
      <SectionTitle title="Historial de operaciones" action={`${history.length} registros`} />
      {loading ? <ActivityIndicator color={C.navy} /> : history.length === 0 ? (
        <EmptyState icon="calendar-outline" text="No hay historial para este contratista." />
      ) : history.map((item) => (
        <Pressable key={item.assignmentId} style={styles.card} onPress={() => onHistory(item)}>
          <View style={styles.between}>
            <View>
              <Text style={styles.cardTitle}>{item.clientName}</Text>
              <Text style={styles.cardMeta}>{item.areaName} ⋅ {item.shiftName} ⋅ {formatDate(item.operationDate)}</Text>
            </View>
            <Text style={styles.extra}>{item.extraHours} h extras</Text>
          </View>
        </Pressable>
      ))}
    </Page>
  );
}

function ContractorOnboardingStatus({ contractorId }: { contractorId: number }) {
  const [status, setStatus] = useState("Cargando...");
  const [bounced, setBounced] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    try {
      const contract = await supabase.from("contractor_contract").select("id").eq("contractor_id", contractorId).lte("start_date", todayIso()).order("start_date", { ascending: false }).order("id", { ascending: false }).limit(1).single();
      if (contract.error) throw contract.error;
      const result = await supabase.from("contractor_onboarding_invites")
        .select("status,expires_at,email_bounced_at")
        .eq("contractor_contract_id", contract.data.id)
        .or("email_send_status.is.null,email_send_status.eq.ACCEPTED")
        .order("created_at", { ascending: false }).order("id", { ascending: false })
        .limit(1).maybeSingle();
      if (result.error) throw result.error;
      const invite = result.data;
      setStatus(!invite ? "No enviado" : invite.status === "SUBMITTED" ? "Firmado" : invite.status === "EXPIRED" || new Date(invite.expires_at + "-05:00").getTime() < Date.now() ? "Vencido" : invite.status === "DATA_SUBMITTED" ? "Datos enviados" : "Invitado");
      setBounced(Boolean(invite?.email_bounced_at));
      setError("");
    } catch (cause) { setError(errorMessage(cause)); }
  }, [contractorId]);
  useEffect(() => { void refresh(); }, [refresh]);
  return <FormCard title="Onboarding del contrato actual">
    <Text>{status}</Text>{!!error && <Text accessibilityRole="alert">{error}</Text>}
    {bounced && <Notice icon="alert-circle-outline" tone="error" text="Corrige el correo y reenvía la invitación." />}
    <SecondaryButton label="Actualizar estado" icon="refresh-outline" onPress={refresh} disabled={busy} />
    {status !== "Firmado" && <SecondaryButton label={busy ? "Enviando..." : "Enviar / reenviar onboarding"} icon="mail-outline" disabled={busy || status === "Cargando..."} onPress={async () => {
      setBusy(true); try { await sendContractorOnboardingEmail(contractorId); await refresh(); } catch (cause) { setError(errorMessage(cause)); } finally { setBusy(false); }
    }} />}
  </FormCard>;
}

function RehireContractor({ contractor, onSaved }: { contractor: Contractor; onSaved: () => Promise<void> }) {
  const [visible, setVisible] = useState(false);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [details, setDetails] = useState(emptyContractorRegistrationDetails);
  const [errors, setErrors] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const open = () => {
    setPhone(contractor.phone ?? ""); setEmail(contractor.email ?? ""); setError("");
    setDetails({ residenceDepartment: contractor.residenceDepartment, residenceCity: contractor.city === "Sin registrar" ? "" : contractor.city,
      neighborhood: contractor.neighborhood, address: contractor.address, pensionFund: contractor.pensionFund ?? "", eps: contractor.eps ?? "" });
    setVisible(true);
  };
  const save = async () => {
    if (saving) return;
    const validation = [...errors, ...missingRegistrationDetails(details)];
    if (!/^3[0-9]{9}$/.test(phone.trim())) validation.push("Telefono: ingresa 10 digitos comenzando por 3.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) validation.push("Correo no valido.");
    if (validation.length) { setError(validation.join("\n")); return; }
    setSaving(true); setError("");
    try {
      const result = await supabase.rpc("rehire_contractor", { p_contractor_id: contractor.id, p_phone_number: phone.trim(), p_email: email.trim().toLowerCase(),
        p_residence_department: details.residenceDepartment, p_residence_city: details.residenceCity, p_neighborhood: details.neighborhood,
        p_address: details.address, p_pension_fund: details.pensionFund, p_eps: details.eps });
      if (result.error) throw result.error;
      setVisible(false); await onSaved();
    } catch (cause) { setError(errorMessage(cause)); } finally { setSaving(false); }
  };
  return <>
    <SecondaryButton label="Recontratar contratista" icon="person-add-outline" onPress={open} />
    {visible && <AdminModalShell visible title="Recontratar contratista" saving={saving} onClose={() => setVisible(false)} onSave={save}>
      <Notice icon="information-circle-outline" text="Confirma los datos actualizados. El nuevo contrato quedará PENDIENTE de documentos del Director." />
      <Label text="Teléfono *" /><Input icon="call-outline" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      <Label text="Correo *" /><Input icon="mail-outline" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
      <ContractorRegistrationFields details={details} onChange={setDetails} onValidation={setErrors} />
      {!!error && <Text accessibilityRole="alert" style={{ color: C.red }}>{error}</Text>}
    </AdminModalShell>}
  </>;
}

function ContractorRegistrationDetailsModal({
  contractor,
  visible,
  onClose,
  onSaved,
}: {
  contractor: Contractor;
  visible: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [details, setDetails] = useState(emptyContractorRegistrationDetails);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [catalogErrors, setCatalogErrors] = useState<string[]>(["Espera la carga de pensiones y EPS."]);
  const [detailsError, setDetailsError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setPhone(contractor.phone ?? "");
    setEmail(contractor.email ?? "");
    setDetailsError("");
    setDetails({
      residenceDepartment: contractor.residenceDepartment,
      residenceCity: contractor.city === "Sin registrar" ? "" : contractor.city,
      neighborhood: contractor.neighborhood,
      address: contractor.address,
      pensionFund: contractor.pensionFund ?? "",
      eps: contractor.eps ?? "",
    });
  }, [visible, contractor.id]);

  const save = async () => {
    const missing = missingRegistrationDetails(details);
    const contactErrors: string[] = [];
    if (!validContractorPhone(phone)) contactErrors.push("Teléfono: ingresa 10 dígitos comenzando por 3.");
    if (!validContractorEmail(email)) contactErrors.push("Correo: ingresa una dirección válida.");
    setDetailsError("");
    if (catalogErrors.length || missing.length || contactErrors.length) {
      setDetailsError([...contactErrors, ...catalogErrors, ...missing.map((field) => `${field}: completa o corrige este campo.`)].join("\n"));
      return;
    }
    setSaving(true);
    try {
      await updateContractorInformation(contractor.id, { phone, email, ...details });
      await onSaved();
    } catch (cause) {
      setDetailsError(errorMessage(cause));
      Alert.alert("No fue posible guardar", errorMessage(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminModalShell visible={visible} title="Completar información" saving={saving} onClose={onClose} onSave={save}>
      <Label text="Teléfono *" />
      <Input icon="call-outline" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      <Label text="Correo *" />
      <Input icon="mail-outline" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
      <ContractorRegistrationFields details={details} onChange={setDetails} onValidation={setCatalogErrors} />
      {!!detailsError && <Text accessibilityRole="alert" style={{ color: "#b42318" }}>{detailsError}</Text>}
    </AdminModalShell>
  );
}

const noveltyTypes: { id: number; code: ContractorNoveltyType; name: string }[] = [
  { id: 1, code: "INCAPACIDAD", name: "Incapacidad o accidente" },
  { id: 2, code: "PERMISO", name: "Permiso personal" },
  { id: 3, code: "LICENCIA", name: "Licencia" },
  { id: 4, code: "ASISTENCIA", name: "Asistencia" },
  { id: 5, code: "VACACIONES", name: "Vacaciones" },
];

const noveltySubtypes: Record<ContractorNoveltyType, { id: number; code: ContractorNoveltySubtype; name: string }[]> = {
  INCAPACIDAD: [
    { id: 1, code: "MEDICA", name: "Incapacidad médica" },
    { id: 2, code: "ACCIDENTE_TRABAJO", name: "Accidente de trabajo" },
  ],
  PERMISO: [
    { id: 1, code: "REMUNERADO", name: "Remunerado" },
    { id: 2, code: "NO_REMUNERADO", name: "No remunerado" },
  ],
  LICENCIA: [
    { id: 1, code: "MATERNIDAD", name: "Maternidad" },
    { id: 2, code: "PATERNIDAD", name: "Paternidad" },
    { id: 3, code: "LUTO", name: "Luto" },
    { id: 4, code: "OTRA", name: "Otra licencia" },
  ],
  ASISTENCIA: [
    { id: 1, code: "TARDANZA", name: "Tardanza" },
    { id: 2, code: "AUSENCIA", name: "Ausencia" },
    { id: 3, code: "ABANDONO", name: "Abandono de puesto" },
  ],
  VACACIONES: [],
};

function noveltyLabel(item: ContractorNovelty) {
  const type = noveltyTypes.find((option) => option.code === item.typeCode)?.name ?? item.typeCode;
  const subtype = noveltySubtypes[item.typeCode]?.find((option) => option.code === item.subtypeCode)?.name;
  return subtype ? `${type} · ${subtype}` : type;
}

const ContractorNoveltiesSection = forwardRef<ContractorNoveltiesSectionHandle, { contractorId: number }>(
  function ContractorNoveltiesSection({ contractorId }, ref) {
    const [items, setItems] = useState<ContractorNovelty[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState("");
    const [formVisible, setFormVisible] = useState(false);
    const [editingId, setEditingId] = useState<number | null>(null);
    const [startDate, setStartDate] = useState(todayIso());
    const [endDate, setEndDate] = useState<string | null>(null);
    const [typeCode, setTypeCode] = useState<ContractorNoveltyType | null>(null);
    const [subtypeCode, setSubtypeCode] = useState<ContractorNoveltySubtype | null>(null);
    const [isJustified, setIsJustified] = useState<boolean | null>(null);
    const [description, setDescription] = useState("");
    const [selector, setSelector] = useState<"type" | "subtype" | null>(null);
    const [calendarField, setCalendarField] = useState<"start" | "end" | null>(null);
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState("");

    const reload = useCallback(async () => {
      const nextItems = await loadContractorNovelties(contractorId);
      setItems(nextItems);
      setLoadError("");
      setLoading(false);
    }, [contractorId]);

    useEffect(() => {
      let active = true;
      setLoading(true);
      loadContractorNovelties(contractorId)
        .then((value) => { if (active) { setItems(value); setLoadError(""); } })
        .catch((cause) => { if (active) setLoadError(errorMessage(cause)); })
        .finally(() => { if (active) setLoading(false); });
      return () => { active = false; };
    }, [contractorId]);

    useImperativeHandle(ref, () => ({
      replaceNovelties: (value) => { setItems(value); setLoadError(""); setLoading(false); },
    }), []);

    const openNew = () => {
      setEditingId(null);
      setStartDate(todayIso());
      setEndDate(null);
      setTypeCode(null);
      setSubtypeCode(null);
      setIsJustified(null);
      setDescription("");
      setFormError("");
      setFormVisible(true);
    };

    const openEdit = (item: ContractorNovelty) => {
      setEditingId(item.id);
      setStartDate(item.startDate);
      setEndDate(item.endDate);
      setTypeCode(item.typeCode);
      setSubtypeCode(item.subtypeCode);
      setIsJustified(item.isJustified);
      setDescription(item.description);
      setFormError("");
      setFormVisible(true);
    };

    const save = async () => {
      if (!startDate || !typeCode || (typeCode !== "VACACIONES" && !subtypeCode)
        || isJustified === null || !description.trim()) {
        setFormError("Completa el tipo, subtipo, justificación y descripción de la novedad.");
        return;
      }
      if (endDate && endDate < startDate) {
        setFormError("La fecha final no puede ser anterior a la fecha de inicio.");
        return;
      }
      const input: ContractorNoveltyInput = {
        contractorId,
        startDate,
        endDate,
        typeCode,
        subtypeCode: typeCode === "VACACIONES" ? null : subtypeCode,
        isJustified,
        description: description.trim(),
      };
      setSaving(true);
      setFormError("");
      try {
        if (editingId === null) await createContractorNovelty(input);
        else await updateContractorNovelty(editingId, input);
        setFormVisible(false);
        try { await reload(); }
        catch (cause) { setLoadError(errorMessage(cause)); }
      } catch (cause) {
        setFormError(errorMessage(cause));
      } finally {
        setSaving(false);
      }
    };

    const selectedType = noveltyTypes.find((option) => option.code === typeCode);
    const subtypes = typeCode ? noveltySubtypes[typeCode] : [];
    const selectedSubtype = subtypes.find((option) => option.code === subtypeCode);

    return (
      <>
        <SectionTitle title="Novedades" action={`${items.length} registros`} />
        <SecondaryButton
          label="Reportar Novedad"
          icon="add-circle-outline"
          disabled={formVisible}
          onPress={openNew}
        />
        {formVisible && (
          <FormCard title={editingId === null ? "Nueva novedad" : "Corregir novedad"}>
            <Choice label="Fecha de inicio *" value={formatDate(startDate)} icon="calendar-outline" onPress={() => setCalendarField("start")} />
            <Choice
              label="Fecha de finalización (opcional)"
              value={endDate ? formatDate(endDate) : "Sin fecha final · novedad abierta"}
              icon="calendar-outline"
              onPress={() => setCalendarField("end")}
            />
            {endDate && (
              <Pressable onPress={() => setEndDate(null)} style={styles.retryLink}>
                <Ionicons name="close-circle-outline" size={17} color={C.navy} />
                <Text style={styles.caption}>Dejar sin fecha de finalización</Text>
              </Pressable>
            )}
            <Choice label="Tipo de novedad *" value={selectedType?.name ?? "Seleccionar tipo"} icon="list-outline" onPress={() => setSelector("type")} />
            {typeCode && typeCode !== "VACACIONES" && (
              <Choice label="Subtipo *" value={selectedSubtype?.name ?? "Seleccionar subtipo"} icon="list-outline" onPress={() => setSelector("subtype")} />
            )}
            <Label text="¿Justificado? *" />
            <View style={styles.noveltyChoiceRow}>
              {([true, false] as const).map((value) => (
                <Pressable
                  key={String(value)}
                  style={[styles.noveltyChoice, isJustified === value && styles.noveltyChoiceSelected]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isJustified === value }}
                  onPress={() => setIsJustified(value)}
                >
                  <Text style={[styles.secondaryButtonText, isJustified === value && styles.noveltyChoiceTextSelected]}>
                    {value ? "Sí" : "No"}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Label text="Descripción *" />
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder={typeCode === "LICENCIA" && subtypeCode === "OTRA" ? "Indica cuál es la licencia y describe la novedad" : "Describe la novedad"}
              placeholderTextColor="#929BAD"
              multiline
              style={styles.textArea}
            />
            {formError ? <Notice icon="alert-circle-outline" text={formError} tone="error" /> : null}
            <View style={styles.actionRow}>
              <SecondaryButton label="Cancelar" disabled={saving} onPress={() => setFormVisible(false)} />
              <PrimaryButton label={saving ? "Guardando..." : "Guardar novedad"} icon="save-outline" disabled={saving} onPress={save} />
            </View>
          </FormCard>
        )}
        {loading ? <ActivityIndicator color={C.navy} /> : null}
        {loadError ? (
          <View style={styles.card}>
            <Notice icon="alert-circle-outline" text={`No fue posible cargar las novedades: ${loadError}`} tone="error" />
            <SecondaryButton label="Reintentar" icon="refresh-outline" onPress={() => {
              setLoading(true);
              reload().catch((cause) => { setLoadError(errorMessage(cause)); setLoading(false); });
            }} />
          </View>
        ) : null}
        {!loading && !loadError && items.length === 0 ? (
          <EmptyState icon="document-text-outline" text="Aún no hay novedades registradas para este contratista." />
        ) : null}
        {items.map((item) => (
          <View key={item.id} style={styles.card}>
            <View style={styles.between}>
              <View style={styles.flex}>
                <Text style={styles.cardTitle} selectable>{noveltyLabel(item)}</Text>
                <Text style={styles.cardMeta} selectable>
                  {item.endDate ? formatDateRange(item.startDate, item.endDate) : `${formatDate(item.startDate)} · Sin fecha final`}
                </Text>
              </View>
              <Pressable
                style={[styles.smallActionButton, formVisible && styles.buttonDisabled]}
                disabled={formVisible}
                accessibilityLabel={`Editar novedad: ${noveltyLabel(item)}`}
                onPress={() => openEdit(item)}
              >
                <Ionicons name="create-outline" size={16} color={C.navy} />
                <Text style={styles.secondaryButtonText}>Editar</Text>
              </Pressable>
            </View>
            <Text style={styles.description} selectable>{item.description}</Text>
            <Text style={styles.caption} selectable>
              {item.isJustified ? "Justificada" : "No justificada"} · Registrada {formatBogotaTimestamp(item.createdAt)}
              {item.updatedBy ? ` · Modificada ${formatBogotaTimestamp(item.updatedAt)}` : ""}
            </Text>
          </View>
        ))}
        <DropdownModal
          visible={selector === "type"}
          title="Tipo de novedad"
          options={noveltyTypes}
          selectedId={selectedType?.id ?? 0}
          onClose={() => setSelector(null)}
          onSelect={(id) => {
            const option = noveltyTypes.find((item) => item.id === id);
            setTypeCode(option?.code ?? null);
            setSubtypeCode(null);
            setSelector(null);
          }}
        />
        <DropdownModal
          visible={selector === "subtype"}
          title="Subtipo de novedad"
          options={subtypes}
          selectedId={selectedSubtype?.id ?? 0}
          onClose={() => setSelector(null)}
          onSelect={(id) => {
            setSubtypeCode(subtypes.find((item) => item.id === id)?.code ?? null);
            setSelector(null);
          }}
        />
        <CalendarModal
          visible={calendarField !== null}
          selectedDate={calendarField === "end" ? endDate : startDate}
          defaultDate={startDate}
          minimumDate={calendarField === "end" ? startDate : undefined}
          title={calendarField === "end" ? "Fecha de finalización" : "Fecha de inicio"}
          subtitle="Se permiten fechas pasadas y futuras."
          onClose={() => setCalendarField(null)}
          onSelect={(date) => {
            if (calendarField === "start") {
              setStartDate(date);
              if (endDate && endDate < date) setEndDate(null);
            } else if (calendarField === "end") {
              if (date < startDate) {
                setFormError("La fecha final no puede ser anterior a la fecha de inicio.");
                return;
              }
              setEndDate(date);
            }
            setFormError("");
            setCalendarField(null);
          }}
        />
      </>
    );
  },
);

function ContractorProfileAvatar({ fileId, initials }: { fileId: string | null; initials: string }) {
  const [photoUrl, setPhotoUrl] = useState("");
  const [previewVisible, setPreviewVisible] = useState(false);

  useEffect(() => {
    let active = true;
    setPhotoUrl("");
    if (!fileId) return;
    createContractorProfilePhotoSignedUrl(fileId)
      .then((url) => {
        if (active) setPhotoUrl(url);
      })
      .catch(() => {
        if (active) setPhotoUrl("");
      });
    return () => {
      active = false;
    };
  }, [fileId]);

  if (fileId && photoUrl) {
    return (
      <>
        <Pressable onPress={() => setPreviewVisible(true)}>
          <Image source={{ uri: photoUrl }} style={styles.profilePhoto} resizeMode="cover" />
        </Pressable>
        <Modal
          visible={previewVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setPreviewVisible(false)}
        >
          <View style={styles.photoPreviewBackdrop}>
            <Pressable style={styles.photoPreviewClose} onPress={() => setPreviewVisible(false)}>
              <Ionicons name="close" size={24} color={C.ink} />
            </Pressable>
            <Image source={{ uri: photoUrl }} style={styles.photoPreviewImage} resizeMode="contain" />
          </View>
        </Modal>
      </>
    );
  }
  return (
    <View style={styles.profileInitials}>
      <Text style={styles.profileInitialsText}>{initials}</Text>
    </View>
  );
}

const workwearMovementOptions: { id: number; name: string; type: WorkwearMovementType }[] = [
  { id: 1, name: "Entrega", type: "ENTREGA" },
  { id: 2, name: "Devolución", type: "DEVOLUCION" },
  { id: 3, name: "Dada de baja", type: "BAJA" },
];

function workwearMovementLabel(type: WorkwearMovementType) {
  if (type === "DEVOLUCION") return "Devolución";
  if (type === "BAJA") return "Dada de baja";
  return "Entrega";
}

function workwearMovementSuccess(type: WorkwearMovementType) {
  if (type === "DEVOLUCION") return "Devolución registrada";
  if (type === "BAJA") return "Dotación dada de baja";
  return "Dotación entregada";
}

function WorkwearWarehouseScreen({ workwearTypes }: { workwearTypes: AppData["workwearTypes"] }) {
  const { width } = useWindowDimensions();
  const [stock, setStock] = useState<Awaited<ReturnType<typeof loadWorkwearStock>>>([]);
  const [pending, setPending] = useState<Awaited<ReturnType<typeof loadPendingWorkwearReturns>>>([]);
  const [movements, setMovements] = useState<Awaited<ReturnType<typeof loadWorkwearStockMovements>>>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [entryVisible, setEntryVisible] = useState(false);
  const [typeId, setTypeId] = useState(workwearTypes[0]?.id ?? 0);
  const [quantity, setQuantity] = useState("");
  const [observations, setObservations] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [nextStock, nextPending, nextMovements] = await Promise.all([loadWorkwearStock(), loadPendingWorkwearReturns(), loadWorkwearStockMovements()]);
      setStock(nextStock);
      setPending(nextPending);
      setMovements(nextMovements);
      setError("");
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  function openEntry() {
    setTypeId(workwearTypes[0]?.id ?? 0);
    setQuantity("");
    setObservations("");
    setEntryVisible(true);
  }
  async function saveEntry() {
    if (!typeId || !Number.isInteger(Number(quantity)) || Number(quantity) <= 0 || !observations.trim()) {
      showMessage("Completa la entrada", "Selecciona el tipo, la cantidad y una observación que indique si es compra o existencia inicial.");
      return;
    }
    setSaving(true);
    try {
      await registerWorkwearStockEntry({ workwearTypeId: typeId, quantity: Number(quantity), observations, movementDate: todayIso() });
      setEntryVisible(false);
      setQuantity("");
      setObservations("");
      await refresh();
      showMessage("Entrada registrada", "La entrada quedó guardada en bodega.");
    } catch (cause) { showMessage("No fue posible registrar", errorMessage(cause)); }
    finally { setSaving(false); }
  }
  async function confirm(returnId: number) {
    setSaving(true);
    try { await confirmWorkwearWarehouseReceipt(returnId); await refresh(); }
    catch (cause) { showMessage("No fue posible confirmar", errorMessage(cause)); }
    finally { setSaving(false); }
  }
  const tileWidth = width >= 1100 ? "23.8%" : width >= 700 ? "31.8%" : "47.5%";
  return <>
    <Page loading={loading} onRefresh={refresh}>
    <View style={styles.workwearWarehouseHeader}>
      <View style={styles.workwearWarehouseHeading}>
        <MaterialCommunityIcons name="hard-hat" size={27} color={C.navy} />
        <Text style={styles.greeting}>Bodega de dotación</Text>
      </View>
      <Pressable accessibilityRole="button" style={styles.workwearWarehouseAdd} onPress={openEntry}>
        <Ionicons name="add-circle-outline" size={19} color={C.white} />
        <Text style={styles.workwearWarehouseAddText}>Registrar entrada</Text>
      </Pressable>
    </View>
    {error && <Notice icon="alert-circle-outline" text={error} tone="error" />}
    {error && <SecondaryButton label="Reintentar" icon="refresh-outline" onPress={() => { void refresh(); }} />}
    <SectionTitle title="Inventario disponible" />
    {stock.length === 0 && loading ? <ActivityIndicator color={C.navy} /> : stock.length === 0 ? (
      <EmptyState icon="cube-outline" text="No hay tipos de dotación registrados." />
    ) : <View style={styles.workwearWarehouseGrid}>
      {stock.map((item) => <View key={item.workwearTypeId} style={[styles.workwearWarehouseCard, { width: tileWidth }]}>
        <Text style={styles.workwearWarehouseCardTitle}>{item.workwearTypeName}</Text>
        <View style={styles.workwearWarehouseCardCount}>
          <Text style={styles.workwearWarehouseCardValue}>{item.availableQuantity}</Text>
          <Text style={styles.workwearWarehouseCardUnit}>unidades</Text>
        </View>
      </View>)}
    </View>}
    <View style={styles.formCard}>
      <Text style={styles.formTitle}>Pendiente de ingreso a bodega</Text>
      {pending.length === 0 && !loading && <Text style={styles.caption}>No hay entregas por confirmar.</Text>}
      {pending.map((item) => <View key={item.movementId} style={styles.documentRow}>
        <View style={styles.flex}>
          <Text style={styles.cardTitle}>{item.contractorName} · {item.workwearTypeName}</Text>
          <Text style={styles.caption}>Cantidad {item.quantity} · Recibió {item.receiverName} · {formatDate(item.movementDate)}</Text>
        </View>
        <SecondaryButton label="Ingresar a bodega" icon="checkmark-outline" disabled={saving} onPress={() => { void confirm(item.movementId); }} />
      </View>)}
    </View>
    <View style={styles.formCard}>
      <Text style={styles.formTitle}>Movimientos recientes</Text>
      {movements.length === 0 && !loading && <Text style={styles.caption}>Todavía no hay movimientos de bodega.</Text>}
      {movements.map((item) => <View key={item.movementId} style={styles.documentRow}>
        <View style={styles.flex}>
          <Text style={styles.cardTitle}>{item.workwearTypeName} · {item.movementType === "SALIDA" ? "Salida" : item.movementType === "DEVOLUCION" ? "Ingreso por devolución" : "Entrada"} · {item.quantity}</Text>
          <Text style={styles.caption}>{formatDate(item.movementDate)} · {item.actorName}</Text>
          <Text style={styles.cardMeta}>{item.observations}</Text>
        </View>
      </View>)}
    </View>
    </Page>
    <Modal visible={entryVisible && !pickerOpen} transparent animationType="fade" onRequestClose={() => { if (!saving) setEntryVisible(false); }}>
      <KeyboardAvoidingView style={styles.modalKeyboardAvoider} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <View style={styles.modalBackdrop}>
          <View style={styles.workwearModalCard}>
            <ScrollView contentContainerStyle={styles.workwearModalContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <View style={styles.between}>
                <Text style={styles.formTitle}>Registrar entrada</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Cerrar" style={styles.iconButton} onPress={() => setEntryVisible(false)} disabled={saving}>
                  <Ionicons name="close" size={20} color={C.ink} />
                </Pressable>
              </View>
              <Choice label="Tipo de Dotación *" icon="shirt-outline" value={workwearTypes.find((item) => item.id === typeId)?.name ?? "Selecciona"} onPress={() => setPickerOpen(true)} />
              <Label text="Cantidad *" />
              <Input icon="layers-outline" value={quantity} onChangeText={(value) => setQuantity(value.replace(/[^0-9]/g, ""))} keyboardType="number-pad" placeholder="Cantidad" />
              <Label text="Observación *" />
              <TextInput value={observations} onChangeText={setObservations} style={[styles.textArea, styles.workwearTextArea]} multiline placeholder="Compra o existencia inicial" placeholderTextColor="#929BAD" />
              <View style={styles.terminationActions}>
                <View style={styles.flex}><SecondaryButton label="Cancelar" icon="close-outline" disabled={saving} onPress={() => setEntryVisible(false)} /></View>
                <View style={styles.flex}><PrimaryButton label={saving ? "Guardando..." : "Guardar entrada"} icon="save-outline" disabled={saving} onPress={() => { void saveEntry(); }} /></View>
              </View>
            </ScrollView>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
    <DropdownModal visible={pickerOpen} title="Tipo de Dotación" options={workwearTypes} selectedId={typeId} onClose={() => setPickerOpen(false)} onSelect={(id) => { setTypeId(id); setPickerOpen(false); }} />
  </>;
}

const ContractorWorkwearSection = forwardRef<
  ContractorWorkwearSectionHandle,
  {
    contractorId: number;
    workwearTypes: AppData["workwearTypes"];
    roleCode: RoleCode;
    onWorkwearChanged: () => Promise<void>;
  }
>(function ContractorWorkwearSection({
  contractorId,
  workwearTypes,
  roleCode,
  onWorkwearChanged,
}, ref) {
  const [summary, setSummary] = useState<WorkwearSummary[]>([]);
  const [movements, setMovements] = useState<WorkwearMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [registerVisible, setRegisterVisible] = useState(false);
  const [historyExpanded, setHistoryExpanded] = useState(false);

  const loadWorkwear = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [summaryResult, movementResult] = await Promise.all([
        loadContractorWorkwearSummary(contractorId),
        loadContractorWorkwearMovements(contractorId),
      ]);
      setSummary(summaryResult);
      setMovements(movementResult);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, [contractorId]);

  useEffect(() => {
    loadWorkwear();
  }, [loadWorkwear]);

  useImperativeHandle(ref, () => ({
    replaceWorkwear(nextSummary, nextMovements) {
      setError("");
      setSummary(nextSummary);
      setMovements(nextMovements);
      setLoading(false);
    },
  }), []);

  return (
    <View style={styles.documentsSection}>
      <View style={styles.historyHeader}>
        <Text style={styles.formTitle}>Dotación</Text>
        <Pressable style={styles.smallActionButton} onPress={() => setRegisterVisible(true)}>
          <Ionicons name="add-circle-outline" size={16} color={C.navy} />
          <Text style={styles.smallActionText}>Registrar dotación</Text>
        </Pressable>
      </View>

      {loading ? (
        <ActivityIndicator color={C.navy} />
      ) : error ? (
        <Notice icon="alert-circle-outline" text={error} tone="error" />
      ) : (
        <>
          {summary.length === 0 ? (
            <EmptyState icon="shirt-outline" text="No hay movimientos de dotación para este contratista." />
          ) : (
            <View style={styles.workwearSummaryGrid}>
              {summary.map((item) => (
                <View key={item.workwearTypeId} style={styles.workwearSummaryCard}>
                  <Text style={styles.workwearSummaryTitle}>{item.workwearTypeName}</Text>
                  <Text style={styles.workwearSummaryValue}>{item.pendingQuantity}</Text>
                  <Text style={styles.caption}>Pendiente actual</Text>
                  <Text style={styles.workwearSummaryMeta}>
                    Entregado {item.deliveredQuantity} ⋅ Devuelto {item.returnedQuantity} ⋅ Baja {item.writtenOffQuantity}
                  </Text>
                </View>
              ))}
            </View>
          )}

          <View style={styles.formCard}>
            <Pressable
              style={styles.historyHeader}
              onPress={() => setHistoryExpanded((current) => !current)}
            >
              <View>
                <Text style={styles.formTitle}>Historial de dotación</Text>
                <Text style={styles.caption}>{movements.length} registros</Text>
              </View>
              <Ionicons
                name={historyExpanded ? "chevron-up" : "chevron-down"}
                size={20}
                color={C.navy}
              />
            </Pressable>
            {historyExpanded && (
              movements.length === 0 ? (
                <Text style={styles.caption}>Aún no hay historial registrado.</Text>
              ) : movements.map((movement) => (
                <View key={movement.id} style={styles.documentRow}>
                  <View style={styles.flex}>
                    <Text style={styles.cardTitle}>
                      {workwearMovementLabel(movement.movementType)} ⋅ {movement.workwearTypeName}
                    </Text>
                    <Text style={styles.caption}>
                      {formatDate(movement.movementDate)} ⋅ Cantidad {movement.quantity} ⋅ {movement.createdByName}
                    </Text>
                    <Text style={styles.cardMeta}>{movement.observations}</Text>
                    {movement.movementType === "DEVOLUCION" && movement.coordinatorReceiverName && (
                      <Text style={styles.caption}>{movement.warehouseReceivedAt ? "En bodega" : `Con coordinador: ${movement.coordinatorReceiverName}`}</Text>
                    )}
                  </View>
                </View>
              ))
            )}
          </View>
        </>
      )}

      <WorkwearMovementModal
        visible={registerVisible}
        workwearTypes={workwearTypes}
        summary={summary}
        roleCode={roleCode}
        onClose={() => setRegisterVisible(false)}
        onSaved={async (message) => {
          setRegisterVisible(false);
          await loadWorkwear();
          await onWorkwearChanged();
          Alert.alert("Registro guardado", message);
        }}
        onRegister={async (input) => {
          await registerContractorWorkwearMovement({
            contractorId,
            ...input,
          });
        }}
      />
    </View>
  );
});

function WorkwearMovementModal({
  visible,
  workwearTypes,
  summary,
  roleCode,
  onClose,
  onSaved,
  onRegister,
}: {
  visible: boolean;
  workwearTypes: AppData["workwearTypes"];
  summary: WorkwearSummary[];
  roleCode: RoleCode;
  onClose: () => void;
  onSaved: (message: string) => Promise<void> | void;
  onRegister: (input: {
    workwearTypeId: number;
    movementType: WorkwearMovementType;
    movementDate: string;
    quantity: number;
    observations: string;
  }) => Promise<void>;
}) {
  const [movementType, setMovementType] = useState<WorkwearMovementType>("ENTREGA");
  const [workwearTypeId, setWorkwearTypeId] = useState(0);
  const [movementDate, setMovementDate] = useState(todayIso());
  const [quantity, setQuantity] = useState("1");
  const [observations, setObservations] = useState("");
  const [saving, setSaving] = useState(false);
  const [movementPickerVisible, setMovementPickerVisible] = useState(false);
  const [workwearPickerVisible, setWorkwearPickerVisible] = useState(false);
  const [calendarVisible, setCalendarVisible] = useState(false);
  const [stock, setStock] = useState<Awaited<ReturnType<typeof loadWorkwearStock>>>([]);
  const [stockError, setStockError] = useState("");
  const [stockLoading, setStockLoading] = useState(false);

  useEffect(() => {
    if (visible) {
      setMovementType("ENTREGA");
      setWorkwearTypeId(workwearTypes[0]?.id ?? 0);
      setMovementDate(todayIso());
      setQuantity("1");
      setObservations("");
      setStockError("");
      setStockLoading(true);
      void loadWorkwearStock().then(setStock).catch((cause) => setStockError(errorMessage(cause))).finally(() => setStockLoading(false));
    }
  }, [visible, workwearTypes]);

  const selectedMovementId = workwearMovementOptions.find((option) => option.type === movementType)?.id ?? 1;
  const selectedWorkwear = workwearTypes.find((type) => type.id === workwearTypeId);
  const selectedSummary = summary.find((item) => item.workwearTypeId === workwearTypeId);
  const pendingQuantity = selectedSummary?.pendingQuantity ?? 0;
  const availableQuantity = stock.find((item) => item.workwearTypeId === workwearTypeId)?.availableQuantity ?? 0;
  const numericQuantity = Number(quantity);
  const baseVisible = visible && !movementPickerVisible && !workwearPickerVisible && !calendarVisible;

  async function saveMovement() {
    const trimmedObservation = observations.trim();
    if (!workwearTypeId) {
      Alert.alert("Falta información", "Selecciona el tipo de dotación.");
      return;
    }
    if (!Number.isInteger(numericQuantity) || numericQuantity <= 0) {
      Alert.alert("Cantidad no válida", "La cantidad debe ser un número entero mayor a cero.");
      return;
    }
    if ((movementType === "DEVOLUCION" || movementType === "BAJA") && numericQuantity > pendingQuantity) {
      Alert.alert("Saldo insuficiente", "La cantidad supera el saldo pendiente de dotación.");
      return;
    }
    if (movementType === "ENTREGA" && (stockLoading || stockError || numericQuantity > availableQuantity)) {
      Alert.alert("Inventario insuficiente", stockLoading ? "Espera a que cargue el inventario." : stockError || `Disponibles en bodega: ${availableQuantity}. Solicita al Director que registre existencias.`);
      return;
    }
    if (!trimmedObservation) {
      Alert.alert("Falta observación", "Escribe una observación para registrar el movimiento.");
      return;
    }
    setSaving(true);
    try {
      await onRegister({
        workwearTypeId,
        movementType,
        movementDate,
        quantity: numericQuantity,
        observations: trimmedObservation,
      });
      await onSaved(workwearMovementSuccess(movementType));
    } catch (cause) {
      Alert.alert("No fue posible guardar", errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Modal visible={baseVisible} transparent animationType="fade" onRequestClose={onClose}>
        <KeyboardAvoidingView
          style={styles.modalKeyboardAvoider}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <TouchableWithoutFeedback
            onPress={Keyboard.dismiss}
            accessible={false}
            disabled={Platform.OS === "web"}
          >
            <View style={styles.modalBackdrop}>
              <View style={styles.workwearModalCard}>
                <ScrollView
                  contentContainerStyle={styles.workwearModalContent}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                >
            <View style={styles.historyHeader}>
              <Text style={styles.formTitle}>Registrar dotación</Text>
              <Pressable style={styles.iconButton} onPress={onClose}>
                <Ionicons name="close" size={20} color={C.ink} />
              </Pressable>
            </View>
            <Choice
              label="Tipo de movimiento *"
              icon="swap-horizontal-outline"
              value={workwearMovementLabel(movementType)}
              onPress={() => setMovementPickerVisible(true)}
            />
            <Choice
              label="Tipo de dotación *"
              icon="shirt-outline"
              value={selectedWorkwear?.name ?? "Selecciona dotación"}
              onPress={() => setWorkwearPickerVisible(true)}
            />
            {(movementType === "DEVOLUCION" || movementType === "BAJA") && (
              <Notice
                icon="information-circle-outline"
                text={`Saldo pendiente para ${selectedWorkwear?.name ?? "este tipo"}: ${pendingQuantity}`}
              />
            )}
            {movementType === "ENTREGA" && <Notice icon="cube-outline" text={stockLoading ? "Consultando inventario..." : stockError || `Disponibles en bodega para ${selectedWorkwear?.name ?? "este tipo"}: ${availableQuantity}`} tone={stockError ? "error" : undefined} />}
            <Choice
              label="Fecha *"
              icon="calendar-outline"
              value={movementDate}
              onPress={() => setCalendarVisible(true)}
            />
            <Label text="Cantidad *" />
            <Input
              icon="layers-outline"
              value={quantity}
              onChangeText={(value) => setQuantity(value.replace(/[^0-9]/g, ""))}
              keyboardType="number-pad"
              placeholder="Cantidad"
            />
            <Label text="Observación *" />
            <TextInput
              value={observations}
              onChangeText={setObservations}
              multiline
              style={[styles.textArea, styles.workwearTextArea]}
              placeholder="Describe la entrega, devolución o baja"
              placeholderTextColor="#929BAD"
            />
            <View style={styles.actionRow}>
              <Pressable style={styles.secondaryButton} onPress={onClose} disabled={saving}>
                <Ionicons name="close" size={19} color={C.navy} />
                <Text style={styles.secondaryButtonText}>Cancelar</Text>
              </Pressable>
              <Pressable style={[styles.primaryButton, styles.flex, saving && styles.buttonDisabled]} onPress={saveMovement} disabled={saving}>
                {saving ? <ActivityIndicator color={C.white} /> : <Ionicons name="save-outline" size={19} color={C.white} />}
                <Text style={styles.primaryButtonText}>Guardar</Text>
              </Pressable>
            </View>
                </ScrollView>
              </View>
            </View>
          </TouchableWithoutFeedback>
        </KeyboardAvoidingView>
      </Modal>
      <DropdownModal
        visible={movementPickerVisible}
        title="Tipo de movimiento"
        options={workwearMovementOptions.filter((option) => option.type !== "DEVOLUCION" || roleCode === "COORDINATOR")}
        selectedId={selectedMovementId}
        onClose={() => setMovementPickerVisible(false)}
        onSelect={(id) => {
          setMovementType(workwearMovementOptions.find((option) => option.id === id)?.type ?? "ENTREGA");
          setMovementPickerVisible(false);
        }}
      />
      <DropdownModal
        visible={workwearPickerVisible}
        title="Tipo de dotación"
        options={workwearTypes}
        selectedId={workwearTypeId}
        onClose={() => setWorkwearPickerVisible(false)}
        onSelect={(id) => {
          setWorkwearTypeId(id);
          setWorkwearPickerVisible(false);
        }}
      />
      <CalendarModal
        visible={calendarVisible}
        title="Fecha del movimiento"
        selectedDate={movementDate}
        onClose={() => setCalendarVisible(false)}
        onSelect={(date) => {
          setMovementDate(date);
          setCalendarVisible(false);
        }}
      />
    </>
  );
}

const ContractorDocumentsSection = forwardRef<
  ContractorDocumentsSectionHandle,
  {
    contractorId: number;
    onOpen: (document: ContractorDocument) => void;
    uploadEnabled?: boolean;
    documentTypes?: ContractorDocumentTypeOption[];
  }
>(function ContractorDocumentsSection({
  contractorId,
  onOpen,
  uploadEnabled = false,
  documentTypes = [],
}, ref) {
  const [documents, setDocuments] = useState<ContractorDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [uploadVisible, setUploadVisible] = useState(false);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setDocuments(await loadContractorDocuments(contractorId));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, [contractorId]);

  useEffect(() => {
    void loadDocuments();
  }, [loadDocuments]);

  useImperativeHandle(ref, () => ({
    replaceDocuments(nextDocuments) {
      setError("");
      setDocuments(nextDocuments);
      setLoading(false);
    },
  }), []);

  return (
    <View style={styles.documentsSection}>
      <View style={styles.historyHeader}>
        <SectionTitle title="Documentos" action={`${documents.length} archivos`} />
        {uploadEnabled && (
          <Pressable style={styles.smallActionButton} onPress={() => setUploadVisible(true)}>
            <Ionicons name="cloud-upload-outline" size={16} color={C.navy} />
            <Text style={styles.smallActionText}>Subir documento</Text>
          </Pressable>
        )}
      </View>
      {loading ? (
        <ActivityIndicator color={C.navy} />
      ) : error ? (
        <View style={styles.documentError}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable style={styles.retryLink} onPress={loadDocuments}>
            <Ionicons name="refresh" size={16} color={C.navy} />
            <Text style={styles.link}>Reintentar</Text>
          </Pressable>
        </View>
      ) : documents.length === 0 ? (
        <EmptyState icon="document-outline" text="No hay documentos disponibles." />
      ) : (
        documents.map((document) => (
          <Pressable
            key={document.id}
            style={styles.documentRow}
            onPress={() => onOpen(document)}
          >
            <View style={styles.pdfIcon}>
              <Ionicons name="document-text" size={23} color={C.orange} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.cardTitle}>{document.typeName}</Text>
              <Text style={styles.cardMeta} numberOfLines={1}>
                {document.originalName}
              </Text>
              <Text style={styles.caption}>
                Actualizado {formatDate(document.updatedAt)}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={C.muted} />
          </Pressable>
        ))
      )}
      <ContractorDocumentUploadModal
        visible={uploadVisible}
        contractorId={contractorId}
        documentTypes={documentTypes}
        onClose={() => setUploadVisible(false)}
        onUploaded={async () => {
          setUploadVisible(false);
          await loadDocuments();
        }}
      />
    </View>
  );
});

function ContractorActivationCard({
  contractorId,
  onChanged,
}: {
  contractorId: number;
  onChanged: () => void;
}) {
  const [arlPdf, setArlPdf] = useState<ContractorPdfFile | null>(null);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [saving, setSaving] = useState(false);

  const pickArl = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "application/pdf",
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset) return;
      if ((asset.size ?? 0) > 1_048_576) {
        Alert.alert("PDF demasiado grande", "El Certificado ARL debe pesar máximo 1 MB.");
        return;
      }
      const isPdf = asset.mimeType === "application/pdf" || asset.name.toLowerCase().endsWith(".pdf");
      if (!isPdf) {
        Alert.alert("Formato no válido", "Adjunta únicamente documentos PDF.");
        return;
      }
      setArlPdf({
        uri: asset.uri,
        name: asset.name,
        mimeType: asset.mimeType,
        size: asset.size,
      });
    } catch (cause) {
      Alert.alert("No fue posible adjuntar", errorMessage(cause));
    }
  };

  const pickArlFromGallery = async () => {
    setPreparing(true);
    try {
      const file = await pickGalleryPdf("certificado-arl-foto.pdf");
      if (file) setArlPdf(file);
    } catch (cause) {
      showPdfError(cause);
    } finally {
      setPreparing(false);
    }
  };

  const save = async () => {
    if (!arlPdf) {
      Alert.alert("Adjunta el ARL", "El Certificado ARL en PDF es obligatorio para activar el contrato.");
      return;
    }
    setSaving(true);
    try {
      await uploadContractorActivationDocument(contractorId, "CERTIFICADO_ARL", arlPdf);
      Alert.alert("Contrato activado", "El contratista ya quedó disponible para operaciones.");
      await onChanged();
    } catch (cause) {
      Alert.alert("No fue posible activar", errorMessage(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.activationCard}>
      <View style={styles.row}>
        <Ionicons name="shield-checkmark-outline" size={22} color={C.orange} />
        <View style={styles.flex}>
          <Text style={styles.cardTitle}>Activación pendiente</Text>
          <Text style={styles.caption}>Adjunta el Certificado ARL en PDF para pasar el contrato a ACTIVO.</Text>
        </View>
      </View>
      <Pressable style={styles.uploadCard} onPress={() => setSourceOpen(true)}>
        <View style={styles.pdfIcon}>
          <Ionicons name="document-attach-outline" size={23} color={C.orange} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.cardTitle}>Certificado ARL</Text>
          <Text style={styles.cardMeta}>
            {preparing ? "Generando PDF..." : arlPdf ? arlPdf.name : "Cargar PDF o elegir foto de Galería"}
          </Text>
        </View>
        <Ionicons name="cloud-upload-outline" size={20} color={C.navy} />
      </Pressable>
      <PrimaryButton label={saving ? "Activando..." : "Guardar ARL y activar"} icon="checkmark-circle-outline" disabled={saving || preparing} onPress={save} />
      <PdfGallerySourceModal
        visible={sourceOpen}
        title="Adjuntar certificado ARL"
        onClose={() => setSourceOpen(false)}
        onPickPdf={() => void pickArl()}
        onPickGallery={() => void pickArlFromGallery()}
      />
    </View>
  );
}

function ContractorDocumentUploadModal({
  visible,
  contractorId,
  documentTypes,
  onClose,
  onUploaded,
}: {
  visible: boolean;
  contractorId: number;
  documentTypes: ContractorDocumentTypeOption[];
  onClose: () => void;
  onUploaded: () => void | Promise<void>;
}) {
  const [documentTypeCode, setDocumentTypeCode] = useState("");
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<ContractorPdfFile | null>(null);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setDocumentTypeCode(documentTypes[0]?.code ?? "");
      setSelectedFile(null);
      setSourceOpen(false);
      setPreparing(false);
      setSaving(false);
    }
  }, [documentTypes, visible]);

  const selectedType = documentTypes.find((type) => type.code === documentTypeCode) ?? null;

  const pickDocument = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "application/pdf",
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset) return;
      if ((asset.size ?? 0) > 1_048_576) {
        Alert.alert("PDF demasiado grande", "El documento debe pesar máximo 1 MB.");
        return;
      }
      const isPdf = asset.mimeType === "application/pdf" || asset.name.toLowerCase().endsWith(".pdf");
      if (!isPdf) {
        Alert.alert("Formato no válido", "Adjunta únicamente documentos PDF.");
        return;
      }
      setSelectedFile({
        uri: asset.uri,
        name: asset.name,
        mimeType: asset.mimeType,
        size: asset.size,
      });
    } catch (cause) {
      Alert.alert("No fue posible adjuntar", errorMessage(cause));
    }
  };

  const pickDocumentFromGallery = async () => {
    if (!selectedType) return;
    setPreparing(true);
    try {
      const name = `${selectedType.code.toLowerCase().replace(/_/g, "-")}-foto.pdf`;
      const file = await pickGalleryPdf(name);
      if (file) setSelectedFile(file);
    } catch (cause) {
      showPdfError(cause);
    } finally {
      setPreparing(false);
    }
  };

  const save = async () => {
    if (!selectedType) {
      Alert.alert("Selecciona el tipo", "Debes seleccionar el tipo de documento.");
      return;
    }
    if (!selectedFile) {
      Alert.alert("Adjunta el PDF", "Debes adjuntar un documento PDF para guardar.");
      return;
    }
    setSaving(true);
    try {
      await uploadContractorDocument(contractorId, selectedType.code, selectedFile);
      Alert.alert("Documento guardado", "Se guardó el nuevo documento y se mostrará como el último de su tipo.");
      await onUploaded();
    } catch (cause) {
      Alert.alert("No fue posible guardar", errorMessage(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal visible={visible && !selectorOpen && !sourceOpen} transparent animationType="fade" onRequestClose={onClose}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.between}>
              <View style={styles.flex}>
                <Text style={styles.formTitle}>Subir documento</Text>
                <Text style={styles.caption}>El histórico se conserva; se mostrará el último documento por tipo.</Text>
              </View>
              <Pressable style={styles.iconButton} onPress={onClose}>
                <Ionicons name="close" size={20} color={C.ink} />
              </Pressable>
            </View>
            <Choice
              label="Tipo de documento *"
              value={selectedType?.name ?? "Selecciona tipo"}
              icon="document-text-outline"
              disabled={documentTypes.length === 0}
              onPress={() => setSelectorOpen(true)}
            />
            <Pressable style={styles.uploadCard} onPress={() => setSourceOpen(true)}>
              <View style={styles.pdfIcon}>
                <Ionicons name="document-attach-outline" size={23} color={C.orange} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.cardTitle}>Documento en PDF</Text>
                <Text style={styles.cardMeta}>{preparing ? "Generando PDF..." : selectedFile ? selectedFile.name : "Cargar PDF o elegir foto de Galería"}</Text>
              </View>
              <Ionicons name="cloud-upload-outline" size={20} color={C.navy} />
            </Pressable>
            <View style={styles.actionRow}>
              <SecondaryButton label="Cancelar" icon="close-outline" onPress={onClose} />
              <PrimaryButton
                label={saving ? "Guardando..." : "Guardar"}
                icon="save-outline"
                disabled={saving || preparing}
                onPress={save}
              />
            </View>
          </View>
        </View>
      </Modal>
      <PdfGallerySourceModal
        visible={visible && sourceOpen}
        title="Adjuntar documento"
        onClose={() => setSourceOpen(false)}
        onPickPdf={() => void pickDocument()}
        onPickGallery={() => void pickDocumentFromGallery()}
      />
      <DropdownModal
        visible={selectorOpen}
        title="Tipo de documento"
        options={documentTypes}
        selectedId={selectedType?.id ?? 0}
        onClose={() => setSelectorOpen(false)}
        onSelect={(id) => {
          setDocumentTypeCode(documentTypes.find((type) => type.id === id)?.code ?? "");
          setSelectorOpen(false);
        }}
      />
    </>
  );
}

function ChangeContractorContractModal({
  visible,
  contractor,
  contractTypes,
  onClose,
  onSaved,
}: {
  visible: boolean;
  contractor: Contractor;
  contractTypes: AppData["contractTypes"];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [currentEndDate, setCurrentEndDate] = useState(todayIso());
  const [newStartDate, setNewStartDate] = useState("");
  const [newTypeId, setNewTypeId] = useState(0);
  const [calendar, setCalendar] = useState<"end" | "start" | null>(null);
  const [typeOpen, setTypeOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const options = contractTypes.filter((type) => type.id !== contractor.contractTypeId);
  const selectedType = options.find((type) => type.id === newTypeId);

  useEffect(() => {
    if (!visible) return;
    const today = todayIso();
    setCurrentEndDate(today);
    setNewStartDate(dateToIso(addDays(isoToDate(today), 1)));
    setNewTypeId(0);
  }, [visible, contractor.id]);

  const save = () => {
    const today = todayIso();
    if (!contractor.contractStartDate || currentEndDate < contractor.contractStartDate ||
      currentEndDate > today || newStartDate < today || newStartDate <= currentEndDate ||
      !selectedType) {
      showMessage("Revisa las fechas", "El fin debe estar entre el inicio actual y hoy. El nuevo contrato debe iniciar desde hoy, después del fin anterior, con otro tipo.");
      return;
    }
    confirmAction(
      "Confirmar cambio de contrato",
      `${contractor.fullName}: ${contractor.contractTypeName} hasta el ${formatDate(currentEndDate)}. Nuevo contrato ${selectedType.name} desde el ${formatDate(newStartDate)}. ¿Guardar este cambio?`,
      "Guardar cambio",
      () => {
        void (async () => {
          setSaving(true);
          try {
            await changeContractorContract({
              contractorId: contractor.id,
              currentEndDate,
              newStartDate,
              newContractTypeId: newTypeId,
            });
            await onSaved();
            showMessage("Contrato actualizado", "Se guardó el nuevo tipo de contrato.");
          } catch (cause) {
            showMessage("No fue posible cambiar el contrato", errorMessage(cause));
          } finally {
            setSaving(false);
          }
        })();
      },
    );
  };

  return (
    <>
      <Modal visible={visible && !calendar && !typeOpen} transparent animationType="fade" onRequestClose={onClose}>
        <View style={styles.modalBackdrop}>
          <View style={styles.terminationCard}>
            <ScrollView contentContainerStyle={styles.terminationContent} keyboardShouldPersistTaps="handled">
              <View style={styles.between}>
                <Text style={styles.formTitle}>Cambiar contrato</Text>
                <Pressable style={styles.iconButton} onPress={onClose}>
                  <Ionicons name="close" size={20} color={C.ink} />
                </Pressable>
              </View>
              <InfoCard title="Contrato actual" rows={[
                ["Tipo", contractor.contractTypeName],
                ["Inicio", contractor.contractStartDate ? formatDate(contractor.contractStartDate) : "Sin registrar"],
              ]} />
              <Choice label="Fin del contrato actual *" value={formatDate(currentEndDate)} icon="calendar-outline" onPress={() => setCalendar("end")} />
              <Choice label="Inicio del nuevo contrato *" value={newStartDate ? formatDate(newStartDate) : "Selecciona una fecha"} icon="calendar-outline" onPress={() => setCalendar("start")} />
              <Choice label="Nuevo tipo de contrato *" value={selectedType?.name ?? "Selecciona un tipo distinto"} icon="document-text-outline" onPress={() => setTypeOpen(true)} />
              <View style={styles.terminationActions}>
                <View style={styles.flex}><SecondaryButton label="Cancelar" icon="close-outline" onPress={onClose} /></View>
                <View style={styles.flex}><PrimaryButton label={saving ? "Guardando..." : "Confirmar cambio"} icon="checkmark-outline" disabled={saving} onPress={save} /></View>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
      <CalendarModal
        visible={calendar === "end"}
        selectedDate={currentEndDate}
        title="Fin del contrato actual"
        minimumDate={contractor.contractStartDate ?? undefined}
        maximumDate={todayIso()}
        onClose={() => setCalendar(null)}
        onSelect={(date) => { setCurrentEndDate(date); setCalendar(null); }}
      />
      <CalendarModal
        visible={calendar === "start"}
        selectedDate={newStartDate || null}
        title="Inicio del nuevo contrato"
        minimumDate={todayIso()}
        onClose={() => setCalendar(null)}
        onSelect={(date) => { setNewStartDate(date); setCalendar(null); }}
      />
      <DropdownModal
        visible={typeOpen}
        title="Nuevo tipo de contrato"
        options={options}
        selectedId={newTypeId}
        onClose={() => setTypeOpen(false)}
        onSelect={(id) => { setNewTypeId(id); setTypeOpen(false); }}
      />
    </>
  );
}

function TerminateContractorModal({
  visible,
  contractor,
  context,
  reasons,
  onClose,
  onTerminated,
}: {
  visible: boolean;
  contractor: Contractor;
  context: UserContext;
  reasons: AppData["terminationReasons"];
  onClose: () => void;
  onTerminated: () => Promise<void>;
}) {
  const [terminationDate, setTerminationDate] = useState(todayIso());
  const [reasonId, setReasonId] = useState(0);
  const [observations, setObservations] = useState("");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [reasonOpen, setReasonOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [workwearSummary, setWorkwearSummary] = useState<WorkwearSummary[]>([]);
  const [workwearLoading, setWorkwearLoading] = useState(false);
  const [workwearError, setWorkwearError] = useState("");
  const [workwearChoice, setWorkwearChoice] = useState<"PENDIENTE" | "ENTREGO" | "BAJA" | null>(null);
  const [choiceOpen, setChoiceOpen] = useState(false);
  const [coordinators, setCoordinators] = useState<Awaited<ReturnType<typeof loadWorkwearCoordinators>>>([]);
  const [coordinatorId, setCoordinatorId] = useState("");
  const [coordinatorOpen, setCoordinatorOpen] = useState(false);
  const showBaseModal = visible && !calendarOpen && !reasonOpen && !choiceOpen && !coordinatorOpen;

  useEffect(() => {
    if (visible) {
      setTerminationDate(todayIso());
      setReasonId(0);
      setObservations("");
      setWorkwearChoice(null);
      setCoordinatorId("");
      setWorkwearLoading(true);
      setWorkwearError("");
      void Promise.all([loadContractorWorkwearSummary(contractor.id), context.roleCode === "DIRECTOR" ? loadWorkwearCoordinators() : Promise.resolve([])])
        .then(([summary, activeCoordinators]) => { setWorkwearSummary(summary); setCoordinators(activeCoordinators); })
        .catch((cause) => setWorkwearError(errorMessage(cause)))
        .finally(() => setWorkwearLoading(false));
    }
  }, [visible, contractor.id, context.roleCode]);

  const selectedReason = reasons.find((reason) => reason.id === reasonId);
  const outstandingWorkwear = workwearSummary.filter((item) => item.pendingQuantity > 0);
  const choiceOptions = [
    { id: 0, name: "Ninguna opción" },
    { id: 1, name: "Pendiente Entrega Dotación" },
    { id: 2, name: "Entregó dotación" },
    { id: 3, name: "Dar de baja" },
  ];
  const selectedChoiceId = workwearChoice === "PENDIENTE" ? 1 : workwearChoice === "ENTREGO" ? 2 : workwearChoice === "BAJA" ? 3 : 0;

  const executeTermination = async () => {
    setSaving(true);
    try {
      const result = await terminateContractor({
        contractorId: contractor.id,
        terminationDate,
        reasonId,
        observations,
        workwearChoice: outstandingWorkwear.length ? workwearChoice : null,
        coordinatorId: workwearChoice === "ENTREGO" ? (context.roleCode === "COORDINATOR" ? context.id : coordinatorId) : null,
      });
      showMessage(
        "Contratista desvinculado",
        result.emailSent
          ? `El contrato quedó INACTIVO y se notificó a ${result.recipients} ${result.recipients === 1 ? "Director" : "Directores"}.`
          : `El contrato quedó INACTIVO, pero no fue posible enviar la notificación: ${result.notificationError || "error desconocido"}`,
      );
      await onTerminated();
    } catch (cause) {
      showMessage("No fue posible desvincular", errorMessage(cause));
    } finally {
      setSaving(false);
    }
  };

  const confirmTermination = async () => {
    if (workwearLoading || workwearError) {
      showMessage("Consulta de dotación pendiente", workwearError || "Espera a que se cargue el saldo de dotación.");
      return;
    }
    if (outstandingWorkwear.length && workwearChoice === "ENTREGO" && context.roleCode === "DIRECTOR" && !coordinatorId) {
      showMessage("Selecciona un coordinador", "Indica quién recibió la dotación del contratista.");
      return;
    }
    if (!terminationDate || !reasonId || !observations.trim()) {
      showMessage("Completa la desvinculación", "La fecha, la causa y la observación son obligatorias.");
      return;
    }

    confirmAction(
      "Confirmar desvinculación",
      `¿Deseas desvincular a ${contractor.fullName} y cancelar su contrato actual?`,
      "Desvincular",
      () => void executeTermination(),
    );
  };

  return (
    <>
      <Modal visible={showBaseModal} transparent animationType="fade" onRequestClose={onClose}>
        <View style={styles.modalBackdrop}>
          <View style={styles.terminationCard}>
            <ScrollView
              contentContainerStyle={styles.terminationContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.between}>
                <View style={styles.flex}>
                  <Text style={styles.formTitle}>Desvincular contratista</Text>
                  <Text style={styles.terminationName}>{contractor.fullName}</Text>
                </View>
                <Pressable style={styles.iconButton} onPress={onClose}>
                  <Ionicons name="close" size={20} color={C.ink} />
                </Pressable>
              </View>
              <Choice
                label="Fecha de desvinculación *"
                value={terminationDate}
                icon="calendar-outline"
                onPress={() => setCalendarOpen(true)}
              />
              <Choice
                label="Causa de desvinculación *"
                value={selectedReason?.name ?? "Selecciona una causa"}
                icon="list-outline"
                disabled={reasons.length === 0}
                onPress={() => setReasonOpen(true)}
              />
              <Label text="Observación *" />
              <TextInput
                value={observations}
                onChangeText={setObservations}
                multiline
                placeholder="Describe la causa de la desvinculación"
                placeholderTextColor="#929BAD"
                style={[styles.textArea, styles.terminationTextArea]}
              />
              {workwearLoading ? <ActivityIndicator color={C.navy} /> : workwearError ? <Notice icon="alert-circle-outline" text={workwearError} tone="error" /> : outstandingWorkwear.length > 0 && <View style={styles.formCard}>
                <Text style={styles.formTitle}>Dotación con el contratista</Text>
                {outstandingWorkwear.map((item) => <Text key={item.workwearTypeId} style={styles.cardMeta}>{item.workwearTypeName}: {item.pendingQuantity}</Text>)}
                <Choice label="Resultado de dotación" icon="shirt-outline" value={choiceOptions[selectedChoiceId].name} onPress={() => setChoiceOpen(true)} />
                {workwearChoice === "ENTREGO" && context.roleCode === "DIRECTOR" && <Choice label="Coordinador que recibió" icon="person-outline" value={coordinators.find((item) => item.id === coordinatorId)?.fullName ?? "Selecciona coordinador"} onPress={() => setCoordinatorOpen(true)} />}
                {workwearChoice === "ENTREGO" && <Notice icon="information-circle-outline" text="La dotación quedará con el coordinador hasta que el Director confirme el ingreso a bodega." />}
              </View>}
              <View style={styles.terminationActions}>
                <View style={styles.flex}>
                  <SecondaryButton label="Cancelar" icon="close-outline" onPress={onClose} />
                </View>
                <View style={styles.flex}>
                  <PrimaryButton
                    label={saving ? "Desvinculando..." : "Confirmar"}
                    icon="person-remove-outline"
                    disabled={saving || workwearLoading || Boolean(workwearError)}
                    onPress={confirmTermination}
                  />
                </View>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
      <CalendarModal
        visible={calendarOpen}
        selectedDate={terminationDate}
        title="Fecha de desvinculación"
        subtitle="Selecciona la fecha de finalización del contrato."
        onClose={() => setCalendarOpen(false)}
        onSelect={(date) => {
          setTerminationDate(date);
          setCalendarOpen(false);
        }}
      />
      <DropdownModal
        visible={reasonOpen}
        title="Causa de desvinculación"
        options={reasons}
        selectedId={reasonId}
        onClose={() => setReasonOpen(false)}
        onSelect={(id) => {
          setReasonId(id);
          setReasonOpen(false);
        }}
      />
      <DropdownModal visible={choiceOpen} title="Resultado de dotación" options={choiceOptions} selectedId={selectedChoiceId} onClose={() => setChoiceOpen(false)} onSelect={(id) => { setWorkwearChoice(id === 1 ? "PENDIENTE" : id === 2 ? "ENTREGO" : id === 3 ? "BAJA" : null); setChoiceOpen(false); }} />
      <DropdownModal visible={coordinatorOpen} title="Coordinador que recibió" options={coordinators.map((item, id) => ({ id, name: item.fullName }))} selectedId={coordinators.findIndex((item) => item.id === coordinatorId)} onClose={() => setCoordinatorOpen(false)} onSelect={(id) => { setCoordinatorId(coordinators[id]?.id ?? ""); setCoordinatorOpen(false); }} />
    </>
  );
}

const activationDocumentOptions: { typeCode: ContractorActivationDocumentType; title: string }[] = [
  { typeCode: "CERTIFICADO_ARL", title: "Certificado ARL" },
  { typeCode: "ANTECEDENTES_POLICIA", title: "Antecedentes Policía" },
  { typeCode: "ANTECEDENTES_PROCURADURIA", title: "Antecedentes Procuraduría" },
];

const ContractorActivationDocumentsCard = forwardRef<
  ContractorActivationDocumentsCardHandle,
  {
    contractor: Contractor;
    contractTypes: AppData["contractTypes"];
    onChanged: () => void;
  }
>(function ContractorActivationDocumentsCard({
  contractor,
  contractTypes,
  onChanged,
}, ref) {
  const [selectedFiles, setSelectedFiles] = useState<Partial<Record<ContractorActivationDocumentType, ContractorPdfFile>>>({});
  const [sourceItem, setSourceItem] = useState<(typeof activationDocumentOptions)[number] | null>(null);
  const [preparingType, setPreparingType] = useState<ContractorActivationDocumentType | null>(null);
  const [existingCodes, setExistingCodes] = useState<ContractorActivationDocumentType[]>([]);
  const [contractTypeId, setContractTypeId] = useState(contractor.contractTypeId ?? contractTypes[0]?.id ?? 0);
  const [contractTypePickerVisible, setContractTypePickerVisible] = useState(false);
  const [loadingDocuments, setLoadingDocuments] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activationProgress, setActivationProgress] = useState(0);
  const [activationStepLabel, setActivationStepLabel] = useState("");
  const selectedContractType = contractTypes.find((type) => type.id === contractTypeId);
  const contractTypeChanged = Boolean(contractTypeId && contractTypeId !== contractor.contractTypeId);

  const refreshDocuments = useCallback(async () => {
    setLoadingDocuments(true);
    try {
      const documents = await loadContractorActivationDocuments(contractor.id);
      setExistingCodes(
        activationDocumentOptions
          .map((item) => item.typeCode)
          .filter((code) => documents.some((document) => document.typeCode === code)),
      );
    } catch (cause) {
      showMessage("No fue posible cargar documentos", errorMessage(cause));
    } finally {
      setLoadingDocuments(false);
    }
  }, [contractor.id]);

  useEffect(() => {
    refreshDocuments();
  }, [refreshDocuments]);

  useEffect(() => {
    setContractTypeId(contractor.contractTypeId ?? contractTypes[0]?.id ?? 0);
  }, [contractTypes, contractor.contractTypeId, contractor.id]);

  useImperativeHandle(ref, () => ({
    replaceDocuments(_documents) {
      void refreshDocuments();
    },
  }), [refreshDocuments]);

  const pickDocument = async (typeCode: ContractorActivationDocumentType, title: string) => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "application/pdf",
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset) return;
      if ((asset.size ?? 0) > 1_048_576) {
        Alert.alert("PDF demasiado grande", `${title} debe pesar máximo 1 MB.`);
        return;
      }
      const isPdf = asset.mimeType === "application/pdf" || asset.name.toLowerCase().endsWith(".pdf");
      if (!isPdf) {
        Alert.alert("Formato no válido", "Adjunta únicamente documentos PDF.");
        return;
      }
      setSelectedFiles((current) => ({
        ...current,
        [typeCode]: {
          uri: asset.uri,
          name: asset.name,
          mimeType: asset.mimeType,
          size: asset.size,
        },
      }));
    } catch (cause) {
      Alert.alert("No fue posible adjuntar", errorMessage(cause));
    }
  };

  const pickDocumentFromGallery = async (typeCode: ContractorActivationDocumentType) => {
    setPreparingType(typeCode);
    try {
      const name = `${typeCode.toLowerCase().replace(/_/g, "-")}-foto.pdf`;
      const file = await pickGalleryPdf(name);
      if (file) setSelectedFiles((current) => ({ ...current, [typeCode]: file }));
    } catch (cause) {
      showPdfError(cause);
    } finally {
      setPreparingType(null);
    }
  };

  const save = async () => {
    const pendingUploads = activationDocumentOptions.filter((item) => selectedFiles[item.typeCode]);
    const updateProgress = (progress: number, label: string) => {
      setActivationProgress(progress);
      setActivationStepLabel(label);
    };
    if (!contractTypeId) {
      showMessage("Selecciona el tipo", "Debes seleccionar el tipo de contrato del contratista.");
      return;
    }
    if (pendingUploads.length === 0 && !contractTypeChanged) {
      showMessage("Sin cambios", "Selecciona un tipo de contrato diferente o adjunta al menos un documento en PDF.");
      return;
    }
    setSaving(true);
    updateProgress(0, "Validando información");
    try {
      if (contractTypeChanged) {
        updateProgress(15, "Guardando tipo de contrato");
        await selectContractorContractType(contractor.id, contractTypeId);
      }
      if (pendingUploads.length > 0) updateProgress(35, "Subiendo documentos");
      for (const [index, item] of pendingUploads.entries()) {
        const file = selectedFiles[item.typeCode];
        if (file) {
          await uploadContractorActivationDocument(contractor.id, item.typeCode, file);
          const uploadProgress = 35 + Math.round(((index + 1) / pendingUploads.length) * 25);
          updateProgress(uploadProgress, `Subiendo documentos (${index + 1}/${pendingUploads.length})`);
        }
      }
      setSelectedFiles({});
      updateProgress(60, "Verificando documentos requeridos");
      await activatePendingContractorIfReady(contractor.id);
      const [documents, currentStatus] = await Promise.all([
        loadContractorActivationDocuments(contractor.id),
        loadContractorCurrentStatus(contractor.id),
      ]);
      const completed = activationDocumentOptions.every((item) =>
        documents.some((document) => document.typeCode === item.typeCode),
      );
      const activated = currentStatus === "ACTIVO";
      if (completed && !activated) {
        throw new Error("Los documentos quedaron guardados, pero el contrato no cambió a ACTIVO. Intenta nuevamente.");
      }
      let onboardingMessage = "";
      if (activated) {
        try {
          updateProgress(80, "Enviando correo de onboarding");
          const email = await sendContractorOnboardingEmail(contractor.id);
          onboardingMessage = email
            ? ` Se envió el formulario de datos a ${email}.`
            : " Se envió el formulario de datos al correo registrado.";
        } catch (cause) {
          onboardingMessage = ` No fue posible enviar el formulario por correo: ${errorMessage(cause)}`;
        }
      }
      setExistingCodes(
        activationDocumentOptions
          .map((item) => item.typeCode)
          .filter((code) => documents.some((document) => document.typeCode === code)),
      );
      updateProgress(100, "Proceso completado");
      showMessage(
        activated ? "Contrato activado" : "Documentos guardados",
        activated
          ? `El contratista ya quedó disponible para operaciones.${onboardingMessage}`
          : pendingUploads.length === 0
            ? "Tipo de contrato guardado. Aún faltan documentos para activar."
            : "Tipo de contrato y documentos guardados. Aún faltan documentos para activar.",
      );
      await onChanged();
      setTimeout(() => {
        setActivationProgress(0);
        setActivationStepLabel("");
      }, 650);
    } catch (cause) {
      setActivationProgress(0);
      setActivationStepLabel("");
      showMessage("No fue posible guardar", errorMessage(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
    <View style={styles.activationCard}>
      <View style={styles.row}>
        <Ionicons name="shield-checkmark-outline" size={22} color={C.orange} />
        <View style={styles.flex}>
          <Text style={styles.cardTitle}>Activación pendiente</Text>
          <Text style={styles.caption}>El contratista se activará solo cuando estén los tres documentos.</Text>
        </View>
      </View>
      <Choice
        label="Tipo de contrato *"
        value={selectedContractType?.name ?? "Selecciona tipo de contrato"}
        icon="briefcase-outline"
        disabled={contractTypes.length === 0}
        onPress={() => setContractTypePickerVisible(true)}
      />
      {loadingDocuments ? (
        <ActivityIndicator color={C.navy} />
      ) : (
        activationDocumentOptions.map((item) => {
          const selectedFile = selectedFiles[item.typeCode];
          const saved = existingCodes.includes(item.typeCode);
          return (
            <Pressable
              key={item.typeCode}
              style={styles.uploadCard}
              onPress={() => setSourceItem(item)}
            >
              <View style={styles.pdfIcon}>
                <Ionicons
                  name={saved ? "checkmark-circle-outline" : "document-attach-outline"}
                  size={23}
                  color={saved ? C.green : C.orange}
                />
              </View>
              <View style={styles.flex}>
                <Text style={styles.cardTitle}>{item.title}</Text>
                <Text style={styles.cardMeta}>
                  {preparingType === item.typeCode
                    ? "Generando PDF..."
                    : selectedFile ? selectedFile.name : saved ? "Guardado. Puedes adjuntar otro PDF o foto." : "Cargar PDF o elegir foto de Galería"}
                </Text>
              </View>
              <Ionicons name="cloud-upload-outline" size={20} color={C.navy} />
            </Pressable>
          );
        })
      )}
      <PrimaryButton
        label={saving ? `${activationStepLabel || "Guardando"}... ${activationProgress}%` : "Guardar activación"}
        icon="checkmark-circle-outline"
        disabled={saving || preparingType !== null || loadingDocuments || contractTypes.length === 0}
        onPress={save}
      />
      {saving && (
        <View style={styles.activationProgressWrap}>
          <View style={[styles.activationProgressFill, { width: `${activationProgress}%` }]} />
        </View>
      )}
    </View>
    <PdfGallerySourceModal
      visible={sourceItem !== null}
      title={sourceItem ? `Adjuntar ${sourceItem.title}` : "Adjuntar documento"}
      onClose={() => setSourceItem(null)}
      onPickPdf={() => sourceItem && void pickDocument(sourceItem.typeCode, sourceItem.title)}
      onPickGallery={() => sourceItem && void pickDocumentFromGallery(sourceItem.typeCode)}
    />
    <DropdownModal
      visible={contractTypePickerVisible}
      title="Tipo de contrato"
      options={contractTypes}
      selectedId={contractTypeId}
      onClose={() => setContractTypePickerVisible(false)}
      onSelect={(id) => {
        setContractTypeId(id);
        setContractTypePickerVisible(false);
      }}
    />
    </>
  );
});

function DocumentPreview({ document }: { document: ContractorDocument }) {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadSignedUrl = useCallback(async () => {
    setLoading(true);
    setError("");
    setUrl("");
    try {
      setUrl(await createContractorDocumentSignedUrl(document));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, [document]);

  useEffect(() => {
    void loadSignedUrl();
  }, [loadSignedUrl]);

  return (
    <View style={styles.documentPreview}>
      <View style={styles.documentPreviewHeader}>
        <View style={styles.pdfIcon}>
          <Ionicons name="document-text" size={23} color={C.orange} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.cardTitle}>{document.typeName}</Text>
          <Text style={styles.caption} numberOfLines={1}>
            {document.originalName}
          </Text>
        </View>
      </View>
      {loading ? (
        <View style={styles.documentPreviewState}>
          <ActivityIndicator size="large" color={C.navy} />
          <Text style={styles.subtitle}>Preparando vista previa segura...</Text>
        </View>
      ) : error ? (
        <View style={styles.documentPreviewState}>
          <Ionicons name="alert-circle-outline" size={42} color={C.red} />
          <Text style={styles.errorTitle}>No pudimos abrir el documento</Text>
          <Text style={styles.subtitle}>{error}</Text>
          <View style={styles.previewRetryButton}>
            <PrimaryButton label="Reintentar" icon="refresh" onPress={loadSignedUrl} />
          </View>
        </View>
      ) : (
        <PdfViewer
          uri={url}
          onError={(message) => {
            setUrl("");
            setError(message);
          }}
        />
      )}
    </View>
  );
}

function HistoryDetail({ history }: { history: ContractorHistory }) {
  return (
    <Page>
      <View style={styles.heroCard}>
        <Text style={styles.eyebrow}>TURNO REGISTRADO</Text>
        <Text style={styles.detailTitle}>{history.clientName}</Text>
        <Text style={styles.subtitle}>{history.areaName} ⋅ {history.shiftName} ⋅ {formatDate(history.operationDate)}</Text>
        <View style={styles.summaryRow}>
          <MiniStat label="Asistencia" value={history.attendanceStatus ?? "Sin dato"} />
          <MiniStat label="Extras" value={`${history.extraHours} h`} />
        </View>
      </View>
      <SectionTitle title="Observaciones" />
      <Notice icon="chatbubble-ellipses-outline" text={history.observations || "Sin observaciones."} />
    </Page>
  );
}

function ClientHistoryDetail({ history }: { history: ContractorHistory }) {
  return (
    <Page>
      <View style={styles.heroCard}>
        <Text style={styles.eyebrow}>TURNO REGISTRADO</Text>
        <Text style={styles.detailTitle}>{history.areaName}</Text>
        <Text style={styles.subtitle}>{history.shiftName} ⋅ {formatDate(history.operationDate)}</Text>
        <View style={styles.summaryRow}>
          <MiniStat label="Asistencia" value={history.attendanceStatus ?? "Sin dato"} />
          <MiniStat label="Extras" value={`${history.extraHours} h`} />
        </View>
      </View>
    </Page>
  );
}

type DirectorReportTab = "operation" | "contractors" | "client" | "payroll" | "receivables";

const directorReportTabs: { id: DirectorReportTab; title: string; icon: IconName }[] = [
  { id: "operation", title: "Operación", icon: "briefcase-outline" },
  { id: "contractors", title: "Contratistas", icon: "people-outline" },
  { id: "client", title: "Cliente", icon: "business-outline" },
  { id: "payroll", title: "Nómina", icon: "wallet-outline" },
  { id: "receivables", title: "Cartera", icon: "receipt-outline" },
];

function DirectorReports({ context, data }: { context: UserContext; data: AppData }) {
  const today = todayIso();
  const [startDate, setStartDate] = useState(monthStartIso(today));
  const [endDate, setEndDate] = useState(today);
  const [clientId, setClientId] = useState(0);
  const [contractorId, setContractorId] = useState(0);
  const [openFilter, setOpenFilter] = useState<"startDate" | "endDate" | "client" | "contractor" | null>(null);
  const [activeTab, setActiveTab] = useState<DirectorReportTab>("operation");
  const [report, setReport] = useState<DirectorReportsSummary | null>(null);
  const [previousReport, setPreviousReport] = useState<DirectorReportsSummary | null>(null);
  const [contractorOptions, setContractorOptions] = useState<DirectorReportsSummary["contractorOptions"]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const clientOptions = data.clients;
  const selectedClientName =
    clientId === 0
      ? "Todas las empresas"
      : clientOptions.find((client) => client.id === clientId)?.name ?? "Todas las empresas";
  const selectedContractorName =
    contractorId === 0
      ? "Todos los contratistas"
      : contractorOptions.find((contractor) => contractor.id === contractorId)?.name ?? "Todos los contratistas";

  const refreshReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const previousRange = previousInclusiveDateRange(startDate, endDate);
      const [reportResult, previousReportResult, optionsResult] = await Promise.all([
        loadDirectorReports({
          startDate,
          endDate,
          clientId: clientId || null,
          contractorId: contractorId || null,
        }),
        loadDirectorReports({
          startDate: previousRange.startDate,
          endDate: previousRange.endDate,
          clientId: clientId || null,
          contractorId: contractorId || null,
        }),
        loadDirectorReports({
          startDate,
          endDate,
          clientId: clientId || null,
          contractorId: null,
        }),
      ]);
      setReport(reportResult);
      setPreviousReport(previousReportResult);
      setContractorOptions(optionsResult.contractorOptions);
    } catch (cause) {
      setError(errorMessage(cause));
      setReport(null);
      setPreviousReport(null);
      setContractorOptions([]);
    } finally {
      setLoading(false);
    }
  }, [clientId, contractorId, endDate, startDate]);

  useEffect(() => {
    refreshReports();
  }, [refreshReports]);

  const hasData = report
    ? report.saleTotal > 0 ||
      report.costTotal > 0 ||
      report.contractorsWorked > 0 ||
      report.operationsClosed > 0 ||
      report.operationsPending > 0 ||
      report.workedShifts > 0 ||
      report.dischargeOperations > 0 ||
      report.dischargedUnits > 0 ||
      report.extraHours > 0
    : false;

  const selectStartDate = (date: string) => {
    if (date > endDate) {
      Alert.alert("Rango no válido", "La fecha inicial no puede ser posterior a la fecha final.");
      return;
    }
    setStartDate(date);
    setContractorId(0);
    setOpenFilter(null);
  };

  const selectEndDate = (date: string) => {
    if (date < startDate) {
      Alert.alert("Rango no válido", "La fecha final no puede ser anterior a la fecha inicial.");
      return;
    }
    setEndDate(date);
    setContractorId(0);
    setOpenFilter(null);
  };

  return (
    <Page>
      <View>
        <Text style={styles.eyebrow}>INFORMES</Text>
        <Text style={styles.greeting}>Panel gerencial</Text>
        <Text style={styles.subtitle}>Operación, contratistas, clientes y nómina con datos de operaciones cerradas.</Text>
      </View>
      <FormCard title="Filtros">
        <View style={styles.reportFilterGrid}>
          <View style={styles.reportFilterField}>
            <Choice label={activeTab === "receivables" ? "Fecha inicial (cobertura)" : "Fecha inicial"} value={formatDate(startDate)} icon="calendar-outline" onPress={() => setOpenFilter("startDate")} />
          </View>
          <View style={styles.reportFilterField}>
            <Choice label={activeTab === "receivables" ? "Fecha final (cobertura)" : "Fecha final"} value={formatDate(endDate)} icon="calendar-outline" onPress={() => setOpenFilter("endDate")} />
          </View>
          <View style={styles.reportFilterField}>
            <Choice label="Empresa" value={selectedClientName} icon="business-outline" onPress={() => setOpenFilter("client")} />
          </View>
          {activeTab !== "receivables" && <View style={styles.reportFilterField}>
            <Choice
              label="Contratista"
              value={selectedContractorName}
              icon="person-outline"
              disabled={contractorOptions.length === 0}
              onPress={() => setOpenFilter("contractor")}
            />
          </View>}
        </View>
      </FormCard>
      <View style={styles.adminRateTabs}>
        {directorReportTabs.map((tab) => (
          <AdminRateTab
            key={tab.id}
            label={tab.title}
            icon={tab.icon}
            selected={activeTab === tab.id}
            onPress={() => setActiveTab(tab.id)}
          />
        ))}
      </View>
      {activeTab === "receivables" ? (
        <>
          <DirectorReceivablesPanel clientId={clientId || null} areaId={null} compact />
          <DirectorStatementCoverage startDate={startDate} endDate={endDate}
            clientId={clientId || null} areaId={null} operationType={null} compact />
        </>
      ) : loading ? (
        <View style={styles.centerCard}><ActivityIndicator color={C.navy} /></View>
      ) : error ? (
        <Notice icon="cloud-offline-outline" tone="error" text={error} />
      ) : !report || !previousReport ? (
        <EmptyState icon="bar-chart-outline" text="No hay informes para los filtros seleccionados." />
      ) : !hasData ? (
        <>
          {activeTab === "client" && <ReceivablesSnapshot clientId={clientId || null} areaId={null} compact />}
          <EmptyState icon="bar-chart-outline" text="No hay operaciones para los filtros seleccionados." />
        </>
      ) : (
        <DirectorReportTabContent
          report={report}
          previousReport={previousReport}
          tab={activeTab}
          startDate={startDate}
          endDate={endDate}
          clientId={clientId || null}
        />
      )}
      <CalendarModal
        visible={openFilter === "startDate"}
        selectedDate={startDate}
        title="Seleccionar fecha inicial"
        subtitle="Elige el primer día que quieres incluir en el informe."
        onClose={() => setOpenFilter(null)}
        onSelect={selectStartDate}
      />
      <CalendarModal
        visible={openFilter === "endDate"}
        selectedDate={endDate}
        title="Seleccionar fecha final"
        subtitle="Elige el último día que quieres incluir en el informe."
        onClose={() => setOpenFilter(null)}
        onSelect={selectEndDate}
      />
      <DropdownModal
        visible={openFilter === "client"}
        title="Seleccionar empresa"
        options={[{ id: 0, name: "Todas las empresas" }, ...clientOptions]}
        selectedId={clientId}
        onClose={() => setOpenFilter(null)}
        onSelect={(id) => {
          setClientId(id);
          setContractorId(0);
          setOpenFilter(null);
        }}
      />
      <DropdownModal
        visible={openFilter === "contractor"}
        title="Seleccionar contratista"
        options={[
          { id: 0, name: "Todos los contratistas" },
          ...contractorOptions.map((contractor) => ({
            id: contractor.id,
            name: contractor.name,
            detail: contractor.document,
          })),
        ]}
        selectedId={contractorId}
        searchable
        searchPlaceholder="Buscar por nombre o documento"
        onClose={() => setOpenFilter(null)}
        onSelect={(id) => {
          setContractorId(id);
          setOpenFilter(null);
        }}
      />
    </Page>
  );
}

function DirectorReportTabContent({
  report,
  previousReport,
  tab,
  startDate,
  endDate,
  clientId,
}: {
  report: DirectorReportsSummary;
  previousReport: DirectorReportsSummary;
  tab: DirectorReportTab;
  startDate: string;
  endDate: string;
  clientId: number | null;
}) {
  const { width } = useWindowDimensions();
  const previousRange = previousInclusiveDateRange(startDate, endDate);
  const metricColumns = width >= 840 ? 3 : width >= 350 ? 2 : 1;
  const metricCardWidth: number | `${number}%` = metricColumns === 3 ? "31.8%" : metricColumns === 2 ? "48.4%" : "100%";
  const trendLabel = report.trendGranularity === "DAY" ? "día" : report.trendGranularity === "WEEK" ? "semana" : "mes";
  const metric = (
    title: string,
    value: string,
    icon: IconName,
    color: string,
    currentValue: number,
    previousValue: number,
    series?: number[],
    percentagePoints = false,
  ) => (
    <DirectorReportMetricCard
      key={title}
      title={title}
      value={value}
      icon={icon}
      color={color}
      delta={percentagePoints ? currentValue - previousValue : reportPercentChange(currentValue, previousValue)}
      deltaUnit={percentagePoints ? "pp" : "%"}
      series={series}
      width={metricCardWidth}
    />
  );
  const periodSummary = (
    <View style={styles.reportPeriodSummary}>
      <View style={styles.reportPeriodIcon}>
        <Ionicons name="calendar-outline" size={19} color={C.navy} />
      </View>
      <View style={styles.flex}>
        <Text style={styles.reportPeriodTitle}>Período actual: {formatDateRange(startDate, endDate)}</Text>
        <Text style={styles.reportPeriodComparison}>
          Comparado con {formatDateRange(previousRange.startDate, previousRange.endDate)}
        </Text>
      </View>
    </View>
  );
  if (tab === "operation") {
    return (
      <>
        {periodSummary}
        <View style={styles.reportMetricGrid}>
          {metric("Operaciones cerradas", String(report.operationsClosed), "checkmark-circle-outline", C.green, report.operationsClosed, previousReport.operationsClosed, report.trendSeries.map((item) => item.closedOperations ?? 0))}
          {metric("Pendientes", String(report.operationsPending), "alert-circle-outline", C.orange, report.operationsPending, previousReport.operationsPending)}
          {metric("Turnos trabajados", formatNumber(report.workedShifts), "time-outline", C.navy, report.workedShifts, previousReport.workedShifts, report.trendSeries.map((item) => item.workedShifts ?? 0))}
          {metric("Descargues", String(report.dischargeOperations), "cube-outline", "#6D55D9", report.dischargeOperations, previousReport.dischargeOperations, report.trendSeries.map((item) => item.dischargeOperations ?? 0))}
          {metric("Unidades descargadas", formatNumber(report.dischargedUnits), "layers-outline", "#6D55D9", report.dischargedUnits, previousReport.dischargedUnits, report.trendSeries.map((item) => item.dischargedUnits ?? 0))}
          {metric("Cobertura", `${formatNumber(report.coveragePercent)}%`, "analytics-outline", C.green, report.coveragePercent, previousReport.coveragePercent, undefined, true)}
        </View>
        <View style={styles.reportGrid}>
          <View style={styles.reportGridItem}>
            <ReportBarChart
              title={`Operaciones cerradas por ${trendLabel}`}
              data={report.trendSeries}
              getValue={(item) => item.closedOperations ?? 0}
              valueLabel={(value) => String(Math.round(value))}
            />
          </View>
          <View style={styles.reportGridItem}>
            <ReportLineChart
              title="Tendencia de turnos trabajados"
              data={report.trendSeries}
              getValue={(item) => item.workedShifts ?? 0}
            />
          </View>
          <View style={styles.reportGridItem}>
            <ReportBarChart
              title={`Unidades descargadas por ${trendLabel}`}
              data={report.trendSeries}
              getValue={(item) => item.dischargedUnits ?? 0}
              valueLabel={formatNumber}
            />
          </View>
        </View>
        <Notice icon="bulb-outline" text={`Cobertura calculada con personal trabajado frente a planeado entre ${formatDate(startDate)} y ${formatDate(endDate)}.`} />
      </>
    );
  }

  if (tab === "contractors") {
    const average = report.contractorsWorked > 0 ? report.workedShifts / report.contractorsWorked : 0;
    const previousAverage = previousReport.contractorsWorked > 0 ? previousReport.workedShifts / previousReport.contractorsWorked : 0;
    return (
      <>
        {periodSummary}
        <View style={styles.reportMetricGrid}>
          {metric("Contratistas trabajaron", String(report.contractorsWorked), "people-outline", C.navy, report.contractorsWorked, previousReport.contractorsWorked, report.trendSeries.map((item) => item.contractors ?? 0))}
          {metric("Promedio turnos", formatNumber(average), "speedometer-outline", C.green, average, previousAverage)}
          {metric("Horas extra", `${formatNumber(report.extraHours)} h`, "time-outline", C.orange, report.extraHours, previousReport.extraHours, report.trendSeries.map((item) => item.extraHours ?? 0))}
          {metric("Ausencias", String(report.absences), "close-circle-outline", C.red, report.absences, previousReport.absences)}
        </View>
        <View style={styles.reportGrid}>
          <View style={styles.reportGridItem}>
            <ReportBarChart
              title={`Auxiliares por ${trendLabel}`}
              data={report.trendSeries}
              getValue={(item) => item.contractors ?? 0}
              valueLabel={(value) => String(Math.round(value))}
            />
          </View>
          <View style={styles.reportGridItem}>
            <ReportRankingList
              title="Top contratistas por turnos"
              rows={report.contractorRanking}
              metric={(item) => formatNumber(item.workedShifts ?? 0)}
              metricLabel="Turnos"
              secondary={(item) => `${formatNumber(item.extraHours ?? 0)} h extra ⋅ ${item.absences ?? 0} ausencias`}
              limit={5}
            />
          </View>
        </View>
      </>
    );
  }

  if (tab === "client") {
    const averageSale = report.clientsCount > 0 ? report.saleTotal / report.clientsCount : 0;
    const previousAverageSale = previousReport.clientsCount > 0 ? previousReport.saleTotal / previousReport.clientsCount : 0;
    return (
      <>
        {periodSummary}
        <View style={styles.reportMetricGrid}>
          {metric("Venta total", formatCurrency(report.saleTotal), "cash-outline", C.navy, report.saleTotal, previousReport.saleTotal, report.trendSeries.map((item) => item.saleTotal ?? 0))}
          {metric("Costos", formatCurrency(report.costTotal), "receipt-outline", "#287C9E", report.costTotal, previousReport.costTotal)}
          {metric("Clientes", String(report.clientsCount), "business-outline", C.orange, report.clientsCount, previousReport.clientsCount)}
          {metric("Promedio por cliente", formatCurrency(averageSale), "trending-up-outline", C.green, averageSale, previousAverageSale)}
        </View>
        <ReceivablesSnapshot clientId={clientId} areaId={null} compact />
        <View style={styles.reportGrid}>
          <View style={styles.reportGridItem}>
            <ReportBarChart
              title="Ventas por cliente"
              data={report.clientRanking}
              getValue={(item) => item.saleTotal ?? 0}
              valueLabel={formatShortCurrency}
            />
          </View>
          <View style={styles.reportGridItem}>
            <ReportBarChart
              title={`Ventas por ${trendLabel}`}
              data={report.trendSeries}
              getValue={(item) => item.saleTotal ?? 0}
              valueLabel={formatShortCurrency}
            />
          </View>
          <View style={styles.reportGridItem}>
            <ReportRankingList
              title="Ranking de clientes"
              rows={report.clientRanking}
              metric={(item) => formatCurrency(item.saleTotal ?? 0)}
              metricLabel="Venta"
              secondary={(item) => `${item.contractors ?? 0} auxiliares ⋅ ${formatNumber(item.workedShifts ?? 0)} turnos`}
              limit={5}
            />
          </View>
        </View>
      </>
    );
  }

  const averagePayroll = report.payrollContractors > 0 ? report.payrollTotal / report.payrollContractors : 0;
  const previousAveragePayroll = previousReport.payrollContractors > 0 ? previousReport.payrollTotal / previousReport.payrollContractors : 0;
  const hasPayroll = report.payrollTotal > 0 || report.payrollByClient.length > 0 || report.payrollByContractor.length > 0;
  return (
    <>
      {periodSummary}
      <View style={styles.reportMetricGrid}>
        {metric("Total nómina", formatCurrency(report.payrollTotal), "wallet-outline", C.navy, report.payrollTotal, previousReport.payrollTotal)}
        {metric("Contratistas con pago", String(report.payrollContractors), "people-outline", C.orange, report.payrollContractors, previousReport.payrollContractors)}
        {metric("Promedio por contratista", formatCurrency(averagePayroll), "calculator-outline", C.green, averagePayroll, previousAveragePayroll)}
      </View>
      {!hasPayroll ? (
        <EmptyState icon="wallet-outline" text="No hay conceptos de costo categorizados como NOMINA para este periodo." />
      ) : (
        <View style={styles.reportGrid}>
          <View style={styles.reportGridItem}>
            <ReportBarChart
              title="Nómina por cliente"
              data={report.payrollByClient}
              getValue={(item) => item.payrollTotal ?? 0}
              valueLabel={formatShortCurrency}
            />
          </View>
          <View style={styles.reportGridItem}>
            <ReportRankingList
              title="Nómina por contratista"
              rows={report.payrollByContractor}
              metric={(item) => formatCurrency(item.payrollTotal ?? 0)}
              metricLabel="Nómina"
              secondary={(item) => `${item.clientName || "Sin cliente"} ⋅ ${formatNumber(item.workedShifts ?? 0)} turnos`}
              limit={5}
            />
          </View>
        </View>
      )}
    </>
  );
}

function reportPercentChange(current: number, previous: number) {
  if (previous === 0) return current === 0 ? 0 : null;
  return ((current - previous) * 100) / Math.abs(previous);
}

function DirectorReportMetricCard({
  title,
  value,
  icon,
  color,
  delta,
  deltaUnit,
  series,
  width,
}: {
  title: string;
  value: string;
  icon: IconName;
  color: string;
  delta: number | null;
  deltaUnit: "pp" | "%";
  series?: number[];
  width: number | `${number}%`;
}) {
  const positive = delta !== null && delta >= 0;
  const directionColor = delta === null ? C.muted : positive ? C.green : C.red;
  return (
    <View
      accessible
      accessibilityLabel={delta === null ? `${title}: ${value}. Sin base de comparación.` : `${title}: ${value}. ${formatNumber(Math.abs(delta))} ${deltaUnit === "pp" ? "puntos porcentuales" : "por ciento"} ${positive ? "más" : "menos"} que el período anterior.`}
      style={[styles.reportMetricCard, { width }]}
    >
      <View style={styles.reportMetricHeader}>
        <View style={[styles.reportMetricIcon, { backgroundColor: `${color}18` }]}>
          <Ionicons name={icon} size={21} color={color} />
        </View>
        <Text style={styles.reportMetricTitle} numberOfLines={2}>{title}</Text>
      </View>
      <Text style={styles.reportMetricValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.62} selectable>
        {value}
      </Text>
      <View style={styles.reportMetricDeltaRow}>
        {delta !== null && <Ionicons name={positive ? "arrow-up" : "arrow-down"} size={14} color={directionColor} />}
        <Text style={[styles.reportMetricDelta, { color: directionColor }]}>{delta === null ? "Sin base de comparación" : `${formatNumber(Math.abs(delta))}${deltaUnit}`}</Text>
      </View>
      <Text style={styles.reportMetricDeltaCaption}>vs. período anterior</Text>
      {series && series.length > 0 ? <DirectorReportSparkline values={series} color={color} /> : <View style={styles.reportMetricChartSpacer} />}
    </View>
  );
}

function DirectorReportSparkline({ values, color }: { values: number[]; color: string }) {
  const sampledValues = sampleChartItems(values, 14);
  const chartWidth = 160;
  const chartHeight = 34;
  const max = Math.max(...sampledValues, 1);
  const min = Math.min(...sampledValues, 0);
  const span = max - min || 1;
  const points = sampledValues
    .map((value, index) => {
      const x = (index * chartWidth) / Math.max(sampledValues.length - 1, 1);
      const y = chartHeight - 3 - ((value - min) / span) * (chartHeight - 6);
      return `${x},${y}`;
    })
    .join(" ");
  return (
    <Svg width="100%" height={chartHeight} viewBox={`0 0 ${chartWidth} ${chartHeight}`} accessibilityElementsHidden>
      <Polyline points={points} fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function ReportBarChart<T>({
  title,
  data,
  getValue,
  getLabel,
  valueLabel = formatShortNumber,
}: {
  title: string;
  data: T[];
  getValue: (item: T) => number;
  getLabel?: (item: T) => string;
  valueLabel?: (value: number) => string;
}) {
  const items = sampleChartItems(data, Platform.OS === "web" ? 12 : 7);
  const values = items.map(getValue);
  const max = Math.max(...values, 1);
  const width = 360;
  const height = 210;
  const chartTop = 24;
  const chartHeight = 132;
  const gap = 8;
  const barWidth = items.length > 0 ? Math.max(12, (width - 34 - gap * (items.length - 1)) / items.length) : 26;
  return (
    <View style={styles.chartCard}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {items.length === 0 ? (
        <EmptyState icon="bar-chart-outline" text="No hay datos para graficar." />
      ) : (
        <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
          <Line x1={18} y1={chartTop + chartHeight} x2={width - 10} y2={chartTop + chartHeight} stroke="#E6EAF2" strokeWidth={1} />
          {items.map((item, index) => {
            const value = Math.max(0, getValue(item));
            const barHeight = Math.max(4, (value / max) * chartHeight);
            const x = 18 + index * (barWidth + gap);
            const y = chartTop + chartHeight - barHeight;
            const rawLabel = getLabel?.(item) ?? (item as any).label ?? (item as any).name ?? "";
            const label = rawLabel.length > 10 ? `${rawLabel.slice(0, 9)}…` : rawLabel;
            return (
              <React.Fragment key={`${rawLabel}-${index}`}>
                <Rect x={x} y={y} width={barWidth} height={barHeight} rx={6} fill={C.red} />
                <SvgText x={x + barWidth / 2} y={Math.max(12, y - 6)} fill={C.red} fontSize="9" fontWeight="700" textAnchor="middle">
                  {valueLabel(value)}
                </SvgText>
                <SvgText x={x + barWidth / 2} y={chartTop + chartHeight + 18} fill={C.muted} fontSize="8" textAnchor="middle">
                  {label}
                </SvgText>
              </React.Fragment>
            );
          })}
        </Svg>
      )}
    </View>
  );
}

function ReportLineChart({
  title,
  data,
  getValue,
}: {
  title: string;
  data: DirectorReportSeries[];
  getValue: (item: DirectorReportSeries) => number;
}) {
  const items = sampleChartItems(data, 14);
  const values = items.map(getValue);
  const max = Math.max(...values, 1);
  const width = 360;
  const height = 210;
  const top = 26;
  const chartHeight = 126;
  const step = items.length > 1 ? (width - 40) / (items.length - 1) : 0;
  const points = items
    .map((item, index) => {
      const x = 20 + index * step;
      const y = top + chartHeight - (Math.max(0, getValue(item)) / max) * chartHeight;
      return `${x},${y}`;
    })
    .join(" ");
  return (
    <View style={styles.chartCard}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {items.length === 0 ? (
        <EmptyState icon="analytics-outline" text="No hay tendencia para este periodo." />
      ) : (
        <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
          <Line x1={18} y1={top + chartHeight} x2={width - 14} y2={top + chartHeight} stroke="#E6EAF2" strokeWidth={1} />
          <Polyline points={points} fill="none" stroke={C.navy} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
          {items.map((item, index) => {
            const x = 20 + index * step;
            const y = top + chartHeight - (Math.max(0, getValue(item)) / max) * chartHeight;
            return <Rect key={`${item.label}-${index}`} x={x - 3} y={y - 3} width={6} height={6} rx={3} fill={C.orange} />;
          })}
          <SvgText x={20} y={top + chartHeight + 20} fill={C.muted} fontSize="8">
            {items[0]?.label}
          </SvgText>
          <SvgText x={width - 14} y={top + chartHeight + 20} fill={C.muted} fontSize="8" textAnchor="end">
            {items[items.length - 1]?.label}
          </SvgText>
        </Svg>
      )}
    </View>
  );
}

function sampleChartItems<T>(items: T[], limit: number): T[] {
  if (items.length <= limit) return items;
  return Array.from({ length: limit }, (_, index) => {
    const sourceIndex = Math.round((index * (items.length - 1)) / (limit - 1));
    return items[sourceIndex];
  });
}

function ReportRankingList({
  title,
  rows,
  metric,
  metricLabel,
  secondary,
  limit,
}: {
  title: string;
  rows: DirectorReportRankingItem[];
  metric: (item: DirectorReportRankingItem) => string;
  metricLabel: string;
  secondary: (item: DirectorReportRankingItem) => string;
  limit: number;
}) {
  const visibleRows = rows.slice(0, limit);
  return (
    <FormCard title={title}>
      {visibleRows.length === 0 ? (
        <EmptyState icon="list-outline" text="No hay datos para esta lista." />
      ) : (
        visibleRows.map((item, index) => (
          <View key={`${item.id}-${index}`} style={styles.reportRankingRow}>
            <View style={styles.reportRankingIndex}>
              <Text style={styles.reportRankingIndexText}>{index + 1}</Text>
            </View>
            <View style={styles.flex}>
              <Text style={styles.personName}>{item.name}</Text>
              <Text style={styles.cardMeta}>{secondary(item)}</Text>
            </View>
            <View style={styles.reportRankingMetric}>
              <Text style={styles.extra}>{metric(item)}</Text>
              <Text style={styles.caption}>{metricLabel}</Text>
            </View>
          </View>
        ))
      )}
    </FormCard>
  );
}

function Statistics({ context, data }: { context: UserContext; data: AppData }) {
  if (context.role === "Director") {
    if (Platform.OS === "web") return <DirectorWebDashboard />;
    return <DirectorReports context={context} data={data} />;
  }

  const today = todayIso();
  const fixedClientId = context.role === "Cliente" ? context.clients[0]?.id ?? 0 : 0;
  const [startDate, setStartDate] = useState(monthStartIso(today));
  const [endDate, setEndDate] = useState(today);
  const [clientId, setClientId] = useState(fixedClientId);
  const [contractorId, setContractorId] = useState(0);
  const [openFilter, setOpenFilter] = useState<"startDate" | "endDate" | "client" | "contractor" | null>(null);
  const [summary, setSummary] = useState<StatisticsSummary | null>(null);
  const [contractorOptions, setContractorOptions] = useState<StatisticsSummary["contractorOptions"]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const clientOptions = context.clients;
  const selectedClientName =
    clientId === 0
      ? "Todas las empresas"
      : clientOptions.find((client) => client.id === clientId)?.name ?? "Todas las empresas";
  const selectedContractorName =
    contractorId === 0
      ? "Todos los contratistas"
      : contractorOptions.find((contractor) => contractor.id === contractorId)?.name ?? "Todos los contratistas";

  const refreshStatistics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [summaryResult, optionsResult] = await Promise.all([
        loadStatisticsSummary({
          startDate,
          endDate,
          clientId: clientId || null,
          contractorId: contractorId || null,
        }),
        loadStatisticsSummary({
          startDate,
          endDate,
          clientId: clientId || null,
          contractorId: null,
        }),
      ]);
      setSummary(summaryResult);
      setContractorOptions(optionsResult.contractorOptions);
    } catch (cause) {
      setError(errorMessage(cause));
      setSummary(null);
      setContractorOptions([]);
    } finally {
      setLoading(false);
    }
  }, [clientId, contractorId, endDate, startDate]);

  useEffect(() => {
    refreshStatistics();
  }, [refreshStatistics]);

  const hasData = summary
    ? summary.saleTotal > 0 ||
      summary.costTotal > 0 ||
      summary.contractorsWorked > 0 ||
      summary.activeContractors > 0 ||
      summary.assignedOperations > 0 ||
      summary.workedShifts > 0 ||
      summary.dischargeOperations > 0 ||
      summary.dischargedUnits > 0 ||
      summary.extraHours > 0
    : false;

  const selectStartDate = (date: string) => {
    if (date > endDate) {
      Alert.alert("Rango no válido", "La fecha inicial no puede ser posterior a la fecha final.");
      return;
    }
    setStartDate(date);
    setContractorId(0);
    setOpenFilter(null);
  };

  const selectEndDate = (date: string) => {
    if (date < startDate) {
      Alert.alert("Rango no válido", "La fecha final no puede ser anterior a la fecha inicial.");
      return;
    }
    setEndDate(date);
    setContractorId(0);
    setOpenFilter(null);
  };

  return (
    <Page>
      <View>
        <Text style={styles.eyebrow}>INFORMES</Text>
        <Text style={styles.greeting}>
          Resultados operativos
        </Text>
        <Text style={styles.subtitle}>
          Operaciones, turnos, extras y contratistas visibles según tu perfil.
        </Text>
      </View>
      <FormCard title="Filtros">
        <Choice
          label="Fecha inicial"
          value={formatDate(startDate)}
          icon="calendar-outline"
          onPress={() => setOpenFilter("startDate")}
        />
        <Choice
          label="Fecha final"
          value={formatDate(endDate)}
          icon="calendar-outline"
          onPress={() => setOpenFilter("endDate")}
        />
        {context.role !== "Cliente" && (
          <Choice
            label="Empresa"
            value={selectedClientName}
            icon="business-outline"
            onPress={() => setOpenFilter("client")}
          />
        )}
        <Choice
          label="Contratista"
          value={selectedContractorName}
          icon="person-outline"
          disabled={contractorOptions.length === 0}
          onPress={() => setOpenFilter("contractor")}
        />
      </FormCard>
      {loading ? (
        <View style={styles.centerCard}><ActivityIndicator color={C.navy} /></View>
      ) : error ? (
        <Notice icon="cloud-offline-outline" tone="error" text={error} />
      ) : !summary || !hasData ? (
        <EmptyState icon="bar-chart-outline" text="No hay estadísticas para los filtros seleccionados." />
      ) : (
        <>
          <View style={styles.statsGrid}>
            <Stat value={String(summary.contractorsWorked)} label="Contratistas" icon="people" />
            <Stat value={String(summary.assignedOperations)} label="Operaciones" icon="briefcase-outline" />
            <Stat value={String(summary.workedShifts)} label="Turnos trabajados" icon="checkmark-circle-outline" />
            <Stat value={String(summary.dischargeOperations)} label="Descargues" icon="cube-outline" />
            <Stat value={formatNumber(summary.dischargedUnits)} label="Unidades descargadas" icon="layers-outline" />
            <Stat value={`${summary.extraHours} h`} label="Horas extra" icon="time-outline" />
            {context.role === "Coordinador" && (
              <Stat value={String(summary.activeContractors)} label="Contratistas activos" icon="shield-checkmark-outline" />
            )}
          </View>
          <Notice
            icon="bulb-outline"
            text={`Las métricas corresponden a operaciones visibles entre ${formatDate(startDate)} y ${formatDate(endDate)}.`}
          />
        </>
      )}
      <CalendarModal
        visible={openFilter === "startDate"}
        selectedDate={startDate}
        title="Seleccionar fecha inicial"
        subtitle="Elige el primer día que quieres incluir en el informe."
        onClose={() => setOpenFilter(null)}
        onSelect={selectStartDate}
      />
      <CalendarModal
        visible={openFilter === "endDate"}
        selectedDate={endDate}
        title="Seleccionar fecha final"
        subtitle="Elige el último día que quieres incluir en el informe."
        onClose={() => setOpenFilter(null)}
        onSelect={selectEndDate}
      />
      <DropdownModal
        visible={openFilter === "client"}
        title="Seleccionar empresa"
        options={[{ id: 0, name: "Todas las empresas" }, ...clientOptions]}
        selectedId={clientId}
        onClose={() => setOpenFilter(null)}
        onSelect={(id) => {
          setClientId(id);
          setContractorId(0);
          setOpenFilter(null);
        }}
      />
      <DropdownModal
        visible={openFilter === "contractor"}
        title="Seleccionar contratista"
        options={[
          { id: 0, name: "Todos los contratistas" },
          ...contractorOptions.map((contractor) => ({
            id: contractor.id,
            name: contractor.name,
            detail: contractor.document,
          })),
        ]}
        selectedId={contractorId}
        searchable
        searchPlaceholder="Buscar por nombre o documento"
        onClose={() => setOpenFilter(null)}
        onSelect={(id) => {
          setContractorId(id);
          setOpenFilter(null);
        }}
      />
    </Page>
  );
}

type AdminModule =
  | "statement-settings"
  | "dashboard"
  | "users"
  | "contractors"
  | "contracts"
  | "catalogs"
  | "rates"
  | "payroll"
  | "costs"
  | "rules"
  | "workwear";

const adminModules: { id: AdminModule; title: string; icon: IconName; mobile?: boolean }[] = [
  { id: "statement-settings", title: "Configuración de actas", icon: "receipt-outline" },
  { id: "dashboard", title: "Dashboard", icon: "grid-outline" },
  { id: "users", title: "Usuarios", icon: "people-outline", mobile: true },
  { id: "contractors", title: "Contratistas", icon: "id-card-outline", mobile: true },
  { id: "contracts", title: "Contratos", icon: "document-text-outline" },
  { id: "catalogs", title: "Clientes / Áreas / Turnos", icon: "business-outline", mobile: true },
  { id: "rates", title: "Tarifas", icon: "cash-outline" },
  { id: "payroll", title: "Nómina", icon: "wallet-outline" },
  { id: "costs", title: "Conceptos de costos", icon: "receipt-outline" },
  { id: "rules", title: "Reglas de costos", icon: "calculator-outline" },
  { id: "workwear", title: "Dotación", icon: "shirt-outline", mobile: true },
];

function AdminMobileHome({
  data,
  onNavigate,
}: {
  data: AppData;
  onNavigate: (screen: Screen) => void;
}) {
  return (
    <Page>
      <View>
        <Text style={styles.eyebrow}>ADMINISTRACIÓN</Text>
        <Text style={styles.greeting}>Acciones rápidas</Text>
        <Text style={styles.subtitle}>La administración pesada estará disponible en el portal web.</Text>
      </View>
      <View style={styles.statsGrid}>
        <Stat value={String(data.users.length)} label="Usuarios" icon="people-outline" />
        <Stat value={String(data.contractors.length)} label="Contratistas" icon="id-card-outline" />
        <Stat value={String(data.clients.length)} label="Clientes activos" icon="business-outline" />
        <Stat value={String(data.shifts.length)} label="Turnos activos" icon="time-outline" />
      </View>
      <AdminMobileAction title="Usuarios" text="Activar, desactivar, roles y clientes." icon="people-outline" onPress={() => onNavigate("users")} />
      <AdminMobileAction title="Contratistas" text="Consulta y edición básica de datos." icon="id-card-outline" onPress={() => onNavigate("admin-contractors")} />
      <AdminMobileAction title="Catálogos" text="Activación rápida de clientes, áreas, turnos y dotación." icon="albums-outline" onPress={() => onNavigate("admin-catalogs")} />
      <Notice icon="desktop-outline" text="Para tarifas, costos, reglas y edición contractual completa usa el portal web administrativo." />
    </Page>
  );
}

function AdminMobileAction({ title, text, icon, onPress }: { title: string; text: string; icon: IconName; onPress: () => void }) {
  return (
    <Pressable style={styles.card} onPress={onPress}>
      <View style={styles.cardTop}>
        <View style={styles.statIcon}><Ionicons name={icon} size={21} color={C.navy} /></View>
        <View style={styles.flex}>
          <Text style={styles.cardTitle}>{title}</Text>
          <Text style={styles.subtitle}>{text}</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={C.muted} />
      </View>
    </Pressable>
  );
}

function AdminContractorsMobile({ contractors, onRefresh }: { contractors: Contractor[]; onRefresh: () => void }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Contractor | null>(null);
  const visible = contractors.filter((contractor) =>
    `${contractor.fullName} ${contractor.document}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <Page onRefresh={onRefresh}>
      <View>
        <Text style={styles.eyebrow}>ADMIN RÁPIDO</Text>
        <Text style={styles.greeting}>Contratistas</Text>
        <Text style={styles.subtitle}>Edición básica desde móvil. Usa web para contratos e históricos.</Text>
      </View>
      <Input icon="search-outline" value={query} onChangeText={setQuery} placeholder="Buscar por nombre o documento" />
      {visible.map((contractor) => (
        <Pressable key={contractor.id} style={styles.card} onPress={() => setSelected(contractor)}>
          <View style={styles.cardTop}>
            <Initials name={contractor.fullName} />
            <View style={styles.flex}>
              <Text style={styles.cardTitle}>{contractor.fullName}</Text>
              <Text style={styles.caption}>CC {contractor.document}</Text>
              <Text style={styles.cardMeta}>{contractor.contractStatus} ⋅ {contractor.contractTypeName}</Text>
            </View>
            <Ionicons name="create-outline" size={20} color={C.navy} />
          </View>
        </Pressable>
      ))}
      <AdminContractorEditModal
        contractor={selected}
        onClose={() => setSelected(null)}
        onSaved={async () => {
          setSelected(null);
          await onRefresh();
        }}
      />
    </Page>
  );
}

function AdminCatalogsMobile({ onRefresh }: { onRefresh: () => void }) {
  const [adminData, setAdminData] = useState<AdminData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setAdminData(await loadAdminData());
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const reloadAll = async () => {
    await load();
    await onRefresh();
  };

  return (
    <Page loading={loading} onRefresh={reloadAll}>
      <View>
        <Text style={styles.eyebrow}>ADMIN RÁPIDO</Text>
        <Text style={styles.greeting}>Catálogos</Text>
        <Text style={styles.subtitle}>Activa o inactiva registros usados en nuevas operaciones.</Text>
      </View>
      {error ? <Notice icon="alert-circle-outline" text={error} tone="error" /> : null}
      {!adminData || loading ? <ActivityIndicator color={C.navy} /> : (
        <>
          <AdminToggleSection title="Clientes" rows={adminData.clients.map((item) => ({
            id: item.id,
            title: item.name,
            subtitle: item.documentNumber ?? "Sin documento",
            active: item.isActive,
            onToggle: async (active) => {
              await setAdminClientActive(item.id, active);
              await reloadAll();
            },
          }))} />
          <AdminToggleSection title="Áreas" rows={adminData.areas.map((item) => ({
            id: item.id,
            title: item.name,
            subtitle: item.clientName,
            active: item.isActive,
            onToggle: async (active) => {
              await saveAdminArea({ id: item.id, clientId: item.clientId, name: item.name, isActive: active });
              await reloadAll();
            },
          }))} />
          <AdminToggleSection title="Turnos" rows={adminData.shifts.map((item) => ({
            id: item.id,
            title: item.name,
            subtitle: `${item.clientName} ⋅ ${item.areaName}`,
            active: item.isActive,
            onToggle: async (active) => {
              await saveAdminShift({ id: item.id, areaId: item.areaId, name: item.name, isActive: active });
              await reloadAll();
            },
          }))} />
          <AdminToggleSection title="Dotación" rows={adminData.workwearTypes.map((item) => ({
            id: item.id,
            title: item.name,
            subtitle: item.description ?? "Sin descripción",
            active: item.isActive,
            onToggle: async (active) => {
              await saveAdminWorkwearType({ id: item.id, name: item.name, description: item.description ?? "", isActive: active });
              await reloadAll();
            },
          }))} />
        </>
      )}
    </Page>
  );
}

function AdminToggleSection({
  title,
  rows,
}: {
  title: string;
  rows: { id: number; title: string; subtitle: string; active: boolean; onToggle: (active: boolean) => Promise<void> }[];
}) {
  return (
    <FormCard title={title}>
      {rows.map((row) => (
        <View key={row.id} style={styles.personRowPlain}>
          <View style={styles.flex}>
            <Text style={styles.cardTitle}>{row.title}</Text>
            <Text style={styles.caption}>{row.subtitle}</Text>
          </View>
          <Switch
            value={row.active}
            onValueChange={(active) => {
              row.onToggle(active).catch((cause) => Alert.alert("No fue posible guardar", errorMessage(cause)));
            }}
            trackColor={{ false: "#EDB8B8", true: "#A9D8C4" }}
            thumbColor={row.active ? C.green : C.red}
          />
        </View>
      ))}
    </FormCard>
  );
}

function AdminWebPortal({
  context,
  data,
  loading,
  error,
  onLogout,
  onRefresh,
}: {
  context: UserContext;
  data: AppData;
  loading: boolean;
  error: string;
  onLogout: () => void;
  onRefresh: () => void;
}) {
  const [module, setModule] = useState<AdminModule>("dashboard");
  const [adminData, setAdminData] = useState<AdminData | null>(null);
  const [adminLoading, setAdminLoading] = useState(true);
  const [adminError, setAdminError] = useState("");

  const load = useCallback(async () => {
    setAdminLoading(true);
    setAdminError("");
    try {
      setAdminData(await loadAdminData());
    } catch (cause) {
      setAdminError(errorMessage(cause));
    } finally {
      setAdminLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const refreshAll = async () => {
    await Promise.all([load(), onRefresh()]);
  };

  const content = () => {
    if (error || adminError) return <Notice icon="cloud-offline-outline" tone="error" text={error || adminError} />;
    if (loading || adminLoading || !adminData) return <View style={styles.centerCard}><ActivityIndicator color={C.navy} /></View>;
    if (module === "dashboard") return <AdminDashboard data={data} adminData={adminData} />;
    if (module === "statement-settings") return <StatementAdminSettings />;
    if (module === "users") return <AdminUsersModule currentUserId={context.id} data={data} onChanged={refreshAll} />;
    if (module === "contractors") return <AdminContractorsModule contractors={data.contractors} onChanged={refreshAll} />;
    if (module === "contracts") return <AdminContractsModule adminData={adminData} contractTypes={data.contractTypes} onChanged={refreshAll} />;
    if (module === "catalogs") return <AdminCatalogsModule adminData={adminData} onChanged={refreshAll} />;
    if (module === "rates") return <AdminRatesModule adminData={adminData} onChanged={refreshAll} />;
    if (module === "payroll") return <AdminPayrollModule contractTypes={data.contractTypes} />;
    if (module === "costs") return <AdminCostConceptsModule adminData={adminData} onChanged={refreshAll} />;
    if (module === "rules") return <AdminCostRulesModule adminData={adminData} contractTypes={data.contractTypes} onChanged={refreshAll} />;
    return <AdminWorkwearModule adminData={adminData} onChanged={refreshAll} />;
  };

  return (
    <View style={styles.adminPortal}>
      <View style={styles.adminSidebar}>
        <View style={styles.adminBrand}>
          <Image source={require("../assets/support-icon.png")} style={styles.headerLogo} resizeMode="contain" />
          <View>
            <Text style={styles.headerTitle}>Admin</Text>
            <Text style={styles.caption}>{context.name} {context.lastName}</Text>
          </View>
        </View>
        <ScrollView contentContainerStyle={styles.adminSidebarList}>
          {adminModules.map((item) => {
            const active = module === item.id;
            return (
              <Pressable key={item.id} style={[styles.adminNavItem, active && styles.adminNavItemActive]} onPress={() => setModule(item.id)}>
                <Ionicons name={item.icon} size={18} color={active ? C.white : C.navy} />
                <Text style={[styles.adminNavText, active && styles.adminNavTextActive]}>{item.title}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <SecondaryButton label="Cerrar sesión" icon="log-out-outline" onPress={onLogout} />
      </View>
      <View style={styles.adminMain}>
        <View style={styles.adminTopbar}>
          <View>
            <Text style={styles.eyebrow}>PORTAL ADMINISTRATIVO</Text>
            <Text style={styles.greeting}>{adminModules.find((item) => item.id === module)?.title}</Text>
          </View>
          <Pressable style={styles.smallActionButton} onPress={refreshAll}>
            <Ionicons name="refresh-outline" size={16} color={C.navy} />
            <Text style={styles.smallActionText}>Recargar</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.adminContent}>
          {content()}
        </ScrollView>
      </View>
    </View>
  );
}

function AdminDashboard({ data, adminData }: { data: AppData; adminData: AdminData }) {
  return (
    <>
      <View style={styles.statsGrid}>
        <Stat value={String(data.users.length)} label="Usuarios" icon="people-outline" />
        <Stat value={String(data.contractors.length)} label="Contratistas" icon="id-card-outline" />
        <Stat value={String(adminData.clients.length)} label="Clientes" icon="business-outline" />
        <Stat value={String(adminData.serviceRates.length + adminData.extraHourRates.length + adminData.directExtraHourRates.length)} label="Tarifas" icon="cash-outline" />
        <Stat value={String(adminData.costConcepts.length)} label="Conceptos" icon="receipt-outline" />
        <Stat value={String(adminData.costRules.length)} label="Reglas costo" icon="calculator-outline" />
      </View>
      <Notice icon="information-circle-outline" text="Este portal concentra la administración pesada. La app móvil conserva acciones rápidas y consultas operativas." />
    </>
  );
}

function AdminUsersModule({ currentUserId, data, onChanged }: { currentUserId: string; data: AppData; onChanged: () => void }) {
  const [createVisible, setCreateVisible] = useState(false);
  const [editing, setEditing] = useState<AppData["users"][number] | null>(null);
  return (
    <>
      <View style={styles.between}>
        <Text style={styles.sectionTitle}>Usuarios de plataforma</Text>
        <Pressable style={styles.smallActionButton} onPress={() => setCreateVisible(true)}>
          <Ionicons name="person-add-outline" size={16} color={C.navy} />
          <Text style={styles.smallActionText}>Crear usuario</Text>
        </Pressable>
      </View>
      <Users currentUserId={currentUserId} data={data} onChanged={onChanged} onEdit={setEditing} />
      <AdminUserModal
        visible={createVisible || Boolean(editing)}
        user={editing}
        clients={data.clients}
        onClose={() => {
          setCreateVisible(false);
          setEditing(null);
        }}
        onSaved={async () => {
          setCreateVisible(false);
          setEditing(null);
          await onChanged();
        }}
      />
    </>
  );
}

function AdminContractorsModule({ contractors, onChanged }: { contractors: Contractor[]; onChanged: () => void }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Contractor | null>(null);
  const visible = contractors.filter((contractor) =>
    `${contractor.fullName} ${contractor.document} ${contractor.contractStatus} ${contractor.contractTypeName}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <>
      <Input icon="search-outline" value={query} onChangeText={setQuery} placeholder="Buscar contratista, documento o estado" />
      {visible.map((contractor) => (
        <Pressable key={contractor.id} style={styles.adminTableRow} onPress={() => setSelected(contractor)}>
          <Text style={styles.adminCellMain}>{contractor.fullName}</Text>
          <Text style={styles.adminCell}>CC {contractor.document}</Text>
          <Text style={styles.adminCell}>{contractor.contractStatus}</Text>
          <Text style={styles.adminCell}>{contractor.contractTypeName}</Text>
          <Ionicons name="create-outline" size={18} color={C.navy} />
        </Pressable>
      ))}
      <AdminContractorEditModal contractor={selected} onClose={() => setSelected(null)} onSaved={async () => { setSelected(null); await onChanged(); }} />
    </>
  );
}

function AdminContractsModule({ adminData, contractTypes, onChanged }: { adminData: AdminData; contractTypes: AppData["contractTypes"]; onChanged: () => void }) {
  const [selected, setSelected] = useState<AdminData["contracts"][number] | null>(null);
  return (
    <>
      {adminData.contracts.map((contract) => (
        <Pressable key={contract.id} style={styles.adminTableRow} onPress={() => setSelected(contract)}>
          <Text style={styles.adminCellMain}>{contract.contractorName}</Text>
          <Text style={styles.adminCell}>{contract.contractTypeName}</Text>
          <Text style={styles.adminCell}>{contract.statusName}</Text>
          <Text style={styles.adminCell}>{contract.startDate}</Text>
          <Ionicons name="create-outline" size={18} color={C.navy} />
        </Pressable>
      ))}
      <AdminContractModal contract={selected} contractTypes={contractTypes} onClose={() => setSelected(null)} onSaved={async () => { setSelected(null); await onChanged(); }} />
    </>
  );
}

function AdminCatalogsModule({ adminData, onChanged }: { adminData: AdminData; onChanged: () => void }) {
  const [catalogTab, setCatalogTab] = useState<"CLIENTS" | "AREAS" | "SHIFTS">("CLIENTS");
  const [clientFilterId, setClientFilterId] = useState(0);
  const [areaFilterId, setAreaFilterId] = useState(0);
  const [client, setClient] = useState<AdminData["clients"][number] | null | "new">(null);
  const [area, setArea] = useState<AdminData["areas"][number] | null | "new">(null);
  const [shift, setShift] = useState<AdminData["shifts"][number] | null | "new">(null);
  const filteredAreas = adminData.areas.filter((item) => !clientFilterId || item.clientId === clientFilterId);
  const areaOptions = clientFilterId ? adminData.areas.filter((item) => item.clientId === clientFilterId) : [];
  const filteredShifts = adminData.shifts.filter((item) =>
    (!clientFilterId || item.clientId === clientFilterId)
    && (!areaFilterId || item.areaId === areaFilterId),
  );
  return (
    <>
      <View style={styles.adminRateTabs}>
        <AdminRateTab label="Clientes" icon="business-outline" selected={catalogTab === "CLIENTS"} onPress={() => setCatalogTab("CLIENTS")} />
        <AdminRateTab label="Áreas" icon="location-outline" selected={catalogTab === "AREAS"} onPress={() => setCatalogTab("AREAS")} />
        <AdminRateTab label="Turnos" icon="time-outline" selected={catalogTab === "SHIFTS"} onPress={() => setCatalogTab("SHIFTS")} />
      </View>

      {catalogTab === "CLIENTS" && (
        <AdminCatalogList
          title="Clientes"
          rows={adminData.clients}
          onNew={() => setClient("new")}
          onEdit={setClient}
          subtitle={(item) => `${item.documentNumber ?? "Sin documento"} · ${item.statementCity ?? "Ciudad pendiente"} · Crédito ${item.creditDays} días · Acta #${item.nextStatementNumber}`}
          active={(item) => item.isActive}
          emptyText="No hay clientes registrados."
        />
      )}

      {catalogTab === "AREAS" && (
        <>
          <FormCard title="Filtros">
            <View style={styles.adminRateFilterGrid}>
              <AdminSelectField
                label="Cliente"
                icon="business-outline"
                value={clientFilterId}
                options={[{ id: 0, name: "Todos los clientes" }, ...adminData.clients.map((item) => ({ id: item.id, name: item.name }))]}
                onChange={(next) => { setClientFilterId(next); setAreaFilterId(0); }}
              />
            </View>
          </FormCard>
          <AdminCatalogList
            title="Áreas"
            rows={filteredAreas}
            onNew={() => setArea("new")}
            onEdit={setArea}
            subtitle={(item) => item.clientName}
            active={(item) => item.isActive}
            emptyText="No hay áreas para este cliente."
          />
        </>
      )}

      {catalogTab === "SHIFTS" && (
        <>
          <FormCard title="Filtros">
            <View style={styles.adminRateFilterGrid}>
              <AdminSelectField
                label="Cliente"
                icon="business-outline"
                value={clientFilterId}
                options={[{ id: 0, name: "Todos los clientes" }, ...adminData.clients.map((item) => ({ id: item.id, name: item.name }))]}
                onChange={(next) => { setClientFilterId(next); setAreaFilterId(0); }}
              />
              <AdminSelectField
                label="Área"
                icon="location-outline"
                value={areaFilterId}
                disabled={!clientFilterId}
                disabledText="Selecciona un cliente primero"
                options={[{ id: 0, name: "Todas las áreas" }, ...areaOptions.map((item) => ({ id: item.id, name: item.name }))]}
                onChange={setAreaFilterId}
              />
            </View>
          </FormCard>
          <AdminCatalogList
            title="Turnos"
            rows={filteredShifts}
            onNew={() => setShift("new")}
            onEdit={setShift}
            subtitle={(item) => `${item.clientName} ⋅ ${item.areaName}`}
            active={(item) => item.isActive}
            emptyText="No hay turnos para los filtros seleccionados."
          />
        </>
      )}

      <AdminClientModal item={client === "new" ? null : client} visible={client !== null} onClose={() => setClient(null)} onSaved={async () => { setClient(null); await onChanged(); }} />
      <AdminAreaModal item={area === "new" ? null : area} clients={adminData.clients} initialClientId={clientFilterId} visible={area !== null} onClose={() => setArea(null)} onSaved={async () => { setArea(null); await onChanged(); }} />
      <AdminShiftModal item={shift === "new" ? null : shift} clients={adminData.clients} areas={adminData.areas} initialClientId={clientFilterId} initialAreaId={areaFilterId} visible={shift !== null} onClose={() => setShift(null)} onSaved={async () => { setShift(null); await onChanged(); }} />
    </>
  );
}

function AdminCatalogList<T extends { id: number; name: string }>({
  title,
  rows,
  subtitle,
  active,
  emptyText = "No hay registros para mostrar.",
  onNew,
  onEdit,
}: {
  title: string;
  rows: T[];
  subtitle: (item: T) => string;
  active: (item: T) => boolean;
  emptyText?: string;
  onNew: () => void;
  onEdit: (item: T) => void;
}) {
  return (
    <FormCard title={title}>
      <View style={styles.between}>
        <Text style={styles.caption}>{rows.length} registros</Text>
        <Pressable style={styles.smallActionButton} onPress={onNew}>
          <Ionicons name="add-circle-outline" size={16} color={C.navy} />
          <Text style={styles.smallActionText}>Crear</Text>
        </Pressable>
      </View>
      {rows.length === 0 ? (
        <EmptyState icon="albums-outline" text={emptyText} />
      ) : (
        rows.map((item) => (
          <Pressable key={item.id} style={styles.adminTableRow} onPress={() => onEdit(item)}>
            <Text style={styles.adminCellMain}>{item.name}</Text>
            <Text style={styles.adminCell}>{subtitle(item)}</Text>
            <StatusPill good={active(item)} text={active(item) ? "ACTIVO" : "INACTIVO"} />
          </Pressable>
        ))
      )}
    </FormCard>
  );
}

function AdminRatesModule({ adminData, onChanged }: { adminData: AdminData; onChanged: () => void }) {
  const [rateTab, setRateTab] = useState<"SHIFT" | "EXTRA" | "DIRECT_EXTRA" | "UNIT" | "UNIT_TYPES">("SHIFT");
  const [clientId, setClientId] = useState(0);
  const [areaId, setAreaId] = useState(0);
  const [shiftId, setShiftId] = useState(0);
  const [unitTypeId, setUnitTypeId] = useState(0);
  const [rateStatus, setRateStatus] = useState<"ALL" | "ACTIVE" | "HISTORICAL">("ACTIVE");
  const [shiftRate, setShiftRate] = useState<AdminData["serviceRates"][number] | null | "new">(null);
  const [extraRate, setExtraRate] = useState<AdminData["extraHourRates"][number] | null | "new">(null);
  const [directExtraRate, setDirectExtraRate] = useState<AdminData["directExtraHourRates"][number] | null | "new">(null);
  const [unitRate, setUnitRate] = useState<AdminData["serviceUnitRates"][number] | null | "new">(null);
  const [unitType, setUnitType] = useState<AdminData["serviceUnitTypes"][number] | null | "new">(null);

  const areaOptions = clientId ? adminData.areas.filter((area) => area.clientId === clientId) : [];
  const shiftOptions = areaId ? adminData.shifts.filter((shift) => shift.areaId === areaId) : [];
  const matchesStatus = (validTo: string | null) => rateStatus === "ALL" || (rateStatus === "ACTIVE" ? !validTo : Boolean(validTo));
  const visibleShiftRates = adminData.serviceRates.filter((rate) =>
    (!clientId || rate.clientId === clientId)
    && (!areaId || rate.areaId === areaId)
    && (!shiftId || rate.shiftId === shiftId)
    && matchesStatus(rate.validTo),
  );
  const visibleExtraRates = adminData.extraHourRates.filter((rate) =>
    (!clientId || rate.clientId === clientId)
    && (!areaId || rate.areaId === areaId)
    && matchesStatus(rate.validTo),
  );
  const visibleUnitRates = adminData.serviceUnitRates.filter((rate) =>
    (!clientId || rate.clientId === clientId)
    && (!areaId || rate.areaId === areaId)
    && (!unitTypeId || rate.serviceUnitTypeId === unitTypeId)
    && matchesStatus(rate.validTo),
  );
  const visibleRates = rateTab === "SHIFT" ? visibleShiftRates : rateTab === "EXTRA" ? visibleExtraRates : visibleUnitRates;

  const resetFilters = () => {
    setClientId(0);
    setAreaId(0);
    setShiftId(0);
    setUnitTypeId(0);
    setRateStatus("ACTIVE");
  };

  return (
    <>
      <View style={styles.adminRateTabs}>
        <AdminRateTab label="Tarifas por turno" icon="time-outline" selected={rateTab === "SHIFT"} onPress={() => setRateTab("SHIFT")} />
        <AdminRateTab label="Horas extra por área" icon="timer-outline" selected={rateTab === "EXTRA"} onPress={() => { setRateTab("EXTRA"); setShiftId(0); }} />
        <AdminRateTab label="Horas extra DIRECTO" icon="time-outline" selected={rateTab === "DIRECT_EXTRA"} onPress={() => { setRateTab("DIRECT_EXTRA"); resetFilters(); }} />
        <AdminRateTab label="Tarifas de descargue" icon="cube-outline" selected={rateTab === "UNIT"} onPress={() => { setRateTab("UNIT"); setShiftId(0); }} />
        <AdminRateTab label="Tipos de unidad" icon="list-outline" selected={rateTab === "UNIT_TYPES"} onPress={() => setRateTab("UNIT_TYPES")} />
      </View>

      {rateTab !== "UNIT_TYPES" && rateTab !== "DIRECT_EXTRA" && (
      <FormCard title="Filtros">
        <View style={styles.adminRateFilterGrid}>
          <AdminSelectField
            label="Empresa"
            icon="business-outline"
            value={clientId}
            options={[{ id: 0, name: "Todas las empresas" }, ...adminData.clients.map((client) => ({ id: client.id, name: client.name }))]}
            onChange={(next) => { setClientId(next); setAreaId(0); setShiftId(0); setUnitTypeId(0); }}
          />
          <AdminSelectField
            label="Área"
            icon="location-outline"
            value={areaId}
            disabled={!clientId}
            options={[{ id: 0, name: "Todas las áreas" }, ...areaOptions.map((area) => ({ id: area.id, name: area.name }))]}
            onChange={(next) => { setAreaId(next); setShiftId(0); }}
          />
          {rateTab === "SHIFT" && (
            <AdminSelectField
              label="Turno"
              icon="time-outline"
              value={shiftId}
              disabled={!areaId}
              disabledText="Selecciona un área primero"
              options={[{ id: 0, name: "Todos los turnos" }, ...shiftOptions.map((shift) => ({ id: shift.id, name: shift.name }))]}
              onChange={setShiftId}
            />
          )}
          {rateTab === "UNIT" && (
            <AdminSelectField
              label="Tipo de unidad"
              icon="cube-outline"
              value={unitTypeId}
              options={[{ id: 0, name: "Todos los tipos" }, ...adminData.serviceUnitTypes.map((unit) => ({ id: unit.id, name: unit.name }))]}
              onChange={setUnitTypeId}
            />
          )}
          <AdminSelectField
            label="Estado"
            icon="options-outline"
            value={rateStatus === "ALL" ? 0 : rateStatus === "ACTIVE" ? 1 : 2}
            options={[{ id: 0, name: "Todas" }, { id: 1, name: "Vigentes" }, { id: 2, name: "Históricas" }]}
            onChange={(next) => setRateStatus(next === 0 ? "ALL" : next === 1 ? "ACTIVE" : "HISTORICAL")}
          />
        </View>
        <View style={styles.between}>
          <Text style={styles.caption}>{visibleRates.length} resultados</Text>
          <Pressable style={styles.smallActionButton} onPress={resetFilters}>
            <Ionicons name="refresh-outline" size={16} color={C.navy} />
            <Text style={styles.smallActionText}>Limpiar filtros</Text>
          </Pressable>
        </View>
      </FormCard>
      )}

      {rateTab === "DIRECT_EXTRA" ? (
        <FormCard title="Horas extra DIRECTO">
          <View style={styles.between}>
            <Text style={styles.caption}>Tarifas globales por tipo de turno. La venta al cliente se configura por área.</Text>
            <Pressable style={styles.smallActionButton} onPress={() => setDirectExtraRate("new")}>
              <Ionicons name="add-circle-outline" size={16} color={C.navy} />
              <Text style={styles.smallActionText}>Crear tarifa</Text>
            </Pressable>
          </View>
          {adminData.directExtraHourRates.length === 0 ? (
            <EmptyState icon="timer-outline" text="No hay tarifas de hora extra DIRECTO configuradas." />
          ) : adminData.directExtraHourRates.map((rate) => (
            <Pressable key={rate.id} style={styles.adminRateCard} onPress={() => setDirectExtraRate(rate)}>
              <View style={styles.adminRateIcon}><Ionicons name="timer-outline" size={20} color={C.navy} /></View>
              <View style={styles.flex}>
                <Text style={styles.adminCellMain}>{rate.rateType === "DIURNA" ? "Diurna" : rate.rateType === "NOCTURNA" ? "Nocturna" : "Festiva"}</Text>
                <Text style={styles.adminRateValidity}>Desde {rate.validFrom}{rate.validTo ? ` hasta ${rate.validTo}` : " ⋅ Sin fecha final"}</Text>
              </View>
              <Text style={styles.adminRateSale}>{formatCurrency(rate.hourlyAmount)} / h</Text>
              <StatusPill good={rate.validFrom <= todayIso() && (!rate.validTo || rate.validTo >= todayIso())} text={rate.validFrom > todayIso() ? "FUTURA" : rate.validTo && rate.validTo < todayIso() ? "HISTÓRICA" : "VIGENTE"} />
              <Ionicons name="chevron-forward" size={18} color={C.muted} />
            </Pressable>
          ))}
        </FormCard>
      ) : rateTab === "UNIT_TYPES" ? (
        <AdminCatalogList
          title="Tipos de unidad de descargue"
          rows={adminData.serviceUnitTypes}
          onNew={() => setUnitType("new")}
          onEdit={setUnitType}
          subtitle={(item) => item.description ?? item.code}
          active={(item) => item.isActive}
          emptyText="No hay tipos de unidad registrados."
        />
      ) : (
      <FormCard title={rateTab === "SHIFT" ? "Tarifas por turno" : rateTab === "EXTRA" ? "Horas extra por área" : "Tarifas de descargue"}>
        <View style={styles.between}>
          <Text style={styles.caption}>{visibleRates.length} registros</Text>
          <Pressable style={styles.smallActionButton} onPress={() => rateTab === "SHIFT" ? setShiftRate("new") : rateTab === "EXTRA" ? setExtraRate("new") : setUnitRate("new")}>
            <Ionicons name="add-circle-outline" size={16} color={C.navy} />
            <Text style={styles.smallActionText}>Crear tarifa</Text>
          </Pressable>
        </View>
        {visibleRates.length === 0 ? (
          <EmptyState icon="cash-outline" text="No hay tarifas para los filtros seleccionados." />
        ) : rateTab === "SHIFT" ? (
          visibleShiftRates.map((rate) => (
            <AdminRateCard key={rate.id} title={rate.shiftName} context={`${rate.clientName} ⋅ ${rate.areaName}`} salePrice={rate.salePrice} costPrice={rate.costPrice} validFrom={rate.validFrom} validTo={rate.validTo} onPress={() => setShiftRate(rate)} />
          ))
        ) : rateTab === "EXTRA" ? (
          visibleExtraRates.map((rate) => (
            <AdminRateCard key={rate.id} title={rate.areaName} context={rate.clientName} salePrice={rate.salePrice} costPrice={rate.costPrice} validFrom={rate.validFrom} validTo={rate.validTo} onPress={() => setExtraRate(rate)} />
          ))
        ) : (
          visibleUnitRates.map((rate) => (
            <AdminRateCard key={rate.id} title={rate.serviceUnitTypeName} context={`${rate.clientName} ⋅ ${rate.areaName}`} salePrice={rate.salePrice} costPrice={rate.costPrice} validFrom={rate.validFrom} validTo={rate.validTo} onPress={() => setUnitRate(rate)} />
          ))
        )}
      </FormCard>
      )}

      <AdminServiceRateModal item={shiftRate === "new" ? null : shiftRate} clients={adminData.clients} areas={adminData.areas} shifts={adminData.shifts} initialClientId={clientId} initialAreaId={areaId} visible={shiftRate !== null} onClose={() => setShiftRate(null)} onSaved={async () => { setShiftRate(null); await onChanged(); }} />
      <AdminExtraRateModal item={extraRate === "new" ? null : extraRate} clients={adminData.clients} areas={adminData.areas} initialClientId={clientId} initialAreaId={areaId} visible={extraRate !== null} onClose={() => setExtraRate(null)} onSaved={async () => { setExtraRate(null); await onChanged(); }} />
      <AdminDirectExtraRateModal item={directExtraRate === "new" ? null : directExtraRate} visible={directExtraRate !== null} onClose={() => setDirectExtraRate(null)} onSaved={async () => { setDirectExtraRate(null); await onChanged(); }} />
      <AdminServiceUnitRateModal item={unitRate === "new" ? null : unitRate} clients={adminData.clients} areas={adminData.areas} unitTypes={adminData.serviceUnitTypes} initialClientId={clientId} initialAreaId={areaId} visible={unitRate !== null} onClose={() => setUnitRate(null)} onSaved={async () => { setUnitRate(null); await onChanged(); }} />
      <AdminServiceUnitTypeModal item={unitType === "new" ? null : unitType} visible={unitType !== null} onClose={() => setUnitType(null)} onSaved={async () => { setUnitType(null); await onChanged(); }} />
    </>
  );
}

function AdminRateTab({ label, icon, selected, onPress }: { label: string; icon: IconName; selected: boolean; onPress: () => void }) {
  return (
    <Pressable style={[styles.adminRateTab, selected && styles.adminRateTabActive]} onPress={onPress}>
      <Ionicons name={icon} size={18} color={selected ? C.white : C.navy} />
      <Text style={[styles.adminRateTabText, selected && styles.adminRateTabTextActive]}>{label}</Text>
    </Pressable>
  );
}

function AdminSelectField({ label, icon, value, options, disabled, disabledText = "Selecciona una empresa primero", onChange }: { label: string; icon: IconName; value: number; options: { id: number; name: string }[]; disabled?: boolean; disabledText?: string; onChange: (value: number) => void }) {
  const [visible, setVisible] = useState(false);
  const selected = options.find((option) => option.id === value);
  return (
    <View style={styles.adminRateFilterField}>
      <Choice label={label} icon={icon} value={disabled ? disabledText : selected?.name ?? "Seleccionar"} disabled={disabled} onPress={() => setVisible(true)} />
      <DropdownModal visible={visible} title={`Selecciona ${label.toLocaleLowerCase("es")}`} options={options} selectedId={value} searchable={options.length > 8} onClose={() => setVisible(false)} onSelect={(next) => { onChange(next); setVisible(false); }} />
    </View>
  );
}

function AdminRateCard({ title, context, salePrice, costPrice, validFrom, validTo, onPress }: { title: string; context: string; salePrice: number; costPrice?: number | null; validFrom: string; validTo: string | null; onPress: () => void }) {
  const active = !validTo;
  return (
    <Pressable style={styles.adminRateCard} onPress={onPress}>
      <View style={styles.adminRateIcon}>
        <Ionicons name="cash-outline" size={20} color={C.navy} />
      </View>
      <View style={styles.flex}>
        <Text style={styles.adminCellMain}>{title}</Text>
        <Text style={styles.caption}>{context}</Text>
        <Text style={styles.adminRateValidity}>Desde {validFrom}{validTo ? ` hasta ${validTo}` : " ⋅ Sin fecha final"}</Text>
      </View>
      <View style={styles.adminRateAmounts}>
        <Text style={styles.adminRateSale}>{formatCurrency(salePrice)}</Text>
        <Text style={styles.caption}>
          {costPrice === null ? "Costo sin configurar" : costPrice === undefined ? "Hora extra" : `${formatCurrency(costPrice)} costo`}
        </Text>
        <StatusPill good={active} text={active ? "VIGENTE" : "HISTÓRICA"} />
      </View>
      <Ionicons name="chevron-forward" size={18} color={C.muted} />
    </Pressable>
  );
}

function AdminPayrollModule({ contractTypes }: { contractTypes: AppData["contractTypes"] }) {
  const currentMonth = monthStartIso(todayIso());
  const [periodStart, setPeriodStart] = useState(currentMonth);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [data, setData] = useState<AdminPayrollData | null>(null);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");
  const [editingPeriod, setEditingPeriod] = useState<AdminPayrollData["periods"][number] | null>(null);
  const [editingRule, setEditingRule] = useState<AdminPayrollData["rules"][number] | null | "new">(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await loadAdminPayroll(periodStart));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, [periodStart]);

  useEffect(() => {
    void load();
  }, [load]);

  const calculate = async () => {
    setProcessing(true);
    try {
      await calculateAdminDirectPayroll(periodStart);
      await load();
      showMessage("Borrador calculado", "La nómina DIRECTO fue calculada sin cerrar el periodo.");
    } catch (cause) {
      showMessage("No fue posible calcular", errorMessage(cause));
    } finally {
      setProcessing(false);
    }
  };

  const close = () => confirmAction(
    "Cerrar periodo de nómina",
    "Se actualizarán las horas extra aprobadas antes del cierre. Luego el periodo será inmutable. Confirma que revisaste los días pagables y los totales.",
    "Cerrar periodo",
    () => {
      void (async () => {
        setProcessing(true);
        try {
          await closeAdminDirectPayroll(periodStart);
          await load();
          showMessage("Periodo cerrado", "La nómina quedó cerrada y disponible en Informes.");
        } catch (cause) {
          showMessage("No fue posible cerrar", errorMessage(cause));
        } finally {
          setProcessing(false);
        }
      })();
    },
  );

  const draftCount = data?.periods.filter((period) => period.status === "DRAFT").length ?? 0;
  const closedCount = data?.periods.filter((period) => period.status === "CLOSED").length ?? 0;
  const total = data?.periods.reduce((sum, period) => sum + period.totalPayAmount, 0) ?? 0;

  return (
    <>
      <FormCard title="Periodo de nómina">
        <View style={styles.adminRateFilterGrid}>
          <View style={styles.adminRateFilterField}>
            <Choice label="Mes" value={formatMonth(periodStart)} icon="calendar-outline" onPress={() => setCalendarOpen(true)} />
          </View>
        </View>
        <View style={styles.actionRow}>
          <SecondaryButton label={processing ? "Procesando..." : "Calcular borrador"} icon="calculator-outline" onPress={calculate} disabled={processing} />
          <PrimaryButton label={processing ? "Procesando..." : "Cerrar periodo"} icon="lock-closed-outline" onPress={close} disabled={processing || draftCount === 0 || closedCount > 0 || periodStart >= currentMonth} />
        </View>
      </FormCard>

      {error ? <Notice icon="cloud-offline-outline" tone="error" text={error} /> : loading ? (
        <View style={styles.centerCard}><ActivityIndicator color={C.navy} /></View>
      ) : (
        <>
          <View style={styles.statsGrid}>
            <Stat value={String(data?.periods.length ?? 0)} label="Empleados DIRECTO" icon="people-outline" />
            <Stat value={String(draftCount)} label="Borradores" icon="create-outline" />
            <Stat value={String(closedCount)} label="Cerrados" icon="lock-closed-outline" />
            <Stat value={formatCurrency(total)} label="Total del periodo" icon="wallet-outline" />
          </View>
          <FormCard title={`Nómina ${formatMonth(periodStart)}`}>
            <Text style={styles.caption}>Las horas extra provienen de operaciones cerradas y se actualizan al recalcular o cerrar el periodo.</Text>
            {!data?.periods.length ? (
              <EmptyState icon="wallet-outline" text="No hay nómina calculada para este mes." />
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={styles.adminPayrollScrollContent}>
                <View style={[styles.adminCompactTable, styles.adminPayrollTable]}>
                  <View style={[styles.adminCompactRow, styles.adminCompactHeader]}>
                    <Text style={styles.adminCompactWideHead}>Contratista</Text>
                    <Text style={styles.adminCompactHead}>Salario mensual</Text>
                    <Text style={styles.adminCompactHead}>Elegibles</Text>
                    <Text style={styles.adminCompactHead}>Pagables</Text>
                    <Text style={styles.adminCompactHead}>Salario base</Text>
                    <Text style={styles.adminCompactHead}>Horas extra</Text>
                    <Text style={styles.adminCompactHead}>Total a pagar</Text>
                    <Text style={styles.adminCompactHead}>Estado</Text>
                    <Text style={styles.adminCompactActionHead}>Editar</Text>
                  </View>
                  {data.periods.map((period) => (
                    <View key={period.id} style={styles.adminCompactRow}>
                      <View style={styles.adminCompactWideCell}>
                        <Text style={styles.cardTitle}>{period.contractorName}</Text>
                        <Text style={styles.caption}>{period.document}</Text>
                      </View>
                      <Text style={styles.adminCompactCell}>{formatCurrency(period.monthlySalary)}</Text>
                      <Text style={styles.adminCompactCell}>{period.eligibleDays}</Text>
                      <Text style={styles.adminCompactCell}>{period.paidDays}</Text>
                      <Text style={styles.adminCompactCell}>{formatCurrency(period.baseSalaryAmount)}</Text>
                      <Text style={styles.adminCompactCell}>{formatCurrency(period.extraHourAmount)}</Text>
                      <Text style={styles.adminCompactCell}>{formatCurrency(period.totalPayAmount)}</Text>
                      <View style={styles.adminCompactCell}><StatusPill good={period.status === "CLOSED"} text={period.status} /></View>
                      <Pressable style={styles.adminCompactAction} disabled={period.status !== "DRAFT"} onPress={() => setEditingPeriod(period)}>
                        <Ionicons name="create-outline" size={18} color={period.status === "DRAFT" ? C.navy : C.muted} />
                      </Pressable>
                    </View>
                  ))}
                </View>
              </ScrollView>
            )}
          </FormCard>
          <FormCard title="Reglas salariales">
            <View style={styles.between}>
              <Text style={styles.caption}>Salarios y modalidades versionados por tipo de contrato.</Text>
              <Pressable style={styles.smallActionButton} onPress={() => setEditingRule("new")}>
                <Ionicons name="add-circle-outline" size={16} color={C.navy} />
                <Text style={styles.smallActionText}>Crear regla</Text>
              </Pressable>
            </View>
            {(data?.rules ?? []).map((rule) => (
              <Pressable key={rule.id} style={styles.adminTableRow} onPress={() => setEditingRule(rule)}>
                <View style={styles.flex}>
                  <Text style={styles.cardTitle}>{rule.contractTypeName}</Text>
                  <Text style={styles.caption}>{rule.payrollMode === "MONTHLY_FIXED" ? "Salario mensual fijo" : "Pago por turno"} ⋅ desde {rule.validFrom}</Text>
                </View>
                <Text style={styles.adminRateSale}>{rule.monthlySalary === null ? "Por turno" : formatCurrency(rule.monthlySalary)}</Text>
                <StatusPill good={rule.status === "ACTIVO"} text={rule.status} />
              </Pressable>
            ))}
          </FormCard>
        </>
      )}
      <CalendarModal
        visible={calendarOpen}
        selectedDate={periodStart}
        title="Seleccionar mes de nómina"
        subtitle="Puedes seleccionar cualquier día; se usará el mes correspondiente."
        onClose={() => setCalendarOpen(false)}
        onSelect={(date) => {
          setPeriodStart(monthStartIso(date));
          setCalendarOpen(false);
        }}
      />
      <AdminPayrollDaysModal
        period={editingPeriod}
        onClose={() => setEditingPeriod(null)}
        onSaved={async () => {
          setEditingPeriod(null);
          await load();
        }}
      />
      <AdminPayrollRuleModal
        visible={editingRule !== null}
        item={editingRule === "new" ? null : editingRule}
        contractTypes={contractTypes}
        onClose={() => setEditingRule(null)}
        onSaved={async () => {
          setEditingRule(null);
          await load();
        }}
      />
    </>
  );
}

function AdminCostConceptsModule({ adminData, onChanged }: { adminData: AdminData; onChanged: () => void }) {
  const [selected, setSelected] = useState<AdminData["costConcepts"][number] | null | "new">(null);
  return (
    <>
      <AdminCatalogList title="Conceptos de costos" rows={adminData.costConcepts.map((item) => ({ ...item, isActive: item.status === "ACTIVO" }))} onNew={() => setSelected("new")} onEdit={setSelected as any} subtitle={(item) => `${item.code} ⋅ ${item.category}`} active={(item) => item.status === "ACTIVO"} />
      <AdminCostConceptModal item={selected === "new" ? null : selected} visible={selected !== null} onClose={() => setSelected(null)} onSaved={async () => { setSelected(null); await onChanged(); }} />
    </>
  );
}

function AdminCostRulesModule({ adminData, contractTypes, onChanged }: { adminData: AdminData; contractTypes: AppData["contractTypes"]; onChanged: () => void }) {
  const [contractTypeFilterId, setContractTypeFilterId] = useState(0);
  const [selected, setSelected] = useState<AdminData["costRules"][number] | null | "new">(null);
  const visibleRules = adminData.costRules.filter((rule) => !contractTypeFilterId || rule.contractTypeId === contractTypeFilterId);
  const configurableConcepts = adminData.costConcepts.filter((concept) => concept.code !== "COSTO_TURNO");
  return (
    <>
      <FormCard title="Filtros">
        <View style={styles.adminRateFilterGrid}>
          <AdminSelectField
            label="Tipo de contrato"
            icon="briefcase-outline"
            value={contractTypeFilterId}
            options={[{ id: 0, name: "Todos los tipos" }, ...contractTypes.map((type) => ({ id: type.id, name: type.name }))]}
            onChange={setContractTypeFilterId}
          />
        </View>
        <View style={styles.between}>
          <Text style={styles.caption}>{visibleRules.length} resultados</Text>
          <Pressable style={styles.smallActionButton} onPress={() => setContractTypeFilterId(0)}>
            <Ionicons name="refresh-outline" size={16} color={C.navy} />
            <Text style={styles.smallActionText}>Limpiar filtros</Text>
          </Pressable>
        </View>
      </FormCard>

      <FormCard title="Reglas de costos">
        <View style={styles.between}>
          <Text style={styles.caption}>{visibleRules.length} registros</Text>
          <Pressable style={styles.smallActionButton} onPress={() => setSelected("new")}>
            <Ionicons name="add-circle-outline" size={16} color={C.navy} />
            <Text style={styles.smallActionText}>Crear regla</Text>
          </Pressable>
        </View>
        {visibleRules.length === 0 ? (
          <EmptyState icon="calculator-outline" text="No hay reglas de costos para los filtros seleccionados." />
        ) : (
          <View style={styles.adminCompactTable}>
            <View style={[styles.adminCompactRow, styles.adminCompactHeader]}>
              <Text style={styles.adminCompactHead}>Tipo contrato</Text>
              <Text style={styles.adminCompactHead}>Concepto</Text>
              <Text style={styles.adminCompactHead}>Cálculo</Text>
              <Text style={styles.adminCompactHead}>Valor</Text>
              <Text style={styles.adminCompactHead}>Vigencia</Text>
              <Text style={styles.adminCompactHead}>Estado</Text>
              <Text style={styles.adminCompactActionHead}>Editar</Text>
            </View>
            {visibleRules.map((rule) => (
              <Pressable key={rule.id} style={styles.adminCompactRow} onPress={() => setSelected(rule)}>
                <Text style={styles.adminCompactCell}>{rule.contractTypeName}</Text>
                <Text style={styles.adminCompactCell}>{rule.costConceptName}</Text>
                <Text style={styles.adminCompactCell}>{adminCalculationLabel(rule.calculationType)}</Text>
                <Text style={styles.adminCompactCell}>{adminCostRuleValue(rule)}</Text>
                <Text style={styles.adminCompactCell}>{rule.validFrom}{rule.validTo ? ` a ${rule.validTo}` : " en adelante"}</Text>
                <View style={styles.adminCompactCell}>
                  <StatusPill good={rule.status === "ACTIVO"} text={rule.status} />
                </View>
                <View style={styles.adminCompactAction}>
                  <Ionicons name="create-outline" size={18} color={C.navy} />
                </View>
              </Pressable>
            ))}
          </View>
        )}
      </FormCard>
      <AdminCostRuleModal item={selected === "new" ? null : selected} initialContractTypeId={contractTypeFilterId} contractTypes={contractTypes} concepts={configurableConcepts} visible={selected !== null} onClose={() => setSelected(null)} onSaved={async () => { setSelected(null); await onChanged(); }} />
    </>
  );
}

function adminCalculationLabel(type: AdminData["costRules"][number]["calculationType"]) {
  if (type === "FIXED_AMOUNT") return "Valor fijo";
  if (type === "PERCENTAGE_OF_SALE") return "% venta";
  return "% costo base";
}

function adminCostRuleValue(rule: AdminData["costRules"][number]) {
  return rule.calculationType === "FIXED_AMOUNT" ? formatCurrency(rule.value) : `${rule.value}%`;
}

function AdminWorkwearModule({ adminData, onChanged }: { adminData: AdminData; onChanged: () => void }) {
  const [workwearTab, setWorkwearTab] = useState<"TYPES" | "HISTORY">("TYPES");
  const [selected, setSelected] = useState<AdminData["workwearTypes"][number] | null | "new">(null);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [contractorFilterId, setContractorFilterId] = useState(0);
  const [workwearTypeFilterId, setWorkwearTypeFilterId] = useState(0);
  const contractorOptions = Array.from(
    new Map(adminData.workwearMovements.map((movement) => [movement.contractorId, movement.contractorName])).entries(),
  )
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
  const visibleMovements = adminData.workwearMovements.filter((movement) =>
    (!fromDate || movement.movementDate >= fromDate)
    && (!toDate || movement.movementDate <= toDate)
    && (!contractorFilterId || movement.contractorId === contractorFilterId)
    && (!workwearTypeFilterId || movement.workwearTypeId === workwearTypeFilterId),
  );
  return (
    <>
      <View style={styles.adminRateTabs}>
        <AdminRateTab label="Tipos de dotación" icon="shirt-outline" selected={workwearTab === "TYPES"} onPress={() => setWorkwearTab("TYPES")} />
        <AdminRateTab label="Historial de dotación" icon="list-outline" selected={workwearTab === "HISTORY"} onPress={() => setWorkwearTab("HISTORY")} />
      </View>

      {workwearTab === "TYPES" && (
        <AdminCatalogList title="Tipos de dotación" rows={adminData.workwearTypes} onNew={() => setSelected("new")} onEdit={setSelected} subtitle={(item) => item.description ?? "Sin descripción"} active={(item) => item.isActive} />
      )}

      {workwearTab === "HISTORY" && (
        <>
          <FormCard title="Filtros">
            <View style={styles.adminRateFilterGrid}>
              <View style={styles.adminRateFilterField}>
                <AdminField label="Desde" value={fromDate} onChangeText={setFromDate} icon="calendar-outline" />
              </View>
              <View style={styles.adminRateFilterField}>
                <AdminField label="Hasta" value={toDate} onChangeText={setToDate} icon="calendar-outline" />
              </View>
              <AdminSelectField
                label="Contratista"
                icon="person-outline"
                value={contractorFilterId}
                options={[{ id: 0, name: "Todos los contratistas" }, ...contractorOptions]}
                onChange={setContractorFilterId}
              />
              <AdminSelectField
                label="Tipo de dotación"
                icon="shirt-outline"
                value={workwearTypeFilterId}
                options={[{ id: 0, name: "Todos los tipos" }, ...adminData.workwearTypes.map((type) => ({ id: type.id, name: type.name }))]}
                onChange={setWorkwearTypeFilterId}
              />
            </View>
            <View style={styles.between}>
              <Text style={styles.caption}>{visibleMovements.length} resultados</Text>
              <Pressable style={styles.smallActionButton} onPress={() => { setFromDate(""); setToDate(""); setContractorFilterId(0); setWorkwearTypeFilterId(0); }}>
                <Ionicons name="refresh-outline" size={16} color={C.navy} />
                <Text style={styles.smallActionText}>Limpiar filtros</Text>
              </Pressable>
            </View>
          </FormCard>

          <FormCard title="Historial de dotación">
            {visibleMovements.length === 0 ? (
              <EmptyState icon="list-outline" text="No hay movimientos de dotación para los filtros seleccionados." />
            ) : (
              <View style={styles.adminCompactTable}>
                <View style={[styles.adminCompactRow, styles.adminCompactHeader]}>
                  <Text style={styles.adminCompactHead}>Fecha</Text>
                  <Text style={styles.adminCompactHead}>Contratista</Text>
                  <Text style={styles.adminCompactHead}>Dotación</Text>
                  <Text style={styles.adminCompactHead}>Movimiento</Text>
                  <Text style={styles.adminCompactHead}>Cantidad</Text>
                  <Text style={styles.adminCompactWideHead}>Observación</Text>
                </View>
                {visibleMovements.map((movement) => (
                  <View key={movement.id} style={styles.adminCompactRow}>
                    <Text style={styles.adminCompactCell}>{movement.movementDate}</Text>
                    <Text style={styles.adminCompactCell}>{movement.contractorName}</Text>
                    <Text style={styles.adminCompactCell}>{movement.workwearTypeName}</Text>
                    <Text style={styles.adminCompactCell}>{workwearMovementLabel(movement.movementType)}</Text>
                    <Text style={styles.adminCompactCell}>{movement.quantity}</Text>
                    <Text style={styles.adminCompactWideCell}>{movement.observations ?? "Sin observación"}</Text>
                  </View>
                ))}
              </View>
            )}
          </FormCard>
        </>
      )}

      <AdminWorkwearModal item={selected === "new" ? null : selected} visible={selected !== null} onClose={() => setSelected(null)} onSaved={async () => { setSelected(null); await onChanged(); }} />
    </>
  );
}

function AdminModalShell({
  visible,
  title,
  children,
  saving,
  onClose,
  onSave,
}: {
  visible: boolean;
  title: string;
  children: React.ReactNode;
  saving: boolean;
  onClose: () => void;
  onSave: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.adminModalCard}>
          <View style={styles.between}>
            <Text style={styles.formTitle}>{title}</Text>
            <Pressable style={styles.iconButton} onPress={onClose}>
              <Ionicons name="close" size={20} color={C.ink} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.adminModalContent} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          <View style={styles.actionRow}>
            <SecondaryButton label="Cancelar" icon="close" onPress={onClose} disabled={saving} />
            <PrimaryButton label={saving ? "Guardando..." : "Guardar"} icon="save-outline" onPress={onSave} disabled={saving} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function AdminField({
  label,
  value,
  onChangeText,
  icon = "create-outline",
  keyboardType,
  multiline,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  icon?: IconName;
  keyboardType?: React.ComponentProps<typeof TextInput>["keyboardType"];
  multiline?: boolean;
}) {
  return (
    <View>
      <Label text={label} />
      {multiline ? (
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholderTextColor="#929BAD"
          style={styles.textArea}
          multiline
        />
      ) : (
        <Input icon={icon} value={value} onChangeText={onChangeText} keyboardType={keyboardType} autoCapitalize="sentences" />
      )}
    </View>
  );
}

function AdminSwitch({ label, value, onValueChange }: { label: string; value: boolean; onValueChange: (value: boolean) => void }) {
  return (
    <View style={styles.personRowPlain}>
      <View style={styles.flex}>
        <Text style={styles.cardTitle}>{label}</Text>
        <Text style={styles.caption}>{value ? "Activo para nuevos procesos" : "Inactivo"}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: "#EDB8B8", true: "#A9D8C4" }}
        thumbColor={value ? C.green : C.red}
      />
    </View>
  );
}

function AdminOptionChips<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { id: T; name: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <View>
      <Label text={label} />
      <View style={styles.clientChips}>
        {options.map((option) => {
          const selected = option.id === value;
          return (
            <Pressable key={String(option.id)} style={[styles.clientChip, selected && styles.clientChipActive]} onPress={() => onChange(option.id)}>
              <Text style={[styles.clientChipText, selected && styles.clientChipTextActive]}>{option.name}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function AdminPayrollDaysModal({
  period,
  onClose,
  onSaved,
}: {
  period: AdminPayrollData["periods"][number] | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [paidDays, setPaidDays] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setPaidDays(period ? String(period.paidDays) : "");
  }, [period]);

  return (
    <AdminModalShell
      visible={Boolean(period)}
      title="Editar días pagables"
      saving={saving}
      onClose={onClose}
      onSave={async () => {
        if (!period) return;
        const value = Number(paidDays);
        if (!Number.isFinite(value) || value < 0 || value > period.eligibleDays) {
          showMessage("Días inválidos", `Ingresa un valor entre 0 y ${period.eligibleDays}.`);
          return;
        }
        setSaving(true);
        try {
          await updateAdminDirectPayrollPeriod(period.id, value);
          await onSaved();
        } catch (cause) {
          showMessage("No fue posible guardar", errorMessage(cause));
        } finally {
          setSaving(false);
        }
      }}
    >
      {period && (
        <>
          <View style={styles.payrollInfoBox}>
            <Text style={styles.cardTitle}>{period.contractorName}</Text>
            <Text style={styles.caption}>Días elegibles: {period.eligibleDays} ⋅ Salario: {formatCurrency(period.monthlySalary)}</Text>
          </View>
          <AdminField label="Días pagables" value={paidDays} onChangeText={setPaidDays} icon="calendar-outline" keyboardType="decimal-pad" />
          <Text style={styles.caption}>Las ausencias operativas no descuentan días automáticamente.</Text>
        </>
      )}
    </AdminModalShell>
  );
}

function AdminPayrollRuleModal({
  visible,
  item,
  contractTypes,
  onClose,
  onSaved,
}: {
  visible: boolean;
  item: AdminPayrollData["rules"][number] | null;
  contractTypes: AppData["contractTypes"];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [contractTypeId, setContractTypeId] = useState(0);
  const [payrollMode, setPayrollMode] = useState<"PER_SHIFT" | "MONTHLY_FIXED">("PER_SHIFT");
  const [monthlySalary, setMonthlySalary] = useState("");
  const [validFrom, setValidFrom] = useState(monthStartIso(todayIso()));
  const [validTo, setValidTo] = useState("");
  const [status, setStatus] = useState<"ACTIVO" | "INACTIVO">("ACTIVO");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setContractTypeId(item?.contractTypeId ?? contractTypes[0]?.id ?? 0);
    setPayrollMode(item?.payrollMode ?? "PER_SHIFT");
    setMonthlySalary(item?.monthlySalary === null || item?.monthlySalary === undefined ? "" : String(item.monthlySalary));
    setValidFrom(item?.validFrom ?? monthStartIso(todayIso()));
    setValidTo(item?.validTo ?? "");
    setStatus(item?.status ?? "ACTIVO");
  }, [contractTypes, item, visible]);

  return (
    <AdminModalShell
      visible={visible}
      title={item ? "Editar regla salarial" : "Crear regla salarial"}
      saving={saving}
      onClose={onClose}
      onSave={async () => {
        const salary = payrollMode === "MONTHLY_FIXED" ? Number(monthlySalary) : null;
        if (!contractTypeId || !validFrom || (payrollMode === "MONTHLY_FIXED" && (!salary || salary <= 0))) {
          showMessage("Información incompleta", "Selecciona el tipo, la modalidad, la vigencia y un salario válido.");
          return;
        }
        if (isoToDate(validFrom).getDate() !== 1) {
          showMessage("Vigencia inválida", "La fecha inicial debe ser el primer día del mes.");
          return;
        }
        setSaving(true);
        try {
          await saveAdminPayrollRule({
            id: item?.id,
            contractTypeId,
            payrollMode,
            monthlySalary: salary,
            validFrom,
            validTo: validTo || null,
            status,
          });
          await onSaved();
        } catch (cause) {
          showMessage("No fue posible guardar", errorMessage(cause));
        } finally {
          setSaving(false);
        }
      }}
    >
      <AdminSelectField label="Tipo de contrato" icon="briefcase-outline" value={contractTypeId} options={contractTypes} onChange={setContractTypeId} />
      <AdminOptionChips
        label="Modalidad"
        value={payrollMode}
        options={[
          { id: "PER_SHIFT", name: "Por turno" },
          { id: "MONTHLY_FIXED", name: "Mensual fijo" },
        ]}
        onChange={setPayrollMode}
      />
      {payrollMode === "MONTHLY_FIXED" && (
        <AdminField label="Salario mensual" value={monthlySalary} onChangeText={setMonthlySalary} icon="cash-outline" keyboardType="numeric" />
      )}
      <AdminField label="Válido desde (primer día del mes)" value={validFrom} onChangeText={setValidFrom} icon="calendar-outline" />
      <AdminField label="Válido hasta (último día del mes, opcional)" value={validTo} onChangeText={setValidTo} icon="calendar-outline" />
      <AdminSwitch label="Regla activa" value={status === "ACTIVO"} onValueChange={(value) => setStatus(value ? "ACTIVO" : "INACTIVO")} />
    </AdminModalShell>
  );
}

function AdminUserModal({
  visible,
  user,
  clients,
  onClose,
  onSaved,
}: {
  visible: boolean;
  user: AppData["users"][number] | null;
  clients: AppData["clients"];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [roleCode, setRoleCode] = useState<RoleCode>("COORDINATOR");
  const [clientIds, setClientIds] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState("");

  useEffect(() => {
    if (!visible) return;
    setFirstName(user?.firstName ?? "");
    setLastName(user?.lastName ?? "");
    setEmail(user?.email ?? "");
    setPhone(user?.phone ?? "");
    setRoleCode(roleCodeFromLabel(user?.role) ?? "COORDINATOR");
    setClientIds(user?.clientIds ?? []);
    setModalError("");
  }, [user, visible]);

  const save = async () => {
    if (!firstName.trim() || !lastName.trim() || !email.trim()) {
      setModalError("Nombre, apellido y correo son obligatorios.");
      return;
    }
    setSaving(true);
    setModalError("");
    try {
      if (user) {
        await updateAdminUserProfile({ userId: user.id, name: firstName, lastName, email, phone });
        await setUserRole(user.id, roleLabelFromCode(roleCode));
        const current = new Set(user.clientIds);
        const next = new Set(clientIds);
        await Promise.all([
          ...user.clientIds.filter((id) => !next.has(id)).map((id) => toggleUserClient(user.id, id, false)),
          ...clientIds.filter((id) => !current.has(id)).map((id) => toggleUserClient(user.id, id, true)),
        ]);
      } else {
        await createAdminUser({ name: firstName, lastName, email, phone, roleCode, clientIds });
      }
      Alert.alert(
        user ? "Usuario actualizado" : "Invitación enviada",
        user ? "Los datos del usuario fueron guardados." : "El usuario fue creado y recibirá la invitación por correo.",
      );
      await onSaved();
    } catch (cause) {
      setModalError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminModalShell visible={visible} title={user ? "Editar usuario" : "Crear usuario"} saving={saving} onClose={onClose} onSave={save}>
      <AdminField label="Nombre" value={firstName} onChangeText={setFirstName} icon="person-outline" />
      <AdminField label="Apellido" value={lastName} onChangeText={setLastName} icon="person-outline" />
      <AdminField label="Correo" value={email} onChangeText={setEmail} icon="mail-outline" keyboardType="email-address" />
      <AdminField label="Teléfono" value={phone} onChangeText={setPhone} icon="call-outline" keyboardType="phone-pad" />
      {modalError ? <Notice icon="alert-circle-outline" tone="error" text={modalError} /> : null}
      <AdminOptionChips
        label="Perfil"
        value={roleCode}
        options={[
          { id: "ADMIN", name: "Administrador" },
          { id: "DIRECTOR", name: "Director" },
          { id: "COORDINATOR", name: "Coordinador" },
          { id: "CLIENT", name: "Cliente" },
        ]}
        onChange={setRoleCode}
      />
      <View>
        <Label text="Clientes asignados" />
        <View style={styles.clientChips}>
          {clients.map((client) => {
            const selected = clientIds.includes(client.id);
            return (
              <Pressable
                key={client.id}
                style={[styles.clientChip, selected && styles.clientChipActive]}
                onPress={() => setClientIds((current) => selected ? current.filter((id) => id !== client.id) : [...current, client.id])}
              >
                <Text style={[styles.clientChipText, selected && styles.clientChipTextActive]}>{client.name}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </AdminModalShell>
  );
}

function AdminContractorEditModal({
  contractor,
  onClose,
  onSaved,
}: {
  contractor: Contractor | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState("");
  const [lastName, setLastName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [rh, setRh] = useState("");
  const [eps, setEps] = useState("");
  const [arl, setArl] = useState("");
  const [shirtSize, setShirtSize] = useState("");
  const [pantSize, setPantSize] = useState("");
  const [shoeSize, setShoeSize] = useState("");
  const [available, setAvailable] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!contractor) return;
    setName(contractor.name);
    setLastName(contractor.lastName);
    setBirthDate(contractor.birthDate ?? "");
    setPhone(contractor.phone ?? "");
    setEmail(contractor.email ?? "");
    setRh(contractor.rh ?? "");
    setEps(contractor.eps ?? "");
    setArl(contractor.arl ?? "");
    setShirtSize(contractor.shirtSize ?? "");
    setPantSize(contractor.pantSize ?? "");
    setShoeSize(contractor.shoeSize ?? "");
    setAvailable(contractor.available);
  }, [contractor]);

  const save = async () => {
    if (!contractor) return;
    setSaving(true);
    try {
      await updateAdminContractor({
        id: contractor.id,
        name,
        lastName,
        birthDate,
        phone,
        email,
        rh,
        eps,
        arl,
        shirtSize,
        pantSize,
        shoeSize,
        available,
      });
      await onSaved();
    } catch (cause) {
      Alert.alert("No fue posible guardar", errorMessage(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminModalShell visible={Boolean(contractor)} title="Editar contratista" saving={saving} onClose={onClose} onSave={save}>
      <AdminField label="Nombres" value={name} onChangeText={setName} icon="person-outline" />
      <AdminField label="Apellidos" value={lastName} onChangeText={setLastName} icon="person-outline" />
      <AdminField label="Fecha de nacimiento" value={birthDate} onChangeText={setBirthDate} icon="calendar-outline" />
      <AdminField label="Teléfono" value={phone} onChangeText={setPhone} icon="call-outline" />
      <AdminField label="Correo" value={email} onChangeText={setEmail} icon="mail-outline" />
      <AdminField label="RH" value={rh} onChangeText={setRh} icon="water-outline" />
      <AdminField label="EPS" value={eps} onChangeText={setEps} icon="medkit-outline" />
      <AdminField label="ARL" value={arl} onChangeText={setArl} icon="shield-checkmark-outline" />
      <AdminField label="Talla camisa" value={shirtSize} onChangeText={setShirtSize} icon="shirt-outline" />
      <AdminField label="Talla pantalón" value={pantSize} onChangeText={setPantSize} icon="resize-outline" />
      <AdminField label="Talla zapatos" value={shoeSize} onChangeText={setShoeSize} icon="walk-outline" />
      <AdminSwitch label="Disponibilidad" value={available} onValueChange={setAvailable} />
    </AdminModalShell>
  );
}

function AdminContractModal({
  contract,
  contractTypes,
  onClose,
  onSaved,
}: {
  contract: AdminData["contracts"][number] | null;
  contractTypes: AppData["contractTypes"];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [contractTypeId, setContractTypeId] = useState(0);
  const [statusId, setStatusId] = useState(1);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [observations, setObservations] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!contract) return;
    setContractTypeId(contract.contractTypeId ?? contractTypes[0]?.id ?? 0);
    setStatusId(contract.statusId ?? 1);
    setStartDate(contract.startDate ?? "");
    setEndDate(contract.endDate ?? "");
    setObservations(contract.observations ?? "");
  }, [contract, contractTypes]);

  const save = async () => {
    if (!contract || !contractTypeId || !statusId || !startDate) return;
    setSaving(true);
    try {
      await saveAdminContract({
        id: contract.id,
        contractorId: contract.contractorId,
        contractTypeId,
        statusId,
        startDate,
        endDate: endDate || null,
        observations,
      });
      await onSaved();
    } catch (cause) {
      Alert.alert("No fue posible guardar", errorMessage(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminModalShell visible={Boolean(contract)} title="Editar contrato" saving={saving} onClose={onClose} onSave={save}>
      <Text style={styles.cardTitle}>{contract?.contractorName}</Text>
      <AdminOptionChips label="Tipo de contrato" value={contractTypeId} options={contractTypes.map((type) => ({ id: type.id, name: type.name }))} onChange={setContractTypeId} />
      <AdminField label="Estado ID" value={String(statusId)} onChangeText={(value) => setStatusId(Number(value) || 0)} icon="flag-outline" keyboardType="numeric" />
      <AdminField label="Fecha inicio" value={startDate} onChangeText={setStartDate} icon="calendar-outline" />
      <AdminField label="Fecha fin" value={endDate} onChangeText={setEndDate} icon="calendar-outline" />
      <AdminField label="Observaciones" value={observations} onChangeText={setObservations} multiline />
    </AdminModalShell>
  );
}

function AdminClientModal({ visible, item, onClose, onSaved }: { visible: boolean; item: AdminData["clients"][number] | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState("");
  const [documentNumber, setDocumentNumber] = useState("");
  const [statementCity, setStatementCity] = useState("");
  const [nextStatementNumber, setNextStatementNumber] = useState("1");
  const [creditDays, setCreditDays] = useState("");
  const [error, setError] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!visible) return;
    setName(item?.name ?? "");
    setDocumentNumber(item?.documentNumber ?? "");
    setStatementCity(item?.statementCity ?? "");
    setNextStatementNumber(String(item?.nextStatementNumber ?? 1));
    setCreditDays(item ? String(item.creditDays) : "");
    setError("");
    setIsActive(item?.isActive ?? true);
  }, [item, visible]);
  return (
    <AdminModalShell visible={visible} title={item ? "Editar cliente" : "Crear cliente"} saving={saving} onClose={onClose} onSave={async () => {
      setSaving(true);
      try {
        if (!name.trim() || !statementCity.trim()) throw new Error("Completa nombre y ciudad del cliente.");
        if (!/^[1-9][0-9]*$/.test(nextStatementNumber) || !Number.isSafeInteger(Number(nextStatementNumber)) || Number(nextStatementNumber) > 2147483647) throw new Error("Próximo consecutivo: ingresa un entero entre 1 y 2.147.483.647.");
        if (!/^(0|[1-9][0-9]*)$/.test(creditDays) || !Number.isSafeInteger(Number(creditDays))) throw new Error("Días de crédito: ingresa un entero desde 0.");
        await saveAdminClient({ id: item?.id, name, documentNumber, statementCity, nextStatementNumber: Number(nextStatementNumber), creditDays: Number(creditDays), isActive });
        await onSaved();
      } catch (cause) {
        setError(errorMessage(cause));
      } finally {
        setSaving(false);
      }
    }}>
      <AdminField label="Nombre" value={name} onChangeText={setName} icon="business-outline" />
      <AdminField label="Documento" value={documentNumber} onChangeText={setDocumentNumber} icon="document-outline" />
      <AdminField label="Ciudad del cliente" value={statementCity} onChangeText={setStatementCity} icon="location-outline" />
      <AdminField label="Próximo consecutivo (Actas)" value={nextStatementNumber} onChangeText={setNextStatementNumber} icon="receipt-outline" keyboardType="numeric" />
      <AdminField label="Días de crédito" value={creditDays} onChangeText={setCreditDays} icon="calendar-outline" keyboardType="numeric" />
      {error ? <Notice icon="alert-circle-outline" text={error} tone="error" /> : null}
      <AdminSwitch label="Estado" value={isActive} onValueChange={setIsActive} />
    </AdminModalShell>
  );
}

function AdminAreaModal({ visible, item, clients, initialClientId = 0, onClose, onSaved }: { visible: boolean; item: AdminData["areas"][number] | null; clients: AdminData["clients"]; initialClientId?: number; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState("");
  const [clientId, setClientId] = useState(0);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!visible) return;
    setName(item?.name ?? "");
    const selectedClientId = item?.clientId ?? (initialClientId && clients.some((client) => client.id === initialClientId) ? initialClientId : clients[0]?.id ?? 0);
    setClientId(selectedClientId);
    setIsActive(item?.isActive ?? true);
  }, [clients, initialClientId, item, visible]);
  return (
    <AdminModalShell visible={visible} title={item ? "Editar área" : "Crear área"} saving={saving} onClose={onClose} onSave={async () => {
      setSaving(true);
      try {
        await saveAdminArea({ id: item?.id, clientId, name, isActive });
        await onSaved();
      } catch (cause) {
        Alert.alert("No fue posible guardar", errorMessage(cause));
      } finally {
        setSaving(false);
      }
    }}>
      <AdminField label="Nombre" value={name} onChangeText={setName} icon="map-outline" />
      <AdminOptionChips label="Cliente" value={clientId} options={clients.map((client) => ({ id: client.id, name: client.name }))} onChange={setClientId} />
      <AdminSwitch label="Estado" value={isActive} onValueChange={setIsActive} />
    </AdminModalShell>
  );
}

function AdminShiftModal({ visible, item, clients, areas, initialClientId = 0, initialAreaId = 0, onClose, onSaved }: { visible: boolean; item: AdminData["shifts"][number] | null; clients: AdminData["clients"]; areas: AdminData["areas"]; initialClientId?: number; initialAreaId?: number; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState("");
  const [clientId, setClientId] = useState(0);
  const [areaId, setAreaId] = useState(0);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!visible) return;
    setName(item?.name ?? "");
    const itemArea = item ? areas.find((area) => area.id === item.areaId) : null;
    const nextClientId = itemArea?.clientId
      ?? (initialClientId && clients.some((client) => client.id === initialClientId) ? initialClientId : clients[0]?.id ?? 0);
    const availableAreas = areas.filter((area) => area.clientId === nextClientId);
    const nextAreaId = item?.areaId
      ?? (initialAreaId && availableAreas.some((area) => area.id === initialAreaId) ? initialAreaId : availableAreas[0]?.id ?? 0);
    setClientId(nextClientId);
    setAreaId(nextAreaId);
    setIsActive(item?.isActive ?? true);
  }, [areas, clients, initialAreaId, initialClientId, item, visible]);
  const availableAreas = areas.filter((area) => area.clientId === clientId);
  return (
    <AdminModalShell visible={visible} title={item ? "Editar turno" : "Crear turno"} saving={saving} onClose={onClose} onSave={async () => {
      setSaving(true);
      try {
        await saveAdminShift({ id: item?.id, areaId, name, isActive });
        await onSaved();
      } catch (cause) {
        Alert.alert("No fue posible guardar", errorMessage(cause));
      } finally {
        setSaving(false);
      }
    }}>
      <AdminField label="Nombre" value={name} onChangeText={setName} icon="time-outline" />
      <AdminSelectField
        label="Empresa"
        icon="business-outline"
        value={clientId}
        options={clients.map((client) => ({ id: client.id, name: client.name }))}
        onChange={(next) => {
          const nextAreas = areas.filter((area) => area.clientId === next);
          setClientId(next);
          setAreaId(nextAreas[0]?.id ?? 0);
        }}
      />
      <AdminSelectField
        label="Área"
        icon="location-outline"
        value={areaId}
        disabled={!clientId}
        disabledText="Selecciona una empresa primero"
        options={availableAreas.map((area) => ({ id: area.id, name: area.name }))}
        onChange={setAreaId}
      />
      <AdminSwitch label="Estado" value={isActive} onValueChange={setIsActive} />
    </AdminModalShell>
  );
}

function AdminServiceRateModal({ visible, item, clients, areas, shifts, initialClientId, initialAreaId, onClose, onSaved }: { visible: boolean; item: AdminData["serviceRates"][number] | null; clients: AdminData["clients"]; areas: AdminData["areas"]; shifts: AdminData["shifts"]; initialClientId: number; initialAreaId: number; onClose: () => void; onSaved: () => void }) {
  const [clientId, setClientId] = useState(0);
  const [areaId, setAreaId] = useState(0);
  const [shiftId, setShiftId] = useState(0);
  const [salePrice, setSalePrice] = useState("");
  const [costPrice, setCostPrice] = useState("");
  const [validFrom, setValidFrom] = useState(todayIso());
  const [validTo, setValidTo] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!visible) return;
    const nextClientId = item?.clientId || initialClientId || clients[0]?.id || 0;
    const availableAreas = areas.filter((area) => area.clientId === nextClientId);
    const nextAreaId = item?.areaId ?? (initialAreaId && availableAreas.some((area) => area.id === initialAreaId) ? initialAreaId : availableAreas[0]?.id ?? 0);
    const availableShifts = shifts.filter((shift) => shift.areaId === nextAreaId);
    setClientId(nextClientId);
    setAreaId(nextAreaId);
    setShiftId(item?.shiftId ?? availableShifts[0]?.id ?? 0);
    setSalePrice(String(item?.salePrice ?? ""));
    setCostPrice(String(item?.costPrice ?? ""));
    setValidFrom(item?.validFrom ?? todayIso());
    setValidTo(item?.validTo ?? "");
  }, [areas, clients, initialAreaId, initialClientId, item, shifts, visible]);
  const availableAreas = areas.filter((area) => area.clientId === clientId);
  const availableShifts = shifts.filter((shift) => shift.areaId === areaId);
  return (
    <AdminModalShell visible={visible} title={item ? "Editar tarifa" : "Crear tarifa"} saving={saving} onClose={onClose} onSave={async () => {
      setSaving(true);
      try {
        if (!clientId || !areaId || !shiftId) throw new Error("Selecciona empresa, área y turno.");
        await saveAdminServiceRate({ id: item?.id, shiftId, salePrice: Number(salePrice), costPrice: Number(costPrice), validFrom, validTo: validTo || null });
        await onSaved();
      } catch (cause) {
        Alert.alert("No fue posible guardar", errorMessage(cause));
      } finally {
        setSaving(false);
      }
    }}>
      <AdminSelectField label="Empresa" icon="business-outline" value={clientId} options={clients.map((client) => ({ id: client.id, name: client.name }))} onChange={(next) => {
        const nextAreas = areas.filter((area) => area.clientId === next);
        const nextArea = nextAreas[0]?.id ?? 0;
        setClientId(next);
        setAreaId(nextArea);
        setShiftId(shifts.find((shift) => shift.areaId === nextArea)?.id ?? 0);
      }} />
      <AdminSelectField label="Área" icon="location-outline" value={areaId} disabled={!clientId} options={availableAreas.map((area) => ({ id: area.id, name: area.name }))} onChange={(next) => { setAreaId(next); setShiftId(shifts.find((shift) => shift.areaId === next)?.id ?? 0); }} />
      <AdminSelectField label="Turno" icon="time-outline" value={shiftId} disabled={!areaId} disabledText="Selecciona un área primero" options={availableShifts.map((shift) => ({ id: shift.id, name: shift.name }))} onChange={setShiftId} />
      <AdminField label="Precio venta" value={salePrice} onChangeText={setSalePrice} icon="cash-outline" keyboardType="numeric" />
      <AdminField label="Costo" value={costPrice} onChangeText={setCostPrice} icon="receipt-outline" keyboardType="numeric" />
      <AdminField label="Válido desde" value={validFrom} onChangeText={setValidFrom} icon="calendar-outline" />
      <AdminField label="Válido hasta" value={validTo} onChangeText={setValidTo} icon="calendar-outline" />
    </AdminModalShell>
  );
}

function AdminExtraRateModal({ visible, item, clients, areas, initialClientId, initialAreaId, onClose, onSaved }: { visible: boolean; item: AdminData["extraHourRates"][number] | null; clients: AdminData["clients"]; areas: AdminData["areas"]; initialClientId: number; initialAreaId: number; onClose: () => void; onSaved: () => void }) {
  const [clientId, setClientId] = useState(0);
  const [areaId, setAreaId] = useState(0);
  const [salePrice, setSalePrice] = useState("");
  const [costPrice, setCostPrice] = useState("");
  const [validFrom, setValidFrom] = useState(todayIso());
  const [validTo, setValidTo] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!visible) return;
    const nextClientId = item?.clientId || initialClientId || clients[0]?.id || 0;
    const availableAreas = areas.filter((area) => area.clientId === nextClientId);
    setClientId(nextClientId);
    setAreaId(item?.areaId ?? (initialAreaId && availableAreas.some((area) => area.id === initialAreaId) ? initialAreaId : availableAreas[0]?.id ?? 0));
    setSalePrice(String(item?.salePrice ?? ""));
    setCostPrice(item?.costPrice === null || item?.costPrice === undefined ? "" : String(item.costPrice));
    setValidFrom(item?.validFrom ?? todayIso());
    setValidTo(item?.validTo ?? "");
  }, [areas, clients, initialAreaId, initialClientId, item, visible]);
  const availableAreas = areas.filter((area) => area.clientId === clientId);
  return (
    <AdminModalShell visible={visible} title={item ? "Editar hora extra" : "Crear hora extra"} saving={saving} onClose={onClose} onSave={async () => {
      setSaving(true);
      try {
        if (!clientId || !areaId) throw new Error("Selecciona empresa y área.");
        const parsedSalePrice = Number(salePrice);
        const parsedCostPrice = Number(costPrice);
        if (salePrice.trim() === "" || !Number.isFinite(parsedSalePrice) || parsedSalePrice < 0) {
          throw new Error("Ingresa un precio de venta válido.");
        }
        if (costPrice.trim() === "" || !Number.isFinite(parsedCostPrice) || parsedCostPrice < 0) {
          throw new Error("Ingresa un precio de costo válido.");
        }
        await saveAdminExtraHourRate({ id: item?.id, areaId, salePrice: parsedSalePrice, costPrice: parsedCostPrice, validFrom, validTo: validTo || null });
        await onSaved();
      } catch (cause) {
        Alert.alert("No fue posible guardar", errorMessage(cause));
      } finally {
        setSaving(false);
      }
    }}>
      <AdminSelectField label="Empresa" icon="business-outline" value={clientId} options={clients.map((client) => ({ id: client.id, name: client.name }))} onChange={(next) => { setClientId(next); setAreaId(areas.find((area) => area.clientId === next)?.id ?? 0); }} />
      <AdminSelectField label="Área" icon="location-outline" value={areaId} disabled={!clientId} options={availableAreas.map((area) => ({ id: area.id, name: area.name }))} onChange={setAreaId} />
      <AdminField label="Precio venta hora extra" value={salePrice} onChangeText={setSalePrice} icon="cash-outline" keyboardType="numeric" />
      <AdminField label="Costo hora extra" value={costPrice} onChangeText={setCostPrice} icon="receipt-outline" keyboardType="numeric" />
      <AdminField label="Válido desde" value={validFrom} onChangeText={setValidFrom} icon="calendar-outline" />
      <AdminField label="Válido hasta" value={validTo} onChangeText={setValidTo} icon="calendar-outline" />
    </AdminModalShell>
  );
}

function AdminDirectExtraRateModal({ visible, item, onClose, onSaved }: {
  visible: boolean;
  item: AdminData["directExtraHourRates"][number] | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [rateType, setRateType] = useState<AdminData["directExtraHourRates"][number]["rateType"]>("DIURNA");
  const [hourlyAmount, setHourlyAmount] = useState("");
  const [validFrom, setValidFrom] = useState(todayIso());
  const [validTo, setValidTo] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setRateType(item?.rateType ?? "DIURNA");
    setHourlyAmount(item ? String(item.hourlyAmount) : "");
    setValidFrom(item?.validFrom ?? todayIso());
    setValidTo(item?.validTo ?? "");
  }, [item, visible]);

  return (
    <AdminModalShell visible={visible} title={item ? "Editar hora extra DIRECTO" : "Crear hora extra DIRECTO"} saving={saving} onClose={onClose} onSave={async () => {
      setSaving(true);
      try {
        const amount = Number(hourlyAmount);
        if (!hourlyAmount.trim() || !Number.isFinite(amount) || amount <= 0) throw new Error("Ingresa un valor por hora mayor que cero.");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(validFrom) || (validTo && !/^\d{4}-\d{2}-\d{2}$/.test(validTo))) {
          throw new Error("Usa fechas con formato AAAA-MM-DD.");
        }
        if (validTo && validTo < validFrom) throw new Error("La fecha final no puede ser anterior a la inicial.");
        await saveAdminDirectExtraHourRate({ id: item?.id, rateType, hourlyAmount: amount, validFrom, validTo: validTo || null });
        await onSaved();
      } catch (cause) {
        Alert.alert("No fue posible guardar", errorMessage(cause));
      } finally {
        setSaving(false);
      }
    }}>
      <AdminOptionChips label="Tipo de hora extra" value={rateType} options={[
        { id: "DIURNA", name: "Diurna" },
        { id: "NOCTURNA", name: "Nocturna" },
        { id: "FESTIVA", name: "Festiva" },
      ]} onChange={(next) => setRateType(next as AdminData["directExtraHourRates"][number]["rateType"])} />
      <AdminField label="Valor por hora" value={hourlyAmount} onChangeText={setHourlyAmount} icon="cash-outline" keyboardType="numeric" />
      <AdminField label="Válido desde" value={validFrom} onChangeText={setValidFrom} icon="calendar-outline" />
      <AdminField label="Válido hasta" value={validTo} onChangeText={setValidTo} icon="calendar-outline" />
      <Notice icon="information-circle-outline" text="Una tarifa ya utilizada no puede cambiar de tipo, valor ni fecha inicial. Para actualizarla, cierra su vigencia y crea otra." />
    </AdminModalShell>
  );
}

function AdminServiceUnitRateModal({ visible, item, clients, areas, unitTypes, initialClientId, initialAreaId, onClose, onSaved }: { visible: boolean; item: AdminData["serviceUnitRates"][number] | null; clients: AdminData["clients"]; areas: AdminData["areas"]; unitTypes: AdminData["serviceUnitTypes"]; initialClientId: number; initialAreaId: number; onClose: () => void; onSaved: () => void }) {
  const [clientId, setClientId] = useState(0);
  const [areaId, setAreaId] = useState(0);
  const [serviceUnitTypeId, setServiceUnitTypeId] = useState(0);
  const [salePrice, setSalePrice] = useState("");
  const [costPrice, setCostPrice] = useState("");
  const [validFrom, setValidFrom] = useState(todayIso());
  const [validTo, setValidTo] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!visible) return;
    const nextClientId = item?.clientId || initialClientId || clients[0]?.id || 0;
    const availableAreas = areas.filter((area) => area.clientId === nextClientId);
    setClientId(nextClientId);
    setAreaId(item?.areaId ?? (initialAreaId && availableAreas.some((area) => area.id === initialAreaId) ? initialAreaId : availableAreas[0]?.id ?? 0));
    setServiceUnitTypeId(item?.serviceUnitTypeId ?? unitTypes[0]?.id ?? 0);
    setSalePrice(String(item?.salePrice ?? ""));
    setCostPrice(String(item?.costPrice ?? ""));
    setValidFrom(item?.validFrom ?? todayIso());
    setValidTo(item?.validTo ?? "");
  }, [areas, clients, initialAreaId, initialClientId, item, unitTypes, visible]);
  const availableAreas = areas.filter((area) => area.clientId === clientId);
  return (
    <AdminModalShell visible={visible} title={item ? "Editar tarifa de descargue" : "Crear tarifa de descargue"} saving={saving} onClose={onClose} onSave={async () => {
      setSaving(true);
      try {
        if (!clientId || !areaId || !serviceUnitTypeId) throw new Error("Selecciona empresa, área y tipo de unidad.");
        await saveAdminServiceUnitRate({ id: item?.id, areaId, serviceUnitTypeId, salePrice: Number(salePrice), costPrice: Number(costPrice), validFrom, validTo: validTo || null });
        await onSaved();
      } catch (cause) {
        Alert.alert("No fue posible guardar", errorMessage(cause));
      } finally {
        setSaving(false);
      }
    }}>
      <AdminSelectField label="Empresa" icon="business-outline" value={clientId} options={clients.map((client) => ({ id: client.id, name: client.name }))} onChange={(next) => { setClientId(next); setAreaId(areas.find((area) => area.clientId === next)?.id ?? 0); }} />
      <AdminSelectField label="Área" icon="location-outline" value={areaId} disabled={!clientId} options={availableAreas.map((area) => ({ id: area.id, name: area.name }))} onChange={setAreaId} />
      <AdminSelectField label="Tipo de unidad" icon="cube-outline" value={serviceUnitTypeId} options={unitTypes.map((unit) => ({ id: unit.id, name: unit.name }))} onChange={setServiceUnitTypeId} />
      <AdminField label="Precio de venta por unidad" value={salePrice} onChangeText={setSalePrice} icon="cash-outline" keyboardType="numeric" />
      <AdminField label="Costo por unidad" value={costPrice} onChangeText={setCostPrice} icon="receipt-outline" keyboardType="numeric" />
      <AdminField label="Válido desde" value={validFrom} onChangeText={setValidFrom} icon="calendar-outline" />
      <AdminField label="Válido hasta" value={validTo} onChangeText={setValidTo} icon="calendar-outline" />
    </AdminModalShell>
  );
}

function AdminServiceUnitTypeModal({ visible, item, onClose, onSaved }: { visible: boolean; item: AdminData["serviceUnitTypes"][number] | null; onClose: () => void; onSaved: () => void }) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!visible) return;
    setCode(item?.code ?? "");
    setName(item?.name ?? "");
    setDescription(item?.description ?? "");
    setIsActive(item?.isActive ?? true);
  }, [item, visible]);
  return (
    <AdminModalShell visible={visible} title={item ? "Editar tipo de unidad" : "Crear tipo de unidad"} saving={saving} onClose={onClose} onSave={async () => {
      setSaving(true);
      try {
        if (!code.trim() || !name.trim()) throw new Error("Código y nombre son obligatorios.");
        await saveAdminServiceUnitType({ id: item?.id, code, name, description, isActive });
        await onSaved();
      } catch (cause) {
        Alert.alert("No fue posible guardar", errorMessage(cause));
      } finally {
        setSaving(false);
      }
    }}>
      <AdminField label="Código" value={code} onChangeText={setCode} icon="code-outline" />
      <AdminField label="Nombre" value={name} onChangeText={setName} icon="cube-outline" />
      <AdminField label="Descripción" value={description} onChangeText={setDescription} icon="document-text-outline" />
      <AdminSwitch label="Estado" value={isActive} onValueChange={setIsActive} />
    </AdminModalShell>
  );
}

function AdminCostConceptModal({ visible, item, onClose, onSaved }: { visible: boolean; item: AdminData["costConcepts"][number] | null; onClose: () => void; onSaved: () => void }) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState<"ACTIVO" | "INACTIVO">("ACTIVO");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!visible) return;
    setCode(item?.code ?? "");
    setName(item?.name ?? "");
    setDescription(item?.description ?? "");
    setCategory(item?.category ?? "");
    setStatus(item?.status ?? "ACTIVO");
  }, [item, visible]);
  return (
    <AdminModalShell visible={visible} title={item ? "Editar concepto" : "Crear concepto"} saving={saving} onClose={onClose} onSave={async () => {
      setSaving(true);
      try {
        await saveAdminCostConcept({ id: item?.id, code, name, description, category, status });
        await onSaved();
      } catch (cause) {
        Alert.alert("No fue posible guardar", errorMessage(cause));
      } finally {
        setSaving(false);
      }
    }}>
      <AdminField label="Código" value={code} onChangeText={setCode} icon="barcode-outline" />
      <AdminField label="Nombre" value={name} onChangeText={setName} icon="receipt-outline" />
      <AdminField label="Categoría" value={category} onChangeText={setCategory} icon="pricetags-outline" />
      <AdminField label="Descripción" value={description} onChangeText={setDescription} multiline />
      <AdminOptionChips label="Estado" value={status} options={[{ id: "ACTIVO", name: "Activo" }, { id: "INACTIVO", name: "Inactivo" }]} onChange={setStatus} />
    </AdminModalShell>
  );
}

function AdminCostRuleModal({ visible, item, initialContractTypeId = 0, contractTypes, concepts, onClose, onSaved }: { visible: boolean; item: AdminData["costRules"][number] | null; initialContractTypeId?: number; contractTypes: AppData["contractTypes"]; concepts: AdminData["costConcepts"]; onClose: () => void; onSaved: () => void }) {
  const [contractTypeId, setContractTypeId] = useState(0);
  const [costConceptId, setCostConceptId] = useState(0);
  const [calculationType, setCalculationType] = useState("FIXED_AMOUNT");
  const [value, setValue] = useState("");
  const [validFrom, setValidFrom] = useState(todayIso());
  const [validTo, setValidTo] = useState("");
  const [status, setStatus] = useState<"ACTIVO" | "INACTIVO">("ACTIVO");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!visible) return;
    const nextContractTypeId = item?.contractTypeId ?? (initialContractTypeId && contractTypes.some((type) => type.id === initialContractTypeId) ? initialContractTypeId : contractTypes[0]?.id ?? 0);
    setContractTypeId(nextContractTypeId);
    setCostConceptId(item?.costConceptId ?? concepts[0]?.id ?? 0);
    setCalculationType(item?.calculationType ?? "FIXED_AMOUNT");
    setValue(String(item?.value ?? ""));
    setValidFrom(item?.validFrom ?? todayIso());
    setValidTo(item?.validTo ?? "");
    setStatus(item?.status ?? "ACTIVO");
  }, [concepts, contractTypes, initialContractTypeId, item, visible]);
  return (
    <AdminModalShell visible={visible} title={item ? "Editar regla" : "Crear regla"} saving={saving} onClose={onClose} onSave={async () => {
      setSaving(true);
      try {
        await saveAdminCostRule({ id: item?.id, contractTypeId, costConceptId, calculationType, value: Number(value), validFrom, validTo: validTo || null, status });
        await onSaved();
      } catch (cause) {
        Alert.alert("No fue posible guardar", errorMessage(cause));
      } finally {
        setSaving(false);
      }
    }}>
      <AdminOptionChips label="Tipo de contrato" value={contractTypeId} options={contractTypes.map((type) => ({ id: type.id, name: type.name }))} onChange={setContractTypeId} />
      <AdminOptionChips label="Concepto" value={costConceptId} options={concepts.map((concept) => ({ id: concept.id, name: concept.name }))} onChange={setCostConceptId} />
      <AdminOptionChips
        label="Tipo de cálculo"
        value={calculationType}
        options={[
          { id: "FIXED_AMOUNT", name: "Valor fijo" },
          { id: "PERCENTAGE_OF_SALE", name: "% de venta" },
          { id: "PERCENTAGE_OF_BASE_COST", name: "% costo base" },
        ]}
        onChange={setCalculationType}
      />
      <AdminField label="Valor" value={value} onChangeText={setValue} icon="calculator-outline" keyboardType="numeric" />
      <AdminField label="Válido desde" value={validFrom} onChangeText={setValidFrom} icon="calendar-outline" />
      <AdminField label="Válido hasta" value={validTo} onChangeText={setValidTo} icon="calendar-outline" />
      <AdminOptionChips label="Estado" value={status} options={[{ id: "ACTIVO", name: "Activo" }, { id: "INACTIVO", name: "Inactivo" }]} onChange={setStatus} />
    </AdminModalShell>
  );
}

function AdminWorkwearModal({ visible, item, onClose, onSaved }: { visible: boolean; item: AdminData["workwearTypes"][number] | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!visible) return;
    setName(item?.name ?? "");
    setDescription(item?.description ?? "");
    setIsActive(item?.isActive ?? true);
  }, [item, visible]);
  return (
    <AdminModalShell visible={visible} title={item ? "Editar dotación" : "Crear dotación"} saving={saving} onClose={onClose} onSave={async () => {
      setSaving(true);
      try {
        await saveAdminWorkwearType({ id: item?.id, name, description, isActive });
        await onSaved();
      } catch (cause) {
        Alert.alert("No fue posible guardar", errorMessage(cause));
      } finally {
        setSaving(false);
      }
    }}>
      <AdminField label="Nombre" value={name} onChangeText={setName} icon="shirt-outline" />
      <AdminField label="Descripción" value={description} onChangeText={setDescription} multiline />
      <AdminSwitch label="Estado" value={isActive} onValueChange={setIsActive} />
    </AdminModalShell>
  );
}

function roleCodeFromLabel(label?: string): RoleCode | null {
  if (label === "Administrador") return "ADMIN";
  if (label === "Director/Gerente") return "DIRECTOR";
  if (label === "Coordinador") return "COORDINATOR";
  if (label === "Cliente") return "CLIENT";
  return null;
}

function roleLabelFromCode(code: RoleCode) {
  if (code === "ADMIN") return "Administrador";
  if (code === "DIRECTOR") return "Director/Gerente";
  if (code === "COORDINATOR") return "Coordinador";
  return "Cliente";
}

function Users({
  currentUserId,
  data,
  onChanged,
  onEdit,
}: {
  currentUserId: string;
  data: AppData;
  onChanged: () => void;
  onEdit?: (user: AppData["users"][number]) => void;
}) {
  return (
    <Page>
      <View>
        <Text style={styles.eyebrow}>CONTROL DE ACCESO</Text>
        <Text style={styles.greeting}>Usuarios y perfiles</Text>
        <Text style={styles.subtitle}>Versión 1: consulta y activación de usuarios existentes.</Text>
      </View>
      {data.users.map((user) => (
        <View key={user.id} style={styles.card}>
          <View style={styles.cardTop}>
            <Initials name={user.name} />
            <View style={styles.flex}>
              <Text style={styles.cardTitle}>{user.name}</Text>
              <Text style={styles.caption}>{user.email}</Text>
              <Text style={styles.cardMeta}>{user.role}{user.clients.length ? ` ⋅ ${user.clients.join(", ")}` : ""}</Text>
            </View>
            <Switch
              value={user.active}
              disabled={user.id === currentUserId}
              onValueChange={async (active) => {
                try {
                  await setUserActive(user.id, active);
                  await onChanged();
                } catch (cause) {
                  Alert.alert("No fue posible actualizar", errorMessage(cause));
                }
              }}
              trackColor={{ false: "#EDB8B8", true: "#A9D8C4" }}
              thumbColor={user.active ? C.green : C.red}
            />
          </View>
          <View style={styles.adminActions}>
            {onEdit ? (
              <Pressable style={styles.adminRoleButton} onPress={() => onEdit(user)}>
                <Ionicons name="create-outline" size={17} color={C.navy} />
                <Text style={styles.adminRoleText}>Editar usuario</Text>
              </Pressable>
            ) : null}
            <Pressable
              disabled={user.id === currentUserId}
              style={[styles.adminRoleButton, user.id === currentUserId && styles.buttonDisabled]}
              onPress={async () => {
                const roles = ["Administrador", "Director/Gerente", "Coordinador", "Cliente"];
                const currentIndex = Math.max(0, roles.indexOf(user.role));
                const nextRole = roles[(currentIndex + 1) % roles.length];
                try {
                  await setUserRole(user.id, nextRole);
                  await onChanged();
                } catch (cause) {
                  Alert.alert("No fue posible asignar el perfil", errorMessage(cause));
                }
              }}
            >
              <Ionicons name="shield-checkmark-outline" size={17} color={C.navy} />
              <Text style={styles.adminRoleText}>Cambiar perfil</Text>
            </Pressable>
            <View style={styles.clientChips}>
              {data.clients.map((client) => {
                const assigned = user.clientIds.includes(client.id);
                return (
                  <Pressable
                    key={client.id}
                    style={[styles.clientChip, assigned && styles.clientChipActive]}
                    onPress={async () => {
                      try {
                        await toggleUserClient(user.id, client.id, !assigned);
                        await onChanged();
                      } catch (cause) {
                        Alert.alert("No fue posible asignar el cliente", errorMessage(cause));
                      }
                    }}
                  >
                    <Text style={[styles.clientChipText, assigned && styles.clientChipTextActive]}>
                      {client.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      ))}
    </Page>
  );
}

function Page({
  children,
  loading = false,
  onRefresh,
}: {
  children: React.ReactNode;
  loading?: boolean;
  onRefresh?: () => void;
}) {
  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={styles.pageContent}
      refreshControl={onRefresh ? <RefreshControl refreshing={loading} onRefresh={onRefresh} tintColor={C.navy} /> : undefined}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

function Input(props: React.ComponentProps<typeof TextInput> & { icon: IconName }) {
  const { icon, ...inputProps } = props;
  return (
    <View style={styles.inputWrap}>
      <Ionicons name={icon} size={20} color={C.muted} />
      <TextInput placeholderTextColor="#929BAD" style={styles.input} {...inputProps} />
    </View>
  );
}

function DropdownModal({
  visible,
  title,
  options,
  selectedId,
  searchable = false,
  searchPlaceholder = "Buscar",
  onClose,
  onSelect,
}: {
  visible: boolean;
  title: string;
  options: { id: number; name: string; detail?: string }[];
  selectedId: number;
  searchable?: boolean;
  searchPlaceholder?: string;
  onClose: () => void;
  onSelect: (id: number) => void;
}) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!visible) setQuery("");
  }, [visible]);

  const normalizedQuery = query.trim().toLocaleLowerCase("es").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const visibleOptions = options.filter((option) => {
    const normalizedName = option.name.toLocaleLowerCase("es").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return normalizedName.includes(normalizedQuery);
  });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.dropdownCard}>
          <View style={styles.between}>
            <Text style={styles.formTitle}>{title}</Text>
            <Pressable style={styles.iconButton} onPress={onClose}>
              <Ionicons name="close" size={20} color={C.ink} />
            </Pressable>
          </View>
          {searchable && (
            <Input
              icon="search-outline"
              value={query}
              onChangeText={setQuery}
              placeholder={searchPlaceholder}
              autoCapitalize="words"
              autoCorrect={false}
            />
          )}
          <ScrollView
            style={styles.dropdownList}
            contentContainerStyle={styles.dropdownListContent}
            keyboardShouldPersistTaps="handled"
          >
            {visibleOptions.length === 0 ? (
              <View style={styles.dropdownEmpty}>
                <Ionicons name="search-outline" size={25} color={C.muted} />
                <Text style={styles.subtitle}>No se encontraron resultados.</Text>
              </View>
            ) : (
              visibleOptions.map((option) => {
                const selected = option.id === selectedId;
                return (
                  <Pressable
                    key={option.id}
                    style={[styles.dropdownOption, selected && styles.dropdownOptionSelected]}
                    onPress={() => onSelect(option.id)}
                  >
                    <View style={styles.flex}>
                      <Text style={[styles.dropdownOptionText, selected && styles.dropdownOptionTextSelected]}>
                        {option.name}
                      </Text>
                      {option.detail ? <Text style={styles.caption}>Documento: {option.detail}</Text> : null}
                    </View>
                    <Ionicons
                      name={selected ? "checkmark-circle" : "chevron-forward"}
                      size={20}
                      color={selected ? C.navy : C.muted}
                    />
                  </Pressable>
                );
              })
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Choice({
  label,
  value,
  icon,
  disabled,
  onPress,
}: {
  label: string;
  value: string;
  icon: IconName;
  disabled?: boolean;
  onPress?: () => void;
}) {
  return (
    <View>
      <Label text={label} />
      <Pressable style={[styles.inputWrap, disabled && styles.disabled]} onPress={onPress} disabled={disabled}>
        <Ionicons name={icon} size={19} color={disabled ? "#9AA2B2" : C.navy} />
        <Text style={styles.choiceText}>{value}</Text>
        {!disabled && <Ionicons name="chevron-down" size={18} color={C.muted} />}
      </Pressable>
    </View>
  );
}

function FormCard({ title, children }: { title: string; children: React.ReactNode }) {
  return <View style={styles.formCard}><Text style={styles.formTitle}>{title}</Text>{children}</View>;
}

function PrimaryButton({
  label,
  icon,
  onPress,
  disabled,
}: {
  label: string;
  icon?: IconName;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable style={[styles.primaryButton, disabled && styles.buttonDisabled]} onPress={onPress} disabled={disabled}>
      {icon && <Ionicons name={icon} size={19} color={C.white} />}
      <Text style={styles.primaryButtonText}>{label}</Text>
    </Pressable>
  );
}

function SecondaryButton({
  label,
  icon,
  onPress,
  destructive,
  disabled,
}: {
  label: string;
  icon?: IconName;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
}) {
  const color = destructive ? C.red : C.navy;
  return (
    <Pressable style={[styles.secondaryButton, destructive && styles.destructiveButton, disabled && styles.buttonDisabled]} onPress={onPress} disabled={disabled}>
      {icon && <Ionicons name={icon} size={19} color={color} />}
      <Text style={[styles.secondaryButtonText, destructive && { color: C.red }]}>{label}</Text>
    </Pressable>
  );
}

function StatusBadge({ status }: { status: OperationStatus }) {
  const config = {
    CERRADO: [C.green, C.greenBg, "checkmark-circle-outline"],
    EN_CURSO: [C.yellow, C.yellowBg, "time-outline"],
    PENDIENTE: [C.red, C.redBg, "alert-circle-outline"],
    CAMBIOS_SOLICITADOS: [C.orange, C.orangeBg, "refresh-outline"],
  }[status] as [string, string, IconName];
  return (
    <View style={[styles.badge, { backgroundColor: config[1] }]}>
      <Ionicons name={config[2]} size={13} color={config[0]} />
      <Text style={[styles.badgeText, { color: config[0] }]}>{status.replaceAll("_", " ")}</Text>
    </View>
  );
}

function RequestBadge({ status }: { status: PersonnelRequest["status"] }) {
  const good = status === "ATENDIDA";
  const bad = status === "CANCELADA";
  return <StatusPill good={good} text={status} neutral={!good && !bad} />;
}

function ContractStatusPill({ status }: { status: Contractor["contractStatus"] }) {
  if (status === "ACTIVO") return <StatusPill good text="ACTIVO" />;
  if (status === "PROGRAMADO") return <StatusPill good={false} neutral text="PROGRAMADO" />;
  if (status === "PENDIENTE") return <StatusPill good={false} neutral text="PENDIENTE" />;
  return <StatusPill good={false} text="INACTIVO" />;
}

function StatusPill({ good, text, neutral = false }: { good: boolean; text: string; neutral?: boolean }) {
  const color = neutral ? C.yellow : good ? C.green : C.red;
  const background = neutral ? C.yellowBg : good ? C.greenBg : C.redBg;
  return <View style={[styles.pill, { backgroundColor: background }]}><Text style={[styles.pillText, { color }]}>{text}</Text></View>;
}

function Kpi({ value, label, icon, detail }: { value: string; label: string; icon: IconName; detail?: string }) {
  return (
    <View style={styles.kpi}>
      <Ionicons name={icon} size={21} color={C.navy} />
      <Text style={styles.kpiValue}>{value}</Text>
      <Text style={styles.caption}>{label}</Text>
      {detail && <Text style={styles.caption}>{detail}</Text>}
    </View>
  );
}

function Stat({ value, label, icon }: { value: string; label: string; icon: IconName }) {
  return (
    <View style={styles.statCard}>
      <View style={styles.statIcon}><Ionicons name={icon} size={20} color={C.navy} /></View>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.caption}>{label}</Text>
    </View>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return <View style={styles.miniStat}><Text style={styles.miniValue}>{value}</Text><Text style={styles.caption}>{label}</Text></View>;
}

function SectionTitle({ title, action }: { title: string; action?: string }) {
  return <View style={styles.between}><Text style={styles.sectionTitle}>{title}</Text>{action && <Text style={styles.link}>{action}</Text>}</View>;
}

function Notice({ icon, text, tone }: { icon: IconName; text: string; tone?: "error" }) {
  return (
    <View style={[styles.notice, tone === "error" && styles.noticeError]}>
      <Ionicons name={icon} size={20} color={tone === "error" ? C.red : C.navy} />
      <Text style={[styles.noticeText, tone === "error" && { color: C.red }]}>{text}</Text>
    </View>
  );
}

function InfoCard({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <View style={styles.formCard}>
      <Text style={styles.formTitle}>{title}</Text>
      {rows.map(([label, value]) => (
        <View key={label} style={styles.infoRow}>
          <Text style={styles.caption}>{label}</Text>
          <Text style={styles.infoValue}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

function Initials({ name }: { name: string }) {
  const initials = name.split(" ").slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  return <View style={styles.initials}><Text style={styles.initialsText}>{initials}</Text></View>;
}

function Label({ text }: { text: string }) {
  return <Text style={styles.fieldLabel}>{text}</Text>;
}

function EmptyState({ icon, text }: { icon: IconName; text: string }) {
  return <View style={styles.empty}><Ionicons name={icon} size={32} color={C.muted} /><Text style={styles.subtitle}>{text}</Text></View>;
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <View style={styles.center}><Ionicons name="cloud-offline-outline" size={42} color={C.red} /><Text style={styles.errorTitle}>No pudimos cargar la información</Text><Text style={styles.subtitle}>{message}</Text><PrimaryButton label="Reintentar" icon="refresh" onPress={onRetry} /></View>;
}

function CenteredState({ label }: { label: string }) {
  return <SafeAreaProvider><SafeAreaView style={styles.center}><ActivityIndicator size="large" color={C.navy} /><Text style={styles.subtitle}>{label}</Text></SafeAreaView></SafeAreaProvider>;
}

function BottomNav({
  tabs,
  active,
  onPress,
}: {
  tabs: { label: string; icon: TabIconName; screen: Screen }[];
  active: Screen;
  onPress: (screen: Screen) => void;
}) {
  const insets = useSafeAreaInsets();
  const androidBottomInset = Platform.OS === "android" ? Math.max(insets.bottom, 12) : 0;

  return (
    <View style={[styles.bottomNav, androidBottomInset > 0 && { paddingBottom: androidBottomInset }]}>
      {tabs.map((tab) => {
        const selected = active === tab.screen;
        return (
          <Pressable key={tab.screen} style={styles.tab} onPress={() => onPress(tab.screen)}>
            <View style={[styles.tabIcon, selected && styles.tabIconActive]}>
              {tab.icon === "hard-hat"
                ? <MaterialCommunityIcons name="hard-hat" size={20} color={selected ? C.white : C.muted} />
                : <Ionicons name={tab.icon} size={20} color={selected ? C.white : C.muted} />}
            </View>
            <Text style={[styles.tabLabel, selected && styles.tabLabelActive]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  body: { flex: 1 },
  flex: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  page: { flex: 1 },
  pageContent: { padding: 18, paddingBottom: 34, gap: 14 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16, padding: 28, backgroundColor: C.bg },
  loginPage: { flex: 1 },
  loginScroll: { flexGrow: 1, justifyContent: "center", padding: 22, gap: 24 },
  loginLogo: { width: 280, height: 120, alignSelf: "center" },
  loginCard: { backgroundColor: C.white, borderRadius: 24, padding: 22, gap: 12, shadowColor: C.ink, shadowOpacity: 0.08, shadowRadius: 20, elevation: 4 },
  loginTitle: { color: C.ink, fontSize: 24, fontWeight: "800" },
  loginOptions: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  loginFooter: { textAlign: "center", color: "#929BAD", fontSize: 11 },
  checkbox: { width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, borderColor: C.line, alignItems: "center", justifyContent: "center" },
  checkboxOn: { backgroundColor: C.navy, borderColor: C.navy },
  header: { minHeight: 68, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: C.bg },
  headerLeft: { flex: 1, flexDirection: "row", alignItems: "center", gap: 11 },
  headerLogo: { width: 34, height: 34 },
  headerTitle: { color: C.ink, fontSize: 18, fontWeight: "800" },
  publicHero: { backgroundColor: C.white, borderRadius: 22, padding: 17, flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderColor: C.line },
  avatar: { width: 39, height: 39, borderRadius: 13, backgroundColor: C.navy, alignItems: "center", justifyContent: "center" },
  avatarText: { color: C.white, fontSize: 12, fontWeight: "900" },
  iconButton: { width: 39, height: 39, borderRadius: 13, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, alignItems: "center", justifyContent: "center" },
  eyebrow: { color: C.orange, fontSize: 10, fontWeight: "900", letterSpacing: 1 },
  greeting: { color: C.ink, fontSize: 24, fontWeight: "800", marginTop: 4 },
  detailTitle: { color: C.ink, fontSize: 25, fontWeight: "900", marginTop: 3 },
  subtitle: { color: C.muted, fontSize: 13, lineHeight: 19 },
  caption: { color: C.muted, fontSize: 10, lineHeight: 15 },
  smallText: { color: C.muted, fontSize: 13 },
  link: { color: C.navy, fontSize: 11, fontWeight: "800" },
  destructiveLink: { color: C.red, fontSize: 11, fontWeight: "800" },
  errorText: { color: C.red, fontSize: 12, lineHeight: 17 },
  errorTitle: { color: C.ink, fontSize: 18, fontWeight: "800", textAlign: "center" },
  inputWrap: { minHeight: 52, borderWidth: 1, borderColor: C.line, borderRadius: 14, flexDirection: "row", alignItems: "center", paddingHorizontal: 14, gap: 10, backgroundColor: "#FBFCFE" },
  input: { flex: 1, color: C.ink, fontSize: 14, paddingVertical: 10 },
  disabled: { backgroundColor: "#F1F3F7" },
  choiceText: { flex: 1, color: C.ink, fontSize: 13 },
  fieldLabel: { color: C.ink, fontSize: 12, fontWeight: "700", marginBottom: 6 },
  textArea: { minHeight: 100, borderWidth: 1, borderColor: C.line, borderRadius: 13, padding: 13, color: C.ink, fontSize: 12, lineHeight: 18, textAlignVertical: "top", backgroundColor: "#FBFCFE" },
  primaryButton: { flex: 1, minHeight: 52, borderRadius: 15, paddingHorizontal: 14, backgroundColor: C.navy, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  primaryButtonText: { color: C.white, fontSize: 13, fontWeight: "800" },
  secondaryButton: { flex: 1, minHeight: 52, borderRadius: 15, paddingHorizontal: 12, backgroundColor: C.white, borderWidth: 1.5, borderColor: C.navy, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  secondaryButtonText: { color: C.navy, fontSize: 12, fontWeight: "800" },
  destructiveButton: { borderColor: C.red },
  buttonDisabled: { opacity: 0.45 },
  actionRow: { flexDirection: "row", gap: 10 },
  noveltyChoiceRow: { flexDirection: "row", gap: 10 },
  noveltyChoice: { flex: 1, minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: C.line, alignItems: "center", justifyContent: "center", backgroundColor: C.white },
  noveltyChoiceSelected: { borderColor: C.navy, backgroundColor: C.blueBg },
  noveltyChoiceTextSelected: { color: C.navy },
  auditEntry: { flexDirection: "row", alignItems: "flex-start", gap: 9, marginTop: 12 },
  auditDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: C.orange, marginTop: 7 },
  rowActions: { flexDirection: "row", gap: 10 },
  kpiRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  clientKpiGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  clientKpiCell: { flexBasis: 130, flexGrow: 1 },
  kpi: { flexBasis: 145, flexGrow: 1, minHeight: 105, borderRadius: 17, padding: 13, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, gap: 5 },
  kpiValue: { color: C.ink, fontSize: 22, fontWeight: "900", fontVariant: ["tabular-nums"] },
  card: { backgroundColor: C.white, borderRadius: 18, padding: 14, gap: 11, borderWidth: 1, borderColor: C.line },
  centerCard: { minHeight: 120, backgroundColor: C.white, borderRadius: 18, padding: 18, borderWidth: 1, borderColor: C.line, alignItems: "center", justifyContent: "center" },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 11 },
  cardTitle: { color: C.ink, fontSize: 15, fontWeight: "800" },
  cardMeta: { color: C.muted, fontSize: 11, marginTop: 3 },
  description: { color: C.muted, fontSize: 12, lineHeight: 18 },
  dateBadge: { width: 45, height: 50, borderRadius: 13, backgroundColor: C.blueBg, alignItems: "center", justifyContent: "center" },
  dateDay: { color: C.navy, fontSize: 17, fontWeight: "900" },
  badge: { maxWidth: 112, borderRadius: 99, paddingHorizontal: 8, paddingVertical: 6, flexDirection: "row", alignItems: "center", gap: 4 },
  badgeText: { fontSize: 8, fontWeight: "900", flexShrink: 1 },
  pill: { borderRadius: 99, paddingHorizontal: 8, paddingVertical: 6 },
  pillText: { fontSize: 8, fontWeight: "900" },
  alertCard: { borderRadius: 17, padding: 14, flexDirection: "row", alignItems: "center", gap: 11, backgroundColor: C.redBg, borderWidth: 1, borderColor: "#F5CDCD" },
  alertTitle: { color: C.red, fontSize: 13, fontWeight: "800" },
  changesRequestedAlertCard: { borderRadius: 17, padding: 14, flexDirection: "row", alignItems: "center", gap: 11, backgroundColor: C.orangeBg, borderWidth: 1, borderColor: "#FFD4C4" },
  changesRequestedAlertTitle: { color: C.orange, fontSize: 13, fontWeight: "800" },
  operationFilterRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  operationFilterChip: { minHeight: 34, paddingHorizontal: 10, borderRadius: 99, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: C.orangeBg, borderWidth: 1, borderColor: "#FFD4C4" },
  operationFilterChipText: { color: C.orange, fontSize: 10, fontWeight: "800" },
  pendingContractorsCard: { borderRadius: 17, padding: 14, flexDirection: "row", alignItems: "center", gap: 11, backgroundColor: C.orangeBg, borderWidth: 1, borderColor: "#FFD4C4" },
  pendingContractorsTitle: { color: C.orange, fontSize: 13, fontWeight: "800" },
  staffFilters: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  staffFilterButton: { flexBasis: 145, flexGrow: 1, minHeight: 58, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 11, borderRadius: 14, backgroundColor: C.white, borderWidth: 1, borderColor: C.line },
  staffFilterButtonActive: { backgroundColor: C.blueBg, borderColor: "#CED9F6" },
  staffFilterButtonDisabled: { opacity: 0.55 },
  staffFilterLabel: { color: C.muted, fontSize: 9, fontWeight: "800", textTransform: "uppercase" },
  staffFilterValue: { color: C.navy, fontSize: 11, lineHeight: 14, fontWeight: "800", marginTop: 2 },
  staffFilterNotice: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 },
  staffFilterRetry: { color: C.navy, fontSize: 11, fontWeight: "800" },
  heroCard: { backgroundColor: C.white, borderRadius: 20, padding: 18, gap: 18, borderWidth: 1, borderColor: C.line },
  summaryRow: { flexDirection: "row", paddingTop: 14, borderTopWidth: 1, borderTopColor: C.line },
  miniStat: { flex: 1, alignItems: "center" },
  miniValue: { color: C.ink, fontSize: 16, fontWeight: "900", textAlign: "center" },
  sectionTitle: { color: C.ink, fontSize: 16, fontWeight: "800" },
  historyHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  smallActionButton: { minHeight: 38, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, flexDirection: "row", alignItems: "center", gap: 6 },
  smallActionText: { color: C.navy, fontSize: 10, fontWeight: "800" },
  dateFilterButton: { minHeight: 42, maxWidth: "58%", paddingHorizontal: 11, borderRadius: 13, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, flexDirection: "row", alignItems: "center", gap: 6 },
  dateFilterText: { color: C.navy, fontSize: 10, fontWeight: "800", flexShrink: 1 },
  notice: { flexDirection: "row", alignItems: "flex-start", gap: 10, padding: 13, borderRadius: 15, backgroundColor: C.blueBg, borderWidth: 1, borderColor: "#CED9F6" },
  noticeError: { backgroundColor: C.redBg, borderColor: "#F5CDCD" },
  noticeText: { flex: 1, color: C.navy, fontSize: 11, lineHeight: 17 },
  policyCheckRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, padding: 13, borderRadius: 15, backgroundColor: C.blueBg, borderWidth: 1, borderColor: "#CED9F6" },
  personRow: { backgroundColor: C.white, borderRadius: 15, padding: 13, flexDirection: "row", alignItems: "center", gap: 11, borderWidth: 1, borderColor: C.line, marginBottom: 8 },
  personRowPlain: { flexDirection: "row", alignItems: "center", gap: 11 },
  personName: { color: C.ink, fontSize: 13, fontWeight: "800" },
  initials: { width: 42, height: 42, borderRadius: 13, backgroundColor: C.blueBg, alignItems: "center", justifyContent: "center" },
  initialsText: { color: C.navy, fontSize: 12, fontWeight: "900" },
  formCard: { backgroundColor: C.white, borderRadius: 20, padding: 17, gap: 12, borderWidth: 1, borderColor: C.line },
  formTitle: { color: C.ink, fontSize: 16, fontWeight: "800" },
  uploadCard: { minHeight: 74, borderRadius: 16, padding: 13, flexDirection: "row", alignItems: "center", gap: 11, backgroundColor: "#FBFCFE", borderWidth: 1, borderColor: C.line },
  sourceOption: { minHeight: 76, borderRadius: 16, padding: 13, flexDirection: "row", alignItems: "center", gap: 11, backgroundColor: "#FBFCFE", borderWidth: 1, borderColor: C.line },
  cameraShell: { flex: 1, backgroundColor: C.bg },
  cameraHeader: { minHeight: 76, paddingHorizontal: 18, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.line },
  cameraStage: { flex: 1, justifyContent: "center", backgroundColor: "#080B12" },
  cameraView: { flex: 1 },
  selfieCameraFrame: { width: "100%", maxWidth: 560, aspectRatio: 1, alignSelf: "center", position: "relative", overflow: "hidden", backgroundColor: "#080B12" },
  selfieMaskOverlay: { ...StyleSheet.absoluteFillObject, alignItems: "center" },
  selfieFaceGuide: { position: "absolute", left: "29%", top: "8%", width: "42%", height: "43%", borderRadius: 999, borderWidth: 3, borderColor: "rgba(255,255,255,0.96)", backgroundColor: "rgba(255,255,255,0.04)" },
  selfieNeckGuide: { position: "absolute", left: "37%", top: "44%", width: "26%", height: "18%", borderRadius: 18, borderWidth: 2, borderColor: "rgba(255,255,255,0.72)", borderTopWidth: 0 },
  selfieShoulderGuide: { position: "absolute", left: "10%", top: "58%", width: "80%", height: "20%", borderBottomWidth: 3, borderLeftWidth: 2, borderRightWidth: 2, borderColor: "rgba(255,255,255,0.76)", borderBottomLeftRadius: 90, borderBottomRightRadius: 90 },
  selfieMaskText: { position: "absolute", left: 22, right: 22, bottom: 24, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16, overflow: "hidden", backgroundColor: "rgba(8,11,18,0.66)", color: C.white, fontSize: 13, fontWeight: "800", textAlign: "center" },
  cameraPermission: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24, backgroundColor: C.bg },
  cameraControls: { padding: 18, gap: 10, backgroundColor: C.white },
  cameraInstruction: { color: C.ink, fontSize: 15, fontWeight: "800", textAlign: "center" },
  capturePreviewContent: { padding: 18, gap: 14 },
  previewCard: { backgroundColor: C.white, borderRadius: 18, padding: 14, gap: 12, borderWidth: 1, borderColor: C.line },
  cedulaPreviewImage: { width: "100%", height: 220, borderRadius: 14, backgroundColor: "#F8FAFF" },
  selfiePreview: { width: 116, height: 116, borderRadius: 24, alignSelf: "center", backgroundColor: "#F8FAFF" },
  selfieLargePreview: { width: "100%", height: 420, borderRadius: 22, backgroundColor: "#F8FAFF" },
  emptyPreview: { height: 160, borderRadius: 14, borderWidth: 1, borderStyle: "dashed", borderColor: C.line, alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: "#FBFCFE" },
  activationCard: { backgroundColor: C.white, borderRadius: 20, padding: 17, gap: 12, borderWidth: 1, borderColor: "#FFD4C4" },
  activationProgressWrap: { height: 7, borderRadius: 99, backgroundColor: "#FFE7DE", overflow: "hidden" },
  activationProgressFill: { height: "100%", borderRadius: 99, backgroundColor: C.orange },
  boundedList: { maxHeight: 250 },
  counter: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 16, backgroundColor: C.bg, borderRadius: 13, padding: 10 },
  counterValue: { color: C.ink, fontSize: 13, fontWeight: "800" },
  fab: { width: 49, height: 49, borderRadius: 16, backgroundColor: C.orange, alignItems: "center", justifyContent: "center" },
  profileHero: { borderRadius: 22, padding: 22, alignItems: "center", gap: 8 },
  profileInitials: { width: 74, height: 74, borderRadius: 24, backgroundColor: "rgba(255,255,255,0.16)", alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "rgba(255,255,255,0.4)" },
  profilePhoto: { width: 74, height: 74, borderRadius: 24, backgroundColor: "rgba(255,255,255,0.16)", borderWidth: 2, borderColor: "rgba(255,255,255,0.4)" },
  photoPreviewBackdrop: { flex: 1, backgroundColor: "rgba(8,11,18,0.88)", alignItems: "center", justifyContent: "center", padding: 22 },
  photoPreviewClose: { position: "absolute", top: 54, right: 22, zIndex: 2, width: 46, height: 46, borderRadius: 16, backgroundColor: C.white, alignItems: "center", justifyContent: "center" },
  photoPreviewImage: { width: "100%", height: "78%", borderRadius: 24 },
  profileInitialsText: { color: C.white, fontSize: 23, fontWeight: "900" },
  profileName: { color: C.white, fontSize: 21, fontWeight: "900" },
  profileMeta: { color: "#C6D0E8", fontSize: 11 },
  infoRow: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingTop: 9, borderTopWidth: 1, borderTopColor: "#F0F2F6" },
  infoValue: { color: C.ink, fontSize: 11, fontWeight: "700", maxWidth: "58%", textAlign: "right" },
  extra: { color: C.navy, fontSize: 11, fontWeight: "900" },
  documentsSection: { gap: 10 },
  workwearWarehouseHeader: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 4 },
  workwearWarehouseHeading: { flexDirection: "row", alignItems: "center", gap: 10, flexShrink: 1 },
  workwearWarehouseAdd: { minHeight: 44, borderRadius: 13, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, backgroundColor: C.navy },
  workwearWarehouseAddText: { color: C.white, fontSize: 12, fontWeight: "800" },
  workwearWarehouseGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  workwearWarehouseCard: { minWidth: 126, minHeight: 112, borderRadius: 16, padding: 15, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, justifyContent: "space-between", gap: 10 },
  workwearWarehouseCardTitle: { color: C.ink, fontSize: 13, lineHeight: 18, fontWeight: "800" },
  workwearWarehouseCardCount: { flexDirection: "row", alignItems: "baseline", gap: 6 },
  workwearWarehouseCardValue: { color: C.navy, fontSize: 28, lineHeight: 32, fontWeight: "900", fontVariant: ["tabular-nums"] },
  workwearWarehouseCardUnit: { color: C.muted, fontSize: 11, fontWeight: "600" },
  workwearSummaryGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  workwearSummaryCard: { width: "48.5%", minWidth: 138, backgroundColor: C.white, borderRadius: 14, padding: 10, gap: 2, borderWidth: 1, borderColor: C.line },
  workwearSummaryTitle: { color: C.ink, fontSize: 12, fontWeight: "900" },
  workwearSummaryValue: { color: C.navy, fontSize: 18, fontWeight: "900", lineHeight: 22 },
  workwearSummaryMeta: { color: C.muted, fontSize: 9, lineHeight: 13 },
  documentRow: { minHeight: 76, backgroundColor: C.white, borderRadius: 17, padding: 13, flexDirection: "row", alignItems: "center", gap: 11, borderWidth: 1, borderColor: C.line },
  pdfIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: C.orangeBg, alignItems: "center", justifyContent: "center" },
  documentError: { gap: 8, padding: 14, borderRadius: 15, backgroundColor: C.redBg, borderWidth: 1, borderColor: "#F5CDCD" },
  retryLink: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" },
  documentPreview: { flex: 1, backgroundColor: C.bg },
  documentPreviewHeader: { minHeight: 74, paddingHorizontal: 16, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 11, backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.line },
  documentPreviewState: { flex: 1, alignItems: "center", justifyContent: "center", gap: 14, padding: 28 },
  previewRetryButton: { width: "100%", maxWidth: 280, flexDirection: "row" },
  contractPage: { flex: 1, padding: 18, gap: 12, backgroundColor: C.bg },
  contractViewerCard: { flex: 1, minHeight: 420, borderRadius: 20, overflow: "hidden", backgroundColor: C.white, borderWidth: 1, borderColor: C.line },
  contractWebViewer: { flex: 1, alignItems: "center", justifyContent: "center", gap: 14, padding: 26, backgroundColor: C.white },
  contractOpenButton: { minHeight: 52, borderRadius: 15, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: C.navy },
  signatureCard: { width: "100%", maxWidth: 760, maxHeight: "92%", borderRadius: 22, padding: 18, backgroundColor: C.white, gap: 14 },
  modalHeader: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12 },
  modalTitle: { color: C.ink, fontSize: 20, fontWeight: "900" },
  closeButton: { width: 44, height: 44, borderRadius: 15, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, alignItems: "center", justifyContent: "center" },
  adminPortal: { flex: 1, flexDirection: "row", backgroundColor: C.bg },
  adminSidebar: { width: 270, padding: 18, gap: 18, backgroundColor: C.white, borderRightWidth: 1, borderRightColor: C.line },
  adminBrand: { flexDirection: "row", alignItems: "center", gap: 12, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: C.line },
  adminSidebarList: { gap: 8, paddingBottom: 12 },
  adminNavItem: { minHeight: 42, borderRadius: 13, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 10 },
  adminNavItemActive: { backgroundColor: C.navy },
  adminNavText: { flex: 1, color: C.navy, fontSize: 12, fontWeight: "800" },
  adminNavTextActive: { color: C.white },
  adminMain: { flex: 1 },
  adminTopbar: { minHeight: 84, paddingHorizontal: 24, paddingVertical: 14, backgroundColor: C.bg, borderBottomWidth: 1, borderBottomColor: C.line, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  adminContent: { padding: 24, gap: 14, paddingBottom: 48 },
  adminRateTabs: { flexDirection: "row", gap: 10, padding: 5, borderRadius: 17, backgroundColor: C.white, borderWidth: 1, borderColor: C.line },
  adminRateTab: { flex: 1, minHeight: 44, borderRadius: 13, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  adminRateTabActive: { backgroundColor: C.navy },
  adminRateTabText: { color: C.navy, fontSize: 11, fontWeight: "800" },
  adminRateTabTextActive: { color: C.white },
  adminRateFilterGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  adminRateFilterField: { flex: 1, minWidth: 210 },
  adminRateCard: { minHeight: 82, padding: 14, borderRadius: 16, backgroundColor: "#FBFCFE", borderWidth: 1, borderColor: C.line, flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 8 },
  adminRateIcon: { width: 42, height: 42, borderRadius: 13, backgroundColor: C.blueBg, alignItems: "center", justifyContent: "center" },
  adminRateValidity: { color: C.muted, fontSize: 9, fontWeight: "600", marginTop: 4 },
  adminRateAmounts: { minWidth: 138, alignItems: "flex-end", gap: 4 },
  adminRateSale: { color: C.navy, fontSize: 14, fontWeight: "900" },
  adminTableRow: { minHeight: 58, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 15, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 8 },
  adminCellMain: { flex: 1.3, color: C.ink, fontSize: 13, fontWeight: "900" },
  adminCell: { flex: 1, color: C.muted, fontSize: 11, fontWeight: "700" },
  adminCompactTable: { borderWidth: 1, borderColor: C.line, borderRadius: 14, overflow: "hidden", backgroundColor: C.white },
  adminPayrollScrollContent: { minWidth: 1000, flexGrow: 1 },
  adminPayrollTable: { minWidth: 1000, flexGrow: 1 },
  adminCompactRow: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: C.line },
  adminCompactHeader: { minHeight: 42, backgroundColor: C.bg },
  adminCompactHead: { flex: 1, color: C.ink, fontSize: 9, fontWeight: "900", textTransform: "uppercase" },
  adminCompactWideHead: { flex: 1.4, color: C.ink, fontSize: 9, fontWeight: "900", textTransform: "uppercase" },
  adminCompactActionHead: { width: 44, color: C.ink, fontSize: 9, fontWeight: "900", textTransform: "uppercase", textAlign: "center" },
  adminCompactCell: { flex: 1, color: C.muted, fontSize: 10, fontWeight: "700" },
  adminCompactWideCell: { flex: 1.4, color: C.muted, fontSize: 10, fontWeight: "700" },
  adminCompactAction: { width: 44, alignItems: "center", justifyContent: "center" },
  payrollInfoBox: { gap: 4, padding: 13, borderRadius: 15, backgroundColor: C.blueBg, borderWidth: 1, borderColor: "#CED9F6" },
  adminModalCard: { width: "100%", maxWidth: 620, maxHeight: "88%", borderRadius: 22, padding: 18, backgroundColor: C.white, gap: 14 },
  adminModalContent: { gap: 12, paddingBottom: 4 },
  adminActions: { gap: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: C.line },
  adminRoleButton: { flexDirection: "row", alignItems: "center", gap: 7 },
  adminRoleText: { color: C.navy, fontSize: 11, fontWeight: "800" },
  clientChips: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  clientChip: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 99, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  clientChipActive: { borderColor: C.navy, backgroundColor: C.blueBg },
  clientChipText: { color: C.muted, fontSize: 9, fontWeight: "700" },
  clientChipTextActive: { color: C.navy },
  statsFilterRow: { flexDirection: "row", gap: 10 },
  statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  statCard: { width: "48.4%", backgroundColor: C.white, borderRadius: 17, padding: 14, borderWidth: 1, borderColor: C.line },
  statIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: C.blueBg, alignItems: "center", justifyContent: "center", marginBottom: 10 },
  statValue: { color: C.ink, fontSize: 21, fontWeight: "900" },
  reportFilterGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  reportFilterField: { flex: 1, minWidth: 210 },
  reportPeriodSummary: { minHeight: 66, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, flexDirection: "row", alignItems: "center", gap: 11 },
  reportPeriodIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: C.blueBg, alignItems: "center", justifyContent: "center" },
  reportPeriodTitle: { color: C.ink, fontSize: 12, lineHeight: 17, fontWeight: "800" },
  reportPeriodComparison: { color: C.muted, fontSize: 10, lineHeight: 15, marginTop: 2 },
  reportMetricGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  reportMetricCard: { minHeight: 184, backgroundColor: C.white, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: C.line },
  reportMetricHeader: { minHeight: 42, flexDirection: "row", alignItems: "center", gap: 9 },
  reportMetricIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  reportMetricTitle: { flex: 1, color: C.ink, fontSize: 12, lineHeight: 16, fontWeight: "700" },
  reportMetricValue: { color: C.ink, fontSize: 22, lineHeight: 28, fontWeight: "900", marginTop: 8, fontVariant: ["tabular-nums"] },
  reportMetricDeltaRow: { flexDirection: "row", alignItems: "center", gap: 3, marginTop: 5 },
  reportMetricDelta: { fontSize: 11, fontWeight: "800", fontVariant: ["tabular-nums"] },
  reportMetricDeltaCaption: { color: C.muted, fontSize: 9, lineHeight: 13, marginTop: 1 },
  reportMetricChartSpacer: { height: 34 },
  reportGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  reportGridItem: { flex: 1, minWidth: 290 },
  reportRankingRow: { minHeight: 62, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#F0F2F6", flexDirection: "row", alignItems: "center", gap: 11 },
  reportRankingIndex: { width: 32, height: 32, borderRadius: 11, backgroundColor: C.blueBg, alignItems: "center", justifyContent: "center" },
  reportRankingIndexText: { color: C.navy, fontSize: 12, fontWeight: "900" },
  reportRankingMetric: { minWidth: 96, alignItems: "flex-end" },
  chartCard: { backgroundColor: C.white, borderRadius: 19, padding: 16, borderWidth: 1, borderColor: C.line, gap: 8 },
  barChart: { minHeight: 150, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-around", marginTop: 12 },
  barGroup: { alignItems: "center", gap: 5 },
  barGhost: { width: 30, borderRadius: 8, backgroundColor: "#EFF2F7", justifyContent: "flex-end", overflow: "hidden" },
  barFill: { width: "100%", borderRadius: 8, backgroundColor: C.navy },
  empty: { minHeight: 150, borderRadius: 18, borderWidth: 1, borderStyle: "dashed", borderColor: C.line, alignItems: "center", justifyContent: "center", gap: 10, padding: 20 },
  modalKeyboardAvoider: { flex: 1 },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(23,33,58,0.45)", alignItems: "center", justifyContent: "center", padding: 20 },
  modalCard: { width: "100%", maxWidth: 440, borderRadius: 22, padding: 18, backgroundColor: C.white, gap: 14 },
  workwearModalCard: { width: "100%", maxWidth: 440, maxHeight: "88%", borderRadius: 22, backgroundColor: C.white, overflow: "hidden" },
  workwearModalContent: { padding: 18, gap: 14 },
  workwearTextArea: { minHeight: 76 },
  dropdownCard: { width: "100%", maxWidth: 440, maxHeight: "78%", borderRadius: 22, padding: 18, backgroundColor: C.white, gap: 14 },
  terminationCard: { width: "100%", maxWidth: 440, maxHeight: "88%", borderRadius: 22, backgroundColor: C.white, overflow: "hidden" },
  terminationContent: { padding: 18, gap: 14 },
  terminationName: { color: C.ink, fontSize: 15, lineHeight: 21, fontWeight: "800", marginTop: 4 },
  terminationTextArea: { minHeight: 82 },
  terminationActions: { flexDirection: "row", gap: 10, paddingTop: 2 },
  dropdownList: { maxHeight: 390 },
  dropdownListContent: { gap: 8 },
  dropdownOption: { minHeight: 58, paddingHorizontal: 13, paddingVertical: 10, borderRadius: 14, borderWidth: 1, borderColor: C.line, backgroundColor: "#FBFCFE", flexDirection: "row", alignItems: "center", gap: 10 },
  dropdownOptionSelected: { borderColor: C.navy, backgroundColor: C.blueBg },
  dropdownOptionText: { color: C.ink, fontSize: 13, fontWeight: "700" },
  dropdownOptionTextSelected: { color: C.navy, fontWeight: "900" },
  dropdownEmpty: { minHeight: 130, alignItems: "center", justifyContent: "center", gap: 9 },
  calendarCard: { width: "100%", maxWidth: 420, borderRadius: 22, padding: 18, backgroundColor: C.white, gap: 16 },
  calendarNavigation: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  calendarArrow: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: C.blueBg },
  calendarArrowSmall: { width: 32, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#F8FAFF" },
  calendarMonthButton: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  calendarMonth: { color: C.ink, fontSize: 15, fontWeight: "800" },
  calendarGrid: { flexDirection: "row", flexWrap: "wrap" },
  calendarWeekday: { width: "14.2857%", paddingVertical: 8, color: C.muted, fontSize: 10, fontWeight: "800", textAlign: "center" },
  calendarDay: { width: "14.2857%", aspectRatio: 1, alignItems: "center", justifyContent: "center", borderRadius: 12 },
  calendarToday: { borderWidth: 1, borderColor: C.navy },
  calendarDayInRange: { backgroundColor: C.blueBg },
  calendarDaySelected: { backgroundColor: C.navy },
  calendarDayDisabled: { opacity: 0.4 },
  calendarDayText: { color: C.ink, fontSize: 12, fontWeight: "700" },
  calendarTodayText: { color: C.navy, fontWeight: "900" },
  calendarDayTextSelected: { color: C.white },
  calendarDayTextDisabled: { color: C.muted },
  yearGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  yearOption: { width: "31.8%", minHeight: 46, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#F8FAFF" },
  yearOptionText: { color: C.ink, fontSize: 13, fontWeight: "800" },
  bottomNav: { minHeight: 68, backgroundColor: C.white, borderTopWidth: 1, borderTopColor: C.line, flexDirection: "row", paddingHorizontal: 8, paddingTop: 7 },
  tab: { flex: 1, alignItems: "center", gap: 3 },
  tabIcon: { width: 36, height: 30, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  tabIconActive: { backgroundColor: C.navy },
  tabLabel: { color: C.muted, fontSize: 8, fontWeight: "600" },
  tabLabelActive: { color: C.navy, fontWeight: "800" },
});
