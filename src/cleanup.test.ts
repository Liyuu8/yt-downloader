import { EventEmitter } from 'events';
import { describe, expect, it, vi } from 'vitest';

const unlinkMock = vi.fn().mockResolvedValue(undefined);
const spawnMock = vi.fn();

vi.mock('fs/promises', () => ({
  readFile: vi.fn(),
  writeFile: vi.fn(),
  unlink: unlinkMock,
  readdir: vi.fn().mockResolvedValue([]),
}));
vi.mock('child_process', () => ({ spawn: spawnMock }));

const createProcess = () =>
  Object.assign(new EventEmitter(), {
    stdout: new EventEmitter(),
    stderr: new EventEmitter(),
  });

describe('downloadVideo の中間ファイル掃除', () => {
  it('再試行で別フォーマットになった場合、以前の試行の中間ファイルを削除する', async () => {
    const first = createProcess();
    const second = createProcess();
    spawnMock.mockReturnValueOnce(first).mockReturnValueOnce(second);
    const { downloadVideo } = await import('./downloader.js');

    const promise = downloadVideo({
      url: 'https://youtu.be/abc',
      outputDir: '/downloads',
      quality: '1080',
      audioOnly: false,
      hasFfmpeg: true,
      playlist: false,
      saveDescription: false,
      saveComments: false,
      onProgress: () => {},
    });

    first.stdout.emit(
      'data',
      Buffer.from(
        '[info] abc: Downloading 1 format(s): 299+140\n' +
          '[download] Destination: /downloads/video.f299.mp4\n',
      ),
    );
    first.emit('close', 1);
    await vi.waitFor(() => expect(spawnMock).toHaveBeenCalledTimes(2));
    second.stdout.emit(
      'data',
      Buffer.from('[download] Destination: /downloads/video.mp4\n'),
    );
    second.emit('close', 0);
    await promise;

    expect(unlinkMock).toHaveBeenCalledWith('/downloads/video.f299.mp4');
    expect(unlinkMock).not.toHaveBeenCalledWith('/downloads/video.mp4');
  });

  it('タイトルが .f123 で終わる完成版は削除しない', async () => {
    unlinkMock.mockClear();
    spawnMock.mockReset();
    const proc = createProcess();
    spawnMock.mockReturnValueOnce(proc);
    const { downloadVideo } = await import('./downloader.js');

    const promise = downloadVideo({
      url: 'https://www.youtube.com/playlist?list=PL123',
      outputDir: '/downloads',
      quality: '1080',
      audioOnly: false,
      hasFfmpeg: true,
      playlist: true,
      saveDescription: false,
      saveComments: false,
      onProgress: () => {},
    });

    proc.stdout.emit(
      'data',
      Buffer.from(
        [
          '[info] a: Downloading 1 format(s): 299+140',
          '[download] Destination: /downloads/1 - Episode.f123.f299.mp4',
          '[Merger] Merging formats into "/downloads/1 - Episode.f123.mp4"',
          '[info] b: Downloading 1 format(s): 18',
          '[download] Destination: /downloads/2 - Other.f18.mp4',
        ].join('\n'),
      ),
    );
    proc.emit('close', 0);
    await promise;

    expect(unlinkMock.mock.calls).toEqual([
      ['/downloads/1 - Episode.f123.f299.mp4'],
    ]);
  });
});
