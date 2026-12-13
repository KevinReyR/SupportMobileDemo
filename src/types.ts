export type RoleCode = "ADMIN" | "DIRECTOR" | "COORDINATOR" | "CLIENT";
export type Role = "Administrador" | "Director" | "Coordinador" | "Cliente";
export type OperationStatus =
  | "EN_CURSO"
  | "PENDIENTE"
  | "CAMBIOS_SOLICITADOS"
  | "CERRADO";
export type OperationTypeCode = "TURNO" | "DESCARGUE";
export type RequestStatus = "ABIERTA" | "ASIGNADA" | "ATENDIDA" | "CANCELADA";

export interface NamedRecord {
  id: number;
  name: string;
}

export type ContractStatus = "ACTIVO" | "PENDIENTE" | "INACTIVO" | "PROGRAMADO";
export type ContractorOnboardingStatus =
  | "NO_ENVIADO" | "INVITADO" | "DATOS_ENVIADOS" | "FIRMADO" | "VENCIDO" | "REBOTADO";
export type WorkwearMovementType = "ENTREGA" | "DEVOLUCION" | "BAJA";

export type ContractorNoveltyType = "INCAPACIDAD" | "PERMISO" | "LICENCIA" | "ASISTENCIA" | "VACACIONES";
export type ContractorNoveltySubtype =
  | "MEDICA" | "ACCIDENTE_TRABAJO"
  | "REMUNERADO" | "NO_REMUNERADO"
  | "MATERNIDAD" | "PATERNIDAD" | "LUTO" | "OTRA"
  | "TARDANZA" | "AUSENCIA" | "ABANDONO";

