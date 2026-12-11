import { Platform } from "react-native";
import type { Contractor } from "../types";

const MIME_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const ROLE = "AUXILIAR CARGUE Y DESCARGUE";

export async function exportContractors(contractors: Pick<Contractor, "document" | "fullName">[], date: string) {
  const ExcelJS = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Contratistas");
  sheet.columns = [
    { header: "Cedula", key: "document", width: 20 },
    { header: "Nombre Completo", key: "fullName", width: 38 },
    { header: "Cargo", key: "role", width: 34 },
  ];
  sheet.getRow(1).font = { bold: true };
  sheet.getColumn(1).numFmt = "@";
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.autoFilter = { from: "A1", to: "C1" };
  for (const contractor of contractors) {
    sheet.addRow({ document: contractor.document, fullName: contractor.fullName, role: ROLE });
  }

  const bytes = new Uint8Array(await workbook.xlsx.writeBuffer());
  const fileName = `contratistas-${date}.xlsx`;
  if (Platform.OS === "web") {
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: MIME_TYPE }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    return;
  }

  const { File, Paths } = await import("expo-file-system");
  const Sharing = await import("expo-sharing");
  if (!(await Sharing.isAvailableAsync())) throw new Error("No hay una aplicación disponible para guardar este archivo.");
  const file = new File(Paths.cache, fileName);
  file.write(bytes);
  try {
    await Sharing.shareAsync(file.uri, { mimeType: MIME_TYPE, dialogTitle: "Guardar lista de contratistas" });
  } finally {
    if (file.exists) file.delete();
  }
}
