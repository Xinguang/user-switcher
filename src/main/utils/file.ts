import { rename, rm, stat, writeFile, mkdir, readFile, copyFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export async function ensureDirectory(path: string): Promise<void> {
  await mkdir(path, { recursive: true });
}

export async function ensureFile(path: string, defaultContent: string): Promise<void> {
  try {
    await stat(path);
  } catch {
    await ensureDirectory(dirname(path));
    await writeFile(path, defaultContent, 'utf-8');
  }
}

export async function atomicWriteFile(path: string, content: string): Promise<void> {
  const tempPath = `${path}.tmp-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  await ensureDirectory(dirname(path));
  await writeFile(tempPath, content, 'utf-8');
  await rename(tempPath, path);
}

export async function atomicWriteJson(path: string, value: unknown): Promise<void> {
  const content = JSON.stringify(value, null, 2);
  await atomicWriteFile(path, `${content}\n`);
}

export async function readTextFile(path: string): Promise<string> {
  return readFile(path, 'utf-8');
}

export async function copyFileSafely(source: string, target: string): Promise<void> {
  await ensureDirectory(dirname(target));
  await copyFile(source, target);
}

export async function removeFile(path: string): Promise<void> {
  await rm(path, { force: true });
}
