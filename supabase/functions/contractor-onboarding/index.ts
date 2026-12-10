import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { missingContractorRegistrationDetails } from "../_shared/contractor-details.ts";
import { PDFDocument, StandardFonts, rgb } from "https://esm.sh/pdf-lib@1.17.1";
import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { createIndependentPendingPdf, signIndependentPendingPdf } from "../_shared/independent-contract.mjs";
import { createCorporateProfilePhoto } from "../_shared/profile-photo.ts";
import {
  colombiaNow,
  POLICY_BUCKET,
  POLICY_PATH,
  PROFILE_PHOTO_BUCKET,
  PROFILE_SHIRT_TEMPLATE_PATH,
  publicPolicyUrl,
  sha256Hex,
} from "../_shared/onboarding.ts";

const MAX_SELFIE_BYTES = 2_097_152;
declare const EdgeRuntime: { waitUntil(task: Promise<unknown>): void };
const CONTRACTOR_DOCUMENT_BUCKET = "contractor-documents";
const PENDING_CONTRACT_DOCUMENT_CODE = "CONTRATO_PENDIENTE";
const SIGNED_CONTRACT_DOCUMENT_CODE = "CONTRATO_FIRMADO";
const CONTRACT_TEMPLATE_PATH = "templates/plantilla_contrato_contratistas_supportV2_acroform.pdf";
const INDEPENDENT_CONTRACT_TEMPLATE_PATH = "templates/Formato_contrato_support_contratistas_2026.pdf";
const INDEPENDENT_PENDING_NAME = "contrato-operativo-2026-pendiente.pdf";
const CONTRACT_ACCEPTANCE_TEXT =
  "El firmante declaró haber leído, entendido y aceptado el contenido del documento antes de firmar";
const ACCEPTANCE_TEXT =
  "Acepto la politica de tratamiento de datos personales de Support Colombia y autorizo el tratamiento de mis datos personales, datos sensibles e imagen para las finalidades informadas.";

type InviteRow = {
  id: string;
  contractor_id: number;
  contractor_contract_id: number;
  email: string;
  status: string;
  expires_at: string;
  contractor: { name: string; last_name: string; document_number: string } | null;
};

type EvidencePayload = {
  browser?: string;
  operatingSystem?: string;
  deviceFingerprint?: string;
  userAgent?: string;
  location?: {
    latitude?: number;
    longitude?: number;
    accuracy?: number;
  };
};

function decodeBase64(value: string) {
  const clean = value.includes(",") ? value.split(",").pop() ?? "" : value;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function requireString(value: unknown, label: string) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) throw new Error(`${label} es obligatorio.`);
  return text;
}

function firstRelation<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null;
}

