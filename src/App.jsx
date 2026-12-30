import { useCallback, useEffect, useRef, useState } from "react";
import { isDesktop, photoFiles } from "./platform.js";
import brandLogo from "../assets/icons/sortir-foto-mark.png";

const editTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const categories = {
  select: { name: "Terpilih", icon: "✦", color: "mint" },
  reject: { name: "Ditolak", icon: "×", color: "rose" },
  review: { name: "Review", icon: "◷", color: "gold" },
};
const standardFolders = Object.values(categories).map((category) => category.name);
const approvalFolderKey = "sortir-foto.approval-folder";
const autoMoveKey = "sortir-foto.auto-move-approved";
const outputFoldersKey = "sortir-foto.output-folders";
const outputFolderPathsKey = "sortir-foto.output-folder-paths";

function isValidFolderName(name) {
  return typeof name === "string"
    && name.length > 0
    && name.length <= 64
    && name.trim() === name
    && !standardFolders.includes(name)
    && !/[<>:"/\\|?*\u0000-\u001f]/.test(name)
    && !/[. ]$/.test(name)
    && name !== "."
    && name !== ".."
    && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name);
}

function readOutputFolders() {
  const saved = localStorage.getItem(outputFoldersKey) || "";
  return Array.from(new Set([
    ...standardFolders,
    ...saved.split("\n").filter(isValidFolderName),
  ]));
}

function readOutputFolderPaths() {
  return Array.from(new Set((localStorage.getItem(outputFolderPathsKey) || "")
    .split("\n").filter(Boolean)));
}

function sortPhotoList(photos, sortOrder) {
  const compareName = (left, right) => left.name.localeCompare(right.name, "id", { numeric: true, sensitivity: "base" });
  return [...photos].sort((left, right) => {
    let result = 0;
    switch (sortOrder) {
      case "date-asc":
        result = Number(left.lastModified || 0) - Number(right.lastModified || 0);
        break;
      case "date-desc":
        result = Number(right.lastModified || 0) - Number(left.lastModified || 0);
        break;
      case "name-desc":
        result = -compareName(left, right);
        break;
      case "size-asc":
        result = Number(left.size || 0) - Number(right.size || 0);
        break;
      case "size-desc":
        result = Number(right.size || 0) - Number(left.size || 0);
        break;
      default:
        result = compareName(left, right);
    }
    return result || compareName(left, right);
  });
}

