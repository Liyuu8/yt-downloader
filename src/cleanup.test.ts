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
      Buffer.from('[download] Destination: /downloads/video.f299.mp4\n'),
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
});
