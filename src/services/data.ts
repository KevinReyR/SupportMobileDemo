import { supabase } from "../lib/supabase";
import { inclusiveContractDays } from "../lib/contract-duration";
import {
  finishPerformanceStage,
  measurePerformanceStage,
  performanceNow,
  type PerformanceTrace,
} from "./performance";
import type {
  AdminUser,
  AdminData,
  AdminPayrollData,
  AppData,
  Assignment,
  ClientContractor,
  ContractStatus,
  Contractor,
  ContractorOnboardingStatus,
  ContractorContractSignatureEvidence,
  ContractorOnboardingForm,
  ContractorOnboardingContract,
  ContractorOnboardingSubmission,
  ContractorDocument,
  ContractorHistory,
  ContractorNovelty,
  ContractorNoveltyInput,
  DirectorReportRankingItem,
  DirectorReportsSummary,
  DirectorDashboard,
  DirectorMonthlySale,
  DirectorPayrollReport,
  Operation,
  OperationCursor,
  OperationChangeHistoryItem,
  OperationEditInput,
  ClosedOperationEditInput,
  OperationPage,
  PersonnelRequest,
  Role,
  RoleCode,
  ShiftAssignmentCheck,
  StatisticsContractorOption,
  StatisticsSummary,
  TodayAssignmentSnapshot,
  UserContext,
  WorkwearMovement,
  WorkwearMovementType,
  WorkwearSummary,
} from "../types";

const rolePriority: RoleCode[] = ["ADMIN", "DIRECTOR", "COORDINATOR", "CLIENT"];
const roleNames: Record<RoleCode, Role> = {
  ADMIN: "Administrador",
  DIRECTOR: "Director",
  COORDINATOR: "Coordinador",
  CLIENT: "Cliente",
};

const OPERATION_SELECT =
  "id,operation_date,client_id,area_id,operation_type_id,shift_id,service_unit_type_id,planned_units,actual_units,status,observations,review_observations,clients(name),area(name),operation_type(code,name),shift(name),service_unit_type(name),operation_assignment(id,contractor_id,planned_quantity,worked_quantity,extra_hours,deleted_at)";
const OPERATION_HISTORY_PAGE_SIZE = 30;

