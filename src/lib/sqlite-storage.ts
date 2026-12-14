import { tmpdir } from "node:os";
import path from "node:path";

export function sqliteDatabasePath(
  environment: NodeJS.ProcessEnv = process.env,
  workingDirectory = process.cwd(),
  temporaryDirectory = tmpdir()
) {
  const directory = environment.GEMOIRE_DATA_DIR?.trim() || (
    environment.VERCEL === "1"
      ? path.join(temporaryDirectory, "gemoire-jewels")
      : path.join(workingDirectory, "data")
  );

  return path.resolve(workingDirectory, directory, "gemoire-admin.db");
}

// True where the database, and every uploaded file kept beside it, is temporary: on Vercel without GEMOIRE_DATA_DIR,
// each server instance has its own temp folder and loses it when the instance is recycled. The same rule as above.
export function usesTemporaryStorage(environment: NodeJS.ProcessEnv = process.env) {
  return environment.VERCEL === "1" && !environment.GEMOIRE_DATA_DIR?.trim();
}

// Uploaded video files: a "videos" folder beside the database file (src/lib/video-store.ts), so they are exactly as
// durable as the database and are backed up with it.
export function videoDirectory(
  environment: NodeJS.ProcessEnv = process.env,
  workingDirectory = process.cwd(),
  temporaryDirectory = tmpdir()
) {
  return path.join(path.dirname(sqliteDatabasePath(environment, workingDirectory, temporaryDirectory)), "videos");
}
