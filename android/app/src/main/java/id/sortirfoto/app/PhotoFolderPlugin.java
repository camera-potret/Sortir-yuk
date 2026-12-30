package id.sortirfoto.app;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.Base64;

import androidx.documentfile.provider.DocumentFile;
import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.InputStream;
import java.io.OutputStream;
import java.io.IOException;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import org.json.JSONException;

@CapacitorPlugin(name = "PhotoFolder")
public class PhotoFolderPlugin extends Plugin {
    private static final String PREFERENCES = "photo-folder";
    private static final String TREE_URI = "tree-uri";
    private static final Set<String> CATEGORIES = new HashSet<>(Arrays.asList("Terpilih", "Ditolak", "Review"));
    private static final Set<String> EXTENSIONS = new HashSet<>(Arrays.asList(
        "jpg", "jpeg", "png", "webp", "gif", "bmp", "tif", "tiff", "avif",
        "heic", "heif", "svg", "dng", "cr2", "cr3", "nef", "nrw", "arw",
        "srf", "sr2", "orf", "rw2", "raf", "pef", "ptx", "3fr", "fff",
        "iiq", "kdc", "dcr", "erf", "mef", "mos", "mrw", "rwl", "x3f"
    ));
    private Uri destinationTreeUri;

    @PluginMethod
    public void pickFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        startActivityForResult(call, intent, "folderPickerResult");
    }

    @ActivityCallback
    private void folderPickerResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.resolve();
            return;
        }

        Uri treeUri = result.getData().getData();
        if (treeUri == null) {
            call.reject("Folder tidak dapat dibuka.");
            return;
        }
        int flags = result.getData().getFlags()
            & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        try {
            getContext().getContentResolver().takePersistableUriPermission(treeUri, flags);
        } catch (SecurityException error) {
            call.reject("Izin akses folder tidak dapat disimpan.", error);
            return;
        }
        getContext().getSharedPreferences(PREFERENCES, Activity.MODE_PRIVATE)
            .edit().putString(TREE_URI, treeUri.toString()).apply();
        destinationTreeUri = null;

        DocumentFile folder = DocumentFile.fromTreeUri(getContext(), treeUri);
        JSObject response = new JSObject();
        response.put("root", folder == null ? "Folder foto" : folder.getName());
        call.resolve(response);
    }

    @PluginMethod
    public void pickDestinationFolder(PluginCall call) {
        if (getRootFolder() == null) {
            call.reject("Pilih folder foto terlebih dahulu.");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        startActivityForResult(call, intent, "destinationFolderPickerResult");
    }

    @ActivityCallback
    private void destinationFolderPickerResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.resolve();
            return;
        }

        Uri treeUri = result.getData().getData();
        if (treeUri == null) {
            call.reject("Lokasi folder tujuan tidak dapat dibuka.");
            return;
        }
        int flags = result.getData().getFlags()
            & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        try {
            getContext().getContentResolver().takePersistableUriPermission(treeUri, flags);
        } catch (SecurityException error) {
            call.reject("Izin akses lokasi folder tidak dapat disimpan.", error);
            return;
        }
        destinationTreeUri = treeUri;
        DocumentFile folder = DocumentFile.fromTreeUri(getContext(), treeUri);
        JSObject response = new JSObject();
        response.put("root", folder == null ? "Lokasi dipilih" : folder.getName());
        call.resolve(response);
    }

    @PluginMethod
    public void listPhotos(PluginCall call) {
        DocumentFile root = getRootFolder();
        if (root == null || !root.canRead()) {
            call.reject("Pilih folder foto dengan izin baca.");
            return;
        }
        Set<String> excludedFolders = new HashSet<>(CATEGORIES);
        JSArray requestedExcludedFolders = call.getArray("excludedFolders");
        if (requestedExcludedFolders != null) {
            try {
                for (int i = 0; i < requestedExcludedFolders.length(); i++) {
                    String name = requestedExcludedFolders.getString(i);
                    if (isValidFolderName(name)) excludedFolders.add(name);
                }
            } catch (JSONException error) {
                call.reject("Daftar folder tujuan tidak valid.", error);
                return;
            }
        }
        Set<String> excludedPaths = new HashSet<>();
        Set<String> excludedDocumentIds = new HashSet<>();
        JSArray requestedExcludedPaths = call.getArray("excludedPaths");
        if (requestedExcludedPaths != null) {
            try {
                for (int i = 0; i < requestedExcludedPaths.length(); i++) {
                    String uri = requestedExcludedPaths.getString(i);
                    if (uri != null && !uri.isEmpty()) {
                        Uri parsedUri = Uri.parse(uri);
                        excludedPaths.add(uri);
                        excludedDocumentIds.add(documentKey(parsedUri));
                    }
                }
            } catch (JSONException | IllegalArgumentException error) {
                call.reject("Daftar lokasi folder tujuan tidak valid.", error);
                return;
            }
        }
        JSArray photos = new JSArray();
        try {
            collectPhotos(root, photos, 0, true, excludedFolders, excludedPaths, excludedDocumentIds);
        } catch (JSONException error) {
            call.reject("Daftar foto tidak dapat disusun.", error);
            return;
        }
        JSObject result = new JSObject();
        result.put("photos", photos);
        call.resolve(result);
    }

    @PluginMethod
    public void readPhoto(PluginCall call) {
        DocumentFile file = getRequestedFile(call);
        if (file == null) return;
        String mimeType = normalizedMime(file);
        try (InputStream input = getContext().getContentResolver().openInputStream(file.getUri())) {
            if (input == null) throw new IOException("File foto tidak dapat dibaca.");
            byte[] bytes = readAll(input);
            JSObject result = new JSObject();
            result.put("dataUrl", "data:" + mimeType + ";base64," + Base64.encodeToString(bytes, Base64.NO_WRAP));
            result.put("mimeType", mimeType);
            call.resolve(result);
        } catch (IOException error) {
            call.reject("Foto tidak dapat dibaca: " + error.getMessage(), error);
        }
    }

    @PluginMethod
    public void movePhoto(PluginCall call) {
        DocumentFile source = getRequestedFile(call);
        if (source == null) return;
        String category = call.getString("category");
        if (!CATEGORIES.contains(category) && !isValidFolderName(category)) {
            call.reject("Nama folder tujuan tidak valid.");
            return;
        }

        DocumentFile sourceRoot = getRootFolder();
        if (sourceRoot == null) {
            call.reject("Pilih folder foto terlebih dahulu.");
            return;
        }
        DocumentFile destinationRoot = CATEGORIES.contains(category) ? sourceRoot : getDestinationFolder();
        if (destinationRoot == null || !destinationRoot.canWrite()) {
            call.reject("Lokasi folder tujuan tidak dapat ditulis.");
            return;
        }
        DocumentFile destinationFolder = findDirectChild(destinationRoot, category);
        if (destinationFolder == null) destinationFolder = destinationRoot.createDirectory(category);
        if (destinationFolder == null || !destinationFolder.canWrite()) {
            call.reject("Folder kategori tidak dapat dibuat atau ditulis.");
            return;
        }

        String sourceName = source.getName();
        if (sourceName == null) {
            call.reject("Nama file foto tidak tersedia.");
            return;
        }
        String destinationName = uniqueName(destinationFolder, sourceName);
        DocumentFile destination = destinationFolder.createFile(normalizedMime(source), destinationName);
        if (destination == null) {
            call.reject("File tujuan tidak dapat dibuat.");
            return;
        }

        try (InputStream input = getContext().getContentResolver().openInputStream(source.getUri());
             OutputStream output = getContext().getContentResolver().openOutputStream(destination.getUri())) {
            if (input == null || output == null) throw new IOException("File tidak dapat disalin.");
            copy(input, output);
        } catch (IOException error) {
            destination.delete();
            call.reject("Foto tidak dapat dipindahkan: " + error.getMessage(), error);
            return;
        }
        if (!source.delete()) {
            call.reject("Foto sudah disalin, tetapi file sumber tidak dapat dihapus.");
            return;
        }
        JSObject result = new JSObject();
        result.put("moved", true);
        result.put("folderPath", destinationFolder.getUri().toString());
        result.put("isRootChild", destinationRoot.getUri().equals(sourceRoot.getUri()));
        call.resolve(result);
    }

    @PluginMethod
    public void deletePhoto(PluginCall call) {
        DocumentFile file = getRequestedFile(call);
        if (file == null) return;
        if (!isPhoto(file)) {
            call.reject("Hanya file foto yang dapat dihapus dari sortir.");
            return;
        }
        if (!file.delete()) {
            call.reject("Foto tidak dapat dihapus permanen.");
            return;
        }
        JSObject result = new JSObject();
        result.put("deleted", true);
        call.resolve(result);
    }

    @PluginMethod
    public void savePhoto(PluginCall call) {
        DocumentFile file = getRequestedFile(call);
        if (file == null) return;
        String mimeType = call.getString("mimeType");
        String dataUrl = call.getString("dataUrl");
        if (!isEditableMime(mimeType) || dataUrl == null || !dataUrl.startsWith("data:" + mimeType + ";base64,")) {
            call.reject("Format atau data hasil edit tidak valid.");
            return;
        }

        byte[] bytes;
        try {
            bytes = Base64.decode(dataUrl.substring(dataUrl.indexOf(',') + 1), Base64.DEFAULT);
        } catch (IllegalArgumentException error) {
            call.reject("Data hasil edit tidak valid.", error);
            return;
        }
        if (bytes.length == 0) {
            call.reject("Data hasil edit kosong.");
            return;
        }
        try (OutputStream output = getContext().getContentResolver().openOutputStream(file.getUri(), "wt")) {
            if (output == null) throw new IOException("File tujuan tidak dapat ditulis.");
            output.write(bytes);
        } catch (IOException error) {
            call.reject("Perubahan tidak dapat disimpan: " + error.getMessage(), error);
            return;
        }
        JSObject result = new JSObject();
        result.put("saved", true);
        call.resolve(result);
    }

    private DocumentFile getRequestedFile(PluginCall call) {
        String requestedUri = call.getString("uri");
        DocumentFile root = getRootFolder();
        if (requestedUri == null || root == null) {
            call.reject("Pilih folder foto terlebih dahulu.");
            return null;
        }
        DocumentFile file = findFile(root, Uri.parse(requestedUri), 0);
        if (file == null || !file.isFile()) {
            call.reject("File tidak ada di dalam folder yang dipilih.");
            return null;
        }
        return file;
    }

    private DocumentFile getRootFolder() {
        String value = getContext().getSharedPreferences(PREFERENCES, Activity.MODE_PRIVATE)
            .getString(TREE_URI, null);
        return value == null ? null : DocumentFile.fromTreeUri(getContext(), Uri.parse(value));
    }

    private DocumentFile getDestinationFolder() {
        return destinationTreeUri == null
            ? getRootFolder()
            : DocumentFile.fromTreeUri(getContext(), destinationTreeUri);
    }

    private void collectPhotos(
        DocumentFile folder,
        JSArray photos,
        int depth,
        boolean isRoot,
        Set<String> excludedFolders,
        Set<String> excludedPaths,
        Set<String> excludedDocumentIds
    ) throws JSONException {
        if (depth > 20) return;
        for (DocumentFile child : folder.listFiles()) {
            if (child.isDirectory()) {
                Uri childUri = child.getUri();
                if (excludedPaths.contains(childUri.toString()) || excludedDocumentIds.contains(documentKey(childUri))) continue;
                if (isRoot && excludedFolders.contains(child.getName())) continue;
                collectPhotos(child, photos, depth + 1, false, excludedFolders, excludedPaths, excludedDocumentIds);
            } else if (child.isFile() && isPhoto(child)) {
                JSObject photo = new JSObject();
                photo.put("id", child.getUri().toString());
                photo.put("name", child.getName());
                photo.put("mimeType", normalizedMime(child));
                photo.put("size", child.length());
                photo.put("lastModified", child.lastModified());
                photos.put(photo);
            }
        }
    }

    private DocumentFile findFile(DocumentFile folder, Uri uri, int depth) {
        if (depth > 20) return null;
        for (DocumentFile child : folder.listFiles()) {
            if (child.getUri().equals(uri)) return child;
            if (child.isDirectory() && !CATEGORIES.contains(child.getName())) {
                DocumentFile match = findFile(child, uri, depth + 1);
                if (match != null) return match;
            }
        }
        return null;
    }

    private DocumentFile findDirectChild(DocumentFile folder, String name) {
        for (DocumentFile child : folder.listFiles()) {
            if (child.isDirectory() && name.equals(child.getName())) return child;
        }
        return null;
    }

    private String documentKey(Uri uri) {
        return uri.getAuthority() + "|" + DocumentsContract.getDocumentId(uri);
    }

    private boolean isPhoto(DocumentFile file) {
        String mime = file.getType();
        if (mime != null && mime.toLowerCase(Locale.ROOT).startsWith("image/")) return true;
        String name = file.getName();
        if (name == null) return false;
        int dot = name.lastIndexOf('.');
        return dot >= 0 && EXTENSIONS.contains(name.substring(dot + 1).toLowerCase(Locale.ROOT));
    }

    private boolean isValidFolderName(String name) {
        return name != null
            && !name.isEmpty()
            && name.length() <= 64
            && name.equals(name.trim())
            && !CATEGORIES.contains(name)
            && !name.matches(".*[\\\\/:*?\"<>|\\p{Cntrl}].*")
            && !name.matches(".*[. ]$")
            && !name.equals(".")
            && !name.equals("..")
            && !name.matches("(?i)(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\\..*)?");
    }

    private String normalizedMime(DocumentFile file) {
        String mime = file.getType();
        return mime == null || mime.isEmpty() ? "application/octet-stream" : mime;
    }

    private boolean isEditableMime(String mimeType) {
        return "image/jpeg".equals(mimeType) || "image/png".equals(mimeType) || "image/webp".equals(mimeType);
    }

    private String uniqueName(DocumentFile folder, String name) {
        if (findDirectFile(folder, name) == null) return name;
        int dot = name.lastIndexOf('.');
        String base = dot > 0 ? name.substring(0, dot) : name;
        String extension = dot > 0 ? name.substring(dot) : "";
        int suffix = 1;
        while (findDirectFile(folder, base + " (" + suffix + ")" + extension) != null) suffix++;
        return base + " (" + suffix + ")" + extension;
    }

    private DocumentFile findDirectFile(DocumentFile folder, String name) {
        for (DocumentFile child : folder.listFiles()) {
            if (child.isFile() && name.equals(child.getName())) return child;
        }
        return null;
    }

    private byte[] readAll(InputStream input) throws IOException {
        java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream();
        copy(input, output);
        return output.toByteArray();
    }

    private void copy(InputStream input, OutputStream output) throws IOException {
        byte[] buffer = new byte[8192];
        int count;
        while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
    }
}
