import { FilesScreen } from "@/components/admin/files/files-screen";
import { adminRepository } from "@/lib/admin-repository";
import { listFiles, listFolders } from "@/lib/file-store";

export const dynamic = "force-dynamic";

// Admin → Files: every uploaded image, its folder and where the site uses it (src/lib/files.ts).
export default function AdminFilesPage() {
  const { files, folders } = adminRepository.files(db => ({ files: listFiles(db), folders: listFolders(db) }));
  return <FilesScreen initialFiles={files} initialFolders={folders}/>;
}
