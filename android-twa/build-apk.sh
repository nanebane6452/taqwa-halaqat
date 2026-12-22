#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SDK_ROOT="${ANDROID_HOME:-/opt/android-sdk}"
BUILD_TOOLS="${SDK_ROOT}/build-tools/35.0.0"
ANDROID_JAR="${SDK_ROOT}/platforms/android-35/android.jar"

KEYSTORE_PATH="${KEYSTORE_PATH:-/home/antigravity/taqwa-halaqat-keys/taqwa-release.keystore}"
KEYSTORE_PASS_FILE="${KEYSTORE_PASS_FILE:-/home/antigravity/taqwa-halaqat-keys/keystore.pass}"
KEY_ALIAS="${KEY_ALIAS:-taqwa-release}"
OUT_APK="${OUT_APK:-/home/antigravity/taqwa-halaqat-keys/taqwa-halaqat.apk}"

LIBS_DIR="${SCRIPT_DIR}/libs"
JARS_DIR="${SCRIPT_DIR}/build/jars"
BUILD_DIR="${SCRIPT_DIR}/build"

rm -rf "${BUILD_DIR}"
mkdir -p "${LIBS_DIR}" "${JARS_DIR}" "${BUILD_DIR}/gen" "${BUILD_DIR}/classes" "${BUILD_DIR}/dex"

MAVEN_BASE="https://dl.google.com/dl/android/maven2"
ARTIFACTS=(
  "androidx/browser/browser/1.8.0/browser-1.8.0.aar"
  "androidx/core/core/1.1.0/core-1.1.0.aar"
  "androidx/annotation/annotation/1.2.0/annotation-1.2.0.jar"
  "androidx/collection/collection/1.1.0/collection-1.1.0.jar"
  "androidx/concurrent/concurrent-futures/1.0.0/concurrent-futures-1.0.0.jar"
  "androidx/versionedparcelable/versionedparcelable/1.1.0/versionedparcelable-1.1.0.aar"
  "androidx/lifecycle/lifecycle-runtime/2.0.0/lifecycle-runtime-2.0.0.aar"
  "androidx/lifecycle/lifecycle-common/2.0.0/lifecycle-common-2.0.0.jar"
  "androidx/arch/core/core-common/2.0.0/core-common-2.0.0.jar"
)

echo "1) Downloading AndroidX artifacts from Google Maven..."
for rel in "${ARTIFACTS[@]}"; do
  file="$(basename "${rel}")"
  dest="${LIBS_DIR}/${file}"
  if [ ! -f "${dest}" ]; then
    echo "   - ${file}"
    curl -fsSL "${MAVEN_BASE}/${rel}" -o "${dest}"
  fi
  case "${file}" in
    *.aar)
      out_jar="${JARS_DIR}/${file%.aar}.jar"
      python3 - "${dest}" "${out_jar}" <<'PY'
import sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    with open(sys.argv[2], "wb") as f:
        f.write(z.read("classes.jar"))
PY
      ;;
    *.jar)
      cp "${dest}" "${JARS_DIR}/${file}"
      ;;
  esac
done

echo "2) Compiling resources with aapt2..."
"${BUILD_TOOLS}/aapt2" compile --dir "${SCRIPT_DIR}/res" -o "${BUILD_DIR}/res.zip"

echo "3) Linking base APK and generating R.java..."
"${BUILD_TOOLS}/aapt2" link \
  -I "${ANDROID_JAR}" \
  --manifest "${SCRIPT_DIR}/AndroidManifest.xml" \
  --java "${BUILD_DIR}/gen" \
  -o "${BUILD_DIR}/base.apk" \
  "${BUILD_DIR}/res.zip" \
  --min-sdk-version 21 \
  --target-sdk-version 35 \
  --version-code 1 \
  --version-name 1.0.0 \
  --auto-add-overlay

CP="${ANDROID_JAR}"
for j in "${JARS_DIR}"/*.jar; do
  CP="${CP}:${j}"
done

echo "4) Compiling Java sources (--release 8)..."
mapfile -t JAVA_FILES < <(find "${SCRIPT_DIR}/src" "${BUILD_DIR}/gen" -name "*.java" | sort)
javac --release 8 -encoding UTF-8 -cp "${CP}" -d "${BUILD_DIR}/classes" "${JAVA_FILES[@]}"

echo "5) Dexing classes and AndroidX jars with d8..."
mapfile -t CLASS_FILES < <(find "${BUILD_DIR}/classes" -name "*.class" | sort)
mapfile -t DEP_JARS < <(find "${JARS_DIR}" -name "*.jar" | sort)
"${BUILD_TOOLS}/d8" \
  --release \
  --min-api 21 \
  --lib "${ANDROID_JAR}" \
  --output "${BUILD_DIR}/dex" \
  "${CLASS_FILES[@]}" \
  "${DEP_JARS[@]}"

echo "6) Packaging classes*.dex into unsigned APK..."
cp "${BUILD_DIR}/base.apk" "${BUILD_DIR}/unsigned.apk"
python3 - "${BUILD_DIR}/unsigned.apk" "${BUILD_DIR}/dex" <<'PY'
import glob, os, sys, zipfile
apk_path, dex_dir = sys.argv[1], sys.argv[2]
dex_files = sorted(glob.glob(os.path.join(dex_dir, "classes*.dex")))
assert dex_files, "No dex files produced!"
with zipfile.ZipFile(apk_path, "a", compression=zipfile.ZIP_DEFLATED) as z:
    for p in dex_files:
        z.write(p, os.path.basename(p))
print("Added dex files:", [os.path.basename(p) for p in dex_files])
PY

echo "7) Aligning APK with zipalign..."
"${BUILD_TOOLS}/zipalign" -f -p 4 "${BUILD_DIR}/unsigned.apk" "${BUILD_DIR}/aligned.apk"

echo "8) Signing APK with apksigner..."
"${BUILD_TOOLS}/apksigner" sign \
  --ks "${KEYSTORE_PATH}" \
  --ks-key-alias "${KEY_ALIAS}" \
  --ks-pass "file:${KEYSTORE_PASS_FILE}" \
  --v1-signing-enabled true \
  --v2-signing-enabled true \
  --v3-signing-enabled true \
  --out "${OUT_APK}" \
  "${BUILD_DIR}/aligned.apk"

echo "DONE -> ${OUT_APK}"
ls -lh "${OUT_APK}"
