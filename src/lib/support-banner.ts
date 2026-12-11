import { Platform } from "react-native";

export async function loadSupportBanner(): Promise<Uint8Array> {
  const { Asset } = await import("expo-asset");
  const asset = Asset.fromModule(require("../../images/banner_formatcarta.png"));
  if (Platform.OS === "web") {
    const response = await fetch(asset.uri);
    if (!response.ok) throw new Error("No fue posible cargar el banner de Support.");
    return new Uint8Array(await response.arrayBuffer());
  }
  await asset.downloadAsync();
  if (!asset.localUri) throw new Error("No fue posible cargar el banner de Support.");
  const { File } = await import("expo-file-system");
  return new Uint8Array(await new File(asset.localUri).arrayBuffer());
}