function colombiaTodayIso() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function addIsoDays(value: string, days: number) {
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function fail(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

function firstRelation<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function cleanText(value: string | null | undefined) {
  if (!value) return "";
  return value
    .split("\u00C3\u00A1").join("á")
    .split("\u00C3\u00A9").join("é")
    .split("\u00C3\u00AD").join("í")
    .split("\u00C3\u00B3").join("ó")
    .split("\u00C3\u00BA").join("ú")
    .split("\u00C3\u00B1").join("ñ")
    .split("\u00C3\u00BC").join("ü")
    .split("\u00C3\u0081").join("Á")
    .split("\u00C3\u0089").join("É")
    .split("\u00C3\u008D").join("Í")
    .split("\u00C3\u0093").join("Ó")
    .split("\u00C3\u009A").join("Ú")
    .split("\u00E2\u2039\u2026").join("⋅")
    .split("\u00C2\u00B7").join("⋅");
}

const CONTRACTOR_DOCUMENT_BUCKET = "contractor-documents";
const MAX_CONTRACTOR_DOCUMENT_BYTES = 1_048_576;
export type ContractorActivationDocumentType =
  | "CERTIFICADO_ARL"
  | "ANTECEDENTES_POLICIA"
  | "ANTECEDENTES_PROCURADURIA";
type ContractorUploadDocumentType = "CEDULA" | ContractorActivationDocumentType;
export type ContractorDocumentTypeOption = { id: number; name: string; code: string };

function normalizeContractStatus(value: string | null | undefined): ContractStatus {
  const normalized = cleanText(value).toUpperCase();
  if (normalized === "PENDIENTE" || normalized === "INACTIVO" || normalized === "PROGRAMADO") return normalized;
  return normalized === "ACTIVO" ? "ACTIVO" : "INACTIVO";
}

function effectiveContract(rows: any[]) {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  const ordered = [...rows].sort((a, b) =>
    String(b.start_date).localeCompare(String(a.start_date)) || Number(b.id) - Number(a.id));
  const scheduled = ordered.find((row) =>
    row.start_date > today && cleanText(firstRelation<any>(row.contract_status)?.name).toUpperCase() === "PROGRAMADO");
  const current = ordered.find((row) => {
    const status = cleanText(firstRelation<any>(row.contract_status)?.name).toUpperCase();
    return row.start_date <= today && (!row.end_date || row.end_date >= today) &&
      (status === "ACTIVO" || status === "PROGRAMADO");
  });
  const pending = ordered.find((row) =>
    row.start_date <= today && cleanText(firstRelation<any>(row.contract_status)?.name).toUpperCase() === "PENDIENTE");
  const displayed = current ?? pending ?? ordered.find((row) => row.start_date <= today);
  const terminated = rows.filter(row => row.terminated_at).sort((a, b) =>
    Date.parse(b.terminated_at) - Date.parse(a.terminated_at) || Number(b.id) - Number(a.id))[0];
  return {
    terminationSummary: terminated ? {
      date: terminated.end_date ?? null,
      reason: cleanText(firstRelation<any>(terminated.termination_reason)?.name) || "Sin registrar",
      observations: cleanText(terminated.termination_observations) || "Sin registrar",
      durationDays: inclusiveContractDays(terminated.start_date, terminated.end_date),
    } : null,
    status: current ? "ACTIVO" as ContractStatus : pending ? "PENDIENTE" as ContractStatus : "INACTIVO" as ContractStatus,
    onboardingContractId: displayed?.id ?? null,
    startDate: displayed?.start_date ?? null,
    typeId: displayed?.contract_type ?? null,
    typeName: cleanText(firstRelation<any>(displayed?.contract_type_ref)?.name) || "Sin tipo",
    scheduledStartDate: scheduled?.start_date ?? null,
    scheduledTypeName: cleanText(firstRelation<any>(scheduled?.contract_type_ref)?.name) || null,
  };
}

function uniqueToken() {
  const random = globalThis.crypto?.randomUUID?.();
  return random ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function validatePdfFile(file: ContractorPdfFile) {
  const name = file.name || "documento.pdf";
  const mimeType = file.mimeType || "application/pdf";
  const isPdf = mimeType === "application/pdf" || name.toLowerCase().endsWith(".pdf");
  if (!isPdf) throw new Error("El documento debe estar en formato PDF.");
  if (typeof file.size === "number" && file.size > MAX_CONTRACTOR_DOCUMENT_BYTES) {
    throw new Error("El PDF no puede superar 1 MB.");
  }
}

export interface ContractorPdfFile {
  uri: string;
  name: string;
  mimeType?: string | null;
  size?: number | null;
}

export interface CreateContractorInput {
  documentTypeId: number;
  documentNumber: string;
  name: string;
  lastName: string;
  birthDate: string;
  phone: string;
  email: string;
  residenceDepartment: string;
  residenceCity: string;
  neighborhood: string;
  address: string;
  pensionFund: string;
  eps: string;
  cedulaPdf: ContractorPdfFile;
}

export async function loadUserContext(userId: string): Promise<UserContext> {
  const [profileResult, rolesResult, clientsResult] = await Promise.all([
    supabase
      .from("user_profiles")
      .select("id,name,last_name,email,is_active")
      .eq("id", userId)
      .single(),
    supabase.from("user_roles").select("roles(code)").eq("user_id", userId),
    supabase.from("user_clients").select("clients(id,name)").eq("user_id", userId),
  ]);

  fail(profileResult.error);
  fail(rolesResult.error);
  fail(clientsResult.error);

  const profile = profileResult.data as any;
  if (!profile?.is_active) throw new Error("Tu usuario está inactivo. Contacta al administrador.");

  const codes = (rolesResult.data ?? [])
    .map((row: any) => firstRelation(row.roles)?.code as RoleCode | undefined)
    .filter(Boolean) as RoleCode[];
  const roleCode = rolePriority.find((code) => codes.includes(code));
  if (!roleCode) throw new Error("El usuario no tiene un perfil asignado.");

  return {
    id: profile.id,
    name: cleanText(profile.name),
    lastName: cleanText(profile.last_name),
    email: profile.email,
    active: profile.is_active,
    roleCode,
    role: roleNames[roleCode],
    clients: (clientsResult.data ?? [])
      .map((row: any) => firstRelation(row.clients))
      .filter(Boolean)
      .map((client: any) => ({ id: client.id, name: cleanText(client.name) })),
  };
}

function mapOperationRow(row: any): Operation {
  const assignments = (row.operation_assignment ?? []).filter(
    (assignment: any) => assignment.deleted_at === null,
  );
  return {
    id: Number(row.id),
    date: row.operation_date,
    clientId: Number(row.client_id),
    client: cleanText(firstRelation<any>(row.clients)?.name),
    areaId: Number(row.area_id),
    area: cleanText(firstRelation<any>(row.area)?.name),
    operationType: (firstRelation<any>(row.operation_type)?.code ?? "TURNO") as "TURNO" | "DESCARGUE",
    operationTypeName: cleanText(firstRelation<any>(row.operation_type)?.name) || "Turno",
    shiftId: row.shift_id === null ? null : Number(row.shift_id),
    shift: cleanText(firstRelation<any>(row.shift)?.name) || "Sin turno",
    serviceUnitTypeId: row.service_unit_type_id === null ? null : Number(row.service_unit_type_id),
    serviceUnitType: cleanText(firstRelation<any>(row.service_unit_type)?.name) || null,
    plannedUnits: row.planned_units === null ? null : Number(row.planned_units),
    actualUnits: row.actual_units === null ? null : Number(row.actual_units),
    people: assignments.length,
    contractorIds: assignments
      .filter((assignment: any) => assignment.contractor_id !== null && assignment.contractor_id !== undefined)
      .map((assignment: any) => Number(assignment.contractor_id)),
    worked: assignments.reduce(
      (total: number, assignment: any) => total + Number(assignment.worked_quantity ?? 0),
      0,
    ),
    extraHours: assignments.reduce(
      (total: number, assignment: any) => total + Number(assignment.extra_hours ?? 0),
      0,
    ),
    status: row.status,
    observations: row.observations,
    reviewObservations: row.review_observations,
  };
}

function mapOperationRows(rows: any[] | null): Operation[] {
  return (rows ?? []).map(mapOperationRow);
}

function mergeOperations(...groups: Operation[][]): Operation[] {
  const byId = new Map<number, Operation>();
  for (const group of groups) {
    for (const operation of group) byId.set(operation.id, operation);
  }
  return [...byId.values()].sort(
    (left, right) => right.date.localeCompare(left.date) || right.id - left.id,
  );
}

export interface InitialOperationsLoad {
  items: Operation[];
  historyIds: number[];
  nextCursor: OperationCursor | null;
  hasMore: boolean;
}

export interface ContractorLastOperation {
  contractorId: number;
  lastClient: string;
  lastArea: string;
  lastDate: string | null;
}

export async function loadOperationAlerts(): Promise<Operation[]> {
  const result = await supabase
    .from("operation")
    .select(OPERATION_SELECT)
    .in("status", ["PENDIENTE", "CAMBIOS_SOLICITADOS"])
    .order("operation_date", { ascending: false })
    .order("id", { ascending: false });
  fail(result.error);
  return mapOperationRows(result.data);
}

export async function loadInitialOperations(): Promise<InitialOperationsLoad> {
  const today = colombiaTodayIso();
  const recentStart = addIsoDays(today, -2);
  const [recentResult, activeResult, alerts, olderProbe] = await Promise.all([
    supabase
      .from("operation")
      .select(OPERATION_SELECT)
      .gte("operation_date", recentStart)
      .lte("operation_date", today)
      .order("operation_date", { ascending: false })
      .order("id", { ascending: false }),
    supabase
      .from("operation")
      .select(OPERATION_SELECT)
      .eq("status", "EN_CURSO")
      .order("operation_date", { ascending: false })
      .order("id", { ascending: false }),
    loadOperationAlerts(),
    supabase.from("operation").select("id").lt("operation_date", recentStart).limit(1),
  ]);
  fail(recentResult.error);
  fail(activeResult.error);
  fail(olderProbe.error);
  const recent = mapOperationRows(recentResult.data);
  const active = mapOperationRows(activeResult.data);
  const initialHistory = mergeOperations(recent, active);
  return {
    items: mergeOperations(recent, active, alerts),
    historyIds: initialHistory.map((operation) => operation.id),
    nextCursor: (olderProbe.data?.length ?? 0) > 0 ? { date: recentStart, id: 0 } : null,
    hasMore: (olderProbe.data?.length ?? 0) > 0,
  };
}

export async function loadOperationsByDate(date: string): Promise<Operation[]> {
  const result = await supabase
    .from("operation")
    .select(OPERATION_SELECT)
    .eq("operation_date", date)
    .order("id", { ascending: false });
  fail(result.error);
  return mapOperationRows(result.data);
}

export async function loadOlderOperations(
  cursor: OperationCursor,
  limit = OPERATION_HISTORY_PAGE_SIZE,
): Promise<OperationPage> {
  let query = supabase
    .from("operation")
    .select(OPERATION_SELECT)
    .order("operation_date", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit + 1);
  query = cursor.id > 0
    ? query.or(`operation_date.lt.${cursor.date},and(operation_date.eq.${cursor.date},id.lt.${cursor.id})`)
    : query.lt("operation_date", cursor.date);
  const result = await query;
  fail(result.error);
  const rows = result.data ?? [];
  const hasMore = rows.length > limit;
  const items = mapOperationRows(rows.slice(0, limit));
  const last = items.at(-1);
  return {
    items,
    nextCursor: hasMore && last ? { date: last.date, id: last.id } : null,
    hasMore,
  };
}

export async function loadOperationById(operationId: number): Promise<Operation> {
  const result = await supabase
    .from("operation")
    .select(OPERATION_SELECT)
    .eq("id", operationId)
    .single();
  fail(result.error);
  return mapOperationRow(result.data);
}

export async function loadContractorLastOperations(
  contractorIds?: number[],
): Promise<ContractorLastOperation[]> {
  if (contractorIds && contractorIds.length === 0) return [];
  const result = await supabase.rpc("get_contractor_last_operations", {
    p_contractor_ids: contractorIds ?? null,
  });
  fail(result.error);
  return (result.data ?? []).map((row: any) => ({
    contractorId: Number(row.contractor_id),
    lastClient: cleanText(row.last_client) || "Sin operación",
    lastArea: cleanText(row.last_area) || "Sin área",
    lastDate: row.last_operation_date ?? null,
  }));
}

export async function loadTodayContractorAssignments(): Promise<TodayAssignmentSnapshot> {
  const result = await supabase.rpc("get_today_contractor_assignments").single();
  fail(result.error);
  const row = result.data as { assignment_date: string; contractor_ids: number[] };
  return {
    date: row.assignment_date,
    contractorIds: (row.contractor_ids ?? []).map(Number),
  };
}

export async function loadContractorOnboardingStatuses(
  contractIds: number[],
): Promise<Record<number, ContractorOnboardingStatus>> {
  const statuses: Record<number, ContractorOnboardingStatus> = {};
  const uniqueIds = [...new Set(contractIds)];
  for (let offset = 0; offset < uniqueIds.length; offset += 50) {
    const batch = uniqueIds.slice(offset, offset + 50);
    let page = 0;
    while (true) {
      const result = await supabase.from("contractor_onboarding_invites")
        .select("id,contractor_contract_id,status,expires_at,email_bounced_at,created_at")
        .in("contractor_contract_id", batch)
        .or("email_send_status.is.null,email_send_status.eq.ACCEPTED")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(page * 1000, page * 1000 + 999);
      fail(result.error);
      const rows = result.data ?? [];
      for (const invite of rows) {
        const contractId = Number(invite.contractor_contract_id);
        if (statuses[contractId]) continue;
        statuses[contractId] = invite.status === "SUBMITTED" ? "FIRMADO"
          : invite.status === "DATA_SUBMITTED" ? "DATOS_ENVIADOS"
          : invite.email_bounced_at ? "REBOTADO"
          : invite.status === "EXPIRED" || new Date(`${invite.expires_at}-05:00`).getTime() < Date.now() ? "VENCIDO"
          : "INVITADO";
      }
      if (rows.length < 1000 || batch.every((id) => statuses[id])) break;
      page += 1;
    }
  }
  return statuses;
}

export async function loadAppData(context: UserContext, performanceTrace?: PerformanceTrace): Promise<AppData> {
  const operationsQuery = () => loadInitialOperations();
  const common = await Promise.all([
    supabase.from("clients").select("id,name").eq("is_active", true).order("id"),
    supabase.from("document_type").select("id,name").order("id"),
    performanceTrace
      ? measurePerformanceStage(performanceTrace, "operations", async () => await operationsQuery())
      : operationsQuery(),
    supabase
      .from("personnel_request")
      .select("id,client_id,area_id,shift_id,required_quantity,description,required_date,required_end_date,status,clients(name),area(name),shift(name)")
      .order("required_date", { ascending: false }),
    supabase.from("area").select("id,name,client_id").eq("is_active", true).order("id"),
    supabase.from("shift").select("id,name,area_id").eq("is_active", true).order("area_id").order("id"),
    supabase.from("attendance_status").select("id,name").order("id"),
    supabase.from("workwear_type").select("id,name").order("name"),
    supabase.from("contractor_termination_reasons").select("id,name").eq("is_active", true).order("id"),
    supabase.from("contractor_document_types").select("id,name,code").eq("is_active", true).order("name"),
    supabase.from("contract_type").select("id,name").order("id"),
    supabase.from("service_unit_type").select("id,name").eq("is_active", true).order("name"),
    context.roleCode === "DIRECTOR" || context.roleCode === "COORDINATOR"
      ? loadTodayContractorAssignments().catch(() => null)
      : Promise.resolve(null),
  ]);

  common.forEach((result, index) => {
    if (index !== 2 && index !== 12) fail((result as any).error);
  });

  const initialOperations = common[2] as InitialOperationsLoad;
  const operations = initialOperations.items;

  const requests: PersonnelRequest[] = (common[3].data ?? []).map((row: any) => ({
    id: row.id,
    clientId: row.client_id,
      client: cleanText(firstRelation<any>(row.clients)?.name),
    areaId: row.area_id,
      area: cleanText(firstRelation<any>(row.area)?.name),
    shiftId: row.shift_id ?? null,
    shift: cleanText(firstRelation<any>(row.shift)?.name) || null,
    quantity: row.required_quantity,
      description: cleanText(row.description),
    requiredDate: row.required_date,
    requiredEndDate: row.required_end_date,
    status: row.status,
  }));

  let contractors: Contractor[] = [];
  let clientContractors: ClientContractor[] = [];
  const contractorsStartedAt = performanceNow();
  if (context.roleCode !== "CLIENT") {
    const [contractorResult, contractResult, lastOperations, pendingFlagsResult] = await Promise.all([
      supabase
        .from("contractor")
        .select(
          "id,name,last_name,document_number,profile_photo_file_id,birth_date,birth_place,residence_department,residence_city,neighborhood,address,phone_number,email,emergency_contact_name,emergency_contact_relationship,emergency_contact_phone,rh,eps,arl,pension_fund,disponibility,shirt_size,pant_size,shoe_size,hire_date,termination_date,transport_type(name),civil_state_type(name)",
        )
        .order("name"),
      supabase
        .from("contractor_contract")
        .select("id,contractor_id,start_date,end_date,status_id,contract_type,contract_status(name),contract_type_ref:contract_type(name),terminated_at,termination_observations,termination_reason:contractor_termination_reasons(name)")
        .order("start_date", { ascending: false })
        .order("id", { ascending: false }),
      loadContractorLastOperations(),
      supabase.rpc("get_pending_workwear_termination_flags"),
    ]);
    fail(contractorResult.error);
    fail(contractResult.error);
    fail(pendingFlagsResult.error);
    const pendingWorkwearIds = new Set((pendingFlagsResult.data ?? []).map((item: any) => Number(item.contractor_id)));

    const lastOperationsByContractor = new Map(
      lastOperations.map((item) => [item.contractorId, item]),
    );

    const contractsByContractor = new Map<number, any[]>();
    for (const row of contractResult.data ?? []) {
      const contractorId = Number((row as any).contractor_id);
      const existing = contractsByContractor.get(contractorId) ?? [];
      existing.push(row);
      contractsByContractor.set(contractorId, existing);
    }

    contractors = (contractorResult.data ?? []).map((row: any) => {
      const latest = lastOperationsByContractor.get(Number(row.id));
      const firstName = cleanText(row.name);
      const lastName = cleanText(row.last_name);
      const fullName = `${firstName} ${lastName}`.trim();
      const latestContract = effectiveContract(contractsByContractor.get(row.id) ?? []);
      return {
        id: row.id,
        pendingWorkwearReturn: pendingWorkwearIds.has(Number(row.id)),
        name: firstName,
        lastName,
        fullName,
        initials: `${firstName[0] ?? ""}${lastName[0] ?? ""}`.toUpperCase(),
        document: row.document_number,
        profilePhotoFileId: row.profile_photo_file_id ?? null,
        birthDate: row.birth_date,
        birthPlace: cleanText(row.birth_place) || "Sin registrar",
        phone: row.phone_number,
        email: row.email,
        emergencyContactName: cleanText(row.emergency_contact_name) || "Sin registrar",
        emergencyContactRelationship: cleanText(row.emergency_contact_relationship) || "Sin registrar",
        emergencyContactPhone: cleanText(row.emergency_contact_phone) || "Sin registrar",
        rh: row.rh,
        eps: cleanText(row.eps) || null,
        arl: cleanText(row.arl) || null,
        pensionFund: cleanText(row.pension_fund) || null,
        residenceDepartment: cleanText(row.residence_department),
        neighborhood: cleanText(row.neighborhood),
        address: cleanText(row.address),
        transport: cleanText(firstRelation<any>(row.transport_type)?.name) || "Sin registrar",
        civilState: cleanText(firstRelation<any>(row.civil_state_type)?.name) || "Sin registrar",
        city: cleanText(row.residence_city) || "Sin registrar",
        available: Boolean(row.disponibility) && latestContract.status === "ACTIVO",
        shirtSize: row.shirt_size,
        pantSize: row.pant_size,
        shoeSize: row.shoe_size,
        hireDate: row.hire_date,
        terminationDate: row.termination_date,
        terminationSummary: latestContract.terminationSummary,
        active: latestContract.status === "ACTIVO",
        contractStatus: latestContract.status,
        onboardingContractId: latestContract.onboardingContractId,
        contractStartDate: latestContract.startDate,
        contractTypeId: latestContract.typeId,
        contractTypeName: latestContract.typeName,
        scheduledContractStartDate: latestContract.scheduledStartDate,
        scheduledContractTypeName: latestContract.scheduledTypeName,
        lastClient: latest?.lastClient ?? "Sin operación",
        lastArea: latest?.lastArea ?? "Sin área",
        lastDate: latest?.lastDate ?? null,
      };
    });
  } else {
    const result = await supabase.rpc("get_client_contractors");
    fail(result.error);
    clientContractors = (result.data ?? []).map((row: any) => {
      const name = cleanText(row.first_name);
      const lastName = cleanText(row.last_name);
      return {
        id: Number(row.contractor_id),
        name,
        lastName,
        fullName: `${name} ${lastName}`.trim(),
        initials: `${name[0] ?? ""}${lastName[0] ?? ""}`.toUpperCase(),
        document: cleanText(row.document_number),
        profilePhotoFileId: row.profile_photo_file_id ?? null,
        birthDate: row.birth_date,
        rh: cleanText(row.rh) || null,
        eps: cleanText(row.eps) || null,
        arl: cleanText(row.arl) || null,
        civilState: cleanText(row.civil_state) || "Sin registrar",
        lastArea: cleanText(row.last_area) || "Sin área",
        lastDate: row.last_operation_date,
      };
    });
  }
  if (performanceTrace) {
    finishPerformanceStage(performanceTrace, "contractors", contractorsStartedAt, {
      count: context.roleCode === "CLIENT" ? clientContractors.length : contractors.length,
    });
  }

  let users: AdminUser[] = [];
  if (context.roleCode === "ADMIN") {
    const [profilesResult, rolesResult, clientsResult] = await Promise.all([
      supabase.from("user_profiles").select("id,name,last_name,email,phone_number,is_active").order("name"),
      supabase.from("user_roles").select("user_id,roles(name)"),
      supabase.from("user_clients").select("user_id,clients(id,name)"),
    ]);
    fail(profilesResult.error);
    fail(rolesResult.error);
    fail(clientsResult.error);
    users = (profilesResult.data ?? []).map((profile: any) => ({
      id: profile.id,
      firstName: cleanText(profile.name),
      lastName: cleanText(profile.last_name),
      name: `${cleanText(profile.name)} ${cleanText(profile.last_name)}`.trim(),
      email: profile.email,
      phone: profile.phone_number,
      active: profile.is_active,
      role:
        firstRelation<any>(
          (rolesResult.data ?? []).find((row: any) => row.user_id === profile.id)?.roles,
        )?.name ? cleanText(firstRelation<any>(
          (rolesResult.data ?? []).find((row: any) => row.user_id === profile.id)?.roles,
        )?.name) : "Sin perfil",
      clients: (clientsResult.data ?? [])
        .filter((row: any) => row.user_id === profile.id)
        .map((row: any) => cleanText(firstRelation<any>(row.clients)?.name))
        .filter(Boolean),
      clientIds: (clientsResult.data ?? [])
        .filter((row: any) => row.user_id === profile.id)
        .map((row: any) => firstRelation<any>(row.clients)?.id)
        .filter(Boolean),
    }));
  }

  return {
    clients: (common[0].data ?? []).map((client: any) => ({
      id: client.id,
      name: cleanText(client.name),
    })),
    documentTypes: (common[1].data ?? []).map((documentType: any) => ({
      id: documentType.id,
      name: cleanText(documentType.name),
    })),
    operations,
    operationHistoryIds: initialOperations.historyIds,
    operationHistoryCursor: initialOperations.nextCursor,
    hasMoreOperations: initialOperations.hasMore,
    operationHistoryExpanded: false,
    requests,
    contractors,
    todayAssignments: common[12] as TodayAssignmentSnapshot | null,
    clientContractors,
    areas: (common[4].data ?? []).map((area: any) => ({
      id: area.id,
      name: cleanText(area.name),
      clientId: area.client_id,
    })),
    shifts: (common[5].data ?? []).map((shift: any) => ({
      id: shift.id,
      name: cleanText(shift.name),
      areaId: shift.area_id,
    })),
    attendanceStatuses: (common[6].data ?? []).map((status: any) => ({
      id: status.id,
      name: status.name,
    })),
    workwearTypes: (common[7].data ?? []).map((type: any) => ({
      id: type.id,
      name: cleanText(type.name),
    })),
    terminationReasons: (common[8].data ?? []).map((reason: any) => ({
      id: reason.id,
      name: cleanText(reason.name),
    })),
    contractorDocumentTypes: (common[9].data ?? [])
      .filter((documentType: any) => documentType.code !== "CONTRATO_FIRMADO")
      .map((documentType: any) => ({
        id: documentType.id,
        name: cleanText(documentType.name),
        code: documentType.code,
      })),
    contractTypes: (common[10].data ?? []).map((contractType: any) => ({
      id: contractType.id,
      name: cleanText(contractType.name),
    })),
    serviceUnitTypes: (common[11].data ?? []).map((unitType: any) => ({
      id: unitType.id,
      name: cleanText(unitType.name),
    })),
    users,
  };
}

function mapClientContractor(row: any): ClientContractor {
  const name = cleanText(row.first_name);
  const lastName = cleanText(row.last_name);
  return {
    id: Number(row.contractor_id),
    name,
    lastName,
    fullName: `${name} ${lastName}`.trim(),
    initials: `${name[0] ?? ""}${lastName[0] ?? ""}`.toUpperCase(),
    document: cleanText(row.document_number),
    profilePhotoFileId: row.profile_photo_file_id ?? null,
    birthDate: row.birth_date,
    rh: cleanText(row.rh) || null,
    eps: cleanText(row.eps) || null,
    arl: cleanText(row.arl) || null,
    civilState: cleanText(row.civil_state) || "Sin registrar",
    lastArea: cleanText(row.last_area) || "Sin área",
    lastDate: row.last_operation_date,
  };
}

export async function loadContractorProfile(contractorId: number): Promise<Contractor> {
  const [contractorResult, assignmentResult, contractResult, pendingFlagsResult] = await Promise.all([
    supabase
      .from("contractor")
      .select(
        "id,name,last_name,document_number,profile_photo_file_id,birth_date,birth_place,residence_department,residence_city,neighborhood,address,phone_number,email,emergency_contact_name,emergency_contact_relationship,emergency_contact_phone,rh,eps,arl,pension_fund,disponibility,shirt_size,pant_size,shoe_size,hire_date,termination_date,transport_type(name),civil_state_type(name)",
      )
      .eq("id", contractorId)
      .single(),
    supabase
      .from("operation_assignment")
      .select("id,contractor_id,operation(operation_date,clients(name),area(name))")
      .eq("contractor_id", contractorId)
      .is("deleted_at", null),
    supabase
      .from("contractor_contract")
      .select("id,contractor_id,start_date,end_date,status_id,contract_type,contract_status(name),contract_type_ref:contract_type(name),terminated_at,termination_observations,termination_reason:contractor_termination_reasons(name)")
      .eq("contractor_id", contractorId)
      .order("start_date", { ascending: false })
      .order("id", { ascending: false }),
    supabase.rpc("get_pending_workwear_termination_flags"),
  ]);
  fail(contractorResult.error);
  fail(assignmentResult.error);
  fail(contractResult.error);
  fail(pendingFlagsResult.error);

  const row = contractorResult.data as any;
  const latestAssignment = (assignmentResult.data ?? [])
    .map((assignment: any) => firstRelation<any>(assignment.operation))
    .filter(Boolean)
    .sort((left: any, right: any) => String(right.operation_date).localeCompare(String(left.operation_date)))[0];
  const contract = effectiveContract(contractResult.data ?? []);
  const contractStatus = contract.status;
  const firstName = cleanText(row.name);
  const lastName = cleanText(row.last_name);

  return {
    id: Number(row.id),
    pendingWorkwearReturn: (pendingFlagsResult.data ?? []).some((item: any) => Number(item.contractor_id) === contractorId),
    name: firstName,
    lastName,
    fullName: `${firstName} ${lastName}`.trim(),
    initials: `${firstName[0] ?? ""}${lastName[0] ?? ""}`.toUpperCase(),
    document: cleanText(row.document_number),
    profilePhotoFileId: row.profile_photo_file_id ?? null,
    birthDate: row.birth_date,
    birthPlace: cleanText(row.birth_place) || "Sin registrar",
    phone: row.phone_number,
    email: row.email,
    emergencyContactName: cleanText(row.emergency_contact_name) || "Sin registrar",
    emergencyContactRelationship: cleanText(row.emergency_contact_relationship) || "Sin registrar",
    emergencyContactPhone: cleanText(row.emergency_contact_phone) || "Sin registrar",
    rh: row.rh,
    eps: cleanText(row.eps) || null,
    arl: cleanText(row.arl) || null,
    pensionFund: cleanText(row.pension_fund) || null,
    residenceDepartment: cleanText(row.residence_department),
    neighborhood: cleanText(row.neighborhood),
    address: cleanText(row.address),
    transport: cleanText(firstRelation<any>(row.transport_type)?.name) || "Sin registrar",
    civilState: cleanText(firstRelation<any>(row.civil_state_type)?.name) || "Sin registrar",
    city: cleanText(row.residence_city) || "Sin registrar",
    available: Boolean(row.disponibility) && contractStatus === "ACTIVO",
    shirtSize: row.shirt_size,
    pantSize: row.pant_size,
    shoeSize: row.shoe_size,
    hireDate: row.hire_date,
    terminationDate: row.termination_date,
    terminationSummary: contract.terminationSummary,
    active: contractStatus === "ACTIVO",
    contractStatus,
    onboardingContractId: contract.onboardingContractId,
    contractStartDate: contract.startDate,
    contractTypeId: contract.typeId,
    contractTypeName: contract.typeName,
    scheduledContractStartDate: contract.scheduledStartDate,
    scheduledContractTypeName: contract.scheduledTypeName,
    lastClient: cleanText(firstRelation<any>(latestAssignment?.clients)?.name) || "Sin operación",
    lastArea: cleanText(firstRelation<any>(latestAssignment?.area)?.name) || "Sin área",
    lastDate: latestAssignment?.operation_date ?? null,
  };
}

export async function loadClientContractorProfile(contractorId: number): Promise<ClientContractor> {
  const result = await supabase.rpc("get_client_contractor", {
    p_contractor_id: contractorId,
  });
  fail(result.error);
  const row = (result.data ?? [])[0];
  if (!row) throw new Error("No tienes acceso a este contratista.");
  return mapClientContractor(row);
}

export async function loadOperationAssignments(operationId: number): Promise<Assignment[]> {
  const result = await supabase.rpc("get_operation_assignments", {
    p_operation_id: operationId,
  });
  fail(result.error);
  return (result.data ?? []).map((row: any) => ({
    assignmentId: row.assignment_id,
    contractorId: row.contractor_id,
    contractorName: cleanText(row.contractor_name),
    areaName: cleanText(row.area_name),
    attendanceStatus: cleanText(row.attendance_status) || null,
    workedQuantity: Number(row.worked_quantity ?? 0),
    extraHours: Number(row.extra_hours ?? 0),
    dischargedUnits: Number(row.discharged_units ?? 0),
    observations: cleanText(row.observations) || null,
  }));
}

export async function loadContractorHistory(contractorId: number): Promise<ContractorHistory[]> {
  const result = await supabase.rpc("get_contractor_history", {
    p_contractor_id: contractorId,
  });
  fail(result.error);
  return (result.data ?? []).map((row: any) => ({
    assignmentId: row.assignment_id,
    operationDate: row.operation_date,
    clientName: cleanText(row.client_name),
    areaName: cleanText(row.area_name),
    shiftName: cleanText(row.shift_name) || "Sin turno",
    attendanceStatus: cleanText(row.attendance_status) || null,
    extraHours: Number(row.extra_hours ?? 0),
    observations: cleanText(row.observations) || null,
  }));
}

const contractorNoveltyColumns =
  "id,contractor_id,start_date,end_date,type_code,subtype_code,is_justified,description,created_by,updated_by,created_at,updated_at";

export async function loadContractorNovelties(contractorId: number): Promise<ContractorNovelty[]> {
  const result = await supabase
    .from("contractor_novelties")
    .select(contractorNoveltyColumns)
    .eq("contractor_id", contractorId)
    .order("start_date", { ascending: false })
    .order("created_at", { ascending: false });
  fail(result.error);
  return (result.data ?? []).map((row: any) => ({
    id: Number(row.id),
    contractorId: Number(row.contractor_id),
    startDate: row.start_date,
    endDate: row.end_date,
    typeCode: row.type_code,
    subtypeCode: row.subtype_code,
    isJustified: row.is_justified,
    description: row.description,
    createdBy: row.created_by,
    updatedBy: row.updated_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

function validatedContractorNovelty(input: ContractorNoveltyInput) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate)) {
    throw new Error("Selecciona una fecha de inicio válida.");
  }
  if (input.endDate && (!/^\d{4}-\d{2}-\d{2}$/.test(input.endDate) || input.endDate < input.startDate)) {
    throw new Error("La fecha de finalización no puede ser anterior a la fecha de inicio.");
  }
  if (!input.typeCode || (input.typeCode !== "VACACIONES" && !input.subtypeCode)) {
    throw new Error("Selecciona el tipo y subtipo de novedad.");
  }
  if (typeof input.isJustified !== "boolean") {
    throw new Error("Indica si la novedad está justificada.");
  }
  const description = input.description.trim();
  if (!description) throw new Error("Escribe una descripción de la novedad.");
  return {
    contractor_id: input.contractorId,
    start_date: input.startDate,
    end_date: input.endDate,
    type_code: input.typeCode,
    subtype_code: input.typeCode === "VACACIONES" ? null : input.subtypeCode,
    is_justified: input.isJustified,
    description,
  };
}

export async function createContractorNovelty(input: ContractorNoveltyInput): Promise<void> {
  const result = await supabase.from("contractor_novelties")
    .insert(validatedContractorNovelty(input));
  fail(result.error);
}

export async function updateContractorNovelty(id: number, input: ContractorNoveltyInput): Promise<void> {
  const { contractor_id: _contractorId, ...changes } = validatedContractorNovelty(input);
  const result = await supabase.from("contractor_novelties")
    .update(changes)
    .eq("id", id)
    .eq("contractor_id", input.contractorId)
    .select("id")
    .single();
  fail(result.error);
}

export async function loadClientContractorHistory(contractorId: number): Promise<ContractorHistory[]> {
  const result = await supabase.rpc("get_client_contractor_history", {
    p_contractor_id: contractorId,
  });
  fail(result.error);
  return (result.data ?? []).map((row: any) => ({
    assignmentId: row.assignment_id,
    operationDate: row.operation_date,
    clientName: cleanText(row.client_name),
    areaName: cleanText(row.area_name),
    shiftName: cleanText(row.shift_name) || "Sin turno",
    attendanceStatus: cleanText(row.attendance_status) || null,
    extraHours: Number(row.extra_hours ?? 0),
    observations: null,
  }));
}

export async function loadContractorActivationDocuments(contractorId: number): Promise<ContractorDocument[]> {
  const contract = await supabase.rpc("get_current_contractor_contract_id", {
    p_contractor_id: contractorId,
  });
  fail(contract.error);
  const contractId = Number(contract.data);
  if (!Number.isFinite(contractId) || contractId <= 0) return [];
  const documents = await supabase.from("contractor_documents").select("id")
    .eq("contractor_id", contractorId).eq("contractor_contract_id", contractId);
  fail(documents.error);
  const ids = new Set((documents.data ?? []).map(row => row.id));
  return (await loadContractorDocuments(contractorId)).filter(row => ids.has(row.id));
}

export async function loadContractorCurrentStatus(contractorId: number): Promise<ContractStatus> {
  const result = await supabase.rpc("contractor_current_status", {
    p_contractor_id: contractorId,
  });
  fail(result.error);
  return normalizeContractStatus(result.data);
}

export async function activatePendingContractorIfReady(contractorId: number): Promise<boolean> {
  const result = await supabase.rpc("activate_pending_contractor_if_ready", {
    p_contractor_id: contractorId,
  });
  fail(result.error);
  return Boolean(result.data);
}

export async function loadContractorDocuments(
  contractorId: number,
): Promise<ContractorDocument[]> {
  const result = await supabase.rpc("get_contractor_documents", {
    p_contractor_id: contractorId,
  });
  fail(result.error);
  return (result.data ?? []).map((row: any) => ({
    id: row.document_id,
    typeCode: row.document_type_code,
    typeName: cleanText(row.document_type_name),
    fileId: row.file_id,
    provider: row.provider,
    bucket: row.bucket,
    path: row.path,
    originalName: cleanText(row.original_name) || "documento.pdf",
    mimeType: row.mime_type || "application/pdf",
    sizeBytes: row.size_bytes === null ? null : Number(row.size_bytes),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export async function createContractorDocumentSignedUrl(
  document: ContractorDocument,
): Promise<string> {
  if (document.provider !== "supabase") {
    throw new Error("El proveedor de este documento no está disponible en la aplicación.");
  }
  const result = await supabase.storage
    .from(document.bucket)
    .createSignedUrl(document.path, 300);
  fail(result.error);
  if (!result.data?.signedUrl) {
    throw new Error("No fue posible generar el acceso temporal al documento.");
  }
  return result.data.signedUrl;
}

export async function createContractorProfilePhotoSignedUrl(
  fileId: string | null,
): Promise<string> {
  if (!fileId) return "";
  const fileResult = await supabase
    .from("app_files")
    .select("provider,bucket,path")
    .eq("id", fileId)
    .single();
  fail(fileResult.error);
  const file = fileResult.data as any;
  if (file.provider !== "supabase") {
    throw new Error("El proveedor de la foto no está disponible.");
  }
  const urlResult = await supabase.storage
    .from(file.bucket)
    .createSignedUrl(file.path, 300);
  fail(urlResult.error);
  if (!urlResult.data?.signedUrl) throw new Error("No fue posible generar la foto de perfil.");
  return urlResult.data.signedUrl;
}

async function uploadAndRegisterContractorPdf(
  contractorId: number,
  typeCode: ContractorUploadDocumentType | string,
  file: ContractorPdfFile,
) {
  validatePdfFile(file);
  const response = await fetch(file.uri);
  const content = await response.arrayBuffer();
  if (content.byteLength > MAX_CONTRACTOR_DOCUMENT_BYTES) {
    throw new Error("El PDF no puede superar 1 MB.");
  }
  const header = new Uint8Array(content, 0, Math.min(content.byteLength, 5));
  if (header.length !== 5 || header.some((byte, index) => byte !== [37, 80, 68, 70, 45][index])) {
    throw new Error("El archivo seleccionado no contiene un PDF válido.");
  }

  const safeName = (file.name || `${typeCode.toLowerCase()}.pdf`)
    .replace(/[^\w.\-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const path = `contractor/${contractorId}/${typeCode}/${uniqueToken()}.pdf`;
  const upload = await supabase.storage
    .from(CONTRACTOR_DOCUMENT_BUCKET)
    .upload(path, content, {
      contentType: "application/pdf",
      upsert: false,
    });
  fail(upload.error);

  const registration = await supabase.rpc("register_contractor_document", {
    p_contractor_id: contractorId,
    p_document_type_code: typeCode,
    p_bucket: CONTRACTOR_DOCUMENT_BUCKET,
    p_path: path,
    p_original_name: safeName || `${typeCode.toLowerCase()}.pdf`,
    p_mime_type: "application/pdf",
    p_size_bytes: content.byteLength,
  });
  fail(registration.error);
}

export async function createContractorDraft(input: CreateContractorInput): Promise<number> {
  validatePdfFile(input.cedulaPdf);
  const result = await supabase.rpc("create_contractor_draft_with_details", {
    p_document_type_id: input.documentTypeId,
    p_document_number: input.documentNumber.trim(),
    p_name: input.name.trim(),
    p_last_name: input.lastName.trim(),
    p_phone_number: input.phone.trim(),
    p_email: input.email.trim().toLowerCase(),
    p_birth_date: input.birthDate,
    p_residence_department: input.residenceDepartment.trim(),
    p_residence_city: input.residenceCity.trim(),
    p_neighborhood: input.neighborhood.trim(),
    p_address: input.address.trim(),
    p_pension_fund: input.pensionFund.trim(),
    p_eps: input.eps.trim(),
  });
  fail(result.error);
  const contractorId = Number(result.data);
  await uploadAndRegisterContractorPdf(contractorId, "CEDULA", input.cedulaPdf);
  return contractorId;
}

export async function updateContractorInformation(
  contractorId: number,
  details: Pick<CreateContractorInput, "phone" | "email" | "residenceDepartment" | "residenceCity" | "neighborhood" | "address" | "pensionFund" | "eps">,
): Promise<void> {
  const result = await supabase.rpc("update_contractor_information", {
    p_contractor_id: contractorId,
    p_phone_number: details.phone.trim(),
    p_email: details.email.trim().toLowerCase(),
    p_residence_department: details.residenceDepartment.trim(),
    p_residence_city: details.residenceCity.trim(),
    p_neighborhood: details.neighborhood.trim(),
    p_address: details.address.trim(),
    p_pension_fund: details.pensionFund.trim(),
    p_eps: details.eps.trim(),
  });
  fail(result.error);
}

export async function uploadContractorActivationDocument(
  contractorId: number,
  typeCode: ContractorActivationDocumentType,
  file: ContractorPdfFile,
) {
  await uploadAndRegisterContractorPdf(contractorId, typeCode, file);
}

export async function selectContractorContractType(
  contractorId: number,
  contractTypeId: number,
): Promise<boolean> {
  const result = await supabase.rpc("select_contractor_contract_type", {
    p_contractor_id: contractorId,
    p_contract_type_id: contractTypeId,
  });
  fail(result.error);
  return Boolean(result.data);
}

export async function uploadContractorDocument(
  contractorId: number,
  typeCode: string,
  file: ContractorPdfFile,
) {
  await uploadAndRegisterContractorPdf(contractorId, typeCode, file);
}

async function failOnboardingFunction(error: { message: string; context?: unknown } | null): Promise<void> {
  if (!error) return;
  if (error.context instanceof Response) {
    const body = await error.context.clone().json().catch(() => null);
    if (typeof body?.error === "string" && body.error.trim()) throw new Error(body.error);
  }
  throw new Error(error.message);
}

export async function sendContractorOnboardingEmail(contractorId: number): Promise<string> {
  const result = await supabase.functions.invoke("send-contractor-onboarding-email", {
    body: { contractorId },
  });
  await failOnboardingFunction(result.error);
  if ((result.data as any)?.error) throw new Error((result.data as any).error);
  const email = (result.data as any)?.email;
  return typeof email === "string" ? email : "";
}

export async function loadContractorOnboardingForm(
  token: string,
): Promise<ContractorOnboardingForm> {
  const result = await supabase.functions.invoke("contractor-onboarding", {
    body: { action: "get", token },
  });
  await failOnboardingFunction(result.error);
  if ((result.data as any)?.error) throw new Error((result.data as any).error);
  return result.data as ContractorOnboardingForm;
}

export async function submitContractorOnboardingForm(
  token: string,
  payload: ContractorOnboardingSubmission,
) {
  const result = await supabase.functions.invoke("contractor-onboarding", {
    body: { action: "submit", token, payload },
  });
  await failOnboardingFunction(result.error);
  if ((result.data as any)?.error) throw new Error((result.data as any).error);
}

export async function loadContractorOnboardingContract(
  token: string,
): Promise<ContractorOnboardingContract> {
  const result = await supabase.functions.invoke("contractor-onboarding", {
    body: { action: "get-contract", token },
  });
  await failOnboardingFunction(result.error);
  if ((result.data as any)?.error) throw new Error((result.data as any).error);
  return result.data as ContractorOnboardingContract;
}

export async function signContractorOnboardingContract(
  token: string,
  signatureBase64: string,
  evidence: ContractorContractSignatureEvidence,
) {
  const result = await supabase.functions.invoke("contractor-onboarding", {
    body: { action: "sign-contract", token, signatureBase64, evidence },
  });
  await failOnboardingFunction(result.error);
  if ((result.data as any)?.error) throw new Error((result.data as any).error);
}

export async function loadContractorWorkwearSummary(contractorId: number): Promise<WorkwearSummary[]> {
  const result = await supabase.rpc("get_contractor_workwear_summary", {
    p_contractor_id: contractorId,
  });
  fail(result.error);
  return (result.data ?? []).map((row: any) => ({
    workwearTypeId: Number(row.workwear_type_id),
    workwearTypeName: cleanText(row.workwear_type_name),
    deliveredQuantity: Number(row.delivered_quantity ?? 0),
    returnedQuantity: Number(row.returned_quantity ?? 0),
    writtenOffQuantity: Number(row.written_off_quantity ?? 0),
    pendingQuantity: Number(row.pending_quantity ?? 0),
  }));
}

export async function loadContractorWorkwearMovements(contractorId: number): Promise<WorkwearMovement[]> {
  const result = await supabase.rpc("get_contractor_workwear_movements", {
    p_contractor_id: contractorId,
  });
  fail(result.error);
  return (result.data ?? []).map((row: any) => ({
    id: Number(row.movement_id),
    workwearTypeId: Number(row.workwear_type_id),
    workwearTypeName: cleanText(row.workwear_type_name),
    movementType: row.movement_type as WorkwearMovementType,
    movementDate: row.movement_date,
    quantity: Number(row.quantity ?? 0),
    observations: cleanText(row.observations),
    relatedDeliveryId: row.related_delivery_id === null ? null : Number(row.related_delivery_id),
    createdBy: row.created_by,
    createdByName: cleanText(row.created_by_name) || "Sin responsable",
    createdAt: row.created_at,
    coordinatorReceiverName: row.coordinator_receiver_name ?? null,
    warehouseReceivedAt: row.warehouse_received_at ?? null,
  }));
}

export interface WorkwearStock { workwearTypeId: number; workwearTypeName: string; availableQuantity: number }
export interface WorkwearCoordinator { id: string; fullName: string }
export interface PendingWorkwearReturn { movementId: number; contractorName: string; workwearTypeName: string; quantity: number; movementDate: string; receiverName: string }
export interface WorkwearStockMovement { movementId: number; workwearTypeName: string; movementType: "ENTRADA" | "DEVOLUCION" | "SALIDA"; quantity: number; movementDate: string; observations: string; actorName: string }

export async function loadWorkwearStock(): Promise<WorkwearStock[]> {
  const result = await supabase.rpc("get_workwear_stock");
  fail(result.error);
  return (result.data ?? []).map((row: any) => ({ workwearTypeId: Number(row.workwear_type_id), workwearTypeName: row.workwear_type_name, availableQuantity: Number(row.available_quantity) }));
}

export async function loadWorkwearCoordinators(): Promise<WorkwearCoordinator[]> {
  const result = await supabase.rpc("get_workwear_coordinators");
  fail(result.error);
  return (result.data ?? []).map((row: any) => ({ id: row.id, fullName: row.full_name }));
}

export async function loadPendingWorkwearReturns(): Promise<PendingWorkwearReturn[]> {
  const result = await supabase.rpc("get_pending_workwear_returns");
  fail(result.error);
  return (result.data ?? []).map((row: any) => ({ movementId: Number(row.movement_id), contractorName: row.contractor_name, workwearTypeName: row.workwear_type_name, quantity: Number(row.quantity), movementDate: row.movement_date, receiverName: row.receiver_name }));
}

export async function loadWorkwearStockMovements(): Promise<WorkwearStockMovement[]> {
  const result = await supabase.rpc("get_workwear_stock_movements");
  fail(result.error);
  return (result.data ?? []).map((row: any) => ({ movementId: Number(row.movement_id), workwearTypeName: row.workwear_type_name, movementType: row.movement_type, quantity: Number(row.quantity), movementDate: row.movement_date, observations: row.observations, actorName: row.actor_name }));
}

export async function registerWorkwearStockEntry(input: { workwearTypeId: number; quantity: number; observations: string; movementDate: string }) {
  const result = await supabase.rpc("register_workwear_stock_entry", { p_workwear_type_id: input.workwearTypeId, p_quantity: input.quantity, p_observations: input.observations.trim(), p_movement_date: input.movementDate });
  fail(result.error);
}

export async function confirmWorkwearWarehouseReceipt(returnId: number) {
  const result = await supabase.rpc("confirm_workwear_warehouse_receipt", { p_return_id: returnId });
  fail(result.error);
}

export async function registerContractorWorkwearMovement(input: {
  contractorId: number;
  workwearTypeId: number;
  movementType: WorkwearMovementType;
  movementDate: string;
  quantity: number;
  observations: string;
}) {
  const result = await supabase.rpc("register_contractor_workwear_movement", {
    p_contractor_id: input.contractorId,
    p_workwear_type_id: input.workwearTypeId,
    p_movement_type: input.movementType,
    p_movement_date: input.movementDate,
    p_quantity: input.quantity,
    p_observations: input.observations.trim(),
  });
  fail(result.error);
  return Number(result.data);
}

export async function createOperation(input: {
  date: string;
  clientId: number;
  areaId: number;
  shiftId: number;
  contractorIds: number[];
  confirmedSecondShiftContractorIds: number[];
}) {
  const result = await supabase.rpc("create_operation_with_assignments", {
    p_operation_date: input.date,
    p_client_id: input.clientId,
    p_area_id: input.areaId,
    p_shift_id: input.shiftId,
    p_assignments: input.contractorIds.map((contractorId) => ({
      contractor_id: contractorId,
      planned_quantity: 1,
      confirmed_second_shift: input.confirmedSecondShiftContractorIds.includes(contractorId),
    })),
  });
  fail(result.error);
  return result.data as number;
}

export async function checkContractorShiftAssignment(input: {
  date: string;
  contractorId: number;
  clientId: number;
  areaId: number;
  shiftId: number;
  excludeOperationId?: number;
}): Promise<ShiftAssignmentCheck> {
  const result = await supabase.rpc("check_contractor_shift_assignment", {
    p_operation_date: input.date,
    p_contractor_id: input.contractorId,
    p_target_client_id: input.clientId,
    p_target_area_id: input.areaId,
    p_target_shift_id: input.shiftId,
    p_exclude_operation_id: input.excludeOperationId ?? null,
  });
  fail(result.error);
  const row = Array.isArray(result.data) ? result.data[0] : result.data;
  return {
    status: row.status,
    assignments: (row.assignments ?? []).map((assignment: any) => ({
      operationId: Number(assignment.operation_id),
      client: cleanText(assignment.client),
      area: cleanText(assignment.area),
      shift: cleanText(assignment.shift),
    })),
  };
}

export async function loadAvailableServiceUnits(areaId: number, date: string): Promise<{ id: number; name: string }[]> {
  if (!areaId) return [];
  const result = await supabase.rpc("get_available_service_units", {
    p_area_id: areaId,
    p_operation_date: date,
  });
  fail(result.error);
  return (result.data ?? []).map((row: any) => ({
    id: Number(row.service_unit_type_id),
    name: cleanText(row.service_unit_type_name),
  }));
}

export async function createDischargeOperation(input: {
  date: string;
  clientId: number;
  areaId: number;
  serviceUnitTypeId: number;
  plannedUnits: number;
  contractorIds: number[];
}) {
  const result = await supabase.rpc("create_discharge_operation_with_assignments", {
    p_operation_date: input.date,
    p_client_id: input.clientId,
    p_area_id: input.areaId,
    p_service_unit_type_id: input.serviceUnitTypeId,
    p_planned_units: input.plannedUnits,
    p_assignments: input.contractorIds.map((contractorId) => ({ contractor_id: contractorId })),
  });
  fail(result.error);
  return Number(result.data);
}

export async function loadAvailableContractorsForOperationEdit(
  operationId: number,
  date: string,
  operationType: "TURNO" | "DESCARGUE",
): Promise<number[]> {
  const result = await supabase.rpc("get_available_contractors_for_operation_edit", {
    p_operation_id: operationId,
    p_operation_date: date,
    p_operation_type_code: operationType,
  });
  fail(result.error);
  return (result.data ?? []).map((row: any) => Number(row.contractor_id));
}

export async function updateInProgressOperation(input: OperationEditInput): Promise<number> {
  const result = await supabase.rpc("update_in_progress_operation_v2", {
    p_operation_id: input.operationId,
    p_operation_date: input.date,
    p_client_id: input.clientId,
    p_area_id: input.areaId,
    p_operation_type_code: input.operationType,
    p_shift_id: input.operationType === "TURNO" ? input.shiftId : null,
    p_service_unit_type_id:
      input.operationType === "DESCARGUE" ? input.serviceUnitTypeId : null,
    p_planned_units: input.operationType === "DESCARGUE" ? input.plannedUnits : null,
    p_contractor_ids: input.contractorIds,
    p_confirmed_second_shift_contractor_ids: input.confirmedSecondShiftContractorIds,
  });
  fail(result.error);
  return Number(result.data ?? 0);
}

export async function updateClosedOperation(input: ClosedOperationEditInput): Promise<number> {
  const result = await supabase.rpc("update_closed_operation", {
    p_operation_id: input.operationId,
    p_operation_date: input.date,
    p_client_id: input.clientId,
    p_area_id: input.areaId,
    p_shift_id: input.shiftId,
    p_service_unit_type_id: input.serviceUnitTypeId,
    p_planned_units: input.plannedUnits,
    p_actual_units: input.actualUnits,
    p_observations: input.observations,
    p_assignments: input.assignments.map((assignment) => ({
      contractor_id: assignment.contractorId,
      attendance_status: assignment.attendanceStatus ?? "ASISTIÓ",
      extra_hours: assignment.extraHours,
      discharged_units: assignment.dischargedUnits,
      observations: assignment.observations,
    })),
    p_confirmed_second_shift_contractor_ids: input.confirmedSecondShiftContractorIds,
  });
  fail(result.error);
  return Number(result.data ?? 0);
}

export async function loadClosedOperationEditBlock(operationId: number): Promise<string | null> {
  const result = await supabase.rpc("get_closed_operation_edit_block", {
    p_operation_id: operationId,
  });
  fail(result.error);
  return result.data || null;
}

export async function loadOperationChangeHistory(
  operationId: number,
): Promise<OperationChangeHistoryItem[]> {
  const result = await supabase.rpc("get_operation_change_history", {
    p_operation_id: operationId,
  });
  fail(result.error);
  return (result.data ?? []).map((row: any) => ({
    id: Number(row.history_id),
    changeGroupId: row.change_group_id,
    changeType: row.change_type,
    description: cleanText(row.description),
    oldValue: row.old_value ?? null,
    newValue: row.new_value ?? null,
    changedBy: row.changed_by,
    changedByName: cleanText(row.changed_by_name) || "Coordinador",
    changedAt: row.changed_at,
  }));
}

export async function finalizeOperation(
  operationId: number,
  assignments: Assignment[],
  observations: string,
  confirmedSecondShiftContractorIds: number[],
) {
  const result = await supabase.rpc("finalize_operation", {
    p_operation_id: operationId,
    p_assignments: assignments.map((assignment) => ({
      assignment_id: assignment.assignmentId > 0 ? assignment.assignmentId : null,
      contractor_id: assignment.contractorId,
      attendance_status_id: assignment.attendanceStatus === "AUSENTE" ? 2 : 1,
      worked_quantity: assignment.attendanceStatus === "AUSENTE" ? 0 : 1,
      extra_hours: assignment.extraHours,
      observations: assignment.observations ?? "",
      confirmed_second_shift: confirmedSecondShiftContractorIds.includes(assignment.contractorId),
    })),
    p_observations: observations || null,
  });
  fail(result.error);
}

export async function finalizeDischargeOperation(
  operationId: number,
  actualUnits: number,
  assignments: Assignment[],
  observations: string,
) {
  const result = await supabase.rpc("finalize_discharge_operation", {
    p_operation_id: operationId,
    p_actual_units: actualUnits,
    p_assignments: assignments.map((assignment) => ({
      assignment_id: assignment.assignmentId > 0 ? assignment.assignmentId : null,
      contractor_id: assignment.contractorId,
      attendance_status_id: assignment.attendanceStatus === "AUSENTE" ? 2 : 1,
      discharged_units: assignment.attendanceStatus === "AUSENTE" ? 0 : assignment.dischargedUnits,
      observations: assignment.observations ?? "",
    })),
    p_observations: observations || null,
  });
  fail(result.error);
}

export async function loadAvailableContractorIds(operationId: number): Promise<number[]> {
  const result = await supabase.rpc("get_available_contractors_for_operation", {
    p_operation_id: operationId,
  });
  fail(result.error);
  return (result.data ?? []).map((row: any) => Number(row.contractor_id));
}

export async function loadAvailableDischargeContractorIds(operationId: number): Promise<number[]> {
  const result = await supabase.rpc("get_available_contractors_for_discharge", {
    p_operation_id: operationId,
  });
  fail(result.error);
  return (result.data ?? []).map((row: any) => Number(row.contractor_id));
}

export async function reviewOperation(
  operationId: number,
  decision: "CERRADO" | "CAMBIOS_SOLICITADOS",
  observations?: string,
) {
  const result = await supabase.rpc("review_operation", {
    p_operation_id: operationId,
    p_decision: decision,
    p_observations: observations ?? null,
  });
  fail(result.error);
}

export async function reviewDischargeOperation(
  operationId: number,
  decision: "CERRADO" | "CAMBIOS_SOLICITADOS",
  observations?: string,
) {
  const result = await supabase.rpc("review_discharge_operation", {
    p_operation_id: operationId,
    p_decision: decision,
    p_observations: observations ?? null,
  });
  fail(result.error);
}

export async function loadStatisticsSummary(input: {
  startDate: string;
  endDate: string;
  clientId: number | null;
  contractorId: number | null;
}): Promise<StatisticsSummary> {
  const args = {
    p_start_date: input.startDate,
    p_end_date: input.endDate,
    p_client_id: input.clientId || null,
    p_contractor_id: input.contractorId || null,
  };
  const [result, dischargeResult] = await Promise.all([
    supabase.rpc("get_statistics_by_date_range", args),
    supabase.rpc("get_discharge_report_metrics", args),
  ]);
  fail(result.error);
  fail(dischargeResult.error);
  const row = Array.isArray(result.data) ? result.data[0] : result.data;
  const discharge = dischargeResult.data ?? {};
  const contractorOptions = new Map<number, StatisticsContractorOption>();
  [...(row?.contractor_options ?? []), ...(discharge?.contractor_options ?? [])].forEach((contractor: any) => {
    contractorOptions.set(Number(contractor.id), {
      id: Number(contractor.id), name: cleanText(contractor.name), document: cleanText(contractor.document),
    });
  });
  return {
    saleTotal: Number(row?.sale_total ?? 0) + Number(discharge?.sale_total ?? 0),
    costTotal: Number(row?.cost_total ?? 0) + Number(discharge?.cost_total ?? 0),
    contractorsWorked: contractorOptions.size,
    activeContractors: Number(row?.active_contractors ?? 0),
    assignedOperations: Number(row?.assigned_operations ?? 0),
    workedShifts: Math.max(0, Number(row?.worked_shifts ?? 0) - Number(discharge?.attendee_count ?? 0)),
    extraHours: Number(row?.extra_hours ?? 0),
    dischargeOperations: Number(discharge?.discharge_operations ?? 0),
    dischargedUnits: Number(discharge?.discharged_units ?? 0),
    contractorOptions: [...contractorOptions.values()].sort((a, b) => a.name.localeCompare(b.name)),
  };
}

function mapDirectorSeries(items: any[] = []) {
  return items.map((item) => ({
    label: cleanText(item.label),
    date: item.date,
    saleTotal: Number(item.saleTotal ?? 0),
    contractors: Number(item.contractors ?? 0),
    workedShifts: Number(item.workedShifts ?? 0),
    extraHours: Number(item.extraHours ?? 0),
    closedOperations: Number(item.closedOperations ?? 0),
    dischargeOperations: Number(item.dischargeOperations ?? 0),
    dischargedUnits: Number(item.dischargedUnits ?? 0),
  }));
}

function mapDirectorRanking(items: any[] = []): DirectorReportRankingItem[] {
  return items.map((item) => ({
    id: Number(item.id),
    name: cleanText(item.name),
    document: cleanText(item.document),
    clientName: cleanText(item.clientName),
    saleTotal: Number(item.saleTotal ?? 0),
    costTotal: Number(item.costTotal ?? 0),
    payrollTotal: Number(item.payrollTotal ?? 0),
    contractors: Number(item.contractors ?? 0),
    workedShifts: Number(item.workedShifts ?? 0),
    extraHours: Number(item.extraHours ?? 0),
    absences: Number(item.absences ?? 0),
    dischargeOperations: Number(item.dischargeOperations ?? 0),
    dischargedUnits: Number(item.dischargedUnits ?? 0),
  }));
}

function mergeReportRanking(base: DirectorReportRankingItem[], dischargeItems: any[] = [], dischargeAttendance = new Map<number, number>()) {
  const merged = new Map<number, DirectorReportRankingItem>(base.map((item) => [item.id, { ...item }]));
  dischargeItems.forEach((raw) => {
    const id = Number(raw.id);
    const current = merged.get(id) ?? { id, name: cleanText(raw.name) };
    merged.set(id, {
      ...current,
      document: current.document || cleanText(raw.document),
      clientName: current.clientName || cleanText(raw.clientName),
      saleTotal: Number(current.saleTotal ?? 0) + Number(raw.saleTotal ?? 0),
      costTotal: Number(current.costTotal ?? 0) + Number(raw.costTotal ?? 0),
      payrollTotal: Number(current.payrollTotal ?? 0) + Number(raw.payrollTotal ?? 0),
      workedShifts: Math.max(0, Number(current.workedShifts ?? 0) - Number(dischargeAttendance.get(id) ?? raw.dischargeOperations ?? 0)),
      dischargeOperations: Number(raw.dischargeOperations ?? 0),
      dischargedUnits: Number(raw.dischargedUnits ?? 0),
    });
  });
  return [...merged.values()];
}

export async function loadDirectorReports(input: {
  startDate: string;
  endDate: string;
  clientId: number | null;
  contractorId: number | null;
}): Promise<DirectorReportsSummary> {
  const args = {
    p_start_date: input.startDate,
    p_end_date: input.endDate,
    p_client_id: input.clientId || null,
    p_contractor_id: input.contractorId || null,
  };
  const [result, dischargeResult, dischargeTrendResult, dischargeClientAttendanceResult, payrollResult] = await Promise.all([
    supabase.rpc("get_director_reports", args),
    supabase.rpc("get_discharge_report_metrics", args),
    supabase.rpc("get_discharge_attendance_trend", args),
    supabase.rpc("get_discharge_client_attendance", args),
    supabase.rpc("get_direct_payroll_report_metrics", args),
  ]);
  fail(result.error);
  fail(dischargeResult.error);
  fail(dischargeTrendResult.error);
  fail(dischargeClientAttendanceResult.error);
  fail(payrollResult.error);
  const row = Array.isArray(result.data) ? result.data[0] : result.data;
  const discharge = dischargeResult.data ?? {};
  const payroll = payrollResult.data ?? {};
  const contractorOptions = new Map<number, StatisticsContractorOption>();
  [...(row?.contractor_options ?? []), ...(discharge?.contractor_options ?? [])].forEach((contractor: any) => {
    contractorOptions.set(Number(contractor.id), { id: Number(contractor.id), name: cleanText(contractor.name), document: cleanText(contractor.document) });
  });
  const dischargeTrend = new Map((discharge?.trend_series ?? []).map((item: any) => [String(item.date), item]));
  const dischargeAttendanceTrend = new Map((dischargeTrendResult.data ?? []).map((item: any) => [String(item.date), Number(item.attendeeCount ?? 0)]));
  const dischargeClientAttendance = new Map<number, number>(
    (dischargeClientAttendanceResult.data ?? []).map((item: any) => [Number(item.id), Number(item.attendeeCount ?? 0)] as [number, number]),
  );
  const trendSeries = mapDirectorSeries(row?.trend_series ?? []).map((item) => {
    const extra: any = dischargeTrend.get(String(item.date));
    return {
      ...item,
      saleTotal: Number(item.saleTotal ?? 0) + Number(extra?.saleTotal ?? 0),
      workedShifts: Math.max(0, Number(item.workedShifts ?? 0) - Number(dischargeAttendanceTrend.get(String(item.date)) ?? 0)),
      dischargeOperations: Number(extra?.dischargeOperations ?? 0),
      dischargedUnits: Number(extra?.dischargedUnits ?? 0),
    };
  });
  const dischargePayrollClients = (discharge?.client_ranking ?? []).filter((item: any) => Number(item.payrollTotal ?? 0) > 0);
  const dischargePayrollContractors = (discharge?.contractor_ranking ?? []).filter((item: any) => Number(item.payrollTotal ?? 0) > 0);
  const contractorsWorked = contractorOptions.size;
  const payrollByClient = mergeReportRanking(
    mergeReportRanking(mapDirectorRanking(row?.payroll_by_client ?? []), dischargePayrollClients, dischargeClientAttendance),
    payroll?.clientAdjustments ?? [],
  );
  const payrollByContractor = mergeReportRanking(
    mergeReportRanking(mapDirectorRanking(row?.payroll_by_contractor ?? []), dischargePayrollContractors),
    payroll?.contractorAdjustments ?? [],
  );
  const clientRanking = mergeReportRanking(
    mergeReportRanking(mapDirectorRanking(row?.client_ranking ?? []), discharge?.client_ranking ?? [], dischargeClientAttendance),
    payroll?.clientAdjustments ?? [],
  );
  const contractorRanking = mergeReportRanking(
    mergeReportRanking(mapDirectorRanking(row?.contractor_ranking ?? []), discharge?.contractor_ranking ?? []),
    payroll?.contractorAdjustments ?? [],
  );
  (payroll?.contractorAdjustments ?? []).forEach((contractor: any) => {
    contractorOptions.set(Number(contractor.id), {
      id: Number(contractor.id),
      name: cleanText(contractor.name),
      document: cleanText(contractor.document),
    });
  });
  const payrollAdjustment = Number(payroll?.salaryTotal ?? 0) - Number(payroll?.replacedShiftTotal ?? 0);
  return {
    saleTotal: Number(row?.sale_total ?? 0) + Number(discharge?.sale_total ?? 0),
    costTotal: Number(row?.cost_total ?? 0) + Number(discharge?.cost_total ?? 0) + payrollAdjustment,
    payrollTotal: Number(row?.payroll_total ?? 0) + Number(discharge?.payroll_total ?? 0) + payrollAdjustment,
    contractorsWorked,
    payrollContractors: payrollByContractor.length,
    operationsClosed: Number(row?.operations_closed ?? 0),
    operationsPending: Number(row?.operations_pending ?? 0),
    assignedOperations: Number(row?.assigned_operations ?? 0),
    workedShifts: Math.max(0, Number(row?.worked_shifts ?? 0) - Number(discharge?.attendee_count ?? 0)),
    plannedShifts: Math.max(0, Number(row?.planned_shifts ?? 0) - Number(discharge?.assignment_count ?? 0)),
    extraHours: Number(row?.extra_hours ?? 0),
    dischargeOperations: Number(discharge?.discharge_operations ?? 0),
    dischargedUnits: Number(discharge?.discharged_units ?? 0),
    absences: Number(row?.absences ?? 0),
    clientsCount: Number(row?.clients_count ?? 0),
    coveragePercent: Number(row?.coverage_percent ?? 0),
    trendGranularity: row?.trend_granularity ?? "DAY",
    trendSeries,
    clientRanking,
    contractorRanking,
    payrollByClient,
    payrollByContractor,
    contractorOptions: [...contractorOptions.values()].sort((a, b) => a.name.localeCompare(b.name)),
  };
}

function dashboardMetrics(raw: any): DirectorDashboard["current"] {
  return {
    saleTotal: Number(raw?.sale_total ?? raw?.saleTotal ?? 0),
    costTotal: Number(raw?.cost_total ?? raw?.costTotal ?? 0),
    payrollTotal: Number(raw?.payroll_total ?? raw?.payrollTotal ?? 0),
    marginTotal: Number(raw?.margin_total ?? raw?.marginTotal ?? 0),
    marginPercent: Number(raw?.margin_percent ?? raw?.marginPercent ?? 0),
    operationsClosed: Number(raw?.operations_closed ?? raw?.operationsClosed ?? 0),
    operationsPending: Number(raw?.operations_pending ?? raw?.operationsPending ?? 0),
    plannedShifts: Number(raw?.planned_shifts ?? raw?.plannedShifts ?? 0),
    workedShifts: Number(raw?.worked_shifts ?? raw?.workedShifts ?? 0),
    extraHours: Number(raw?.extra_hours ?? raw?.extraHours ?? 0),
    absences: Number(raw?.absences ?? 0),
    dischargeOperations: Number(raw?.discharge_operations ?? raw?.dischargeOperations ?? 0),
    dischargedUnits: Number(raw?.discharged_units ?? raw?.dischargedUnits ?? 0),
    coveragePercent: Number(raw?.coverage_percent ?? raw?.coveragePercent ?? 0),
  };
}

export async function loadDirectorMonthlySales(input: {
  clientId: number | null;
  areaId: number | null;
  operationType: string | null;
}): Promise<DirectorMonthlySale[]> {
  const result = await supabase.rpc("get_director_monthly_sales", {
    p_client_id: input.clientId,
    p_area_id: input.areaId,
    p_operation_type: input.operationType,
  });
  fail(result.error);
  return (result.data ?? []).map((row: any) => ({
    monthStart: String(row.month_start ?? ""),
    saleTotal: Number(row.sale_total ?? 0),
  }));
}

export async function loadDirectorDashboard(input: {
  startDate: string;
  endDate: string;
  clientId: number | null;
  areaId: number | null;
  operationType: string | null;
}): Promise<DirectorDashboard> {
  const result = await supabase.rpc("get_director_dashboard", {
    p_start_date: input.startDate,
    p_end_date: input.endDate,
    p_client_id: input.clientId,
    p_area_id: input.areaId,
    p_operation_type: input.operationType,
  });
  fail(result.error);
  const raw: any = result.data ?? {};
  const mapPoint = (item: any) => ({
    date: String(item.date ?? ""),
    saleTotal: Number(item.saleTotal ?? 0), costTotal: Number(item.costTotal ?? 0),
    payrollTotal: Number(item.payrollTotal ?? 0), marginTotal: Number(item.marginTotal ?? 0),
    plannedShifts: Number(item.plannedShifts ?? 0), workedShifts: Number(item.workedShifts ?? 0),
    extraHours: Number(item.extraHours ?? 0), absences: Number(item.absences ?? 0),
    closedOperations: Number(item.closedOperations ?? 0), dischargedUnits: Number(item.dischargedUnits ?? 0),
  });
  const mapBreakdown = (item: any) => ({ name: cleanText(item.name), value: Number(item.value ?? 0) });
  return {
    generatedAt: String(raw.generatedAt ?? ""),
    period: raw.period ?? { startDate: input.startDate, endDate: input.endDate, previousStartDate: "", previousEndDate: "" },
    current: dashboardMetrics(raw.current),
    previous: dashboardMetrics(raw.previous),
    dailySeries: (raw.dailySeries ?? []).map(mapPoint),
    clients: (raw.clients ?? []).map((item: any) => ({
      id: Number(item.id), name: cleanText(item.name), saleTotal: Number(item.sale_total ?? 0),
      costTotal: Number(item.cost_total ?? 0), payrollTotal: Number(item.payroll_total ?? 0),
      marginTotal: Number(item.margin_total ?? 0), marginPercent: Number(item.margin_percent ?? 0),
      operations: Number(item.operations ?? 0), plannedShifts: Number(item.planned_shifts ?? 0),
      workedShifts: Number(item.worked_shifts ?? 0), extraHours: Number(item.extra_hours ?? 0),
      dischargeOperations: Number(item.discharge_operations ?? 0), dischargedUnits: Number(item.discharged_units ?? 0),
      coveragePercent: Number(item.coverage_percent ?? 0), saleChangePercent: Number(item.sale_change_percent ?? 0),
      marginChangePercent: Number(item.margin_change_percent ?? 0),
    })),
    costComposition: (raw.costComposition ?? []).map(mapBreakdown),
    contractStatus: (raw.contractStatus ?? []).map(mapBreakdown),
    contractTypes: (raw.contractTypes ?? []).map(mapBreakdown),
    tenure: (raw.tenure ?? []).map(mapBreakdown),
    operationTypes: (raw.operationTypes ?? []).map((item: any) => ({
      operationType: item.operation_type, operationTypeName: cleanText(item.operation_type_name),
      operations: Number(item.operations ?? 0), workedShifts: Number(item.worked_shifts ?? 0),
      dischargedUnits: Number(item.discharged_units ?? 0),
    })),
    filters: {
      clients: (raw.filters?.clients ?? []).map((item: any) => ({ id: Number(item.id), name: cleanText(item.name) })),
      areas: (raw.filters?.areas ?? []).map((item: any) => ({ id: Number(item.id), name: cleanText(item.name), clientId: Number(item.clientId) })),
      operationTypes: (raw.filters?.operationTypes ?? []).map((item: any) => ({ code: item.code, name: cleanText(item.name) })),
    },
  };
}

export async function loadDirectorPayrollReport(input: {
  startDate: string;
  endDate: string;
  clientId: number | null;
}): Promise<DirectorPayrollReport> {
  const result = await supabase.rpc("get_director_payroll_report", {
    p_start_date: input.startDate,
    p_end_date: input.endDate,
    p_client_id: input.clientId,
  });
  fail(result.error);
  const raw: any = result.data ?? {};
  const summary = raw.summary ?? {};
  return {
    generatedAt: String(raw.generatedAt ?? ""),
    period: raw.period ?? {
      startDate: input.startDate,
      endDate: input.endDate,
    },
    summary: {
      contractors: Number(summary.contractors ?? 0),
      totalShifts: Number(summary.totalShifts ?? 0),
      extraHours: Number(summary.extraHours ?? 0),
      dischargedUnits: Number(summary.dischargedUnits ?? 0),
      shiftPay: Number(summary.shiftPay ?? 0),
      extraHourPay: Number(summary.extraHourPay ?? 0),
      otherPayrollPay: Number(summary.otherPayrollPay ?? 0),
      monthlySalaryPay: Number(summary.monthlySalaryPay ?? 0),
      totalPayable: Number(summary.totalPayable ?? 0),
    },
    rows: (raw.rows ?? []).map((item: any) => ({
      id: Number(item.id),
      documentType: cleanText(item.documentType),
      documentNumber: cleanText(item.documentNumber),
      fullName: cleanText(item.fullName),
      clientNames: (item.clientNames ?? []).map((value: string) =>
        cleanText(value),
      ),
      contractTypeNames: (item.contractTypeNames ?? []).map((value: string) =>
        cleanText(value),
      ),
      dayShifts: Number(item.dayShifts ?? 0),
      nightShifts: Number(item.nightShifts ?? 0),
      halfShifts: Number(item.halfShifts ?? 0),
      holidayShifts: Number(item.holidayShifts ?? 0),
      otherShifts: Number(item.otherShifts ?? 0),
      totalShifts: Number(item.totalShifts ?? 0),
      extraHours: Number(item.extraHours ?? 0),
      dischargedUnits: Number(item.dischargedUnits ?? 0),
      shiftPay: Number(item.shiftPay ?? 0),
      extraHourPay: Number(item.extraHourPay ?? 0),
      otherPayrollPay: Number(item.otherPayrollPay ?? 0),
      monthlySalaryPay: Number(item.monthlySalaryPay ?? 0),
      totalPeriod: Number(item.totalPeriod ?? 0),
    })),
  };
}

export async function loadAdminPayroll(periodStart: string): Promise<AdminPayrollData> {
  const result = await supabase.rpc("get_admin_direct_payroll", { p_period_start: periodStart });
  fail(result.error);
  const raw = result.data ?? {};
  return {
    periodStart: raw.periodStart ?? periodStart,
    periods: (raw.periods ?? []).map((item: any) => ({
      id: Number(item.id),
      contractorId: Number(item.contractorId),
      contractorName: cleanText(item.contractorName),
      document: cleanText(item.document),
      contractId: Number(item.contractId),
      ruleId: Number(item.ruleId),
      monthlySalary: Number(item.monthlySalary ?? 0),
      eligibleDays: Number(item.eligibleDays ?? 0),
      paidDays: Number(item.paidDays ?? 0),
      baseSalaryAmount: Number(item.baseSalaryAmount ?? 0),
      extraHourAmount: Number(item.extraHourAmount ?? 0),
      totalPayAmount: Number(item.totalPayAmount ?? Number(item.baseSalaryAmount ?? 0) + Number(item.extraHourAmount ?? 0)),
      status: item.status,
      calculatedAt: item.calculatedAt,
      closedAt: item.closedAt ?? null,
    })),
    rules: (raw.rules ?? []).map((item: any) => ({
      id: Number(item.id),
      contractTypeId: Number(item.contractTypeId),
      contractTypeName: cleanText(item.contractTypeName),
      payrollMode: item.payrollMode,
      monthlySalary: item.monthlySalary === null ? null : Number(item.monthlySalary),
      validFrom: item.validFrom,
      validTo: item.validTo ?? null,
      status: item.status,
    })),
  };
}

export async function calculateAdminDirectPayroll(periodStart: string) {
  const result = await supabase.rpc("calculate_direct_payroll", { p_period_start: periodStart });
  fail(result.error);
}

export async function updateAdminDirectPayrollPeriod(periodId: number, paidDays: number) {
  const result = await supabase.rpc("update_direct_payroll_draft", {
    p_period_id: periodId,
    p_paid_days: paidDays,
  });
  fail(result.error);
}

export async function closeAdminDirectPayroll(periodStart: string) {
  const result = await supabase.rpc("close_direct_payroll", { p_period_start: periodStart });
  fail(result.error);
}

export async function saveAdminPayrollRule(input: {
  id?: number;
  contractTypeId: number;
  payrollMode: "PER_SHIFT" | "MONTHLY_FIXED";
  monthlySalary: number | null;
  validFrom: string;
  validTo: string | null;
  status: "ACTIVO" | "INACTIVO";
}) {
  const result = await supabase.rpc("save_contract_type_payroll_rule", {
    p_rule_id: input.id ?? null,
    p_contract_type_id: input.contractTypeId,
    p_payroll_mode: input.payrollMode,
    p_monthly_salary: input.monthlySalary,
    p_valid_from: input.validFrom,
    p_valid_to: input.validTo,
    p_status: input.status,
  });
  fail(result.error);
}

export async function createPersonnelRequest(input: {
  clientId: number;
  areaId: number;
  shiftId: number;
  quantity: number;
  description: string;
  requiredDate: string;
  requiredEndDate: string;
  userId: string;
}) {
  const result = await supabase.from("personnel_request").insert({
    client_id: input.clientId,
    area_id: input.areaId,
    shift_id: input.shiftId,
    required_quantity: input.quantity,
    description: input.description,
    required_date: input.requiredDate,
    required_end_date: input.requiredEndDate,
    status: "ABIERTA",
    created_by: input.userId,
  });
  fail(result.error);
}

export async function cancelPersonnelRequest(requestId: number) {
  const result = await supabase
    .from("personnel_request")
    .update({ status: "CANCELADA" })
    .eq("id", requestId)
    .eq("status", "ABIERTA");
  fail(result.error);
}

export async function terminateContractor(input: {
  contractorId: number;
  terminationDate: string;
  reasonId: number;
  observations: string;
  workwearChoice: "PENDIENTE" | "ENTREGO" | "BAJA" | null;
  coordinatorId: string | null;
}) {
  const result = await supabase.rpc("terminate_contractor", {
    p_contractor_id: input.contractorId,
    p_termination_date: input.terminationDate,
    p_reason_id: input.reasonId,
    p_observations: input.observations.trim(),
    p_workwear_choice: input.workwearChoice,
    p_coordinator_id: input.coordinatorId,
  });
  fail(result.error);
  const notification = await supabase.functions.invoke("send-contractor-termination-email", {
    body: { contractorId: input.contractorId },
  });
  let notificationError = "";
  if (notification.error?.context instanceof Response) {
    const body = await notification.error.context.clone().json().catch(() => null);
    notificationError = typeof body?.error === "string" ? body.error : "";
  }
  if (!notificationError && notification.error) notificationError = notification.error.message;
  const response = notification.data as { ok?: boolean; sent?: number; failed?: number; error?: string } | null;
  if (!notificationError && response?.error) notificationError = response.error;
  return {
    emailSent: !notificationError && response?.ok === true,
    recipients: Number(response?.sent ?? 0),
    notificationError,
  };
}

export async function changeContractorContract(input: {
  contractorId: number;
  currentEndDate: string;
  newStartDate: string;
  newContractTypeId: number;
}) {
  const result = await supabase.rpc("change_contractor_contract", {
    p_contractor_id: input.contractorId,
    p_current_end_date: input.currentEndDate,
    p_new_start_date: input.newStartDate,
    p_new_contract_type_id: input.newContractTypeId,
  });
  fail(result.error);
}

export async function setUserActive(userId: string, active: boolean) {
  const result = await supabase
    .from("user_profiles")
    .update({ is_active: active })
    .eq("id", userId);
  fail(result.error);
}

export async function setUserRole(userId: string, roleName: string) {
  const roleIds: Record<string, number> = {
    Administrador: 1,
    Coordinador: 2,
    Cliente: 3,
    "Director/Gerente": 4,
  };
  const roleId = roleIds[roleName];
  if (!roleId) throw new Error("Perfil no válido.");

  const insertResult = await supabase
    .from("user_roles")
    .upsert({ user_id: userId, role_id: roleId }, { onConflict: "user_id,role_id" });
  fail(insertResult.error);

  const deleteResult = await supabase
    .from("user_roles")
    .delete()
    .eq("user_id", userId)
    .neq("role_id", roleId);
  fail(deleteResult.error);
}

export async function toggleUserClient(
  userId: string,
  clientId: number,
  assigned: boolean,
) {
  const result = assigned
    ? await supabase
        .from("user_clients")
        .upsert({ user_id: userId, client_id: clientId }, { onConflict: "user_id,client_id" })
    : await supabase
        .from("user_clients")
        .delete()
        .eq("user_id", userId)
        .eq("client_id", clientId);
  fail(result.error);
}

export async function createAdminUser(input: {
  name: string;
  lastName: string;
  email: string;
  phone: string;
  roleCode: RoleCode;
  clientIds: number[];
}) {
  const sessionResult = await supabase.auth.getSession();
  const accessToken = sessionResult.data.session?.access_token;
  if (!accessToken) {
    throw new Error("No hay una sesión activa de Administrador. Cierra sesión e ingresa nuevamente.");
  }
  const configuredWebUrl = process.env.EXPO_PUBLIC_WEB_URL?.replace(/\/$/, "");
  const redirectTo = configuredWebUrl ? `${configuredWebUrl}/reset-password` : undefined;
  const result = await supabase.functions.invoke("admin-create-user", {
    body: { ...input, accessToken, redirectTo },
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (result.error) {
    const context = (result.error as any).context;
    if (context?.json) {
      const body = await context.json().catch(() => null);
      if (body?.error) throw new Error(body.error);
    }
    throw result.error;
  }
  if ((result.data as any)?.error) throw new Error((result.data as any).error);
  return result.data as { userId: string; email: string };
}

export async function updateAdminUserProfile(input: {
  userId: string;
  name: string;
  lastName: string;
  email: string;
  phone: string;
}) {
  const result = await supabase
    .from("user_profiles")
    .update({
      name: input.name.trim(),
      last_name: input.lastName.trim(),
      email: input.email.trim().toLowerCase(),
      phone_number: input.phone.trim() || null,
    })
    .eq("id", input.userId);
  fail(result.error);
}

export async function loadAdminData(): Promise<AdminData> {
  const [
    clientsResult,
    areasResult,
    shiftsResult,
    serviceRatesResult,
    extraRatesResult,
    directExtraRatesResult,
    serviceUnitTypesResult,
    serviceUnitRatesResult,
    costConceptsResult,
    costRulesResult,
    workwearResult,
    workwearMovementsResult,
    contractsResult,
  ] = await Promise.all([
    supabase.from("clients").select("id,name,document_number,is_active,statement_city,next_statement_number,credit_days").order("name"),
    supabase.from("area").select("id,name,client_id,is_active,clients(name)").order("name"),
    supabase.from("shift").select("id,name,area_id,is_active,area(name,client_id,clients(name))").order("name"),
    supabase
      .from("service_rates")
      .select("id,shift_id,sale_price,cost_price,valid_from,valid_to,shift(name,area_id,area(name,client_id,clients(name)))")
      .order("valid_from", { ascending: false }),
    supabase
      .from("area_extra_hour_rates")
      .select("id,area_id,sale_price,cost_price,valid_from,valid_to,area(name,client_id,clients(name))")
      .order("valid_from", { ascending: false }),
    supabase
      .from("direct_extra_hour_rates")
      .select("id,rate_type,hourly_amount,valid_from,valid_to")
      .order("valid_from", { ascending: false }),
    supabase.from("service_unit_type").select("id,code,name,description,is_active").order("name"),
    supabase
      .from("service_unit_rates")
      .select("id,area_id,service_unit_type_id,sale_price,cost_price,valid_from,valid_to,area(name,client_id,clients(name)),service_unit_type(name)")
      .order("valid_from", { ascending: false }),
    supabase.from("cost_concepts").select("id,code,name,description,category,status").order("category").order("code"),
    supabase
      .from("contract_type_cost_rules")
      .select("id,contract_type_id,cost_concept_id,calculation_type,value,valid_from,valid_to,status,contract_type(name),cost_concepts(name)")
      .order("valid_from", { ascending: false }),
    supabase.from("workwear_type").select("id,name,description,is_active").order("name"),
    supabase
      .from("contractor_workwear_movements")
      .select("id,contractor_id,workwear_type_id,movement_type,movement_date,quantity,observations,contractor(name,last_name),workwear_type(name)")
      .order("movement_date", { ascending: false })
      .order("id", { ascending: false }),
    supabase
      .from("contractor_contract")
      .select("id,contractor_id,contract_type,status_id,start_date,end_date,observations,contractor(name,last_name),contract_status(name),contract_type_ref:contract_type(name)")
      .order("start_date", { ascending: false }),
  ]);

  [
    clientsResult,
    areasResult,
    shiftsResult,
    serviceRatesResult,
    extraRatesResult,
    directExtraRatesResult,
    serviceUnitTypesResult,
    serviceUnitRatesResult,
    costConceptsResult,
    costRulesResult,
    workwearResult,
    workwearMovementsResult,
    contractsResult,
  ].forEach((result) => fail(result.error));

  return {
    clients: (clientsResult.data ?? []).map((row: any) => ({
      id: row.id,
      name: cleanText(row.name),
      documentNumber: row.document_number,
      statementCity: row.statement_city,
      nextStatementNumber: Number(row.next_statement_number),
      creditDays: Number(row.credit_days),
      isActive: Boolean(row.is_active),
    })),
    areas: (areasResult.data ?? []).map((row: any) => ({
      id: row.id,
      name: cleanText(row.name),
      clientId: row.client_id,
      clientName: cleanText(firstRelation<any>(row.clients)?.name),
      isActive: Boolean(row.is_active),
    })),
    shifts: (shiftsResult.data ?? []).map((row: any) => {
      const area = firstRelation<any>(row.area);
      return {
        id: row.id,
        name: cleanText(row.name),
        clientId: area?.client_id,
        areaId: row.area_id,
        areaName: cleanText(area?.name),
        clientName: cleanText(firstRelation<any>(area?.clients)?.name),
        isActive: Boolean(row.is_active),
      };
    }),
    serviceRates: (serviceRatesResult.data ?? []).map((row: any) => {
      const shift = firstRelation<any>(row.shift);
      const area = firstRelation<any>(shift?.area);
      return {
        id: row.id,
        clientId: area?.client_id,
        areaId: shift?.area_id,
        shiftId: row.shift_id,
        shiftName: cleanText(shift?.name),
        areaName: cleanText(area?.name),
        clientName: cleanText(firstRelation<any>(area?.clients)?.name),
        salePrice: Number(row.sale_price ?? 0),
        costPrice: Number(row.cost_price ?? 0),
        validFrom: row.valid_from,
        validTo: row.valid_to,
      };
    }),
    extraHourRates: (extraRatesResult.data ?? []).map((row: any) => {
      const area = firstRelation<any>(row.area);
      return {
        id: row.id,
        clientId: area?.client_id,
        areaId: row.area_id,
        areaName: cleanText(area?.name),
        clientName: cleanText(firstRelation<any>(area?.clients)?.name),
        salePrice: Number(row.sale_price ?? 0),
        costPrice: row.cost_price === null ? null : Number(row.cost_price),
        validFrom: row.valid_from,
        validTo: row.valid_to,
      };
    }),
    directExtraHourRates: (directExtraRatesResult.data ?? []).map((row: any) => ({
      id: row.id,
      rateType: row.rate_type,
      hourlyAmount: Number(row.hourly_amount),
      validFrom: row.valid_from,
      validTo: row.valid_to,
    })),
    serviceUnitTypes: (serviceUnitTypesResult.data ?? []).map((row: any) => ({
      id: row.id,
      code: row.code,
      name: cleanText(row.name),
      description: cleanText(row.description) || null,
      isActive: row.is_active !== false,
    })),
    serviceUnitRates: (serviceUnitRatesResult.data ?? []).map((row: any) => {
      const area = firstRelation<any>(row.area);
      return {
        id: row.id,
        clientId: area?.client_id,
        areaId: row.area_id,
        serviceUnitTypeId: row.service_unit_type_id,
        serviceUnitTypeName: cleanText(firstRelation<any>(row.service_unit_type)?.name),
        areaName: cleanText(area?.name),
        clientName: cleanText(firstRelation<any>(area?.clients)?.name),
        salePrice: Number(row.sale_price ?? 0),
        costPrice: Number(row.cost_price ?? 0),
        validFrom: row.valid_from,
        validTo: row.valid_to,
      };
    }),
    costConcepts: (costConceptsResult.data ?? []).map((row: any) => ({
      id: row.id,
      code: row.code,
      name: cleanText(row.name),
      description: cleanText(row.description) || null,
      category: row.category,
      status: row.status ?? "ACTIVO",
    })),
    costRules: (costRulesResult.data ?? []).map((row: any) => ({
      id: row.id,
      contractTypeId: row.contract_type_id,
      contractTypeName: cleanText(firstRelation<any>(row.contract_type)?.name),
      costConceptId: row.cost_concept_id,
      costConceptName: cleanText(firstRelation<any>(row.cost_concepts)?.name),
      calculationType: row.calculation_type,
      value: Number(row.value ?? 0),
      validFrom: row.valid_from,
      validTo: row.valid_to,
      status: row.status ?? "ACTIVO",
    })),
    workwearTypes: (workwearResult.data ?? []).map((row: any) => ({
      id: row.id,
      name: cleanText(row.name),
      description: cleanText(row.description) || null,
      isActive: row.is_active !== false,
    })),
    workwearMovements: (workwearMovementsResult.data ?? []).map((row: any) => {
      const contractor = firstRelation<any>(row.contractor);
      return {
        id: row.id,
        contractorId: row.contractor_id,
        contractorName: `${cleanText(contractor?.name)} ${cleanText(contractor?.last_name)}`.trim() || "Sin contratista",
        workwearTypeId: row.workwear_type_id,
        workwearTypeName: cleanText(firstRelation<any>(row.workwear_type)?.name),
        movementType: row.movement_type,
        movementDate: row.movement_date,
        quantity: Number(row.quantity ?? 0),
        observations: cleanText(row.observations) || null,
      };
    }),
    contracts: (contractsResult.data ?? []).map((row: any) => {
      const contractor = firstRelation<any>(row.contractor);
      return {
        id: row.id,
        contractorId: row.contractor_id,
        contractorName: `${cleanText(contractor?.name)} ${cleanText(contractor?.last_name)}`.trim(),
        contractTypeId: row.contract_type ?? null,
        contractTypeName: cleanText(firstRelation<any>(row.contract_type_ref)?.name) || "Sin tipo",
        statusId: row.status_id ?? null,
        statusName: normalizeContractStatus(firstRelation<any>(row.contract_status)?.name),
        startDate: row.start_date,
        endDate: row.end_date,
        observations: cleanText(row.observations) || null,
      };
    }),
  };
}

export async function saveAdminClient(input: {
  id?: number;
  name: string;
  documentNumber: string;
  statementCity: string;
  nextStatementNumber: number;
  creditDays: number;
  isActive: boolean;
}) {
  const result = await supabase.rpc("save_admin_client_details", {
    p_id: input.id ?? null,
    p_name: input.name.trim(),
    p_document_number: input.documentNumber.trim() || null,
    p_statement_city: input.statementCity.trim(),
    p_next_statement_number: input.nextStatementNumber,
    p_credit_days: input.creditDays,
    p_is_active: input.isActive,
  });
  fail(result.error);
}

export async function setAdminClientActive(id: number, isActive: boolean) {
  const result = await supabase.from("clients").update({ is_active: isActive }).eq("id", id);
  fail(result.error);
}

export async function saveAdminArea(input: {
  id?: number;
  clientId: number;
  name: string;
  isActive: boolean;
}) {
  const payload = {
    client_id: input.clientId,
    name: input.name.trim(),
    is_active: input.isActive,
  };
  const result = input.id
    ? await supabase.from("area").update(payload).eq("id", input.id)
    : await supabase.from("area").insert(payload);
  fail(result.error);
}

export async function saveAdminShift(input: {
  id?: number;
  areaId: number;
  name: string;
  isActive: boolean;
}) {
  const payload = {
    area_id: input.areaId,
    name: input.name.trim(),
    is_active: input.isActive,
  };
  const result = input.id
    ? await supabase.from("shift").update(payload).eq("id", input.id)
    : await supabase.from("shift").insert(payload);
  fail(result.error);
}

export async function saveAdminServiceRate(input: {
  id?: number;
  shiftId: number;
  salePrice: number;
  costPrice: number;
  validFrom: string;
  validTo: string | null;
}) {
  const payload = {
    shift_id: input.shiftId,
    sale_price: input.salePrice,
    cost_price: input.costPrice,
    valid_from: input.validFrom,
    valid_to: input.validTo || null,
  };
  const result = input.id
    ? await supabase.from("service_rates").update(payload).eq("id", input.id)
    : await supabase.from("service_rates").insert(payload);
  fail(result.error);
}

export async function saveAdminExtraHourRate(input: {
  id?: number;
  areaId: number;
  salePrice: number;
  costPrice: number;
  validFrom: string;
  validTo: string | null;
}) {
  const payload = {
    area_id: input.areaId,
    sale_price: input.salePrice,
    cost_price: input.costPrice,
    valid_from: input.validFrom,
    valid_to: input.validTo || null,
  };
  const result = input.id
    ? await supabase.from("area_extra_hour_rates").update(payload).eq("id", input.id)
    : await supabase.from("area_extra_hour_rates").insert(payload);
  fail(result.error);
}

export async function saveAdminDirectExtraHourRate(input: {
  id?: number;
  rateType: AdminData["directExtraHourRates"][number]["rateType"];
  hourlyAmount: number;
  validFrom: string;
  validTo: string | null;
}) {
  const payload = {
    rate_type: input.rateType,
    hourly_amount: input.hourlyAmount,
    valid_from: input.validFrom,
    valid_to: input.validTo,
  };
  const result = input.id
    ? await supabase.from("direct_extra_hour_rates").update(payload).eq("id", input.id)
    : await supabase.from("direct_extra_hour_rates").insert(payload);
  fail(result.error);
}

export async function saveAdminServiceUnitType(input: {
  id?: number;
  code: string;
  name: string;
  description: string;
  isActive: boolean;
}) {
  const payload = {
    code: input.code.trim().toUpperCase().replace(/\s+/g, "_"),
    name: input.name.trim(),
    description: input.description.trim() || null,
    is_active: input.isActive,
  };
  const result = input.id
    ? await supabase.from("service_unit_type").update(payload).eq("id", input.id)
    : await supabase.from("service_unit_type").insert(payload);
  fail(result.error);
}

export async function saveAdminServiceUnitRate(input: {
  id?: number;
  areaId: number;
  serviceUnitTypeId: number;
  salePrice: number;
  costPrice: number;
  validFrom: string;
  validTo: string | null;
}) {
  const payload = {
    area_id: input.areaId,
    service_unit_type_id: input.serviceUnitTypeId,
    sale_price: input.salePrice,
    cost_price: input.costPrice,
    valid_from: input.validFrom,
    valid_to: input.validTo || null,
  };
  const result = input.id
    ? await supabase.from("service_unit_rates").update(payload).eq("id", input.id)
    : await supabase.from("service_unit_rates").insert(payload);
  fail(result.error);
}

export async function saveAdminCostConcept(input: {
  id?: number;
  code: string;
  name: string;
  description: string;
  category: string;
  status: "ACTIVO" | "INACTIVO";
}) {
  const payload = {
    code: input.code.trim().toUpperCase().replace(/\s+/g, "_"),
    name: input.name.trim(),
    description: input.description.trim() || null,
    category: input.category.trim().toUpperCase().replace(/\s+/g, "_"),
    status: input.status,
  };
  const result = input.id
    ? await supabase.from("cost_concepts").update(payload).eq("id", input.id)
    : await supabase.from("cost_concepts").insert(payload);
  fail(result.error);
}

export async function saveAdminCostRule(input: {
  id?: number;
  contractTypeId: number;
  costConceptId: number;
  calculationType: string;
  value: number;
  validFrom: string;
  validTo: string | null;
  status: "ACTIVO" | "INACTIVO";
}) {
  const payload = {
    contract_type_id: input.contractTypeId,
    cost_concept_id: input.costConceptId,
    calculation_type: input.calculationType,
    value: input.value,
    valid_from: input.validFrom,
    valid_to: input.validTo || null,
    status: input.status,
  };
  const result = input.id
    ? await supabase.from("contract_type_cost_rules").update(payload).eq("id", input.id)
    : await supabase.from("contract_type_cost_rules").insert(payload);
  fail(result.error);
}

export async function saveAdminWorkwearType(input: {
  id?: number;
  name: string;
  description: string;
  isActive: boolean;
}) {
  const payload = {
    name: input.name.trim(),
    description: input.description.trim() || null,
    is_active: input.isActive,
  };
  const result = input.id
    ? await supabase.from("workwear_type").update(payload).eq("id", input.id)
    : await supabase.from("workwear_type").insert(payload);
  fail(result.error);
}

export async function updateAdminContractor(input: {
  id: number;
  name: string;
  lastName: string;
  birthDate: string;
  phone: string;
  email: string;
  rh: string;
  eps: string;
  arl: string;
  shirtSize: string;
  pantSize: string;
  shoeSize: string;
  available: boolean;
}) {
  const result = await supabase
    .from("contractor")
    .update({
      name: input.name.trim(),
      last_name: input.lastName.trim(),
      birth_date: input.birthDate,
      phone_number: input.phone.trim() || null,
      email: input.email.trim().toLowerCase() || null,
      rh: input.rh.trim() || null,
      eps: input.eps.trim() || null,
      arl: input.arl.trim() || null,
      shirt_size: input.shirtSize.trim() || null,
      pant_size: input.pantSize.trim() || null,
      shoe_size: input.shoeSize.trim() || null,
      disponibility: input.available,
    })
    .eq("id", input.id);
  fail(result.error);
}

export async function saveAdminContract(input: {
  id?: number;
  contractorId: number;
  contractTypeId: number;
  statusId: number;
  startDate: string;
  endDate: string | null;
  observations: string;
}) {
  const payload = {
    contractor_id: input.contractorId,
    contract_type: input.contractTypeId,
    status_id: input.statusId,
    start_date: input.startDate,
    end_date: input.endDate || null,
    observations: input.observations.trim() || null,
  };
  const result = input.id
    ? await supabase.from("contractor_contract").update(payload).eq("id", input.id)
    : await supabase.from("contractor_contract").insert(payload);
  fail(result.error);
}