function App() {
  const [folder, setFolder] = useState("");
  const [approvalFolderLocation, setApprovalFolderLocation] = useState("");
  const [photos, setPhotos] = useState([]);
  const [index, setIndex] = useState(0);
  const [sortOrder, setSortOrder] = useState("name-asc");
  const [approvalFolder, setApprovalFolder] = useState(() => {
    const saved = localStorage.getItem(approvalFolderKey);
    return isValidFolderName(saved) ? saved : "Disetujui";
  });
  const [autoMoveApproved, setAutoMoveApproved] = useState(() => {
    const saved = localStorage.getItem(autoMoveKey);
    return saved === null || saved === "true";
  });
  const [excludedFolders, setExcludedFolders] = useState(readOutputFolders);
  const [excludedFolderPaths, setExcludedFolderPaths] = useState(readOutputFolderPaths);
  const [preview, setPreview] = useState(null);
  const [imageFit, setImageFit] = useState({ width: 0, height: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [brightness, setBrightness] = useState(100);
  const [rotation, setRotation] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [gamepad, setGamepad] = useState("");
  const wasPressed = useRef({});
  const imageRef = useRef(null);
  const photoFrameRef = useRef(null);
  const zoomRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  const lastZoomAt = useRef(0);
  const lastPanAt = useRef(0);
  const current = photos[index] || null;

  const constrainPan = useCallback((position, level = zoomRef.current) => {
    const frame = photoFrameRef.current;
    const image = imageRef.current;
    if (!frame || !image || !image.naturalWidth || !image.naturalHeight || level <= 1) {
      return { x: 0, y: 0 };
    }
    const frameWidth = frame.clientWidth;
    const frameHeight = frame.clientHeight;
    let imageWidth = image.clientWidth;
    let imageHeight = image.clientHeight;
    if (Math.abs(rotation % 180) === 90) [imageWidth, imageHeight] = [imageHeight, imageWidth];
    const maxX = Math.max(0, (imageWidth * level - frameWidth) / 2);
    const maxY = Math.max(0, (imageHeight * level - frameHeight) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, position.x)),
      y: Math.max(-maxY, Math.min(maxY, position.y)),
    };
  }, [rotation]);

  const fitImageToFrame = useCallback(() => {
    const frame = photoFrameRef.current;
    const image = imageRef.current;
    if (!frame || !image || !image.naturalWidth || !image.naturalHeight) return;

    const sideways = Math.abs(rotation % 180) === 90;
    const fitScale = Math.min(
      frame.clientWidth / (sideways ? image.naturalHeight : image.naturalWidth),
      frame.clientHeight / (sideways ? image.naturalWidth : image.naturalHeight),
      1,
    );
    const nextFit = {
      width: image.naturalWidth * fitScale,
      height: image.naturalHeight * fitScale,
    };
    setImageFit((currentFit) => (
      currentFit.width === nextFit.width && currentFit.height === nextFit.height
        ? currentFit
        : nextFit
    ));
  }, [rotation]);

  const updatePan = useCallback((position) => {
    const next = constrainPan(position);
    if (Math.abs(next.x - panRef.current.x) < 0.1 && Math.abs(next.y - panRef.current.y) < 0.1) return;
    panRef.current = next;
    setPan(next);
  }, [constrainPan]);

  const changeZoom = useCallback((difference) => {
    const nextZoom = Math.max(1, Math.min(5, Math.round((zoomRef.current + difference) * 100) / 100));
    if (nextZoom === zoomRef.current) return;
    zoomRef.current = nextZoom;
    setZoom(nextZoom);
    const nextPan = constrainPan(panRef.current, nextZoom);
    panRef.current = nextPan;
    setPan(nextPan);
  }, [constrainPan]);

  const resetView = useCallback(() => {
    zoomRef.current = 1;
    panRef.current = { x: 0, y: 0 };
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const refresh = useCallback(async (fallbackFolder = folder) => {
    setBusy(true);
    setError("");
    try {
      const result = await photoFiles.list(excludedFolders, excludedFolderPaths);
      setPhotos(sortPhotoList(result, sortOrder));
      setIndex(0);
      setFolder(result.root || fallbackFolder);
    } catch (loadError) {
      setError(loadError.message || "Folder foto tidak dapat dibaca.");
    } finally {
      setBusy(false);
    }
  }, [excludedFolderPaths, excludedFolders, folder, sortOrder]);

  const chooseFolder = async () => {
    setError("");
    try {
      const selected = await photoFiles.chooseFolder();
      if (!selected) return;
      const selectedFolder = selected.root || "Folder foto dipilih";
      setApprovalFolderLocation("");
      setFolder(selectedFolder);
      await refresh(selectedFolder);
    } catch (folderError) {
      setError(folderError.message || "Folder tidak dapat dibuka.");
    }
  };

  const chooseApprovalFolderLocation = async () => {
    if (!folder || busy) return;
    setError("");
    try {
      const selected = await photoFiles.chooseDestinationFolder();
      if (selected) setApprovalFolderLocation(selected.root || "Lokasi dipilih");
    } catch (folderError) {
      setError(folderError.message || "Lokasi folder tujuan tidak dapat dibuka.");
    }
  };

  useEffect(() => {
    if (!current) {
      setPreview(null);
      setImageFit({ width: 0, height: 0 });
      return;
    }
    let active = true;
    setPreview(null);
    setImageFit({ width: 0, height: 0 });
    setBrightness(100);
    setRotation(0);
    resetView();
    photoFiles.read(current.id).then((result) => {
      if (active) setPreview(result.dataUrl);
    }).catch((readError) => {
      if (active) setError(readError.message || "Foto tidak dapat dibuka.");
    });
    return () => { active = false; };
  }, [current, resetView]);

  useEffect(() => {
    if (!preview) return undefined;
    const frame = photoFrameRef.current;
    if (!frame) return undefined;
    fitImageToFrame();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(fitImageToFrame);
    observer.observe(frame);
    return () => observer.disconnect();
  }, [fitImageToFrame, preview]);

  const sortCurrent = useCallback(async (action) => {
    if (!current || busy) return;
    if (action === "skip") {
      setIndex((previous) => Math.min(previous + 1, photos.length - 1));
      return;
    }
    const category = categories[action];
    if (action !== "delete" && !category) return;
    if (action === "select" && autoMoveApproved && !isValidFolderName(approvalFolder)) {
      setError("Gunakan nama folder yang valid sebelum memindahkan foto yang disetujui.");
      return;
    }
    const destination = action === "select" && autoMoveApproved
      ? approvalFolder
      : category?.name;
    setBusy(true);
    setError("");
    try {
      let moveResult;
      if (action === "delete") {
        await photoFiles.delete(current.id);
      } else {
        moveResult = await photoFiles.move(current.id, destination);
      }
      setPhotos((previous) => previous.filter((photo) => photo.id !== current.id));
      setIndex((previous) => Math.min(previous, Math.max(photos.length - 2, 0)));
      if (action === "select" && autoMoveApproved) {
        const nextExcludedFolders = moveResult?.isRootChild === false || excludedFolders.includes(destination)
          ? excludedFolders
          : [...excludedFolders, destination];
        const folderPath = moveResult?.folderPath;
        const nextExcludedPaths = typeof folderPath !== "string" || !folderPath || excludedFolderPaths.includes(folderPath)
          ? excludedFolderPaths
          : [...excludedFolderPaths, folderPath];
        try {
          if (nextExcludedFolders !== excludedFolders) {
            setExcludedFolders(nextExcludedFolders);
            localStorage.setItem(outputFoldersKey, nextExcludedFolders.join("\n"));
          }
          if (nextExcludedPaths !== excludedFolderPaths) {
            setExcludedFolderPaths(nextExcludedPaths);
            localStorage.setItem(outputFolderPathsKey, nextExcludedPaths.join("\n"));
          }
        } catch (storageError) {
          setError(`Foto dipindahkan, tetapi daftar folder tujuan tidak tersimpan: ${storageError.message}`);
        }
      }
    } catch (actionError) {
      setError(actionError.message || (action === "delete" ? "Foto tidak dapat dihapus permanen." : "Foto tidak dapat dipindahkan."));
    } finally {
      setBusy(false);
    }
  }, [approvalFolder, autoMoveApproved, busy, current, excludedFolderPaths, excludedFolders, photos.length]);

  const moveIndex = useCallback((direction) => {
    setIndex((previous) => Math.max(0, Math.min(photos.length - 1, previous + direction)));
  }, [photos.length]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.repeat || event.target instanceof HTMLInputElement) return;
      const keyActions = {
        ArrowUp: "select", ArrowLeft: "reject", ArrowRight: "review", ArrowDown: "skip",
        x: "select", X: "select", s: "reject", S: "reject", r: "review", R: "review",
        Delete: "delete", " ": "skip",
      };
      const action = keyActions[event.key];
      if (action) {
        event.preventDefault();
        sortCurrent(action);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sortCurrent]);

  useEffect(() => {
    let frame;
    const pollGamepads = () => {
      const pads = navigator.getGamepads?.() || [];
      const pad = Array.from(pads).find(Boolean);
      if (pad) {
        setGamepad(pad.id);
        const pressed = (button) => Boolean(pad.buttons[button]?.pressed);
        const actions = [
          [0, "select"], [2, "reject"], [3, "review"], [1, "delete"],
        ];
        actions.forEach(([button, action]) => {
          const isDown = pressed(button);
          const key = `${pad.index}-${button}`;
          if (isDown && !wasPressed.current[key]) sortCurrent(action);
          wasPressed.current[key] = isDown;
        });
        const navigation = [
          [14, -1],
          [15, 1],
        ];
        navigation.forEach(([button, direction]) => {
          const isDown = pressed(button);
          const key = `${pad.index}-dpad-${button}`;
          if (isDown && !wasPressed.current[key]) moveIndex(direction);
          wasPressed.current[key] = isDown;
        });
        const now = performance.now();
        const zoomIn = Boolean(pad.buttons[5]?.pressed || (pad.buttons[5]?.value || 0) > 0.5);
        const zoomOut = Boolean(pad.buttons[7]?.pressed || (pad.buttons[7]?.value || 0) > 0.5);
        if (zoomIn || zoomOut) {
          if (!lastZoomAt.current || now - lastZoomAt.current >= 110) {
            if (zoomIn !== zoomOut) changeZoom(zoomIn ? 0.25 : -0.25);
            lastZoomAt.current = now;
          }
        } else {
          lastZoomAt.current = 0;
        }

        let x = pad.axes[0] || 0;
        let y = pad.axes[1] || 0;
        const alternateX = pad.axes[2] || 0;
        const alternateY = pad.axes[3] || 0;
        if (Math.hypot(x, y) < 0.12
          && Math.hypot(alternateX, alternateY) >= 0.12) {
          x = alternateX;
          y = alternateY;
        }
        const axisKey = `${pad.index}-axis`;
        if (zoomRef.current > 1) {
          const elapsed = lastPanAt.current ? Math.min((now - lastPanAt.current) / 1000, 0.05) : 0;
          if (elapsed > 0 && (Math.abs(x) > 0.12 || Math.abs(y) > 0.12)) {
            updatePan({
              x: panRef.current.x + x * 700 * elapsed,
              y: panRef.current.y + y * 700 * elapsed,
            });
          }
          wasPressed.current[axisKey] = false;
        } else {
          const direction = Math.hypot(x, y) < 0.5
            ? null
            : Math.abs(x) > Math.abs(y)
              ? (x < 0 ? "reject" : "review")
              : (y < 0 ? "select" : "skip");
          if (direction && !wasPressed.current[axisKey]) sortCurrent(direction);
          wasPressed.current[axisKey] = Boolean(direction);
        }
        lastPanAt.current = now;
      } else {
        setGamepad("");
        wasPressed.current = {};
        lastZoomAt.current = 0;
        lastPanAt.current = 0;
      }
      frame = requestAnimationFrame(pollGamepads);
    };
    frame = requestAnimationFrame(pollGamepads);
    return () => cancelAnimationFrame(frame);
  }, [changeZoom, moveIndex, sortCurrent, updatePan]);

  const saveEdits = async () => {
    if (!current || !imageRef.current || !editTypes.has(current.mimeType)) return;
    setBusy(true);
    setError("");
    try {
      const image = imageRef.current;
      const sideways = Math.abs(rotation % 180) === 90;
      const canvas = document.createElement("canvas");
      canvas.width = sideways ? image.naturalHeight : image.naturalWidth;
      canvas.height = sideways ? image.naturalWidth : image.naturalHeight;
      const context = canvas.getContext("2d");
      context.filter = `brightness(${brightness}%)`;
      context.translate(canvas.width / 2, canvas.height / 2);
      context.rotate((rotation * Math.PI) / 180);
      context.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob((result) => result ? resolve(result) : reject(new Error("Gagal membuat hasil edit.")), current.mimeType, 0.94);
      });
      const reader = new FileReader();
      const dataUrl = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error("Gagal membaca hasil edit."));
        reader.readAsDataURL(blob);
      });
      await photoFiles.save(current.id, dataUrl, current.mimeType);
      setPreview(dataUrl);
      setBrightness(100);
      setRotation(0);
      resetView();
    } catch (saveError) {
      setError(saveError.message || "Perubahan tidak dapat disimpan.");
    } finally {
      setBusy(false);
    }
  };

  const changeSortOrder = (nextOrder) => {
    const currentId = current?.id;
    const sortedPhotos = sortPhotoList(photos, nextOrder);
    setSortOrder(nextOrder);
    setPhotos(sortedPhotos);
    if (currentId) setIndex(Math.max(0, sortedPhotos.findIndex((photo) => photo.id === currentId)));
  };
  const updateApprovalFolder = (value) => {
    setApprovalFolder(value);
    localStorage.setItem(approvalFolderKey, value);
  };
  const updateAutoMoveApproved = (enabled) => {
    setAutoMoveApproved(enabled);
    localStorage.setItem(autoMoveKey, String(enabled));
  };
  const rotateImage = (degrees) => {
    setRotation((value) => value + degrees);
    panRef.current = { x: 0, y: 0 };
    setPan({ x: 0, y: 0 });
  };
  const displayFolder = folder ? folder.split(/[\\/]/).filter(Boolean).slice(-2).join(" / ") : "Belum ada folder";

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="Sortir yuk beranda">
          <img className="brand-mark" src={brandLogo} alt="" />
          <span>Sortir <span className="brand-light">yuk</span></span>
        </a>
        <div className="folder-status">
          <span className={`status-dot ${photos.length ? "active" : ""}`} />
          <span className="folder-name" title={folder}>{displayFolder}</span>
          <button className="folder-button" onClick={chooseFolder}>Buka folder <span>↗</span></button>
        </div>
      </header>

      <section className="workspace">
        <aside className="rail">
          <div className="rail-label">Koleksi</div>
          <div className="collection-card">
            <div className="collection-icon">▧</div>
            <div className="collection-text"><strong>Folder aktif</strong><span>Foto lokal</span></div>
            <span className="collection-count">{photos.length}</span>
          </div>
          <div className="sort-control">
            <label htmlFor="photo-sort">Urutkan foto</label>
            <select id="photo-sort" value={sortOrder} onChange={(event) => changeSortOrder(event.target.value)}>
              <option value="date-asc">Terlama → terbaru</option>
              <option value="date-desc">Terbaru → terlama</option>
              <option value="name-asc">Nama A–Z</option>
              <option value="name-desc">Nama Z–A</option>
              <option value="size-asc">Ukuran kecil → besar</option>
              <option value="size-desc">Ukuran besar → kecil</option>
            </select>
            <span>Tanggal memakai tanggal perubahan file.</span>
          </div>
          <div className="rail-divider" />
          <div className="rail-label">Pintasan</div>
          <div className="shortcut"><span className="keycap">↑</span><span>Pilih</span><span className="shortcut-dot mint" /></div>
          <div className="shortcut"><span className="keycap">←</span><span>Tolak</span><span className="shortcut-dot rose" /></div>
          <div className="shortcut"><span className="keycap">→</span><span>Review</span><span className="shortcut-dot gold" /></div>
          <div className="shortcut"><span className="keycap">↓</span><span>Lewati</span></div>
          <div className="rail-footer">
            <span className="privacy-icon">◈</span>
            <div><strong>Privat & lokal</strong><span>Foto tidak diunggah</span></div>
          </div>
        </aside>

        <section className="main-panel">
          <div className="section-heading">
            <div><div className="eyebrow">RUANG KERJA</div><h1>Pilah dengan ritmemu.</h1></div>
            {photos.length > 0 && <div className="progress-pill"><span>{index + 1}</span> / {photos.length}</div>}
          </div>

          <div className="photo-stage">
            {current ? (
              <>
                <div className="photo-frame" ref={photoFrameRef}>
                  <div className="zoom-controls">
                    <button onClick={() => changeZoom(-0.25)} disabled={!preview || busy || zoom <= 1} aria-label="Zoom out (R2)">−</button>
                    <span>{Math.round(zoom * 100)}%</span>
                    <button onClick={() => changeZoom(0.25)} disabled={!preview || busy || zoom >= 5} aria-label="Zoom in (R1)">+</button>
                    <button onClick={resetView} disabled={!preview || busy || zoom === 1} aria-label="Reset zoom">Fit</button>
                  </div>
                  {preview ? (
                    <img ref={imageRef} src={preview} alt={current.name}
                      className="photo-preview"
                      onLoad={fitImageToFrame}
                      onError={() => setPreview(null)}
                      style={{
                        width: imageFit.width ? `${imageFit.width}px` : undefined,
                        height: imageFit.height ? `${imageFit.height}px` : undefined,
                        filter: `brightness(${brightness}%)`,
                        transform: `translate(${pan.x}px, ${pan.y}px) rotate(${rotation}deg) scale(${zoom})`,
                      }} />
                  ) : <div className="loading-preview">Memuat foto…</div>}
                  {!preview && !busy && <div className="preview-overlay">Pratinjau tidak tersedia untuk format ini.</div>}
                </div>
                <div className="photo-caption">
                  <div className="file-title" title={current.name}>{current.name}</div>
                  <div className="file-meta"><span>{current.mimeType.replace("image/", "").toUpperCase()}</span><i />{(current.size / 1048576).toFixed(1)} MB</div>
                </div>
              </>
            ) : (
              <div className="empty-state">
                <div className="empty-art"><span>▧</span><i>✦</i></div>
                <h2>{folder ? "Folder ini sudah rapi." : "Mulai dari folder foto."}</h2>
                <p>{folder ? "Tidak ada foto yang tersisa untuk dipilah." : "Pilih folder di perangkatmu. Semua proses berjalan lokal, tanpa AI dan tanpa unggah."}</p>
                <button className="primary-button" onClick={folder ? refresh : chooseFolder}>
                  {folder ? "Muat ulang folder" : "Pilih folder foto"} <span>↗</span>
                </button>
              </div>
            )}
          </div>

          {current && <div className="navigation-row">
            <button className="round-button" onClick={() => moveIndex(-1)} disabled={index === 0} aria-label="Foto sebelumnya">←</button>
            <span>{photos.length ? String(index + 1).padStart(2, "0") : "00"} <span className="muted">/ {String(photos.length).padStart(2, "0")}</span></span>
            <button className="round-button" onClick={() => moveIndex(1)} disabled={index >= photos.length - 1} aria-label="Foto selanjutnya">→</button>
          </div>}
        </section>

        <aside className="tools-panel">
          <div className="tools-heading"><div><div className="eyebrow">AKSI FOTO</div><h2>Atur pilihan</h2></div><span className="sparkle">✳</span></div>
          <div className="action-list">
            <button className="action-card select-card" onClick={() => sortCurrent("select")} disabled={!current || busy}>
              <span className="action-icon">✦</span><span className="action-copy"><strong>Terpilih</strong><small>Pindahkan ke folder pilihan</small></span><span className="action-key">✕</span>
            </button>
            <button className="action-card reject-card" onClick={() => sortCurrent("reject")} disabled={!current || busy}>
              <span className="action-icon">×</span><span className="action-copy"><strong>Ditolak</strong><small>Pindahkan ke folder ditolak</small></span><span className="action-key">□</span>
            </button>
            <button className="action-card delete-card" onClick={() => sortCurrent("delete")} disabled={!current || busy}>
              <span className="action-icon">×</span><span className="action-copy"><strong>Hapus permanen</strong><small>File tidak dapat dipulihkan</small></span><span className="action-key">○</span>
            </button>
            <button className="action-card review-card" onClick={() => sortCurrent("review")} disabled={!current || busy}>
              <span className="action-icon">◷</span><span className="action-copy"><strong>Review</strong><small>Simpan untuk dilihat lagi</small></span><span className="action-key">△</span>
            </button>
            <button className="skip-button" onClick={() => sortCurrent("skip")} disabled={!current || busy}>Lewati dulu <span>↓</span></button>
          </div>
          <div className="approval-settings">
            <div className="approval-settings-title">Folder foto disetujui</div>
            <label className="approval-name-label" htmlFor="approval-folder-name">Nama folder baru</label>
            <input id="approval-folder-name" className="approval-name-input" type="text" maxLength="64"
              value={approvalFolder} onChange={(event) => updateApprovalFolder(event.target.value)} />
            <div className="approval-destination">
              <span className="approval-name-label">Lokasi folder baru</span>
              <button type="button" className="destination-location-button"
                onClick={chooseApprovalFolderLocation} disabled={!folder || busy}>
                Pilih lokasi…
              </button>
              <span className="destination-location-name" title={approvalFolderLocation || folder}>
                {approvalFolderLocation || (folder ? "Folder sumber" : "Pilih folder foto dahulu")}
              </span>
            </div>
            <label className="approval-toggle">
              <input type="checkbox" checked={autoMoveApproved}
                onChange={(event) => updateAutoMoveApproved(event.target.checked)} />
              <span>Pindahkan otomatis saat ✕</span>
            </label>
            <p className="approval-note">
              {autoMoveApproved
                ? (isValidFolderName(approvalFolder) ? "Jika nonaktif, foto masuk ke Terpilih." : "Nama tidak valid. Gunakan nama sederhana tanpa garis miring atau karakter khusus.")
                : "Saat nonaktif, foto disetujui masuk ke folder Terpilih."}
            </p>
          </div>
          <div className="edit-section">
            <div className="edit-title"><span>Penyesuaian ringan</span><span className="edit-tag">EDITOR</span></div>
            <div className="edit-control">
              <label htmlFor="brightness">Kecerahan <span>{brightness}%</span></label>
              <input id="brightness" type="range" min="60" max="160" value={brightness}
                onChange={(event) => setBrightness(Number(event.target.value))}
                disabled={!current || !editTypes.has(current.mimeType)} />
            </div>
            <div className="rotate-row">
              <span>Rotasi</span>
              <div><button onClick={() => rotateImage(-90)} disabled={!current || !editTypes.has(current.mimeType)}>↶</button><button onClick={() => rotateImage(90)} disabled={!current || !editTypes.has(current.mimeType)}>↷</button></div>
            </div>
            <button className="save-button" onClick={saveEdits} disabled={!current || !editTypes.has(current.mimeType) || busy}>
              {busy ? "Memproses…" : "Simpan perubahan"} <span>↗</span>
            </button>
            <p className="edit-note">Edit dasar untuk JPEG, PNG, dan WebP. File asli akan diperbarui saat disimpan.</p>
          </div>
          <div className={`controller-status ${gamepad ? "connected" : ""}`}>
            <span className="controller-icon">⌗</span>
            <div><strong>{gamepad ? "Controller terhubung" : "Controller PS"}</strong><span>{gamepad ? gamepad : "Hubungkan lewat Bluetooth/USB"}</span></div>
            <span className="connection-dot" />
          </div>
        </aside>
      </section>
      <footer className="bottom-bar">
        <span>{isDesktop() ? "APLIKASI DESKTOP" : "SORTIR YUK"}</span>
        <span>Tanpa AI <i /> Offline <i /> File tetap milikmu</span>
      </footer>
      {error && <div className="toast" role="alert">{error}<button onClick={() => setError("")}>×</button></div>}
    </main>
  );
}

export default App;
