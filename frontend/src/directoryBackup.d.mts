export type DirectoryBackupData = Record<string, any[]>;
export function getDirectoryBackupCounts(data: DirectoryBackupData): { tableCounts: Record<string, number>; tableCount: number; recordCount: number };
export function buildDirectoryJsonBackup(data: DirectoryBackupData, createdAt?: string): string;
export function buildDirectoryCsvBackup(data: DirectoryBackupData): string;
export function buildDirectoryExcelXml(data: DirectoryBackupData): string;
