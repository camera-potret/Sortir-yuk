const { app, BrowserWindow, dialog, ipcMain } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");

const imageExtensions = new Set([
  ".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".tif", ".tiff",
  ".avif", ".heic", ".heif", ".svg", ".dng", ".cr2", ".cr3", ".nef",
  ".nrw", ".arw", ".srf", ".sr2", ".orf", ".rw2", ".raf", ".pef",
  ".ptx", ".3fr", ".fff", ".iiq", ".kdc", ".dcr", ".erf", ".mef",
  ".mos", ".mrw", ".rwl", ".x3f",
]);
const imageMimeTypes = {
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
  ".webp": "image/webp", ".gif": "image/gif", ".bmp": "image/bmp",
  ".tif": "image/tiff", ".tiff": "image/tiff", ".avif": "image/avif",
  ".heic": "image/heic", ".heif": "image/heif", ".svg": "image/svg+xml",
};
const destinationFolders = new Set(["Terpilih", "Ditolak", "Review"]);
let selectedRoot = null;
let selectedDestinationRoot = null;

function isValidDestinationFolder(name) {
  return typeof name === "string"
    && name.length > 0
    && name.length <= 64
    && name.trim() === name
    && !destinationFolders.has(name)
    && !/[<>:"/\\|?*\u0000-\u001f]/.test(name)
    && !/[. ]$/.test(name)
    && name !== "."
    && name !== ".."
    && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name);
}

function assertInsideRoot(filePath) {
  if (!selectedRoot || typeof filePath !== "string") {
    throw new Error("Pilih folder foto terlebih dahulu.");
  }
  const resolved = path.resolve(filePath);
  const relative = path.relative(selectedRoot, resolved);
  if (relative.startsWith("..") || path.isAbsolute(relative) || relative === "") {
    throw new Error("Akses file di luar folder yang dipilih ditolak.");
  }
  return resolved;
}

async function findPhotos(directory, excludedFolders, excludedPaths, results = [], depth = 0) {
  if (depth > 20) return results;
  if (excludedPaths.has(path.resolve(directory).toLowerCase())) return results;
  const entries = await fs.readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (depth === 0 && excludedFolders.has(entry.name)) continue;
      await findPhotos(path.join(directory, entry.name), excludedFolders, excludedPaths, results, depth + 1);
    } else if (entry.isFile() && imageExtensions.has(path.extname(entry.name).toLowerCase())) {
      const filePath = path.join(directory, entry.name);
      const stats = await fs.stat(filePath);
      const extension = path.extname(entry.name).toLowerCase();
      results.push({
        id: filePath,
        name: entry.name,
        mimeType: imageMimeTypes[extension] || "application/octet-stream",
        size: stats.size,
        lastModified: stats.mtimeMs,
      });
    }
  }
  return results;
}

async function uniqueDestination(folder, fileName) {
  const extension = path.extname(fileName);
  const baseName = path.basename(fileName, extension);
  let destination = path.join(folder, fileName);
  let suffix = 1;
  while (true) {
    try {
      await fs.access(destination);
      destination = path.join(folder, `${baseName} (${suffix})${extension}`);
      suffix += 1;
    } catch (error) {
      if (error.code === "ENOENT") return destination;
      throw error;
    }
  }
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 820,
    minHeight: 620,
    backgroundColor: "#111311",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  if (app.isPackaged) {
    window.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  } else {
    window.loadURL("http://127.0.0.1:5173");
  }
}

ipcMain.handle("photos:choose-folder", async () => {
  const result = await dialog.showOpenDialog({
    properties: ["openDirectory"],
    title: "Pilih folder foto",
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  selectedRoot = path.resolve(result.filePaths[0]);
  selectedDestinationRoot = selectedRoot;
  return { root: selectedRoot };
});

ipcMain.handle("photos:choose-destination-folder", async () => {
  if (!selectedRoot) throw new Error("Pilih folder foto terlebih dahulu.");
  const result = await dialog.showOpenDialog({
    properties: ["openDirectory"],
    title: "Pilih lokasi folder persetujuan",
    defaultPath: selectedDestinationRoot || selectedRoot,
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  selectedDestinationRoot = path.resolve(result.filePaths[0]);
  return { root: selectedDestinationRoot };
});

ipcMain.handle("photos:list", async (_event, requestedExcludedFolders, requestedExcludedPaths) => {
  if (!selectedRoot) throw new Error("Pilih folder foto terlebih dahulu.");
  const excludedFolders = new Set(destinationFolders);
  if (Array.isArray(requestedExcludedFolders)) {
    requestedExcludedFolders.forEach((name) => {
      if (isValidDestinationFolder(name)) excludedFolders.add(name);
    });
  }
  const excludedPaths = new Set();
  if (Array.isArray(requestedExcludedPaths)) {
    requestedExcludedPaths.forEach((value) => {
      if (typeof value !== "string") return;
      const resolved = path.resolve(value);
      const relative = path.relative(selectedRoot, resolved);
      if (relative && !relative.startsWith("..") && !path.isAbsolute(relative)) {
        excludedPaths.add(resolved.toLowerCase());
      }
    });
  }
  return findPhotos(selectedRoot, excludedFolders, excludedPaths);
});

ipcMain.handle("photos:read", async (_event, filePath) => {
  const safePath = assertInsideRoot(filePath);
  const buffer = await fs.readFile(safePath);
  const extension = path.extname(safePath).toLowerCase();
  return {
    dataUrl: `data:${imageMimeTypes[extension] || "application/octet-stream"};base64,${buffer.toString("base64")}`,
    mimeType: imageMimeTypes[extension] || "application/octet-stream",
  };
});

ipcMain.handle("photos:move", async (_event, filePath, category) => {
  const safePath = assertInsideRoot(filePath);
  if (!destinationFolders.has(category) && !isValidDestinationFolder(category)) {
    throw new Error("Nama folder tujuan tidak valid.");
  }
  const destinationRoot = destinationFolders.has(category)
    ? selectedRoot
    : selectedDestinationRoot || selectedRoot;
  const destinationFolder = path.join(destinationRoot, category);
  await fs.mkdir(destinationFolder, { recursive: true });
  const destination = await uniqueDestination(destinationFolder, path.basename(safePath));
  try {
    await fs.rename(safePath, destination);
  } catch (error) {
    if (error.code !== "EXDEV") throw error;
    await fs.copyFile(safePath, destination);
    await fs.unlink(safePath);
  }
  return {
    destination,
    folderPath: destinationFolder,
    isRootChild: path.dirname(destinationFolder) === selectedRoot,
  };
});

ipcMain.handle("photos:delete", async (_event, filePath) => {
  const safePath = assertInsideRoot(filePath);
  if (!imageExtensions.has(path.extname(safePath).toLowerCase())) {
    throw new Error("Hanya file foto yang dapat dihapus dari sortir.");
  }
  await fs.unlink(safePath);
  return { deleted: true };
});

ipcMain.handle("photos:save", async (_event, filePath, dataUrl, mimeType) => {
  const safePath = assertInsideRoot(filePath);
  if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
    throw new Error("Format hasil edit tidak didukung.");
  }
  if (typeof dataUrl !== "string" || !dataUrl.startsWith(`data:${mimeType};base64,`)) {
    throw new Error("Data hasil edit tidak valid.");
  }
  const content = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
  if (content.length === 0) throw new Error("Data hasil edit kosong.");
  await fs.writeFile(safePath, content);
  return { saved: true };
});

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
