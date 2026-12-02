import * as FileSystem from 'expo-file-system/legacy';
import JSZip from 'jszip';
import {
  LevelCode,
  SkillCode,
  SUBCATEGORY_TO_PRIMARY,
  SubCategoryCode,
} from '../constants/taxonomy';
import { inferSignalsFromTitle } from '../core/feedRanker';
import {
  BookEpisode,
  BookShow,
  ImportedBookCourse,
  PdfAttachment,
} from '../types/feed';

const AUDIO_EXTENSIONS = new Set(['mp3', 'm4a', 'wav']);
const SUBTITLE_EXTENSIONS = new Set(['srt', 'lrc']);
const PDF_EXTENSION = 'pdf';

const DEFAULT_COVER_IMAGE_URL =
  'https://i.ytimg.com/vi/GbQ5TWnIBeA/hqdefault.jpg';

export interface ImportMp3ZipOptions {
  /** ZIP 내부 트랙을 추출한 뒤 사용할 커스텀 커버 이미지 URL */
  coverImageUrl?: string;
  /** 코스 설명 문구 */
  description?: string;
}

interface ClassifiedZipEntry {
  zipPath: string;
  fileName: string;
  stem: string;
  ext: string;
  entry: JSZip.JSZipObject;
}

/**
 * 숫자가 포함된 파일명(Track 2 vs Track 10, Unit 1 vs Unit 2)을 자연스러운 순서로 비교합니다.
 */
export function naturalCompare(a: string, b: string): number {
  const tokenRegex = /(\d+|\D+)/g;
  const tokensA = a.toLowerCase().match(tokenRegex) ?? [a.toLowerCase()];
  const tokensB = b.toLowerCase().match(tokenRegex) ?? [b.toLowerCase()];
  const len = Math.min(tokensA.length, tokensB.length);

  for (let i = 0; i < len; i += 1) {
    const partA = tokensA[i];
    const partB = tokensB[i];
    if (partA === partB) continue;

    const numA = Number(partA);
    const numB = Number(partB);
    const isNumA = !Number.isNaN(numA) && /^\d+$/.test(partA);
    const isNumB = !Number.isNaN(numB) && /^\d+$/.test(partB);

    if (isNumA && isNumB) {
      if (numA !== numB) return numA - numB;
      // 01 vs 1 등 자릿수 차이 안정 정렬
      if (partA.length !== partB.length) return partA.length - partB.length;
      continue;
    }

    return partA < partB ? -1 : 1;
  }

  return tokensA.length - tokensB.length;
}

function getBaseFileName(pathOrName: string): string {
  const parts = pathOrName.split('/');
  return parts[parts.length - 1] || pathOrName;
}

function getExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  if (idx <= 0 || idx === fileName.length - 1) return '';
  return fileName.slice(idx + 1).toLowerCase();
}

function getStem(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx > 0 ? fileName.slice(0, idx) : fileName;
}

/**
 * 자막(.en.srt / .ko.srt) 및 트랙 파일 매칭용 정규화 스템 추출
 */
function normalizeMatchStem(stem: string): string {
  return stem
    .replace(/\.(en|ko|ja|zh|eng|kor)$/i, '')
    .replace(/[\s._-]+/g, '')
    .toLowerCase();
}

