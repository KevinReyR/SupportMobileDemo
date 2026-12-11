import { Platform } from "react-native";
import type { PDFDocument as PdfDocumentType, PDFFont, PDFPage } from "pdf-lib";

import { createContractorDocumentSignedUrl, createContractorProfilePhotoSignedUrl } from "../services/data";
import type { Contractor, ContractorDocument } from "../types";
import { loadSupportBanner } from "./support-banner";

export interface ProfileAttachment {
  typeName: string;
  originalName: string;
  bytes: Uint8Array;
}

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 38;

function printable(value: string | null | undefined): string {
  const normalized = (value ?? "").trim();
  if (!normalized || normalized === "Sin registrar") return "Sin registrar";
  // Standard PDF fonts cover Spanish accents, but not arbitrary emoji or smart punctuation.
  return Array.from(normalized.replace(/[\u2010-\u2015]/g, "-").replace(/\u00a0/g, " "))
    .map((char) => char.charCodeAt(0) >= 32 && char.charCodeAt(0) <= 255 ? char : "?")
    .join("");
}

function dateLabel(value: string | null | undefined): string {
  if (!value) return "Sin registrar";
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : printable(value);
}

function wrap(value: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of printable(value).split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const character of word) {
      if (line && font.widthOfTextAtSize(line + character, size) > maxWidth) {
        lines.push(line);
        line = "";
      }
      line += character;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : ["Sin registrar"];
}

export function contractorProfileFileName(contractor: Contractor): string {
  const safe = (value: string) => value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 70);
  return `Perfil_${safe(contractor.document) || "Sin_cedula"}_${safe(contractor.fullName) || "Contratista"}.pdf`;
}

export async function buildContractorProfilePdf(
  contractor: Contractor,
  bannerBytes: Uint8Array,
  photo?: { bytes: Uint8Array; type: "jpg" | "png" },
  attachments: ProfileAttachment[] = [],
): Promise<Uint8Array> {
  // Metro needs the lazy import; the web UMD bundle includes its own tslib helpers.
  const { PDFDocument, StandardFonts, rgb } = Platform.OS === "web"
    ? require("pdf-lib/dist/pdf-lib.min.js") as typeof import("pdf-lib")
    : await import("pdf-lib");
  const pdf = await PDFDocument.create();
  const banner = await pdf.embedPng(bannerBytes);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const navy = rgb(0.09, 0.17, 0.34);
  const muted = rgb(0.36, 0.42, 0.51);
  const lineColor = rgb(0.85, 0.88, 0.92);
  let page: PDFPage = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = PAGE_HEIGHT - MARGIN;

  const newPage = () => {
    page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    y = PAGE_HEIGHT - MARGIN;
    page.drawText("PERFIL DEL CONTRATISTA (continuación)", { x: MARGIN, y, size: 11, font: bold, color: navy });
    y -= 34;
  };
  const reserve = (height: number) => { if (y - height < MARGIN) newPage(); };
  const section = (title: string) => {
    reserve(54);
    y -= 15;
    page.drawText(title, { x: MARGIN, y, size: 11, font: bold, color: navy });
    y -= 8;
    page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE_WIDTH - MARGIN, y }, thickness: 0.7, color: lineColor });
    y -= 11;
  };
  const field = (label: string, value: string | null | undefined) => {
    const lines = wrap(value ?? "", regular, 9, PAGE_WIDTH - MARGIN * 2 - 146);
    const height = Math.max(16, lines.length * 11 + 4);
    reserve(height);
    page.drawText(label, { x: MARGIN, y, size: 9, font: bold, color: muted });
    lines.forEach((text, index) => page.drawText(text, {
      x: MARGIN + 146, y: y - index * 11, size: 9, font: regular, color: navy,
    }));
    y -= height;
  };

  const bannerWidth = PAGE_WIDTH - MARGIN * 2;
  const bannerHeight = bannerWidth * banner.height / banner.width;
  const bannerY = PAGE_HEIGHT - MARGIN - bannerHeight;
  page.drawImage(banner, { x: MARGIN, y: bannerY, width: bannerWidth, height: bannerHeight });
  y = bannerY - 24;
  page.drawText("PERFIL DEL CONTRATISTA", { x: MARGIN, y, size: 16, font: bold, color: navy });
  y -= 36;
  const nameLines = wrap(contractor.fullName, bold, 14, 365);
  nameLines.forEach((text, index) => page.drawText(text, { x: MARGIN, y: y - index * 18, size: 14, font: bold, color: navy }));
  y -= nameLines.length * 18 + 12;
  page.drawText(`CC ${printable(contractor.document)}`, { x: MARGIN, y, size: 11, font: regular, color: muted });
  const photoX = PAGE_WIDTH - MARGIN - 104;
  const photoY = bannerY - 135;
  page.drawRectangle({ x: photoX, y: photoY, width: 104, height: 100, borderColor: lineColor, borderWidth: 1 });
  if (photo) {
    const image = photo.type === "png" ? await pdf.embedPng(photo.bytes) : await pdf.embedJpg(photo.bytes);
    const scale = Math.min(100 / image.width, 96 / image.height);
    const width = image.width * scale, height = image.height * scale;
    page.drawImage(image, { x: photoX + (104 - width) / 2, y: photoY + (100 - height) / 2, width, height });
  } else {
    page.drawText("Foto no disponible", { x: photoX + 9, y: photoY + 47, size: 8, font: regular, color: muted });
  }
  y = Math.min(y - 20, photoY - 8);

  section("Información personal");
  field("Fecha de nacimiento", dateLabel(contractor.birthDate));
  field("Ciudad de nacimiento", contractor.birthPlace);
  field("RH", contractor.rh);
  field("Estado civil", contractor.civilState);

  section("Contacto");
  field("Teléfono", contractor.phone);
  field("Correo", contractor.email);

  section("Residencia");
  field("Departamento", contractor.residenceDepartment);
  field("Ciudad", contractor.city);
  field("Barrio", contractor.neighborhood);
  field("Dirección", contractor.address);
  field("Transporte", contractor.transport);

  section("Contacto de emergencia");
  field("Nombre", contractor.emergencyContactName);
  field("Parentesco", contractor.emergencyContactRelationship);
  field("Teléfono", contractor.emergencyContactPhone);

  section("Seguridad Social");
  field("EPS", contractor.eps);
  field("ARL", contractor.arl);
  field("Fondo de pensiones", contractor.pensionFund);

  for (const attachment of attachments) {
    let source: PdfDocumentType;
    try {
      source = await PDFDocument.load(attachment.bytes);
      if (source.getPageCount() === 0) throw new Error("El archivo no tiene páginas.");
    } catch {
      throw new Error(`No fue posible agregar ${attachment.typeName}: el PDF está dañado o protegido.`);
    }
    const divider = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    divider.drawText("DOCUMENTO ADJUNTO", { x: MARGIN, y: PAGE_HEIGHT - 100, size: 12, font: bold, color: muted });
    const title = wrap(attachment.typeName, bold, 20, PAGE_WIDTH - MARGIN * 2);
    title.forEach((text, index) => divider.drawText(text, {
      x: MARGIN, y: PAGE_HEIGHT - 146 - index * 26, size: 20, font: bold, color: navy,
    }));
    divider.drawText("Archivo original:", { x: MARGIN, y: PAGE_HEIGHT - 180 - title.length * 26, size: 10, font: bold, color: muted });
    wrap(attachment.originalName, regular, 10, PAGE_WIDTH - MARGIN * 2).forEach((text, index) => divider.drawText(text, {
      x: MARGIN, y: PAGE_HEIGHT - 198 - title.length * 26 - index * 14, size: 10, font: regular, color: navy,
    }));
    const copied = await pdf.copyPages(source, source.getPageIndices());
    copied.forEach((copiedPage) => pdf.addPage(copiedPage));
  }
  return pdf.save();
}