function base64ToBytes(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function dataUrlToBytes(value: string) {
  const clean = value.includes(",") ? value.split(",").pop() ?? "" : value;
  return base64ToBytes(clean);
}

function parseIsoDate(value: string) {
  const [year, month, day] = value.split("-").map((part) => Number(part));
  return new Date(Date.UTC(year, month - 1, day));
}

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function addMonthsMinusOneDay(value: string, months: number) {
  const date = parseIsoDate(value);
  date.setUTCMonth(date.getUTCMonth() + months);
  date.setUTCDate(date.getUTCDate() - 1);
  return isoDate(date);
}

function dateParts(value: string) {
  const date = parseIsoDate(value);
  const day = date.getUTCDate();
  const month = date.getUTCMonth() + 1;
  const year = date.getUTCFullYear();
  const months = [
    "enero",
    "febrero",
    "marzo",
    "abril",
    "mayo",
    "junio",
    "julio",
    "agosto",
    "septiembre",
    "octubre",
    "noviembre",
    "diciembre",
  ];
  return {
    day,
    dayText: String(day),
    month,
    monthText: months[month - 1],
    year,
  };
}

function todayColombiaDate() {
  return colombiaNow().slice(0, 10);
}

function monthDurationText() {
  return { text: "un mes", number: "1 mes" };
}

function dayTextSpanish(day: number) {
  const map: Record<number, string> = {
    1: "uno",
    2: "dos",
    3: "tres",
    4: "cuatro",
    5: "cinco",
    6: "seis",
    7: "siete",
    8: "ocho",
    9: "nueve",
    10: "diez",
    11: "once",
    12: "doce",
    13: "trece",
    14: "catorce",
    15: "quince",
    16: "dieciséis",
    17: "diecisiete",
    18: "dieciocho",
    19: "diecinueve",
    20: "veinte",
    21: "veintiuno",
    22: "veintidós",
    23: "veintitrés",
    24: "veinticuatro",
    25: "veinticinco",
    26: "veintiséis",
    27: "veintisiete",
    28: "veintiocho",
    29: "veintinueve",
    30: "treinta",
    31: "treinta y uno",
  };
  return map[day] ?? String(day);
}

function yearTextSpanish(year: number) {
  const map: Record<number, string> = {
    2025: "dos mil veinticinco",
    2026: "dos mil veintiséis",
    2027: "dos mil veintisiete",
    2028: "dos mil veintiocho",
    2029: "dos mil veintinueve",
    2030: "dos mil treinta",
    2031: "dos mil treinta y uno",
    2032: "dos mil treinta y dos",
    2033: "dos mil treinta y tres",
    2034: "dos mil treinta y cuatro",
    2035: "dos mil treinta y cinco",
  };
  return map[year] ?? String(year);
}

async function registerAppFile(
  serviceClient: any,
  bucket: string,
  path: string,
  originalName: string,
  mimeType: string,
  sizeBytes: number,
) {
  const { data, error } = await serviceClient
    .from("app_files")
    .insert({
      provider: "supabase",
      bucket,
      path,
      original_name: originalName,
      mime_type: mimeType,
      size_bytes: sizeBytes,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id as string;
}

async function loadShirtTemplate(serviceClient: any) {
  const { data, error } = await serviceClient.storage
    .from(POLICY_BUCKET)
    .download(PROFILE_SHIRT_TEMPLATE_PATH);
  if (error || !data) {
    throw new Error(`No fue posible cargar la plantilla de camisa: ${error?.message ?? "archivo no disponible"}`);
  }
  return new Uint8Array(await data.arrayBuffer());
}

async function generateCorporateProfilePhoto(serviceClient: any, selfieBytes: Uint8Array) {
  const templateBytes = await loadShirtTemplate(serviceClient);
  return await createCorporateProfilePhoto(templateBytes, selfieBytes);
}

async function saveProfilePhotoInBackground(serviceClient: any, contractorId: number, selfieBytes: Uint8Array) {
  const path = `contractor/${contractorId}/profile/generated/${crypto.randomUUID()}.jpg`;
  let uploaded = false;
  let fileId: string | null = null;
  try {
    console.info("profile_photo_processing", { contractorId });
    const { data: before, error: beforeError } = await serviceClient.from("contractor")
      .select("profile_photo_file_id").eq("id", contractorId).single();
    if (beforeError) throw beforeError;
    const bytes = await generateCorporateProfilePhoto(serviceClient, selfieBytes);
    const upload = await serviceClient.storage.from(PROFILE_PHOTO_BUCKET)
      .upload(path, bytes, { contentType: "image/jpeg", upsert: false });
    if (upload.error) throw upload.error;
    uploaded = true;
    const { data: file, error: fileError } = await serviceClient.from("app_files").insert({
      provider: "supabase", bucket: PROFILE_PHOTO_BUCKET, path,
      original_name: "foto-perfil-empresarial.jpg", mime_type: "image/jpeg", size_bytes: bytes.byteLength,
    }).select("id").single();
    if (fileError) throw fileError;
    fileId = file.id;
    // Do not overwrite a photo changed while the provider was processing.
    let update = serviceClient.from("contractor").update({ profile_photo_file_id: fileId }).eq("id", contractorId);
    update = before.profile_photo_file_id
      ? update.eq("profile_photo_file_id", before.profile_photo_file_id)
      : update.is("profile_photo_file_id", null);
    const { data: changed, error: updateError } = await update.select("id");
    if (updateError || !changed?.length) throw new Error("photo_update_conflict");
    console.info("profile_photo_completed", { contractorId });
  } catch {
    console.error("profile_photo_failed", { contractorId });
    if (fileId) {
      const cleanup = await serviceClient.from("app_files").delete().eq("id", fileId);
      if (cleanup.error) {
        console.error("profile_photo_cleanup_failed", { contractorId });
        return;
      }
    }
    if (uploaded) {
      const cleanup = await serviceClient.storage.from(PROFILE_PHOTO_BUCKET).remove([path]);
      if (cleanup.error) console.error("profile_photo_cleanup_failed", { contractorId });
    }
  }
}

function wrapText(text: string, font: any, fontSize: number, maxWidth: number) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

async function createLegacyContractPdf(
  serviceClient: any,
  contract: Record<string, string>,
) {
  const { data, error } = await serviceClient.storage.from(POLICY_BUCKET).download(CONTRACT_TEMPLATE_PATH);
  if (error || !data) {
    throw new Error(`No fue posible cargar la plantilla PDF del contrato: ${error?.message ?? "archivo no disponible"}`);
  }

  const pdf = await PDFDocument.load(new Uint8Array(await data.arrayBuffer()));
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const form = pdf.getForm();
  const contractFieldFontSize = 19;

  const setTextField = (name: string, value: string) => {
    try {
      const field = form.getTextField(name);
      field.setText(value ?? "");
      field.setFontSize(contractFieldFontSize);
      const widgets = (field as any).acroField?.getWidgets?.() ?? [];
      for (const widget of widgets) {
        const appearance = widget.getAppearanceCharacteristics?.();
        appearance?.setBackgroundColor?.([1, 1, 1]);
        appearance?.setBorderColor?.([1, 1, 1]);
        widget.getBorderStyle?.()?.setWidth?.(0);
      }
    } catch (error) {
      throw new Error(`El campo ${name} no existe en la plantilla AcroForm.`);
    }
  };

  const fieldNames = [
    "nombrecontratista",
    "tipodocumentocontratista",
    "numerodocumentocontratista",
    "serviciocontratista",
    "duracioncontrato",
    "duracioncontratonro",
    "iniciocontratodia",
    "iniciocontratodianro",
    "mesiniciocontrato",
    "mesiniciocontratonro",
    "iniciocontratoanio",
    "fincontratodia",
    "fincontratodianro",
    "fincontratomes",
    "fincontratomesnro",
    "fincontratoanio",
    "direccioncontratista",
    "telefonocontratista",
    "correoelectronicocontratista",
    "ciudadcontrato",
    "diacontrato",
    "diacontratonro",
    "mescontrato",
    "aniocontratotexto",
    "aniocontratonro",
    "nombrecontratista_firma",
    "numerodocumentocontratista_firma",
  ];

  for (const name of fieldNames) {
    setTextField(name, String(contract[name] ?? ""));
  }
  setTextField("firma_contratista", "");

  form.updateFieldAppearances(regular);
  form.flatten();

  return await pdf.save();
}

async function signLegacyPendingPdf(pendingBytes: Uint8Array, signatureBytes: Uint8Array, evidenceLines: string[]) {
  const pdf = await PDFDocument.load(pendingBytes);
  const page = pdf.getPages()[4];
  if (!page) throw new Error("La pagina de firma no esta disponible en la plantilla anterior.");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const embeddedSignature = await pdf.embedPng(signatureBytes);
  page.drawImage(embeddedSignature, { x: 153.9, y: 126, width: 250, height: 82 });
  let evidenceY = 200;
  const evidenceX = Math.min(page.getWidth() - 170, 650);
  const evidenceWidth = Math.max(120, page.getWidth() - evidenceX - 24);
  page.drawText("Evidencia de firma", { x: evidenceX, y: evidenceY, size: 13, font: bold, color: rgb(0.08, 0.16, 0.35) });
  evidenceY -= 16;
  for (const line of evidenceLines) {
    for (const evidenceLine of wrapText(line, regular, 10, evidenceWidth)) {
      if (evidenceY < 40) break;
      page.drawText(evidenceLine, { x: evidenceX, y: evidenceY, size: 10, font: regular, color: rgb(0.08, 0.13, 0.22) });
      evidenceY -= 12;
    }
  }
  return await pdf.save();
}

async function getContractValues(serviceClient: any, contractorId: number, inviteEmail: string, contractId: number) {
  const { data: contractor, error: contractorError } = await serviceClient
    .from("contractor")
    .select("id,name,last_name,document_number,address,phone_number,email,document_type(name)")
    .eq("id", contractorId)
    .single();
  if (contractorError) throw new Error(contractorError.message);

  const { data: currentContract, error: contractError } = await serviceClient
    .from("contractor_contract")
    .select("id,contract_type,start_date,end_date")
    .eq("contractor_id", contractorId)
    .eq("id", contractId)
    .order("start_date", { ascending: false })
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (contractError) throw new Error(contractError.message);
  if (!currentContract) throw new Error("El contrato de esta invitacion no existe.");

  let contractTypeName = "";
  if (currentContract?.contract_type) {
    const { data: contractType, error: typeError } = await serviceClient
      .from("contract_type")
      .select("name")
      .eq("id", currentContract.contract_type)
      .single();
    if (typeError) throw new Error(typeError.message);
    contractTypeName = contractType.name.toLocaleUpperCase("es-CO");
  }

  const startDate = currentContract?.start_date ?? todayColombiaDate();
  const endDate = currentContract?.end_date ?? addMonthsMinusOneDay(startDate, 1);
  const start = dateParts(startDate);
  const end = dateParts(endDate);
  const signed = dateParts(todayColombiaDate());
  const duration = monthDurationText();
  const contractorFullName = `${contractor.name ?? ""} ${contractor.last_name ?? ""}`.trim();

  return {
    contractorContractId: currentContract?.id ?? null,
    contractTypeName,
    independentValues: {
      name: contractorFullName,
      documentType: firstRelation<{ name?: string }>(contractor.document_type)?.name ?? "",
      documentNumber: contractor.document_number ?? "",
      address: contractor.address ?? "",
      phone: contractor.phone_number ?? "",
      email: contractor.email ?? inviteEmail,
    },
    values: {
      nombrecontratista: contractorFullName,
      tipodocumentocontratista: firstRelation<{ name?: string }>(contractor.document_type)?.name ?? "cedula de ciudadania",
      numerodocumentocontratista: contractor.document_number ?? "",
      direccioncontratista: contractor.address ?? "",
      telefonocontratista: contractor.phone_number ?? "",
      correoelectronicocontratista: contractor.email ?? inviteEmail,
      serviciocontratista: "apoyo logistico",
      ciudadcontrato: "Bucaramanga",
      duracioncontrato: duration.text,
      duracioncontratonro: duration.number,
      iniciocontratodia: dayTextSpanish(start.day),
      iniciocontratodianro: String(start.day),
      mesiniciocontrato: start.monthText,
      mesiniciocontratonro: String(start.month),
      iniciocontratoanio: String(start.year),
      fincontratodia: dayTextSpanish(end.day),
      fincontratodianro: String(end.day),
      fincontratomes: end.monthText,
      fincontratomesnro: String(end.month),
      fincontratoanio: String(end.year),
      diacontrato: dayTextSpanish(signed.day),
      diacontratonro: String(signed.day),
      mescontrato: signed.monthText,
      aniocontrato: String(signed.year),
      aniocontratotexto: yearTextSpanish(signed.year),
      aniocontratonro: String(signed.year),
      nombrecontratista_firma: contractorFullName,
      numerodocumentocontratista_firma: contractor.document_number ?? "",
    },
  };
}

async function uploadContractSignatureArtifact(
  serviceClient: any,
  contractorId: number,
  bytes: Uint8Array,
) {
  const path = `contractor/${contractorId}/FIRMA_CONTRATO/${crypto.randomUUID()}.png`;
  const upload = await serviceClient.storage.from(CONTRACTOR_DOCUMENT_BUCKET).upload(path, bytes, {
    contentType: "image/png",
    upsert: false,
  });
  if (upload.error) throw new Error(upload.error.message);
  return await registerAppFile(
    serviceClient,
    CONTRACTOR_DOCUMENT_BUCKET,
    path,
    "firma-contratista.png",
    "image/png",
    bytes.byteLength,
  );
}

async function uploadContractPdfArtifact(
  serviceClient: any,
  contractorId: number,
  documentCode: string,
  bytes: Uint8Array,
  originalName: string,
) {
  const path = `contractor/${contractorId}/${documentCode}/${crypto.randomUUID()}.pdf`;
  const upload = await serviceClient.storage.from(CONTRACTOR_DOCUMENT_BUCKET).upload(path, bytes, {
    contentType: "application/pdf",
    upsert: false,
  });
  if (upload.error) throw new Error(upload.error.message);
  return await registerAppFile(serviceClient, CONTRACTOR_DOCUMENT_BUCKET, path, originalName, "application/pdf", bytes.byteLength);
}

async function registerSignedContractDocument(
  serviceClient: any,
  contractorId: number,
  fileId: string,
  contractId: number,
) {
  const { data: documentType, error: typeError } = await serviceClient
    .from("contractor_document_types")
    .select("id")
    .eq("code", SIGNED_CONTRACT_DOCUMENT_CODE)
    .eq("is_active", true)
    .single();
  if (typeError) throw new Error(typeError.message);

  const { error } = await serviceClient
    .from("contractor_documents")
    .upsert({
      contractor_id: contractorId,
      document_type_id: documentType.id,
      file_id: fileId,
      contractor_contract_id: contractId,
    }, { onConflict: "file_id" });
  if (error) throw new Error(error.message);
}

async function createPendingContract(serviceClient: any, invite: InviteRow) {
  const contract = await getContractValues(serviceClient, invite.contractor_id, invite.email, invite.contractor_contract_id);
  const useIndependentTemplate = ["SOLO ARL", "PAQUETE COMPLETO"].includes(contract.contractTypeName);
  let pdfBytes: Uint8Array;
  if (useIndependentTemplate) {
    const { data, error } = await serviceClient.storage.from(POLICY_BUCKET).download(INDEPENDENT_CONTRACT_TEMPLATE_PATH);
    if (error || !data) {
      throw new Error(`No fue posible cargar la nueva plantilla del contrato: ${error?.message ?? "archivo no disponible"}`);
    }
    pdfBytes = await createIndependentPendingPdf(new Uint8Array(await data.arrayBuffer()), contract.independentValues, {
      PDFDocument, StandardFonts, rgb,
    });
  } else {
    pdfBytes = await createLegacyContractPdf(serviceClient, contract.values);
  }
  const fileId = await uploadContractPdfArtifact(
    serviceClient,
    invite.contractor_id,
    PENDING_CONTRACT_DOCUMENT_CODE,
    pdfBytes,
    useIndependentTemplate ? INDEPENDENT_PENDING_NAME : "contrato-pendiente-firma.pdf",
  );

  const { error } = await serviceClient
    .from("contractor_contract_signatures")
    .upsert({
      contractor_id: invite.contractor_id,
      contractor_contract_id: contract.contractorContractId,
      invite_id: invite.id,
      unsigned_contract_file_id: fileId,
      status: "PENDING",
      acceptance_text: CONTRACT_ACCEPTANCE_TEXT,
    }, { onConflict: "invite_id" });
  if (error) throw new Error(error.message);
  return fileId;
}

async function getInvite(serviceClient: any, token: string, allowedStatuses = ["PENDING"]) {
  const tokenHash = await sha256Hex(token);
  const { data, error } = await serviceClient
    .from("contractor_onboarding_invites")
    .select("id,contractor_id,contractor_contract_id,email,status,expires_at,contractor(name,last_name,document_number)")
    .eq("token_hash", tokenHash)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("El enlace no es valido.");
  if (!data.contractor_contract_id) throw new Error("Solicita una nueva invitacion al Director.");
  const boundContract = await serviceClient.from("contractor_contract")
    .select("id,contract_status(name)").eq("id", data.contractor_contract_id).eq("contractor_id", data.contractor_id).single();
  if (boundContract.error || firstRelation<{ name: string }>(boundContract.data?.contract_status)?.name.toUpperCase() !== "ACTIVO") {
    throw new Error("El contrato de esta invitacion ya no esta activo.");
  }
  if (!allowedStatuses.includes(data.status)) throw new Error("Este enlace ya fue utilizado o no esta disponible.");
  if (data.expires_at < colombiaNow()) {
    await serviceClient
      .from("contractor_onboarding_invites")
      .update({ status: "EXPIRED" })
      .eq("id", data.id);
    throw new Error("El enlace ya vencio. Solicita uno nuevo a Support Colombia.");
  }
  return data;
}

async function requireRegistrationDetails(serviceClient: any, contractorId: number) {
  const { data, error } = await serviceClient.from("contractor")
    .select("residence_department,residence_city,neighborhood,address,pension_fund,eps")
    .eq("id", contractorId)
    .single();
  if (error) throw new Error(error.message);
  const missing = missingContractorRegistrationDetails(data);
  if (missing.length) {
    throw new Error(`Support Colombia debe completar estos datos antes de continuar: ${missing.join(", ")}.`);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: "Supabase Edge Function environment is incomplete" }, 500);
  }
  const serviceClient = createClient(supabaseUrl, serviceRoleKey);

  try {
    const body = await req.json();
    const action = body?.action;
    const token = requireString(body?.token, "Token");
    const allowedStatuses =
      action === "get" || action === "get-contract"
        ? ["PENDING", "DATA_SUBMITTED"]
        : action === "sign-contract"
          ? ["DATA_SUBMITTED"]
          : ["PENDING"];
    const invite = await getInvite(serviceClient, token, allowedStatuses);

    if (action === "get") {
      if (invite.status === "PENDING") {
        await requireRegistrationDetails(serviceClient, invite.contractor_id);
      }
      const [civilStates, transportTypes, educationLevels, policyFile] = await Promise.all([
        serviceClient.from("civil_state_type").select("id,name").order("id"),
        serviceClient.from("transport_type").select("id,name").order("id"),
        serviceClient.from("education_level_type").select("id,name").eq("is_active", true).order("id"),
        serviceClient
          .from("app_files")
          .select("id")
          .eq("bucket", POLICY_BUCKET)
          .eq("path", POLICY_PATH)
          .maybeSingle(),
      ]);

      if (civilStates.error) throw new Error(civilStates.error.message);
      if (transportTypes.error) throw new Error(transportTypes.error.message);
      if (educationLevels.error) throw new Error(educationLevels.error.message);

      return jsonResponse({
        contractor: {
          id: invite.contractor_id,
          name: `${invite.contractor?.name ?? ""} ${invite.contractor?.last_name ?? ""}`.trim(),
          document: invite.contractor?.document_number ?? "",
          email: invite.email,
        },
        status: invite.status,
        catalogs: {
          civilStates: civilStates.data ?? [],
          transportTypes: transportTypes.data ?? [],
          educationLevels: educationLevels.data ?? [],
          bloodTypes: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"],
          stratum: ["1", "2", "3", "4", "5", "6"],
          shirtSizes: ["XS", "S", "M", "L", "XL", "XXL"],
          pantSizes: ["28", "30", "32", "34", "36", "38", "40", "42"],
          shoeSizes: ["35", "36", "37", "38", "39", "40", "41", "42", "43", "44"],
        },
        policy: {
          fileId: policyFile.data?.id ?? null,
          url: publicPolicyUrl(supabaseUrl),
          acceptanceText: ACCEPTANCE_TEXT,
        },
      });
    }

    if (action === "get-contract") {
      const { data: signatureRow, error: signatureError } = await serviceClient
        .from("contractor_contract_signatures")
        .select("id,unsigned_contract_file_id,app_files:unsigned_contract_file_id(bucket,path)")
        .eq("invite_id", invite.id)
        .maybeSingle();
      if (signatureError) throw new Error(signatureError.message);
      const unsignedFile = firstRelation<{ bucket?: string; path?: string }>(signatureRow?.app_files);
      if (!unsignedFile?.bucket || !unsignedFile?.path) {
        throw new Error("El contrato aun no esta disponible.");
      }
      const signed = await serviceClient.storage
        .from(unsignedFile.bucket)
        .createSignedUrl(unsignedFile.path, 300);
      if (signed.error) throw new Error(signed.error.message);
      return jsonResponse({
        contractUrl: signed.data.signedUrl,
        acceptanceText: CONTRACT_ACCEPTANCE_TEXT,
      });
    }

    if (action === "sign-contract") {
      const signatureBase64 = requireString(body?.signatureBase64, "Firma");
      const signatureBytes = dataUrlToBytes(signatureBase64);
      if (signatureBytes.byteLength <= 0 || signatureBytes.byteLength > 1_000_000) {
        throw new Error("La firma no es valida.");
      }
      const evidence = (body?.evidence ?? {}) as EvidencePayload;
      const latitude = evidence.location?.latitude == null ? null : Number(evidence.location.latitude);
      const longitude = evidence.location?.longitude == null ? null : Number(evidence.location.longitude);
      const hasLocation = latitude !== null && longitude !== null &&
        Number.isFinite(latitude) && Number.isFinite(longitude) &&
        latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180;
      if (!hasLocation) {
        throw new Error("Debes activar la ubicación y permitir el acceso a este sitio para firmar el contrato.");
      }
      const accuracy = evidence.location?.accuracy == null ? null : Number(evidence.location.accuracy);

      const { data: pendingContract, error: pendingError } = await serviceClient
        .from("contractor_contract_signatures")
        .select("contractor_contract_id,app_files:unsigned_contract_file_id(bucket,path,original_name)")
        .eq("invite_id", invite.id)
        .single();
      if (pendingError) throw new Error(pendingError.message);
      const pendingFile = firstRelation<{ bucket?: string; path?: string; original_name?: string }>(pendingContract.app_files);
      if (!pendingFile?.bucket || !pendingFile?.path) throw new Error("El contrato pendiente no está disponible.");
      const { data: pendingPdf, error: downloadError } = await serviceClient.storage
        .from(pendingFile.bucket)
        .download(pendingFile.path);
      if (downloadError || !pendingPdf) throw new Error(`No fue posible cargar el contrato revisado: ${downloadError?.message ?? "archivo no disponible"}`);
      const pendingBytes = new Uint8Array(await pendingPdf.arrayBuffer());
      const signedAt = colombiaNow();
      const ipAddress = req.headers.get("x-forwarded-for") ?? null;
      const userAgent = req.headers.get("user-agent") ?? evidence.userAgent ?? null;
      const evidenceLines = [
        `IP: ${ipAddress ?? "No disponible"}`,
        `Fecha y hora: ${signedAt} America/Bogota`,
        `Navegador: ${evidence.browser ?? "No disponible"}`,
        `Sistema operativo: ${evidence.operatingSystem ?? "No disponible"}`,
        `Huella dispositivo: ${evidence.deviceFingerprint ?? "No disponible"}`,
        `Ubicacion: ${latitude}, ${longitude}`,
        `Precision: ${accuracy !== null && Number.isFinite(accuracy) ? `${accuracy} m` : "No disponible"}`,
        CONTRACT_ACCEPTANCE_TEXT,
      ];
      const signedPdfBytes = pendingFile.original_name === INDEPENDENT_PENDING_NAME
        ? await signIndependentPendingPdf(pendingBytes, signatureBytes, evidenceLines, signedAt.slice(0, 10), {
          PDFDocument, StandardFonts, rgb,
        })
        : await signLegacyPendingPdf(pendingBytes, signatureBytes, evidenceLines);
      const signatureFileId = await uploadContractSignatureArtifact(
        serviceClient,
        invite.contractor_id,
        signatureBytes,
      );
      const signedContractFileId = await uploadContractPdfArtifact(
        serviceClient,
        invite.contractor_id,
        SIGNED_CONTRACT_DOCUMENT_CODE,
        signedPdfBytes,
        "contrato-firmado.pdf",
      );
      await registerSignedContractDocument(serviceClient, invite.contractor_id, signedContractFileId, invite.contractor_contract_id);

      const { error: signatureError } = await serviceClient
        .from("contractor_contract_signatures")
        .update({
          contractor_contract_id: pendingContract.contractor_contract_id,
          signature_file_id: signatureFileId,
          signed_contract_file_id: signedContractFileId,
          status: "SIGNED",
          signed_at: signedAt,
          ip_address: ipAddress,
          browser: evidence.browser ?? null,
          operating_system: evidence.operatingSystem ?? null,
          user_agent: userAgent,
          device_fingerprint: evidence.deviceFingerprint ?? null,
          location_latitude: latitude,
          location_longitude: longitude,
          location_accuracy: accuracy !== null && Number.isFinite(accuracy) ? accuracy : null,
          evidence: {
            ...evidence,
            ipAddress,
            signedAt,
            acceptanceText: CONTRACT_ACCEPTANCE_TEXT,
          },
          acceptance_text: CONTRACT_ACCEPTANCE_TEXT,
        })
        .eq("invite_id", invite.id);
      if (signatureError) throw new Error(signatureError.message);

      const { error: inviteError } = await serviceClient
        .from("contractor_onboarding_invites")
        .update({
          status: "SUBMITTED",
          used_at: signedAt,
        })
        .eq("id", invite.id);
      if (inviteError) throw new Error(inviteError.message);

      return jsonResponse({ ok: true });
    }

    if (action !== "submit") return jsonResponse({ error: "Accion no valida." }, 400);

    const payload = body?.payload ?? {};
    const emergencyPhone = requireString(payload.emergencyContactPhone, "Telefono de emergencia").trim();
    if (!/^3[0-9]{9}$/.test(emergencyPhone)) {
      throw new Error("Telefono de emergencia: ingresa 10 digitos comenzando por 3. Ejemplo: 3001234567.");
    }
    await requireRegistrationDetails(serviceClient, invite.contractor_id);
    if (!payload.acceptsDataPolicy) {
      throw new Error("Debes aceptar la politica de tratamiento de datos personales.");
    }

    const selfieBase64 = requireString(payload.selfieBase64, "Selfie");
    const selfieBytes = decodeBase64(selfieBase64);
    if (selfieBytes.byteLength <= 0 || selfieBytes.byteLength > MAX_SELFIE_BYTES) {
      throw new Error("La selfie no es valida o supera el tamano permitido.");
    }

    const civilStateId = Number(payload.civilStateId);
    const transportTypeId = Number(payload.transportTypeId);
    const educationLevelId = Number(payload.educationLevelId);
    if (!Number.isFinite(civilStateId) || !Number.isFinite(transportTypeId) || !Number.isFinite(educationLevelId)) {
      throw new Error("Selecciona estado civil, transporte y grado de escolaridad.");
    }

    const photoPath = `contractor/${invite.contractor_id}/profile/original/${crypto.randomUUID()}.jpg`;
    const upload = await serviceClient.storage
      .from(PROFILE_PHOTO_BUCKET)
      .upload(photoPath, selfieBytes, {
        contentType: "image/jpeg",
        upsert: false,
      });
    if (upload.error) throw new Error(upload.error.message);

    const { error: photoFileError } = await serviceClient
      .from("app_files")
      .insert({
        provider: "supabase",
        bucket: PROFILE_PHOTO_BUCKET,
        path: photoPath,
        original_name: "selfie-original.jpg",
        mime_type: "image/jpeg",
        size_bytes: selfieBytes.byteLength,
      });
    if (photoFileError) throw new Error(photoFileError.message);

    const { data: policyFile } = await serviceClient
      .from("app_files")
      .select("id")
      .eq("bucket", POLICY_BUCKET)
      .eq("path", POLICY_PATH)
      .maybeSingle();

    const { error: contractorError } = await serviceClient
      .from("contractor")
      .update({
        rh: requireString(payload.bloodType, "Tipo de sangre"),
        birth_date: requireString(payload.birthDate, "Fecha de nacimiento"),
        birth_place: requireString(payload.birthPlace, "Lugar de nacimiento").trim().toUpperCase(),
        civil_state_id: civilStateId,
        type_transport_id: transportTypeId,
        education_level_id: educationLevelId,
        shirt_size: requireString(payload.shirtSize, "Talla de camisa"),
        pant_size: requireString(payload.pantSize, "Talla de pantalon"),
        shoe_size: requireString(payload.shoeSize, "Talla de zapatos"),
        emergency_contact_name: requireString(payload.emergencyContactName, "Contacto de emergencia").trim().toUpperCase(),
        emergency_contact_relationship: requireString(payload.emergencyContactRelationship, "Parentesco").trim().toUpperCase(),
        emergency_contact_phone: emergencyPhone,
        data_policy_accepted_at: colombiaNow(),
      })
      .eq("id", invite.contractor_id);
    if (contractorError) throw new Error(contractorError.message);

    const { error: acceptanceError } = await serviceClient
      .from("contractor_data_policy_acceptances")
      .insert({
        contractor_id: invite.contractor_id,
        invite_id: invite.id,
        policy_file_id: policyFile?.id ?? null,
        acceptance_text: ACCEPTANCE_TEXT,
        ip_address: req.headers.get("x-forwarded-for") ?? null,
        user_agent: req.headers.get("user-agent") ?? null,
      });
    if (acceptanceError) throw new Error(acceptanceError.message);

    await createPendingContract(serviceClient, invite);

    const { error: inviteError } = await serviceClient
      .from("contractor_onboarding_invites")
      .update({
        status: "DATA_SUBMITTED",
      })
      .eq("id", invite.id);
    if (inviteError) throw new Error(inviteError.message);

    // Start only after successful submission; errors never roll back onboarding.
    EdgeRuntime.waitUntil(saveProfilePhotoInBackground(serviceClient, invite.contractor_id, selfieBytes));
    return jsonResponse({ ok: true, nextStep: "CONTRACT_SIGNATURE", photoStatus: "PROCESSING" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No fue posible procesar el formulario.";
    return jsonResponse({ error: message }, 400);
  }
});
