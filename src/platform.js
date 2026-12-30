import { Capacitor, registerPlugin } from "@capacitor/core";

const androidFiles = Capacitor.isNativePlatform()
  ? registerPlugin("PhotoFolder")
  : null;

export const photoFiles = {
  async chooseFolder() {
    if (window.photoFiles) return window.photoFiles.chooseFolder();
    return androidFiles.pickFolder();
  },
  async chooseDestinationFolder() {
    if (window.photoFiles) return window.photoFiles.chooseDestinationFolder();
    return androidFiles.pickDestinationFolder();
  },
  async list(excludedFolders, excludedPaths) {
    if (window.photoFiles) return window.photoFiles.list(excludedFolders, excludedPaths);
    const result = await androidFiles.listPhotos({ excludedFolders, excludedPaths });
    return result.photos;
  },
  async read(id) {
    if (window.photoFiles) return window.photoFiles.read(id);
    return androidFiles.readPhoto({ uri: id });
  },
  async move(id, category) {
    if (window.photoFiles) return window.photoFiles.move(id, category);
    return androidFiles.movePhoto({ uri: id, category });
  },
  async delete(id) {
    if (window.photoFiles) return window.photoFiles.delete(id);
    return androidFiles.deletePhoto({ uri: id });
  },
  async save(id, dataUrl, mimeType) {
    if (window.photoFiles) return window.photoFiles.save(id, dataUrl, mimeType);
    return androidFiles.savePhoto({ uri: id, dataUrl, mimeType });
  },
};

export function isDesktop() {
  return Boolean(window.photoFiles);
}