function sanitizeSafeFileName(fileName: string): string {
  return fileName.replace(/[\\/:*?"<>|]/g, '_').trim() || 'file';
}

function formatTrackTitleFromStem(stem: string, fallbackIndex: number): string {
  const cleaned = stem.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned || `Track ${String(fallbackIndex + 1).padStart(2, '0')}`;
}

function isMacOsJunkEntry(zipPath: string, fileName: string): boolean {
  if (!fileName) return true;
  if (zipPath.startsWith('__MACOSX/') || zipPath.includes('/__MACOSX/')) {
    return true;
  }
  if (fileName === '.DS_Store' || fileName.startsWith('._')) {
    return true;
  }
  return false;
}

function getBooksRootDir(): string {
  const docDir = FileSystem.documentDirectory;
  if (!docDir) {
    throw new Error(
      '로컬 파일 저장소(documentDirectory)를 사용할 수 없는 환경입니다.'
    );
  }
  const normalized = docDir.endsWith('/') ? docDir : `${docDir}/`;
  return `${normalized}books/`;
}

function createUniqueDestName(
  desiredName: string,
  usedNames: Set<string>
): string {
  const safe = sanitizeSafeFileName(desiredName);
  if (!usedNames.has(safe.toLowerCase())) {
    usedNames.add(safe.toLowerCase());
    return safe;
  }

  const ext = getExtension(safe);
  const stem = getStem(safe);
  let counter = 2;
  while (true) {
    const candidate = ext ? `${stem}_${counter}.${ext}` : `${stem}_${counter}`;
    if (!usedNames.has(candidate.toLowerCase())) {
      usedNames.add(candidate.toLowerCase());
      return candidate;
    }
    counter += 1;
  }
}

/**
 * 출판사 무료 MP3 ZIP 파일을 앱 내 `documentDirectory/books/<courseId>/`로 압축 해제하고,
 * 자연 정렬된 트랙(`BookEpisode[]`)·자막(`.srt`/`.lrc`)·동봉된 PDF 학습지를 묶어
 * 즉시 재생 가능한 `ImportedBookCourse`를 생성합니다.
 */
export async function importMp3ZipAsCourse(
  zipUri: string,
  courseTitle: string,
  subCategory?: SubCategoryCode,
  level?: LevelCode,
  options: ImportMp3ZipOptions = {}
): Promise<ImportedBookCourse> {
  if (!zipUri || !zipUri.trim()) {
    throw new Error('유효한 ZIP 파일 URI가 필요합니다.');
  }

  const trimmedTitle = courseTitle.trim() || '가져온 MP3 교재';
  const booksRoot = getBooksRootDir();
  const timestamp = Date.now();
  const courseId = `local_course_${timestamp}`;
  const courseDir = `${booksRoot}${courseId}/`;

  const base64Zip = await FileSystem.readAsStringAsync(zipUri, {
    encoding: FileSystem.EncodingType.Base64,
  });

  const zip = await JSZip.loadAsync(base64Zip, { base64: true });

  const audioEntries: ClassifiedZipEntry[] = [];
  const subtitleEntries: ClassifiedZipEntry[] = [];
  const pdfEntries: ClassifiedZipEntry[] = [];

  zip.forEach((relativePath, entry) => {
    if (entry.dir) return;
    const fileName = getBaseFileName(relativePath);
    if (isMacOsJunkEntry(relativePath, fileName)) return;

    const ext = getExtension(fileName);
    const stem = getStem(fileName);
    const item: ClassifiedZipEntry = {
      zipPath: relativePath,
      fileName,
      stem,
      ext,
      entry,
    };

    if (AUDIO_EXTENSIONS.has(ext)) {
      audioEntries.push(item);
    } else if (SUBTITLE_EXTENSIONS.has(ext)) {
      subtitleEntries.push(item);
    } else if (ext === PDF_EXTENSION) {
      pdfEntries.push(item);
    }
  });

  if (audioEntries.length === 0) {
    throw new Error(
      'ZIP 파일 내부에서 지원되는 오디오 파일(.mp3, .m4a, .wav)을 찾지 못했습니다.'
    );
  }

  // Track 01, Unit 1, Unit 2, Unit 10 순서로 자연 정렬
  audioEntries.sort((a, b) => naturalCompare(a.zipPath, b.zipPath));
  subtitleEntries.sort((a, b) => naturalCompare(a.zipPath, b.zipPath));
  pdfEntries.sort((a, b) => naturalCompare(a.zipPath, b.zipPath));

  await FileSystem.makeDirectoryAsync(courseDir, { intermediates: true });

  const usedNames = new Set<string>();
  const writeEntryToCourseDir = async (
    item: ClassifiedZipEntry
  ): Promise<string> => {
    const destName = createUniqueDestName(item.fileName, usedNames);
    const destUri = `${courseDir}${destName}`;
    const base64Data = await item.entry.async('base64');
    await FileSystem.writeAsStringAsync(destUri, base64Data, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return destUri;
  };

  // 자막 파일 추출 및 정규화 스템 인덱스 구축
  const subtitleByNormStem = new Map<string, string>();
  for (const subItem of subtitleEntries) {
    const destUri = await writeEntryToCourseDir(subItem);
    const normStem = normalizeMatchStem(subItem.stem);
    if (normStem && !subtitleByNormStem.has(normStem)) {
      subtitleByNormStem.set(normStem, destUri);
    }
  }

  // PDF 파일 추출 및 교재/에피소드 매칭 준비
  const extractedPdfs: { item: ClassifiedZipEntry; localUri: string }[] = [];
  const pdfByNormStem = new Map<string, PdfAttachment>();

  for (const pdfItem of pdfEntries) {
    const localUri = await writeEntryToCourseDir(pdfItem);
    extractedPdfs.push({ item: pdfItem, localUri });

    const normStem = normalizeMatchStem(pdfItem.stem);
    if (normStem && !pdfByNormStem.has(normStem)) {
      pdfByNormStem.set(normStem, {
        title: pdfItem.fileName,
        localUri,
        attributionLabel: 'ZIP 동봉 교재 PDF',
      });
    }
  }

  const nowIso = new Date().toISOString();
  const inferred = inferSignalsFromTitle(trimmedTitle);
  const resolvedSubCategory: SubCategoryCode =
    subCategory ?? inferred.subCategories[0] ?? 'PATTERN_DRILL';
  const resolvedPrimaryCategory = SUBCATEGORY_TO_PRIMARY[resolvedSubCategory];
  const resolvedLevel: LevelCode =
    level ?? inferred.suggestedLevel ?? 'LV2_BASIC';
  const resolvedSkills: SkillCode[] =
    inferred.skills.length > 0 ? inferred.skills : ['LISTENING', 'SPEAKING'];

  const subtitlesByEpisodeId: Record<string, string> = {};
  const matchedPdfUris = new Set<string>();
  const episodes: BookEpisode[] = [];

  for (let idx = 0; idx < audioEntries.length; idx += 1) {
    const audioItem = audioEntries[idx];
    const audioUri = await writeEntryToCourseDir(audioItem);
    const normStem = normalizeMatchStem(audioItem.stem);
    const matchedSubtitleUri = normStem
      ? subtitleByNormStem.get(normStem)
      : undefined;
    const matchedEpisodePdf = normStem ? pdfByNormStem.get(normStem) : undefined;

    if (matchedEpisodePdf?.localUri) {
      matchedPdfUris.add(matchedEpisodePdf.localUri);
    }

    const episodeId = `${courseId}_ep_${String(idx + 1).padStart(3, '0')}`;
    if (matchedSubtitleUri) {
      subtitlesByEpisodeId[episodeId] = matchedSubtitleUri;
    }

    episodes.push({
      episodeId,
      showId: courseId,
      orderIndex: idx + 1,
      title: formatTrackTitleFromStem(audioItem.stem, idx),
      durationSeconds: 0, // 실제 재생 로드 시 오디오 메타데이터에서 자동 측정
      sourceType: 'local_mp3',
      audioUri,
      subtitleUri: matchedSubtitleUri,
      pdf: matchedEpisodePdf,
      embeddable: true,
      captionQuality: matchedSubtitleUri ? 'recommended' : 'none',
      isManualCaption: Boolean(matchedSubtitleUri),
      hasPunctuation: Boolean(matchedSubtitleUri),
      qualityScore: matchedSubtitleUri ? 90 : 80,
      publishedAt: nowIso,
      lastCheckedAt: nowIso,
    });
  }

  // 코스 대표 PDF 선택: 트랙 개별 매칭에 쓰이지 않은 PDF 우선, 없으면 첫 번째 PDF 사용
  const courseLevelPdf =
    extractedPdfs.find((entry) => !matchedPdfUris.has(entry.localUri)) ??
    extractedPdfs[0];

  const defaultPdf: PdfAttachment | undefined = courseLevelPdf
    ? {
        title: courseLevelPdf.item.fileName,
        localUri: courseLevelPdf.localUri,
        attributionLabel: 'ZIP 동봉 교재 PDF',
      }
    : undefined;

  const show: BookShow = {
    showId: courseId,
    publisherId: 'pub_local_import',
    title: trimmedTitle,
    description:
      options.description ??
      `로컬 MP3 ZIP에서 가져온 교재 (${episodes.length}개 트랙${defaultPdf ? ' · PDF 포함' : ''})`,
    coverImageUrl: options.coverImageUrl ?? DEFAULT_COVER_IMAGE_URL,
    primaryCategory: resolvedPrimaryCategory,
    subCategory: resolvedSubCategory,
    skills: resolvedSkills,
    level: resolvedLevel,
    defaultPdf,
    episodeCount: episodes.length,
    updatedAt: nowIso,
  };

  return {
    courseId,
    importType: 'mp3_zip',
    sourceInput: zipUri,
    show,
    episodes,
    importedAt: nowIso,
    localDirectoryUri: courseDir,
    subtitlesByEpisodeId,
  };
}

/**
 * 사용자가 DocumentPicker 등으로 선택한 로컬 PDF 파일을
 * 앱 영구 저장소(`documentDirectory/books/pdfs/<targetId>/`)로 복사해
 * 캐시 정리 후에도 끊기지 않는 `PdfAttachment`를 생성합니다.
 */
export async function copyLocalPdfToCourseStorage(
  sourcePdfUri: string,
  fileName: string,
  targetId: string,
  customTitle?: string
): Promise<PdfAttachment> {
  if (!sourcePdfUri || !sourcePdfUri.trim()) {
    throw new Error('유효한 PDF 파일 URI가 필요합니다.');
  }

  const booksRoot = getBooksRootDir();
  const safeTargetId = sanitizeSafeFileName(targetId);
  const pdfDir = `${booksRoot}pdfs/${safeTargetId}/`;
  await FileSystem.makeDirectoryAsync(pdfDir, { intermediates: true });

  const rawName = fileName.trim() || getBaseFileName(sourcePdfUri) || 'textbook.pdf';
  const safeName = sanitizeSafeFileName(
    rawName.toLowerCase().endsWith('.pdf') ? rawName : `${rawName}.pdf`
  );
  const destUri = `${pdfDir}${Date.now()}_${safeName}`;

  await FileSystem.copyAsync({
    from: sourcePdfUri,
    to: destUri,
  });

  return {
    title: customTitle?.trim() || rawName,
    localUri: destUri,
    attributionLabel: '내 기기 첨부 PDF',
  };
}

/**
 * 복사 없이 또는 영구 저장소 복사와 함께 `PdfAttachment` 객체를 생성하는 헬퍼입니다.
 */
export async function createLocalPdfAttachment(params: {
  uri: string;
  fileName?: string;
  title?: string;
  targetId?: string;
  persistToAppDir?: boolean;
}): Promise<PdfAttachment> {
  const resolvedName =
    params.fileName?.trim() || getBaseFileName(params.uri) || 'study-guide.pdf';
  const resolvedTitle = params.title?.trim() || resolvedName;

  if (params.persistToAppDir !== false) {
    return copyLocalPdfToCourseStorage(
      params.uri,
      resolvedName,
      params.targetId ?? 'shared',
      resolvedTitle
    );
  }

  return {
    title: resolvedTitle,
    localUri: params.uri,
    attributionLabel: '내 기기 첨부 PDF',
  };
}

/**
 * 가져온 MP3 ZIP 코스의 로컬 추출 디렉토리 또는 첨부 PDF 파일을 정리합니다.
 */
export async function removeImportedCourseFiles(
  localDirectoryUri?: string
): Promise<void> {
  if (!localDirectoryUri) return;
  try {
    await FileSystem.deleteAsync(localDirectoryUri, { idempotent: true });
  } catch (error) {
    console.warn('[bookImporter] Failed to delete local course dir:', error);
  }
}