export interface ContractorNovelty {
  id: number;
  contractorId: number;
  startDate: string;
  endDate: string | null;
  typeCode: ContractorNoveltyType;
  subtypeCode: ContractorNoveltySubtype | null;
  isJustified: boolean;
  description: string;
  createdBy: string;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ContractorNoveltyInput {
  contractorId: number;
  startDate: string;
  endDate: string | null;
  typeCode: ContractorNoveltyType;
  subtypeCode: ContractorNoveltySubtype | null;
  isJustified: boolean;
  description: string;
}

export interface UserContext {
  id: string;
  name: string;
  lastName: string;
  email: string;
  active: boolean;
  roleCode: RoleCode;
  role: Role;
  clients: NamedRecord[];
}

export interface Operation {
  id: number;
  date: string;
  clientId: number;
  client: string;
  areaId: number;
  area: string;
  operationType: OperationTypeCode;
  operationTypeName: string;
  shiftId: number | null;
  shift: string;
  serviceUnitTypeId: number | null;
  serviceUnitType: string | null;
  plannedUnits: number | null;
  actualUnits: number | null;
  people: number;
  contractorIds: number[];
  worked: number;
  extraHours: number;
  status: OperationStatus;
  observations: string | null;
  reviewObservations: string | null;
}

export interface OperationCursor {
  date: string;
  id: number;
}

export interface OperationPage {
  items: Operation[];
  nextCursor: OperationCursor | null;
  hasMore: boolean;
}

export interface OperationEditInput {
  operationId: number;
  date: string;
  clientId: number;
  areaId: number;
  operationType: OperationTypeCode;
  shiftId: number | null;
  serviceUnitTypeId: number | null;
  plannedUnits: number | null;
  contractorIds: number[];
  confirmedSecondShiftContractorIds: number[];
}

export interface ClosedOperationEditInput {
  operationId: number;
  date: string;
  clientId: number;
  areaId: number;
  shiftId: number | null;
  serviceUnitTypeId: number | null;
  plannedUnits: number | null;
  actualUnits: number | null;
  observations: string;
  assignments: Assignment[];
  confirmedSecondShiftContractorIds: number[];
}

export type ShiftAssignmentCheckStatus =
  | "AVAILABLE"
  | "CONFIRM_REQUIRED"
  | "SAME_OPERATION"
  | "LIMIT_REACHED"
  | "DISCHARGE_CONFLICT";

export interface ExistingShiftAssignment {
  operationId: number;
  client: string;
  area: string;
  shift: string;
}

export interface ShiftAssignmentCheck {
  status: ShiftAssignmentCheckStatus;
  assignments: ExistingShiftAssignment[];
}

export interface OperationChangeHistoryItem {
  id: number;
  changeGroupId: string;
  changeType: string;
  description: string;
  oldValue: Record<string, unknown> | null;
  newValue: Record<string, unknown> | null;
  changedBy: string;
  changedByName: string;
  changedAt: string;
}

export interface Assignment {
  assignmentId: number;
  contractorId: number;
  contractorName: string;
  areaName: string;
  attendanceStatus: string | null;
  workedQuantity: number;
  extraHours: number;
  dischargedUnits: number;
  observations: string | null;
}

export interface PersonnelRequest {
  id: number;
  clientId: number;
  client: string;
  areaId: number;
  area: string;
  shiftId: number | null;
  shift: string | null;
  quantity: number;
  description: string;
  requiredDate: string;
  requiredEndDate: string;
  status: RequestStatus;
}

export interface Contractor {
  id: number;
  pendingWorkwearReturn?: boolean;
  name: string;
  lastName: string;
  fullName: string;
  initials: string;
  document: string;
  profilePhotoFileId: string | null;
  birthDate: string;
  birthPlace: string;
  phone: string | null;
  email: string | null;
  emergencyContactName: string;
  emergencyContactRelationship: string;
  emergencyContactPhone: string;
  rh: string | null;
  eps: string | null;
  arl: string | null;
  pensionFund: string | null;
  residenceDepartment: string;
  neighborhood: string;
  address: string;
  transport: string;
  civilState: string;
  city: string;
  available: boolean;
  shirtSize: string | null;
  pantSize: string | null;
  shoeSize: string | null;
  hireDate: string | null;
  terminationDate: string | null;
  terminationSummary?: {
    date: string | null;
    reason: string;
    observations: string;
    durationDays: number | null;
  } | null;
  active: boolean;
  contractStatus: ContractStatus;
  onboardingContractId: number | null;
  contractStartDate: string | null;
  contractTypeId: number | null;
  contractTypeName: string;
  scheduledContractStartDate: string | null;
  scheduledContractTypeName: string | null;
  lastClient: string;
  lastArea: string;
  lastDate: string | null;
}

export interface ContractorHistory {
  assignmentId: number;
  operationDate: string;
  clientName: string;
  areaName: string;
  shiftName: string;
  attendanceStatus: string | null;
  extraHours: number;
  observations: string | null;
}

export interface ContractorDocument {
  id: string;
  typeCode: string;
  typeName: string;
  fileId: string;
  provider: string;
  bucket: string;
  path: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkwearSummary {
  workwearTypeId: number;
  workwearTypeName: string;
  deliveredQuantity: number;
  returnedQuantity: number;
  writtenOffQuantity: number;
  pendingQuantity: number;
}

export interface WorkwearMovement {
  id: number;
  workwearTypeId: number;
  workwearTypeName: string;
  movementType: WorkwearMovementType;
  movementDate: string;
  quantity: number;
  observations: string;
  relatedDeliveryId: number | null;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  coordinatorReceiverName: string | null;
  warehouseReceivedAt: string | null;
}

export interface ClientContractor {
  id: number;
  name: string;
  lastName: string;
  fullName: string;
  initials: string;
  document: string;
  profilePhotoFileId: string | null;
  birthDate: string;
  rh: string | null;
  eps: string | null;
  arl: string | null;
  civilState: string;
  lastArea: string;
  lastDate: string | null;
}

export interface AdminUser {
  id: string;
  firstName: string;
  lastName: string;
  name: string;
  email: string;
  phone: string | null;
  active: boolean;
  role: string;
  clients: string[];
  clientIds: number[];
}

export interface AdminClient extends NamedRecord {
  documentNumber: string | null;
  statementCity: string | null;
  nextStatementNumber: number;
  creditDays: number;
  isActive: boolean;
}

export interface AdminArea extends NamedRecord {
  clientId: number;
  clientName: string;
  isActive: boolean;
}

export interface AdminShift extends NamedRecord {
  clientId: number;
  areaId: number;
  areaName: string;
  clientName: string;
  isActive: boolean;
}

export interface AdminServiceRate {
  id: number;
  clientId: number;
  areaId: number;
  shiftId: number;
  shiftName: string;
  areaName: string;
  clientName: string;
  salePrice: number;
  costPrice: number;
  validFrom: string;
  validTo: string | null;
}

export interface AdminExtraHourRate {
  id: number;
  clientId: number;
  areaId: number;
  areaName: string;
  clientName: string;
  salePrice: number;
  costPrice: number | null;
  validFrom: string;
  validTo: string | null;
}

export type DirectExtraHourRateType = "DIURNA" | "NOCTURNA" | "FESTIVA";

export interface AdminDirectExtraHourRate {
  id: number;
  rateType: DirectExtraHourRateType;
  hourlyAmount: number;
  validFrom: string;
  validTo: string | null;
}

export interface AdminServiceUnitType extends NamedRecord {
  code: string;
  description: string | null;
  isActive: boolean;
}

export interface AdminServiceUnitRate {
  id: number;
  clientId: number;
  areaId: number;
  serviceUnitTypeId: number;
  serviceUnitTypeName: string;
  areaName: string;
  clientName: string;
  salePrice: number;
  costPrice: number;
  validFrom: string;
  validTo: string | null;
}

export interface AdminCostConcept {
  id: number;
  code: string;
  name: string;
  description: string | null;
  category: string;
  status: "ACTIVO" | "INACTIVO";
}

export interface AdminCostRule {
  id: number;
  contractTypeId: number;
  contractTypeName: string;
  costConceptId: number;
  costConceptName: string;
  calculationType: "FIXED_AMOUNT" | "PERCENTAGE_OF_SALE" | "PERCENTAGE_OF_BASE_COST";
  value: number;
  validFrom: string;
  validTo: string | null;
  status: "ACTIVO" | "INACTIVO";
}

export interface AdminWorkwearType extends NamedRecord {
  description: string | null;
  isActive: boolean;
}

export interface AdminWorkwearMovement {
  id: number;
  contractorId: number;
  contractorName: string;
  workwearTypeId: number;
  workwearTypeName: string;
  movementType: WorkwearMovementType;
  movementDate: string;
  quantity: number;
  observations: string | null;
}

export interface AdminContractRecord {
  id: number;
  contractorId: number;
  contractorName: string;
  contractTypeId: number | null;
  contractTypeName: string;
  statusId: number | null;
  statusName: ContractStatus;
  startDate: string;
  endDate: string | null;
  observations: string | null;
}

export type PayrollMode = "PER_SHIFT" | "MONTHLY_FIXED";
export type PayrollPeriodStatus = "DRAFT" | "CLOSED";

export interface AdminPayrollRule {
  id: number;
  contractTypeId: number;
  contractTypeName: string;
  payrollMode: PayrollMode;
  monthlySalary: number | null;
  validFrom: string;
  validTo: string | null;
  status: "ACTIVO" | "INACTIVO";
}

export interface AdminPayrollPeriod {
  id: number;
  contractorId: number;
  contractorName: string;
  document: string;
  contractId: number;
  ruleId: number;
  monthlySalary: number;
  eligibleDays: number;
  paidDays: number;
  baseSalaryAmount: number;
  extraHourAmount: number;
  totalPayAmount: number;
  status: PayrollPeriodStatus;
  calculatedAt: string;
  closedAt: string | null;
}

export interface AdminPayrollData {
  periodStart: string;
  periods: AdminPayrollPeriod[];
  rules: AdminPayrollRule[];
}

export interface AdminData {
  clients: AdminClient[];
  areas: AdminArea[];
  shifts: AdminShift[];
  serviceRates: AdminServiceRate[];
  extraHourRates: AdminExtraHourRate[];
  directExtraHourRates: AdminDirectExtraHourRate[];
  serviceUnitTypes: AdminServiceUnitType[];
  serviceUnitRates: AdminServiceUnitRate[];
  costConcepts: AdminCostConcept[];
  costRules: AdminCostRule[];
  workwearTypes: AdminWorkwearType[];
  workwearMovements: AdminWorkwearMovement[];
  contracts: AdminContractRecord[];
}

export interface StatisticsContractorOption extends NamedRecord {
  document: string;
}

export interface StatisticsSummary {
  saleTotal: number;
  costTotal: number;
  contractorsWorked: number;
  activeContractors: number;
  assignedOperations: number;
  workedShifts: number;
  extraHours: number;
  dischargeOperations: number;
  dischargedUnits: number;
  contractorOptions: StatisticsContractorOption[];
}

export interface DirectorReportSeries {
  label: string;
  date?: string;
  saleTotal?: number;
  contractors?: number;
  workedShifts?: number;
  extraHours?: number;
  closedOperations?: number;
  dischargeOperations?: number;
  dischargedUnits?: number;
}

export type ReportTrendGranularity = "DAY" | "WEEK" | "MONTH";

export interface DirectorReportRankingItem extends NamedRecord {
  document?: string;
  clientName?: string;
  saleTotal?: number;
  costTotal?: number;
  payrollTotal?: number;
  contractors?: number;
  workedShifts?: number;
  extraHours?: number;
  absences?: number;
  dischargeOperations?: number;
  dischargedUnits?: number;
}

export interface DirectorReportsSummary {
  saleTotal: number;
  costTotal: number;
  payrollTotal: number;
  contractorsWorked: number;
  payrollContractors: number;
  operationsClosed: number;
  operationsPending: number;
  assignedOperations: number;
  workedShifts: number;
  plannedShifts: number;
  extraHours: number;
  dischargeOperations: number;
  dischargedUnits: number;
  absences: number;
  clientsCount: number;
  coveragePercent: number;
  trendGranularity: ReportTrendGranularity;
  trendSeries: DirectorReportSeries[];
  clientRanking: DirectorReportRankingItem[];
  contractorRanking: DirectorReportRankingItem[];
  payrollByClient: DirectorReportRankingItem[];
  payrollByContractor: DirectorReportRankingItem[];
  contractorOptions: StatisticsContractorOption[];
}

export interface DirectorDashboardMetrics {
  saleTotal: number;
  costTotal: number;
  payrollTotal: number;
  marginTotal: number;
  marginPercent: number;
  operationsClosed: number;
  operationsPending: number;
  plannedShifts: number;
  workedShifts: number;
  extraHours: number;
  absences: number;
  dischargeOperations: number;
  dischargedUnits: number;
  coveragePercent: number;
}

export interface DirectorDashboardDailyPoint {
  date: string;
  saleTotal: number;
  costTotal: number;
  payrollTotal: number;
  marginTotal: number;
  plannedShifts: number;
  workedShifts: number;
  extraHours: number;
  absences: number;
  closedOperations: number;
  dischargedUnits: number;
}

export interface DirectorMonthlySale {
  monthStart: string;
  saleTotal: number;
}

export interface DirectorDashboardClient extends NamedRecord {
  saleTotal: number;
  costTotal: number;
  payrollTotal: number;
  marginTotal: number;
  marginPercent: number;
  operations: number;
  plannedShifts: number;
  workedShifts: number;
  extraHours: number;
  dischargeOperations: number;
  dischargedUnits: number;
  coveragePercent: number;
  saleChangePercent: number;
  marginChangePercent: number;
}

export interface DirectorDashboardBreakdown {
  name: string;
  value: number;
}

export interface DirectorDashboardOperationType {
  operationType: OperationTypeCode;
  operationTypeName: string;
  operations: number;
  workedShifts: number;
  dischargedUnits: number;
}

export interface DirectorDashboard {
  generatedAt: string;
  period: {
    startDate: string;
    endDate: string;
    previousStartDate: string;
    previousEndDate: string;
  };
  current: DirectorDashboardMetrics;
  previous: DirectorDashboardMetrics;
  dailySeries: DirectorDashboardDailyPoint[];
  clients: DirectorDashboardClient[];
  costComposition: DirectorDashboardBreakdown[];
  contractStatus: DirectorDashboardBreakdown[];
  contractTypes: DirectorDashboardBreakdown[];
  tenure: DirectorDashboardBreakdown[];
  operationTypes: DirectorDashboardOperationType[];
  filters: {
    clients: NamedRecord[];
    areas: (NamedRecord & { clientId: number })[];
    operationTypes: { code: OperationTypeCode; name: string }[];
  };
}

export interface DirectorPayrollRow {
  id: number;
  documentType: string;
  documentNumber: string;
  fullName: string;
  clientNames: string[];
  contractTypeNames: string[];
  dayShifts: number;
  nightShifts: number;
  halfShifts: number;
  holidayShifts: number;
  otherShifts: number;
  totalShifts: number;
  extraHours: number;
  dischargedUnits: number;
  shiftPay: number;
  extraHourPay: number;
  otherPayrollPay: number;
  monthlySalaryPay: number;
  totalPeriod: number;
}

export interface DirectorPayrollReport {
  generatedAt: string;
  period: {
    startDate: string;
    endDate: string;
  };
  summary: {
    contractors: number;
    totalShifts: number;
    extraHours: number;
    dischargedUnits: number;
    shiftPay: number;
    extraHourPay: number;
    otherPayrollPay: number;
    monthlySalaryPay: number;
    totalPayable: number;
  };
  rows: DirectorPayrollRow[];
}

export interface OnboardingOption {
  id: number;
  name: string;
}

export interface ContractorOnboardingForm {
  status: "PENDING" | "DATA_SUBMITTED";
  contractor: {
    id: number;
    name: string;
    document: string;
    email: string;
  };
  catalogs: {
    civilStates: OnboardingOption[];
    transportTypes: OnboardingOption[];
    educationLevels: OnboardingOption[];
    bloodTypes: string[];
    stratum: string[];
    shirtSizes: string[];
    pantSizes: string[];
    shoeSizes: string[];
  };
  policy: {
    fileId: string | null;
    url: string;
    acceptanceText: string;
  };
}

export interface ContractorOnboardingContract {
  contractUrl: string;
  acceptanceText: string;
}

export interface ContractorOnboardingSubmission {
  bloodType: string;
  birthDate: string;
  birthPlace: string;
  civilStateId: number;
  transportTypeId: number;
  educationLevelId: number;
  shirtSize: string;
  pantSize: string;
  shoeSize: string;
  emergencyContactName: string;
  emergencyContactRelationship: string;
  emergencyContactPhone: string;
  selfieBase64: string;
  acceptsDataPolicy: boolean;
}

export interface ContractorContractSignatureEvidence {
  browser: string;
  operatingSystem: string;
  userAgent: string;
  deviceFingerprint: string;
  location: {
    latitude: number;
    longitude: number;
    accuracy: number | null;
  };
}

export interface AppData {
  clients: NamedRecord[];
  documentTypes: NamedRecord[];
  operations: Operation[];
  operationHistoryIds: number[];
  operationHistoryCursor: OperationCursor | null;
  hasMoreOperations: boolean;
  operationHistoryExpanded: boolean;
  requests: PersonnelRequest[];
  contractors: Contractor[];
  todayAssignments: TodayAssignmentSnapshot | null;
  clientContractors: ClientContractor[];
  areas: (NamedRecord & { clientId: number })[];
  shifts: (NamedRecord & { areaId: number })[];
  serviceUnitTypes: NamedRecord[];
  attendanceStatuses: NamedRecord[];
  workwearTypes: NamedRecord[];
  terminationReasons: NamedRecord[];
  contractorDocumentTypes: NamedRecord[];
  contractTypes: NamedRecord[];
  users: AdminUser[];
}

export interface TodayAssignmentSnapshot {
  date: string;
  contractorIds: number[];
}
