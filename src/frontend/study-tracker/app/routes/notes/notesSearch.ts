import type { ArchiveItem, FileItem } from "~/service/service";

export type ArchiveSearchResult = { archive: ArchiveItem; path: ArchiveItem[] };
export type FileSearchResult = { file: FileItem; path: ArchiveItem[] };

export function normalizeSearchText(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

export function searchNotes(rootArchives: ArchiveItem[], rootFiles: FileItem[], query: string) {
  const needle = normalizeSearchText(query);
  const archives: ArchiveSearchResult[] = [];
  const files: FileSearchResult[] = [];
  if (!needle) return { archives, files };
  const matches = (name: string) => normalizeSearchText(name).includes(needle);

  rootFiles.forEach(file => { if (matches(file.name)) files.push({ file, path: [] }); });
  const visit = (list: ArchiveItem[], parents: ArchiveItem[]) => {
    list.forEach(archive => {
      const path = [...parents, archive];
      if (matches(archive.name)) archives.push({ archive, path });
      (archive.files ?? []).forEach(file => { if (matches(file.name)) files.push({ file, path }); });
      visit(archive.sub_archives ?? [], path);
    });
  };
  visit(rootArchives, []);
  return { archives, files };
}
