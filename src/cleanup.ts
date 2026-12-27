import { readdir, unlink } from 'fs/promises';
import path from 'path';

// yt-dlp が結合前に書き出すフォーマット別のファイル名（例: title.f299.mp4, title.f140-3.m4a）
const INTERMEDIATE_FILE_PATTERN = /\.f\d+(-\w+)?\.\w+$/;

export const isIntermediateFile = (file: string): boolean =>
  INTERMEDIATE_FILE_PATTERN.test(file);

const removeIfExists = async (file: string): Promise<void> => {
  try {
    await unlink(file);
  } catch {
    // 既に存在しない場合は無視
  }
};

/** targets と同じディレクトリを走査し、isMatch に該当するファイルを削除する */
const removeMatchingFiles = async (
  targets: string[],
  isMatch: (entry: string, base: string) => boolean,
): Promise<void> => {
  const dirs = new Set(targets.map((target) => path.dirname(target)));
  const bases = targets.map((target) => path.basename(target));

  for (const dir of dirs) {
    let entries: string[];
    try {
      entries = await readdir(dir);
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (bases.some((base) => isMatch(entry, base))) {
        await removeIfExists(path.join(dir, entry));
      }
    }
  }
};

/** キャンセル時、途中まで書き出された動画・info.json 等をまとめて掃除する */
export const removeCancelledFiles = (targets: string[]): Promise<void> =>
  removeMatchingFiles(
    targets,
    (entry, base) => entry === base || entry.startsWith(`${base}.`),
  );

/** 403 等での失敗後の再試行前に、未完成の .part / .ytdl だけを掃除する。
 * 完了済みのフォーマット別ファイルは、再試行で同じフォーマットになれば再利用できるので残す */
export const removeIncompletePartFiles = (targets: string[]): Promise<void> =>
  removeMatchingFiles(
    targets,
    (entry, base) => entry === `${base}.part` || entry === `${base}.ytdl`,
  );

/** 全試行の終了後に残ったフォーマット別ファイルを削除する。再試行で別のフォーマットが
 * 選ばれると yt-dlp は以前の試行のファイルを消さないため、ここで片付ける */
export const removeLeftoverIntermediateFiles = async (
  files: Iterable<string>,
  outputFile?: string,
): Promise<void> => {
  for (const file of files) {
    if (file !== outputFile && isIntermediateFile(file)) {
      await removeIfExists(file);
    }
  }
};
