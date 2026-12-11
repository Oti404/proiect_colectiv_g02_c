import type { Request, Response } from "express";
import { currentUser } from "../middleware/require-auth.js";
import * as uploadsService from "../services/uploads.service.js";
import { env } from "../config/env.js";
import { notFound } from "../utils/http-error.js";
import { sendOk } from "../utils/response.js";

export async function uploadImage(req: Request, res: Response): Promise<void> {
  sendOk(res, await uploadsService.saveImage(currentUser(req).id, req.body), 201);
}

export async function getUpload(req: Request<{ file: string }>, res: Response): Promise<void> {
  const name = req.params.file;
  if (!uploadsService.isUploadFileName(name)) throw notFound("Image not found");

  // Header-ele se pun doar dacă fișierul chiar se trimite; altfel răspunde handler-ul de erori (JSON).
  const headers = {
    "Content-Type": uploadsService.contentTypeOf(name),
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'",
  };
  await new Promise<void>((resolve, reject) => {
    res.sendFile(name, { root: env.uploadDir, maxAge: "365d", immutable: true, headers }, (err) => {
      // Eroare după ce am început să trimitem (ex. clientul a închis conexiunea): nu mai avem ce răspunde.
      if (!err || res.headersSent) resolve();
      else reject((err as NodeJS.ErrnoException).code === "ENOENT" ? notFound("Image not found") : err);
    });
  });
}