async function fetchBytes(url: string, description: string): Promise<{ bytes: Uint8Array; contentType: string }> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`No fue posible leer ${description}. Intenta nuevamente.`);
  return { bytes: new Uint8Array(await response.arrayBuffer()), contentType: response.headers.get("content-type") ?? "" };
}

export async function downloadContractorProfile(contractor: Contractor, documents: ContractorDocument[]): Promise<void> {
  const bannerBytes = await loadSupportBanner();
  let photo: { bytes: Uint8Array; type: "jpg" | "png" } | undefined;
  if (contractor.profilePhotoFileId) {
    const url = await createContractorProfilePhotoSignedUrl(contractor.profilePhotoFileId);
    const image = await fetchBytes(url, "la foto de perfil");
    const type = image.bytes[0] === 0x89 && image.bytes[1] === 0x50 ? "png" :
      image.bytes[0] === 0xff && image.bytes[1] === 0xd8 ? "jpg" : null;
    if (!type) throw new Error("La foto de perfil no tiene un formato compatible con PDF.");
    photo = { bytes: image.bytes, type };
  }
  const attachments: ProfileAttachment[] = [];
  for (const document of documents) {
    const url = await createContractorDocumentSignedUrl(document);
    const file = await fetchBytes(url, document.typeName);
    if (String.fromCharCode(...file.bytes.slice(0, 5)) !== "%PDF-") {
      throw new Error(`${document.typeName} no contiene un PDF válido.`);
    }
    attachments.push({ typeName: document.typeName, originalName: document.originalName, bytes: file.bytes });
  }
  const bytes = await buildContractorProfilePdf(contractor, bannerBytes, photo, attachments);
  const fileName = contractorProfileFileName(contractor);
  if (Platform.OS === "web") {
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  } else {
    const { File, Paths } = await import("expo-file-system");
    const Sharing = await import("expo-sharing");
    if (!(await Sharing.isAvailableAsync())) throw new Error("No hay una aplicación disponible para guardar el PDF.");
    const file = new File(Paths.cache, fileName);
    file.write(bytes);
    try {
      await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", dialogTitle: "Guardar perfil del contratista" });
    } finally {
      if (file.exists) file.delete();
    }
  }
}
